// Supabase Edge Function: kyte-webhook
// Recebe automaticamente resumos/recibos do Kyte enviados via Webhook do Flowseller, Make, n8n ou E-mail Inbound.
//
// Deploy:
//   supabase functions deploy kyte-webhook
// Secrets necessários:
//   supabase secrets set KYTE_WEBHOOK_SECRET="sua-chave-secreta"

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface ParsedLine {
  quantity: number;
  uom: 'UN' | 'DZ' | 'PCT' | 'CX' | 'CXM';
  extractedCode?: string;
  productName: string;
  unitPrice?: number;
  lineTotal?: number;
}

interface ParsedReceipt {
  orderNumber: string;
  customerName: string;
  customerPhone?: string;
  sellerName?: string;
  totalAmount?: number;
  items: ParsedLine[];
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-helenbox-webhook-secret',
};

const normalizeCode = (value?: string): string =>
  (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const parseBrCurrency = (raw?: string): number | undefined => {
  if (!raw) return undefined;
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return undefined;
  const num = cleaned.includes(',')
    ? Number(cleaned.replace(/\./g, '').replace(',', '.'))
    : Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
};

const detectUom = (text: string): 'UN' | 'DZ' | 'PCT' | 'CX' | 'CXM' => {
  const upper = text.toUpperCase();
  if (/\bCXM\b|CAIXA\s*MASTER/i.test(upper)) return 'CXM';
  if (/\bCX\b|CAIXA\s*DISPLAY/i.test(upper)) return 'CX';
  if (/\bDZ\b|D[UÚ]ZIA/i.test(upper)) return 'DZ';
  if (/\bPCT\b|PACOTE/i.test(upper)) return 'PCT';
  return 'UN';
};

function parseKyteText(rawText: string, fallbackCustomer?: string, fallbackPhone?: string, fallbackSeller?: string): ParsedReceipt {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[*_`]/g, '').trim())
    .filter(Boolean);

  let orderNumber = '';
  for (const line of lines.slice(0, 15)) {
    const m =
      line.match(/(?:pedido|venda|n[º°o]\.?|recibo)?\s*#\s*([A-Z0-9-]{2,14})/i) ||
      line.match(/(?:pedido|n[º°o]\.?)\s*:?\s*([0-9]{3,10})/i);
    if (m) {
      orderNumber = `KYTE-#${m[1].replace(/^#/, '')}`;
      break;
    }
  }
  if (!orderNumber) {
    orderNumber = `KYTE-#${Date.now().toString().slice(-5)}`;
  }

  let totalAmount: number | undefined;
  for (let i = lines.length - 1; i >= 0; i--) {
    const tm = lines[i].match(/\btotal(?:\s+geral|\s+do\s+pedido)?\s*:?\s*(R\$\s*[\d.,]+)/i);
    if (tm) {
      totalAmount = parseBrCurrency(tm[1]);
      break;
    }
  }

  let customerName = fallbackCustomer || '';
  for (const line of lines) {
    const cm = line.match(/^(?:cliente|nome|comprador[a]?|para)\s*:\s*(.+)$/i);
    if (cm) {
      customerName = cm[1].trim();
      break;
    }
  }

  let sellerName = fallbackSeller;
  for (const line of lines) {
    const sm = line.match(/^(?:vendedor[a]?|atendente|operador[a]?)\s*:\s*(.+)$/i);
    if (sm) {
      sellerName = sm[1].trim();
      break;
    }
  }

  let customerPhone = fallbackPhone;
  if (!customerPhone) {
    for (const line of lines) {
      const pm = line.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}[-.\s]?\d{4}/);
      if (pm) {
        customerPhone = pm[0].trim();
        break;
      }
    }
  }

  const itemRegex = /^[•\-✓✔xX]?\s*(\d{1,4})\s*(?:x|X|un\.?|und\.?|dz\.?|pct\.?|cxm?\.?)?\s*[xX]\s+(.+)$/;
  const items: ParsedLine[] = [];

  for (const line of lines) {
    if (/^\d+\s*(?:un|und|dz|pct|cx|cxm)?\s*[xX]\s*R\$/i.test(line)) continue;
    const m = line.match(itemRegex);
    if (!m) continue;

    const quantity = parseInt(m[1], 10);
    let working = m[2].trim();
    if (quantity <= 0 || /^R\$/i.test(working)) continue;

    let lineTotal: number | undefined;
    const priceMatch = working.match(/(?:[-–—|]\s*)?(R\$\s*[\d.,]+)\s*$/i);
    if (priceMatch) {
      lineTotal = parseBrCurrency(priceMatch[1]);
      working = working.slice(0, priceMatch.index).replace(/[-–—|.\s]+$/, '').trim();
    }

    const codeMatch = working.match(/^([A-Za-z]{2,6}[-]?[0-9]{2,6}(?:-[A-Za-z0-9]{1,5})?)\b/);
    const extractedCode = codeMatch ? codeMatch[1].toUpperCase() : undefined;

    items.push({
      quantity,
      uom: detectUom(working),
      extractedCode,
      productName: working || 'Item Kyte',
      lineTotal,
      unitPrice: lineTotal !== undefined ? Number((lineTotal / quantity).toFixed(2)) : undefined,
    });
  }

  if (totalAmount === undefined && items.some((i) => i.lineTotal !== undefined)) {
    totalAmount = Number(items.reduce((acc, i) => acc + (i.lineTotal || 0), 0).toFixed(2));
  }

  return {
    orderNumber,
    customerName: customerName || 'Cliente Kyte',
    customerPhone,
    sellerName,
    totalAmount,
    items,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const expectedSecret = Deno.env.get('KYTE_WEBHOOK_SECRET');
    const providedSecret = req.headers.get('x-helenbox-webhook-secret');
    if (expectedSecret && providedSecret !== expectedSecret) {
      return new Response(JSON.stringify({ error: 'Unauthorized webhook secret' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const payload = await req.json();
    const source: string = (payload.source || 'FLOWSELLER').toString().toUpperCase();

    // Extrai texto do recibo de diferentes formatos de payload (Flowseller, Make, n8n, E-mail Inbound)
    const rawMessage: string =
      payload.message ||
      payload.text ||
      payload.body ||
      payload.email_body ||
      payload.content ||
      payload.data?.message ||
      payload.data?.text ||
      '';

    if (!rawMessage || typeof rawMessage !== 'string') {
      return new Response(JSON.stringify({ error: 'Missing receipt message/text in payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const parsed = parseKyteText(
      rawMessage,
      payload.sender_name || payload.customer_name || payload.contact?.name,
      payload.sender_phone || payload.customer_phone || payload.contact?.phone,
      payload.seller_name || payload.agent_name
    );

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    if (parsed.items.length === 0) {
      await supabase.from('kyte_webhook_events').insert({
        source,
        order_number: parsed.orderNumber,
        status: 'IGNORED',
        raw_payload: payload,
        error_message: 'Mensagem não contém linhas de itens no formato de recibo Kyte.',
      });
      return new Response(
        JSON.stringify({ status: 'ignored', reason: 'No Kyte order items detected in message' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Idempotência: evita duplicar pedido já recebido
    const { data: existingOrder } = await supabase
      .from('orders')
      .select('id, order_number')
      .eq('order_number', parsed.orderNumber)
      .maybeSingle();

    if (existingOrder) {
      await supabase.from('kyte_webhook_events').insert({
        source,
        order_number: parsed.orderNumber,
        order_id: existingOrder.id,
        status: 'DUPLICATE',
        raw_payload: payload,
      });
      return new Response(
        JSON.stringify({ status: 'duplicate', order_id: existingOrder.id, order_number: existingOrder.order_number }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Cria o pedido principal no canal KYTE
    const totalUnits = parsed.items.reduce((acc, it) => acc + it.quantity, 0);
    const { data: createdOrder, error: orderErr } = await supabase
      .from('orders')
      .insert({
        order_number: parsed.orderNumber,
        channel: 'KYTE',
        customer_name: parsed.customerName,
        customer_phone: parsed.customerPhone,
        seller_name: parsed.sellerName,
        total_amount: parsed.totalAmount,
        external_source: source === 'FLOWSELLER' ? 'FLOWSELLER_WEBHOOK' : 'KYTE_WEBHOOK',
        raw_receipt_text: rawMessage,
        status: 'PENDING',
        total_items: totalUnits,
      })
      .select('id, order_number')
      .single();

    if (orderErr || !createdOrder) {
      throw orderErr || new Error('Failed to insert order');
    }

    // Carrega produtos/variantes para cruzamento de código de fábrica / SKU
    const { data: variants } = await supabase
      .from('product_variants')
      .select('id, variant_sku, products(supplier_code, sku_helenbox, name_pt)');

    const variantMap = new Map<string, { id: string; sku: string; name?: string }>();
    for (const v of variants || []) {
      const prod = Array.isArray(v.products) ? v.products[0] : v.products;
      if (v.variant_sku) {
        variantMap.set(normalizeCode(v.variant_sku), { id: v.id, sku: v.variant_sku, name: prod?.name_pt });
      }
      if (prod?.supplier_code) {
        variantMap.set(normalizeCode(prod.supplier_code), { id: v.id, sku: v.variant_sku, name: prod.name_pt });
      }
      if (prod?.sku_helenbox) {
        variantMap.set(normalizeCode(prod.sku_helenbox), { id: v.id, sku: v.variant_sku, name: prod.name_pt });
      }
    }

    const orderItemsPayload = parsed.items.map((item) => {
      const matched = item.extractedCode ? variantMap.get(normalizeCode(item.extractedCode)) : undefined;
      return {
        order_id: createdOrder.id,
        variant_id: matched?.id || null,
        variant_sku: matched?.sku || item.extractedCode || null,
        product_name: matched?.name || item.productName,
        uom_type: item.uom,
        quantity_ordered: item.quantity,
        quantity_scanned: 0,
        unit_price: item.unitPrice ?? null,
        line_total: item.lineTotal ?? null,
        matched_in_catalog: Boolean(matched),
        status: 'PENDING',
      };
    });

    const { error: itemsErr } = await supabase.from('order_items').insert(orderItemsPayload);
    if (itemsErr) throw itemsErr;

    await supabase.from('kyte_webhook_events').insert({
      source,
      order_number: createdOrder.order_number,
      order_id: createdOrder.id,
      status: 'PROCESSED',
      raw_payload: payload,
    });

    return new Response(
      JSON.stringify({
        status: 'created',
        order_id: createdOrder.id,
        order_number: createdOrder.order_number,
        customer_name: parsed.customerName,
        items_count: orderItemsPayload.length,
        matched_items: orderItemsPayload.filter((i) => i.matched_in_catalog).length,
      }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
