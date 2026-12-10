import type { Product, ProductVariant } from '../types';
import type { LabelOcrCandidate } from './labelOcr';

export interface ProductBarcodeMatch {
  product: Product & { variants: ProductVariant[] };
  /** All variants of this product that matched the scanned code */
  matchedVariants: ProductVariant[];
  /** Whether the code matched a box barcode (+N un) or unit barcode (+1 un) */
  unitKind: 'UNIT' | 'BOX';
  /** Quantity increment per scan (1 for unit, units_per_box for box) */
  multiplier: number;
  /** True when the scan matched an exact single variant SKU or unique UoM barcode (not a shared family EAN) */
  isExactVariantMatch: boolean;
  /** Recognizable printed codes on the physical sticker for OCR disambiguation */
  ocrTokens: string[];
}

export function getVariantUnitBarcodes(v?: ProductVariant | null): string[] {
  if (!v) return [];
  const list: string[] = [];
  const push = (code?: string) => {
    const clean = code?.trim();
    if (clean && !list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      list.push(clean);
    }
  };
  push(v.factory_barcode);
  (v.extra_unit_barcodes || []).forEach(push);
  return list;
}

export function getVariantBoxBarcodes(v?: ProductVariant | null): string[] {
  if (!v) return [];
  const list: string[] = [];
  const push = (code?: string) => {
    const clean = code?.trim();
    if (clean && !list.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      list.push(clean);
    }
  };
  push(v.box_barcode);
  (v.extra_box_barcodes || []).forEach(push);
  return list;
}

/**
 * Extracts all recognizable alphanumeric product codes (e.g. CGJ-3644, CGJ-4002PK, HTJM-1002, RZJY-17)
 * from product SKU, supplier_code, and product name so OCR can match any printed alias.
 */
export function extractOcrTokensForProduct(product: Product & { variants: ProductVariant[] }): string[] {
  const set = new Set<string>();
  const add = (val?: string) => {
    if (!val) return;
    const clean = val.trim().toUpperCase();
    if (clean.length >= 4 && !clean.startsWith('KYTE-')) {
      set.add(clean);
    }
  };

  add(product.supplier_code);
  add(product.sku_helenbox);

  // Pull code-like tokens from product name (e.g., "htjm-002 / htjm-1002", "cgj-4002pk", "rzjy-17")
  const codeMatches = product.name_pt.match(/\b[A-Za-z]{2,6}[- ]?\d{2,5}[A-Za-z]{0,3}\b/g) || [];
  codeMatches.forEach((m) => add(m.replace(/\s+/g, '-')));

  return Array.from(set);
}

/**
 * Finds ALL catalog products & variants matching a scanned barcode or typed SKU.
 * Supports shared factory EANs (1 EAN -> N different products AND/OR N colors).
 */
export function findAllCatalogMatchesByBarcode(
  products: (Product & { variants: ProductVariant[] })[],
  rawCode: string
): ProductBarcodeMatch[] {
  const clean = rawCode.trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();

  const results: ProductBarcodeMatch[] = [];

  for (const prod of products) {
    const matchedVariants: ProductVariant[] = [];
    let unitKind: 'UNIT' | 'BOX' = 'UNIT';
    let multiplier = 1;
    let isExactVariantMatch = false;

    const productCodeMatches =
      prod.sku_helenbox.toLowerCase() === lower || prod.supplier_code.toLowerCase() === lower;

    for (const v of prod.variants || []) {
      const exactSku = v.variant_sku.toLowerCase() === lower;
      const matchedUom = v.uoms?.find((u) => u.barcode.toLowerCase() === lower);
      const matchesUnitEan = getVariantUnitBarcodes(v).some((c) => c.toLowerCase() === lower);
      const matchesBoxEan = getVariantBoxBarcodes(v).some((c) => c.toLowerCase() === lower);

      if (exactSku || matchedUom || matchesUnitEan || matchesBoxEan || productCodeMatches) {
        matchedVariants.push(v);

        if (exactSku || (matchedUom && !matchesUnitEan && !matchesBoxEan)) {
          isExactVariantMatch = true;
        }
        if (matchesBoxEan && !matchesUnitEan) {
          unitKind = 'BOX';
          multiplier = Math.max(2, v.units_per_box || 12);
        } else if (matchedUom && matchedUom.multiplier > 1) {
          unitKind = 'BOX';
          multiplier = matchedUom.multiplier;
        }
      }
    }

    if (matchedVariants.length > 0) {
      results.push({
        product: prod,
        matchedVariants,
        unitKind,
        multiplier,
        isExactVariantMatch: isExactVariantMatch && matchedVariants.length === 1,
        ocrTokens: extractOcrTokensForProduct(prod),
      });
    }
  }

  return results;
}

export function buildOcrCandidatesFromMatches(matches: ProductBarcodeMatch[]): LabelOcrCandidate[] {
  return matches.map((m) => ({
    id: m.product.id,
    tokens: m.ocrTokens,
  }));
}

/**
 * Extracts a numeric color index (e.g. 221 from "#221", "Cor 221", or "RZJY-17-221") for sorting and quick search.
 */
export function extractColorNumber(variant: ProductVariant): number | null {
  const candidates = [variant.color_code, variant.color_name, variant.aroma_flavor, variant.variant_sku];
  for (const text of candidates) {
    if (!text) continue;
    const hash = text.match(/#(\d{1,3})\b/) || text.match(/\bcor\s*#?(\d{1,3})\b/i);
    if (hash) return parseInt(hash[1], 10);
  }
  const trailing = variant.variant_sku.match(/-(\d{1,3})$/);
  if (trailing) return parseInt(trailing[1], 10);
  return null;
}

export function formatVariantShortLabel(variant: ProductVariant): string {
  // Preserve explicit letter/kit Kyte labels verbatim (e.g. "A", "B", "K-1", "B-7# renda", "kit A(1#/2#/3#)")
  const rawName = (variant.color_name || variant.aroma_flavor || '').trim();
  if (rawName && /[A-Za-z]/.test(rawName) && !/^cor\s+\d+$/i.test(rawName)) {
    return rawName;
  }
  const num = extractColorNumber(variant);
  if (num !== null) {
    return `#${String(num).padStart(variant.color_code && variant.color_code.length >= 4 ? 3 : 2, '0')}`;
  }
  return rawName || variant.color_code || variant.color_tone || variant.variant_sku;
}
