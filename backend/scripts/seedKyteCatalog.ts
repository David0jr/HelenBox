import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSupabaseAdminClient } from '../src/adapters/outbound/supabase/supabaseClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RawKyteVariant {
  id: string;
  lbl: string;
  c?: string;
  bc?: string;
  bcBox?: string;
  boxQty?: number;
  img?: string;
  out?: number;
}

interface RawKyteProduct {
  id: string;
  c: string;
  n: string;
  cat: string;
  d?: string;
  bc?: string;
  bcBox?: string;
  boxQty?: number;
  img?: string;
  tag?: string;
  out?: number;
  v?: RawKyteVariant[];
}

const KYTE_CDN = 'https://images-cdn.kyte.site/v0/b/kyte-7c484.appspot.com/o';
const resolveImg = (raw?: string): string | null => {
  if (!raw) return null;
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return raw.startsWith('/') ? `${KYTE_CDN}${raw}` : null;
};

const extractDeclaredColorCount = (name: string): number | null => {
  const m = name.match(/(?:\(|\b)(\d{2,3})\s*cores\b/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 10 && n <= 400 ? n : null;
};

const assignZone = (category: string, idx: number) => {
  const low = category.toLowerCase();
  if (/cílio|cilio|nagaraku|decemars|fadvan|lash/.test(low)) return { w: 'DEP1', f: 'P2', a: 'A' };
  if (/esmalte/.test(low)) return { w: 'DEP1', f: 'P1', a: 'B' };
  if (/gel|prep|monomer|acrílico|acrilico|polygel|removedor/.test(low)) return { w: 'DEP1', f: 'P1', a: 'C' };
  if (/broca|aparelho|motor|cabine|sugador|luminária|luminaria|derm/.test(low)) return { w: 'DEP2', f: 'P1', a: 'B' };
  if (/pincel|pincéis|lixa/.test(low)) return { w: 'DEP1', f: 'P1', a: 'D' };
  return { w: 'DEP1', f: 'P1', a: idx % 2 === 0 ? 'A' : 'E' };
};

const makeUnique = (base: string, used: Set<string>): string => {
  const clean =
    base.replace(/[^A-Z0-9#-]/gi, '').replace(/-+/g, '-').replace(/^-|-$/g, '').toUpperCase() || 'SKU';
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  let seq = 2;
  while (used.has(`${clean}-${String(seq).padStart(2, '0')}`)) seq += 1;
  const out = `${clean}-${String(seq).padStart(2, '0')}`;
  used.add(out);
  return out;
};

async function runSeed() {
  const startedAt = Date.now();
  const catalogPath = path.resolve(__dirname, '../../frontend/public/data/kyte-catalog.json');
  if (!fs.existsSync(catalogPath)) {
    throw new Error(`Arquivo kyte-catalog.json não encontrado em ${catalogPath}`);
  }

  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as { products: RawKyteProduct[] };
  const supabase = createSupabaseAdminClient();

  console.log(`Carregando ${raw.products.length} registros reais do Kyte para agrupamento...`);

  // Agrupa mesma família (mesmo código + mesma categoria), igual ao kyteCatalogLoader.ts
  const grouped = new Map<string, RawKyteProduct[]>();
  raw.products.forEach((item, idx) => {
    const code = (item.c || '').trim().toUpperCase();
    const key = code && !code.startsWith('KYTE-') ? `${code}::${item.cat.toLowerCase()}` : `single-${idx}`;
    const arr = grouped.get(key) || [];
    arr.push(item);
    grouped.set(key, arr);
  });

  const usedProductSkus = new Set<string>();
  const usedVariantSkus = new Set<string>();
  const families = Array.from(grouped.values());

  console.log(`Agrupado em ${families.length} produtos-pai. Preparando envio em massa...`);

  const familyMeta: Array<{
    skuHelenbox: string;
    groupItems: RawKyteProduct[];
    zone: { w: string; f: string; a: string };
    isNailPolish: boolean;
  }> = [];

  const productRows = families.map((groupItems, globalIdx) => {
    const first = groupItems[0];
    const zone = assignZone(first.cat, globalIdx);
    const skuHelenbox = makeUnique(first.c || `KYTE-${globalIdx + 1}`, usedProductSkus);
    const isNailPolish = /esmalte/i.test(`${first.cat} ${first.n}`);

    familyMeta.push({ skuHelenbox, groupItems, zone, isNailPolish });

    return {
      external_kyte_id: first.id,
      sku_helenbox: skuHelenbox,
      supplier_code: first.c || skuHelenbox,
      name_pt: first.n,
      brand: 'Helen Color',
      category: first.cat,
      has_expiry: /gel|esmalte|cola|prep|removedor|monomer|óleo|oleo|lash/i.test(`${first.cat} ${first.n}`),
      image_url: resolveImg(first.img),
    };
  });

  // 1. Bulk upsert dos produtos-pai (lotes de 200)
  const skuToProductId = new Map<string, string>();
  const PROD_CHUNK = 200;
  for (let i = 0; i < productRows.length; i += PROD_CHUNK) {
    const chunk = productRows.slice(i, i + PROD_CHUNK);
    const { data, error } = await supabase
      .from('products')
      .upsert(chunk, { onConflict: 'sku_helenbox' })
      .select('id, sku_helenbox');

    if (error) {
      throw new Error(`Erro no lote de produtos (${i}): ${error.message}`);
    }
    for (const row of data || []) {
      skuToProductId.set(String(row.sku_helenbox), String(row.id));
    }
  }
  console.log(`✓ Produtos gravados: ${skuToProductId.size}`);

  // 2. Monta todas as variações e EANs N:M
  const allVariants: Record<string, unknown>[] = [];
  const allBarcodes: Record<string, unknown>[] = [];

  for (const meta of familyMeta) {
    const productId = skuToProductId.get(meta.skuHelenbox);
    if (!productId) continue;

    const { groupItems, zone, isNailPolish, skuHelenbox } = meta;
    const first = groupItems[0];
    const hasExplicit = groupItems.some((it) => it.v && it.v.length > 0);
    const declaredColors =
      isNailPolish && !hasExplicit
        ? groupItems.reduce<number | null>((best, it) => {
            const c = extractDeclaredColorCount(it.n);
            return c && (!best || c > best) ? c : best;
          }, null)
        : null;

    const seenLabels = new Set<string>();

    if (declaredColors) {
      const padLen = declaredColors >= 100 ? 3 : 2;
      for (let c = 1; c <= declaredColors; c++) {
        const padded = String(c).padStart(padLen, '0');
        const vSku = makeUnique(`${skuHelenbox}-${padded}`, usedVariantSkus);
        allVariants.push({
          product_id: productId,
          variant_sku: vSku,
          aroma_flavor: `Cor ${padded}`,
          color_name: `Cor ${padded}`,
          collection_code: !first.c.startsWith('KYTE-') ? first.c : null,
          color_code: `#${padded}`,
          volume: '12ml',
          unit_label: 'Peça',
          stock_units: first.out ? 0 : 24,
          boxes_count: first.out ? 0 : 2,
          units_per_box: first.boxQty || 12,
          warehouse_code: zone.w,
          floor_code: zone.f,
          aisle_code: zone.a,
          image_url: resolveImg(first.img),
        });
      }
    } else {
      for (const it of groupItems) {
        if (hasExplicit && (!it.v || it.v.length === 0)) continue;
        if (it.v && it.v.length > 0) {
          for (const v of it.v) {
            const lbl = v.lbl.trim();
            if (seenLabels.has(lbl.toLowerCase())) continue;
            seenLabels.add(lbl.toLowerCase());
            const vSku = makeUnique(
              v.c || `${skuHelenbox}-${lbl.replace(/[^A-Za-z0-9-]/g, '') || 'V'}`,
              usedVariantSkus
            );
            allVariants.push({
              product_id: productId,
              variant_sku: vSku,
              aroma_flavor: lbl,
              color_name: lbl,
              collection_code: !first.c.startsWith('KYTE-') ? first.c : null,
              color_code: /^\d{1,3}$/.test(lbl) ? `#${lbl}` : null,
              volume: 'Peça',
              unit_label: 'Peça',
              packaging_info: it.d || null,
              stock_units: v.out || it.out ? 0 : 24,
              boxes_count: v.out || it.out ? 0 : 2,
              units_per_box: v.boxQty || it.boxQty || 12,
              warehouse_code: zone.w,
              floor_code: zone.f,
              aisle_code: zone.a,
              image_url: resolveImg(v.img) || resolveImg(it.img),
            });
          }
        } else {
          const vSku = makeUnique(skuHelenbox, usedVariantSkus);
          allVariants.push({
            product_id: productId,
            variant_sku: vSku,
            aroma_flavor: groupItems.length > 1 ? it.n : null,
            collection_code: !first.c.startsWith('KYTE-') ? first.c : null,
            color_code: it.tag || null,
            volume: 'Peça',
            unit_label: 'Peça',
            packaging_info: it.d || null,
            stock_units: it.out ? 0 : 36,
            boxes_count: it.out ? 0 : 3,
            units_per_box: it.boxQty || 12,
            warehouse_code: zone.w,
            floor_code: zone.f,
            aisle_code: zone.a,
            image_url: resolveImg(it.img),
          });
        }
      }
    }

    // EANs N:M da coleção (unidade e caixinha)
    const seenBc = new Set<string>();
    for (const it of groupItems) {
      if (it.bc && !seenBc.has(`UNIT:${it.bc.trim()}`)) {
        seenBc.add(`UNIT:${it.bc.trim()}`);
        allBarcodes.push({
          barcode: it.bc.trim(),
          product_id: productId,
          variant_id: null,
          kind: 'UNIT',
          multiplier: 1,
        });
      }
      if (it.bcBox && !seenBc.has(`BOX:${it.bcBox.trim()}`)) {
        seenBc.add(`BOX:${it.bcBox.trim()}`);
        allBarcodes.push({
          barcode: it.bcBox.trim(),
          product_id: productId,
          variant_id: null,
          kind: 'BOX',
          multiplier: it.boxQty || 12,
        });
      }
    }
  }

  // 3. Bulk upsert das variações (lotes de 500)
  const VAR_CHUNK = 500;
  let insertedVariants = 0;
  for (let i = 0; i < allVariants.length; i += VAR_CHUNK) {
    const chunk = allVariants.slice(i, i + VAR_CHUNK);
    const { error } = await supabase
      .from('product_variants')
      .upsert(chunk, { onConflict: 'variant_sku' });
    if (error) {
      throw new Error(`Erro no lote de variações (${i}): ${error.message}`);
    }
    insertedVariants += chunk.length;
  }
  console.log(`✓ Variações gravadas: ${insertedVariants}`);

  // 4. Bulk upsert dos EANs N:M (lotes de 500)
  let insertedBarcodes = 0;
  for (let i = 0; i < allBarcodes.length; i += VAR_CHUNK) {
    const chunk = allBarcodes.slice(i, i + VAR_CHUNK);
    const { error } = await supabase
      .from('product_barcodes')
      .upsert(chunk, { onConflict: 'barcode,product_id,variant_id,kind', ignoreDuplicates: true });
    if (error) {
      console.error(`Aviso lote EAN (${i}):`, error.message);
    } else {
      insertedBarcodes += chunk.length;
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `✓ Seed concluído em ${elapsedSec}s! Produtos: ${skuToProductId.size} | Variações: ${insertedVariants} | EANs N:M: ${insertedBarcodes}`
  );
}

runSeed().catch((err) => {
  console.error('Erro no seed:', err);
  process.exit(1);
});
