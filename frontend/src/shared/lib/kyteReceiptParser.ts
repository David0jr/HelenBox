import type { Order, OrderItem, Product, ProductVariant, UomType } from '../types';

export interface ParsedKyteLine {
  tempId: string;
  rawLine: string;
  quantity: number;
  uom: UomType;
  extractedCode?: string;
  productName: string;
  collectionCode?: string;
  colorCode?: string;
  unitPrice?: number;
  lineTotal?: number;
  // Catalog match info
  matchedProductId?: string;
  matchedVariantId?: string;
  matchedSku?: string;
  matchedProductName?: string;
  matchedLocationCode?: string;
  matchedWarehouseCode?: string;
  matchedHexColor?: string;
  matchedAroma?: string;
  matchConfidence: 'EXACT_CODE' | 'HASHTAG' | 'NAME_MATCH' | 'UNMATCHED';
}

export interface ParsedKyteOrder {
  orderNumber: string;
  customerName: string;
  customerPhone?: string;
  sellerName?: string;
  dateLabel: string;
  totalAmount?: number;
  notes?: string;
  rawText: string;
  items: ParsedKyteLine[];
}

const STOPWORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'em',
  'com',
  'para',
  'por',
  'sem',
  'the',
  'helen',
  'color',
  'un',
  'und',
  'pc',
  'pcs',
]);

const normalizeCode = (value?: string): string =>
  (value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const normalizeText = (value?: string): string =>
  (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9#\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const parseBrCurrency = (raw?: string): number | undefined => {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return undefined;

  // Format: 1.708,70 -> 1708.70
  if (cleaned.includes(',')) {
    const num = Number(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(num) ? num : undefined;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
};

export const formatBrCurrency = (value?: number): string => {
  if (value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

const detectUom = (text: string): UomType => {
  const upper = text.toUpperCase();
  if (/\bCXM\b|CAIXA\s*MASTER/i.test(upper)) return 'CXM';
  if (/\bCX\b|CAIXA\s*DISPLAY/i.test(upper)) return 'CX';
  if (/\bDZ\b|D[UÚ]ZIA/i.test(upper)) return 'DZ';
  if (/\bPCT\b|PACOTE/i.test(upper)) return 'PCT';
  return 'UN';
};

const formatVariantLocation = (
  product: Product & { variants: ProductVariant[] },
  variant: ProductVariant
): { locationCode: string; warehouseCode: string } => {
  const wh = variant.warehouse_code || 'DEP1';
  if (variant.aisle) {
    const aisle = variant.aisle.startsWith('R') ? variant.aisle : `R${variant.aisle}`;
    const shelf = variant.shelf ? `-P${variant.shelf}` : '';
    const level = variant.level ? `-${variant.level}` : '';
    return { locationCode: `${wh}-${aisle}${shelf}${level}`, warehouseCode: wh };
  }
  return {
    locationCode: product.location_summary || `${wh}-GERAL`,
    warehouseCode: wh,
  };
};

/**
 * Cruza um item extraído do recibo do Kyte com o catálogo do HelenBox.
 */
export const matchKyteLineToCatalog = (
  line: Omit<
    ParsedKyteLine,
    | 'matchedProductId'
    | 'matchedVariantId'
    | 'matchedSku'
    | 'matchedProductName'
    | 'matchedLocationCode'
    | 'matchedWarehouseCode'
    | 'matchedHexColor'
    | 'matchedAroma'
    | 'matchConfidence'
  >,
  products: (Product & { variants: ProductVariant[] })[]
): ParsedKyteLine => {
  const normExtracted = normalizeCode(line.extractedCode);

  // 1. Exact code match (supplier_code, sku_helenbox, variant_sku, barcode, or variant label code)
  if (normExtracted.length >= 3) {
    for (const prod of products) {
      const prodMatch =
        normalizeCode(prod.supplier_code) === normExtracted ||
        normalizeCode(prod.sku_helenbox) === normExtracted ||
        normalizeCode(prod.name_pt).includes(normExtracted);

      for (const variant of prod.variants) {
        const varMatch =
          normalizeCode(variant.variant_sku) === normExtracted ||
          normalizeCode(variant.aroma_flavor).includes(normExtracted) ||
          Boolean(variant.uoms?.some((u) => normalizeCode(u.barcode) === normExtracted));

        if (prodMatch || varMatch) {
          const loc = formatVariantLocation(prod, variant);
          return {
            ...line,
            matchedProductId: prod.id,
            matchedVariantId: variant.id,
            matchedSku: variant.variant_sku,
            matchedProductName: prod.name_pt,
            matchedLocationCode: loc.locationCode,
            matchedWarehouseCode: loc.warehouseCode,
            matchedHexColor: variant.hex_color,
            matchedAroma: variant.aroma_flavor,
            collectionCode: line.collectionCode || variant.collection_code,
            colorCode: line.colorCode || variant.color_code,
            matchConfidence: 'EXACT_CODE',
          };
        }
      }
    }
  }

  // 2. Match by #collection + #color hashtag (e.g. #861 #50)
  if (line.collectionCode || line.colorCode) {
    const wantCol = (line.collectionCode || '').toUpperCase();
    const wantColor = (line.colorCode || '').toUpperCase();

    for (const prod of products) {
      for (const variant of prod.variants) {
        const vCol = (variant.collection_code || '').toUpperCase();
        const vColor = (variant.color_code || '').toUpperCase();

        const colOk = !wantCol || vCol === wantCol;
        const colorOk = !wantColor || vColor === wantColor;

        if ((wantCol || wantColor) && colOk && colorOk && (vCol || vColor)) {
          const loc = formatVariantLocation(prod, variant);
          return {
            ...line,
            matchedProductId: prod.id,
            matchedVariantId: variant.id,
            matchedSku: variant.variant_sku,
            matchedProductName: prod.name_pt,
            matchedLocationCode: loc.locationCode,
            matchedWarehouseCode: loc.warehouseCode,
            matchedHexColor: variant.hex_color,
            matchedAroma: variant.aroma_flavor,
            collectionCode: variant.collection_code || line.collectionCode,
            colorCode: variant.color_code || line.colorCode,
            matchConfidence: 'HASHTAG',
          };
        }
      }
    }
  }

  // 3. Name similarity token match
  const tokens = normalizeText(line.productName)
    .split(' ')
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));

  if (tokens.length > 0) {
    let bestScore = 0;
    let bestMatch: {
      prod: Product & { variants: ProductVariant[] };
      variant: ProductVariant;
    } | null = null;

    for (const prod of products) {
      for (const variant of prod.variants) {
        const hay = normalizeText(
          `${prod.name_pt} ${prod.supplier_code} ${prod.sku_helenbox} ${variant.variant_sku} ${variant.aroma_flavor || ''}`
        );
        let hits = 0;
        for (const t of tokens) {
          if (hay.includes(t)) hits += 1;
        }
        const score = hits / Math.max(tokens.length, 2);
        if (hits >= 2 && score > bestScore && score >= 0.45) {
          bestScore = score;
          bestMatch = { prod, variant };
        }
      }
    }

    if (bestMatch) {
      const loc = formatVariantLocation(bestMatch.prod, bestMatch.variant);
      return {
        ...line,
        matchedProductId: bestMatch.prod.id,
        matchedVariantId: bestMatch.variant.id,
        matchedSku: bestMatch.variant.variant_sku,
        matchedProductName: bestMatch.prod.name_pt,
        matchedLocationCode: loc.locationCode,
        matchedWarehouseCode: loc.warehouseCode,
        matchedHexColor: bestMatch.variant.hex_color,
        matchedAroma: bestMatch.variant.aroma_flavor,
        collectionCode: bestMatch.variant.collection_code || line.collectionCode,
        colorCode: bestMatch.variant.color_code || line.colorCode,
        matchConfidence: 'NAME_MATCH',
      };
    }
  }

  return {
    ...line,
    matchConfidence: 'UNMATCHED',
  };
};

const isHeaderOrNoiseLine = (line: string): boolean => {
  const low = line.toLowerCase();
  return (
    /^(helen\s*color|rua\s|av\.|avenida|sao paulo|são paulo|cep\s|cnpj|cpf|hor[aá]rio|funcionamento|kyte|www\.|http|recibo|comprovante|pedido\s+online|resumo\s+do\s+pedido|itens|subtotal|desconto|frete|entrega|pagamento|forma\s+de|pix|cart[aã]o|dinheiro|obrigad)/i.test(
      low
    ) ||
    /^[-_=*•\s.]{3,}$/.test(line)
  );
};

/**
 * Faz o parse do texto de notinha térmica, recibo PDF ou resumo WhatsApp/Flowseller do Kyte.
 */
export const parseKyteReceiptText = (
  rawText: string,
  products: (Product & { variants: ProductVariant[] })[] = []
): ParsedKyteOrder => {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[*_`]/g, '').trim())
    .filter(Boolean);

  // 1. Order Number (#5348, Pedido #5348, Nº 5348)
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
    orderNumber = `KYTE-#${Math.floor(5400 + Math.random() * 500)}`;
  }

  // 2. Phone
  let customerPhone: string | undefined;
  for (const line of lines) {
    const pm = line.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}[-.\s]?\d{4}/);
    if (pm) {
      customerPhone = pm[0].trim();
      break;
    }
  }

  // 3. Seller / Vendedora
  let sellerName: string | undefined;
  for (const line of lines) {
    const sm = line.match(/^(?:vendedor[a]?|atendente|operador[a]?)\s*:\s*(.+)$/i);
    if (sm) {
      sellerName = sm[1].trim();
      break;
    }
  }

  // 4. Total amount
  let totalAmount: number | undefined;
  for (let i = lines.length - 1; i >= 0; i--) {
    const tm = lines[i].match(/\btotal(?:\s+geral|\s+do\s+pedido)?\s*:?\s*(R\$\s*[\d.,]+)/i);
    if (tm) {
      totalAmount = parseBrCurrency(tm[1]);
      break;
    }
  }

  // 5. Extract items — pattern: "1 x Ca0201 pincel ponta fina 00 R$ 21,60" or "• 2x Produto - R$ 40,00"
  const itemRegex = /^[•\-✓✔xX]?\s*(\d{1,4})\s*(?:x|X|un\.?|und\.?|dz\.?|pct\.?|cxm?\.?)?\s*[xX]\s+(.+)$/;
  const altItemRegex = /^[•\-]?\s*(\d{1,4})\s*(UN|DZ|PCT|CX|CXM)\s+[-–—]?\s*(.+)$/i;
  const firstItemIndices: number[] = [];

  interface RawParsedItem {
    lineIndex: number;
    quantity: number;
    body: string;
    rawLine: string;
  }

  const rawItems: RawParsedItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Ignore sub-price lines like "1 UN x R$ 240,00" or "2 x R$ 13,00"
    if (/^\d+\s*(?:un|und|dz|pct|cx|cxm)?\s*[xX]\s*R\$/i.test(line)) {
      // Attach unit price to previous item if missing
      const prev = rawItems[rawItems.length - 1];
      if (prev) {
        prev.rawLine = `${prev.rawLine} | ${line}`;
      }
      continue;
    }

    const m = line.match(itemRegex) || line.match(altItemRegex);
    if (m) {
      const qty = parseInt(m[1], 10);
      const body = (m[3] ? `${m[2]} ${m[3]}` : m[2]).trim();
      if (qty > 0 && body.length >= 2 && !/^R\$/i.test(body)) {
        rawItems.push({ lineIndex: i, quantity: qty, body, rawLine: line });
        firstItemIndices.push(i);
        continue;
      }
    }

    // Check if this is a continuation line of the previous item (e.g. wrapped name or standalone price)
    if (rawItems.length > 0) {
      const last = rawItems[rawItems.length - 1];
      if (
        i === last.lineIndex + 1 &&
        !isHeaderOrNoiseLine(line) &&
        !/\btotal\b/i.test(line) &&
        !/^(cliente|telefone|obs|observa|endere[cç]o|vendedor)/i.test(line)
      ) {
        // Standalone price or wrapped text
        if (/^R\$\s*[\d.,]+$/i.test(line) || line.length < 48) {
          last.body = `${last.body} ${line}`.trim();
          last.rawLine = `${last.rawLine} ${line}`.trim();
          last.lineIndex = i;
        }
      }
    }
  }

  // 6. Customer Name: explicit label first, else non-noise line right above the first item
  let customerName = '';
  for (const line of lines) {
    const cm = line.match(/^(?:cliente|nome|comprador[a]?|para)\s*:\s*(.+)$/i);
    if (cm) {
      customerName = cm[1].trim();
      break;
    }
  }

  if (!customerName) {
    const searchLimit = firstItemIndices.length > 0 ? firstItemIndices[0] : Math.min(lines.length, 10);
    for (let i = searchLimit - 1; i >= 0; i--) {
      const candidate = lines[i];
      if (
        candidate.length >= 3 &&
        candidate.length <= 60 &&
        !isHeaderOrNoiseLine(candidate) &&
        !/#\d+/.test(candidate) &&
        !/^\d{1,2}[\/\-]/.test(candidate) &&
        !/^\d{1,2}:\d{2}/.test(candidate) &&
        !/R\$/.test(candidate) &&
        !/^\d+\s*itens/i.test(candidate) &&
        !/^[\d\s()+-]+$/.test(candidate)
      ) {
        customerName = candidate;
        break;
      }
    }
  }

  if (!customerName) {
    customerName = 'Cliente Kyte';
  }

  // 7. Notes
  let notes: string | undefined;
  for (const line of lines) {
    const nm = line.match(/^(?:obs\.?|observa[cç][aã]o|nota)\s*:\s*(.+)$/i);
    if (nm) {
      notes = nm[1].trim();
      break;
    }
  }

  // 8. Parse each raw item into structured ParsedKyteLine + match against catalog
  const parsedItems: ParsedKyteLine[] = rawItems.map((ri, idx) => {
    let working = ri.body;

    // Extract trailing price (e.g. "R$ 21,60" or "— R$ 43,20")
    let lineTotal: number | undefined;
    const priceMatch = working.match(/(?:[-–—|]\s*)?(R\$\s*[\d.,]+)\s*$/i);
    if (priceMatch) {
      lineTotal = parseBrCurrency(priceMatch[1]);
      working = working.slice(0, priceMatch.index).replace(/[-–—|.\s]+$/, '').trim();
    }

    // Extract unit price from rawLine if "1 UN x R$ 240,00"
    let unitPrice: number | undefined;
    const unitMatch = ri.rawLine.match(/[xX]\s*(R\$\s*[\d.,]+)/i);
    if (unitMatch) {
      unitPrice = parseBrCurrency(unitMatch[1]);
    } else if (lineTotal !== undefined && ri.quantity > 0) {
      unitPrice = Number((lineTotal / ri.quantity).toFixed(2));
    }

    // Extract hashtags (#861 #50)
    const hashtags = working.match(/#[A-Z0-9]+/gi) || [];
    const collectionCode = hashtags[0];
    const colorCode = hashtags[1];

    // Extract factory/SKU code anywhere in line (e.g. Cgj-3605, Cnz-22, cjm-1220, Rltj-02, HCMJ-01)
    let extractedCode: string | undefined;
    const codeMatch =
      working.match(/^([A-Za-z]{2,7}[-]?[0-9]{2,6}(?:-[A-Za-z0-9]{1,5})?)/) ||
      working.match(/\b([A-Za-z]{2,7}-[0-9]{2,6}(?:-[A-Za-z0-9]{1,5})?)\b/) ||
      working.match(/\b([A-Za-z]{2,6}[0-9]{3,6})\b/);
    if (codeMatch) {
      extractedCode = codeMatch[1].toUpperCase();
    }

    const uom = detectUom(working);
    const cleanName = working.replace(/\s+/g, ' ').trim();

    return matchKyteLineToCatalog(
      {
        tempId: `kyte-line-${Date.now()}-${idx}`,
        rawLine: ri.rawLine,
        quantity: ri.quantity,
        uom,
        extractedCode,
        productName: cleanName || 'Item Kyte',
        collectionCode,
        colorCode,
        unitPrice,
        lineTotal,
      },
      products
    );
  });

  // Compute total fallback from items if receipt didn't have explicit Total
  if (totalAmount === undefined && parsedItems.some((it) => it.lineTotal !== undefined)) {
    totalAmount = Number(
      parsedItems.reduce((acc, it) => acc + (it.lineTotal || 0), 0).toFixed(2)
    );
  }

  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');

  return {
    orderNumber,
    customerName,
    customerPhone,
    sellerName,
    dateLabel: `Hoje, ${hh}:${mm}`,
    totalAmount,
    notes,
    rawText,
    items: parsedItems,
  };
};

/**
 * Parse simples e robusto de CSV exportado do Kyte (separado por ; ou ,).
 */
export const parseKyteCsv = (
  csvText: string,
  products: (Product & { variants: ProductVariant[] })[] = []
): ParsedKyteOrder[] => {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const delimiter = lines[0].includes(';') ? ';' : ',';

  const splitCsvLine = (row: string): string[] => {
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        cols.push(current.trim().replace(/^"|"$/g, ''));
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current.trim().replace(/^"|"$/g, ''));
    return cols;
  };

  const headers = splitCsvLine(lines[0]).map((h) => normalizeText(h));
  const findCol = (patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const colOrder = findCol(['pedido', 'numero', 'order', 'codigo venda', 'id']);
  const colCustomer = findCol(['cliente', 'customer', 'comprador', 'nome']);
  const colProduct = findCol(['produto', 'item', 'descricao', 'product']);
  const colCode = findCol(['sku', 'codigo produto', 'cod', 'referencia']);
  const colQty = findCol(['qtd', 'quant', 'qty']);
  const colPrice = findCol(['total', 'valor', 'preco', 'price']);
  const colSeller = findCol(['vendedor', 'atendente', 'seller']);

  const grouped = new Map<string, ParsedKyteOrder>();
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r]);
    if (cols.length < 2) continue;

    const rawOrdNum = colOrder >= 0 && cols[colOrder] ? cols[colOrder] : `${5400 + r}`;
    const orderKey = rawOrdNum.toUpperCase().startsWith('KYTE-')
      ? rawOrdNum.toUpperCase()
      : `KYTE-#${rawOrdNum.replace(/^#/, '')}`;

    const customer = (colCustomer >= 0 && cols[colCustomer]) || 'Cliente Kyte';
    const productName = (colProduct >= 0 && cols[colProduct]) || cols[0] || 'Item Kyte';
    const codeColVal = colCode >= 0 ? cols[colCode] : undefined;
    const qty = Math.max(1, parseInt((colQty >= 0 && cols[colQty]) || '1', 10) || 1);
    const lineTotal = colPrice >= 0 ? parseBrCurrency(cols[colPrice]) : undefined;
    const seller = colSeller >= 0 ? cols[colSeller] : undefined;

    const leadingCode = productName.match(/^([A-Za-z]{2,6}[-]?[0-9]{2,6})/)?.[1];
    const extractedCode = (codeColVal || leadingCode)?.toUpperCase();
    const hashtags = productName.match(/#[A-Z0-9]+/gi) || [];

    const matchedLine = matchKyteLineToCatalog(
      {
        tempId: `kyte-csv-${Date.now()}-${r}`,
        rawLine: lines[r],
        quantity: qty,
        uom: detectUom(productName),
        extractedCode,
        productName,
        collectionCode: hashtags[0],
        colorCode: hashtags[1],
        lineTotal,
        unitPrice: lineTotal ? Number((lineTotal / qty).toFixed(2)) : undefined,
      },
      products
    );

    if (!grouped.has(orderKey)) {
      grouped.set(orderKey, {
        orderNumber: orderKey,
        customerName: customer,
        sellerName: seller,
        dateLabel: `Hoje, ${hh}:${mm}`,
        totalAmount: lineTotal || 0,
        rawText: lines[r],
        items: [matchedLine],
      });
    } else {
      const existing = grouped.get(orderKey)!;
      existing.items.push(matchedLine);
      existing.totalAmount = Number(((existing.totalAmount || 0) + (lineTotal || 0)).toFixed(2));
      existing.rawText += `\n${lines[r]}`;
    }
  }

  return Array.from(grouped.values());
};

/**
 * Extrai texto de um PDF digital (gerado pelo Kyte) direto no navegador,
 * suportando streams FlateDecode via DecompressionStream nativo.
 */
export const extractTextFromKytePdf = async (file: File): Promise<string> => {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const latin1 = new TextDecoder('latin1').decode(bytes);

  const chunks: string[] = [];

  const extractPdfStrings = (content: string) => {
    // Match TJ arrays [(...) -10 (...)] TJ and Tj strings (...) Tj
    const tjMatches = content.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g);
    for (const m of tjMatches) {
      chunks.push(unescapePdfText(m[1]));
    }
    const arrayMatches = content.matchAll(/\[(.*?)\]\s*TJ/gs);
    for (const m of arrayMatches) {
      const inner = [...m[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)]
        .map((x) => unescapePdfText(x[1]))
        .join('');
      if (inner.trim()) chunks.push(inner);
    }
  };

  const unescapePdfText = (s: string): string =>
    s
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\n')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');

  // 1. Check uncompressed content directly
  extractPdfStrings(latin1);

  // 2. Try decompressing FlateDecode streams using native browser DecompressionStream
  if (typeof DecompressionStream !== 'undefined') {
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    while ((match = streamRegex.exec(latin1)) !== null) {
      const start = match.index + match[0].indexOf('stream') + 6;
      const offset = latin1[start] === '\r' && latin1[start + 1] === '\n' ? start + 2 : start + 1;
      const end = match.index + match[0].lastIndexOf('endstream');
      const slice = bytes.slice(offset, end);

      try {
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        writer.write(slice);
        writer.close();
        const decompressed = await new Response(ds.readable).text();
        extractPdfStrings(decompressed);
      } catch {
        // Ignore non-deflate or image streams
      }
    }
  }

  return chunks
    .join('\n')
    .replace(/\n{3,}/g, '\n')
    .trim();
};

/**
 * Converte um ParsedKyteOrder revisado para o tipo oficial `Order` do HelenBox.
 */
export const buildHelenBoxOrderFromKyte = (
  parsed: ParsedKyteOrder,
  source: Order['external_source'] = 'KYTE_RECEIPT'
): Order => {
  const orderId = `ord-kyte-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const items: OrderItem[] = parsed.items.map((line, idx) => ({
    id: `${orderId}-item-${idx + 1}`,
    order_id: orderId,
    variant_id: line.matchedVariantId || `kyte-unmatched-${idx + 1}`,
    variant_sku: line.matchedSku || line.extractedCode || `KYTE-SKU-${idx + 1}`,
    product_name: line.matchedProductName || line.productName,
    aroma_flavor: line.matchedAroma,
    collection_code: line.collectionCode,
    color_code: line.colorCode,
    hex_color: line.matchedHexColor,
    uom_type: line.uom,
    quantity_ordered: line.quantity,
    quantity_scanned: 0,
    location_code: line.matchedLocationCode || 'A conferir no Galpão',
    warehouse_code: line.matchedWarehouseCode || 'DEP1',
    unit_price: line.unitPrice,
    line_total: line.lineTotal,
    matched_in_catalog: line.matchConfidence !== 'UNMATCHED',
    status: 'PENDING',
  }));

  const totalItems = items.reduce((acc, it) => acc + it.quantity_ordered, 0);

  return {
    id: orderId,
    order_number: parsed.orderNumber,
    channel: 'KYTE',
    customer_name: parsed.customerName,
    customer_phone: parsed.customerPhone,
    seller_name: parsed.sellerName,
    total_amount: parsed.totalAmount,
    external_source: source,
    notes:
      parsed.notes ||
      `Importado do Kyte${parsed.sellerName ? ` • Vendedora: ${parsed.sellerName}` : ''}`,
    status: 'PENDING',
    total_items: totalItems,
    scanned_items: 0,
    created_at: parsed.dateLabel,
    items,
  };
};

export const KYTE_SAMPLE_RECEIPT = `HELEN COLOR
#5349
Rua Paula Souza, 62 - São Paulo - SP
29/nov/2026 10:42
Andreza Witzoreki
Vendedora: Gabriela
2 x Cgj-3605 Cola Fria de Cilios HELEN COLOR R$ 48,00
1 x Cnz-22 pinça volume russo ponta fina hcl-014 R$ 21,60
2 x cgj-3502 pinça volume russo hcl-026 R$ 43,20
1 x 010d 8-14mm tufo coleção nova cjm-1220 R$ 45,00
3 x 1# Gel de 60g linha tradicional Clear base Rltj-02 R$ 108,00
Total: R$ 265,80`;
