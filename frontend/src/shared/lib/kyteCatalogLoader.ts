import type { Product, ProductUom, ProductVariant, UomType } from '../types';

const KYTE_IMAGE_CDN_PREFIX = 'https://images-cdn.kyte.site/v0/b/kyte-7c484.appspot.com/o';

interface CompactKyteVariant {
  id: string;
  lbl: string;
  c?: string;
  bc?: string;
  bcBox?: string;
  boxQty?: number;
  img?: string;
  out?: number;
}

interface CompactKyteProduct {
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
  v?: CompactKyteVariant[];
}

interface KyteCatalogPayload {
  source: string;
  extractedAt: string;
  totalProducts: number;
  totalCategories: number;
  products: CompactKyteProduct[];
}

const resolveKyteImage = (raw?: string): string | undefined => {
  if (!raw) return undefined;
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  if (raw.startsWith('/')) return `${KYTE_IMAGE_CDN_PREFIX}${raw}`;
  return undefined;
};

const assignWarehouseZone = (
  category: string,
  index: number
): { warehouse_code: string; floor: string; aisle: string; shelf: string; level: string; summary: string } => {
  const low = category.toLowerCase();
  const shelfNum = String((index % 12) + 1).padStart(2, '0');
  const level = `N${(index % 3) + 1}`;

  if (low.includes('cílio') || low.includes('cilio') || low.includes('nagaraku') || low.includes('decemars') || low.includes('fadvan') || low.includes('lash')) {
    return { warehouse_code: 'DEP1', floor: 'P2', aisle: 'A', shelf: shelfNum, level, summary: 'DEP1 · P2 · Rua A' };
  }
  if (low.includes('esmalte')) {
    return { warehouse_code: 'DEP1', floor: 'P1', aisle: 'B', shelf: shelfNum, level, summary: 'DEP1 · P1 · Rua B' };
  }
  if (low.includes('gel') || low.includes('prep') || low.includes('monomer') || low.includes('acrílico') || low.includes('acrilico') || low.includes('polygel') || low.includes('removedor')) {
    return { warehouse_code: 'DEP1', floor: 'P1', aisle: 'C', shelf: shelfNum, level, summary: 'DEP1 · P1 · Rua C' };
  }
  if (low.includes('broca') || low.includes('aparelho') || low.includes('motor') || low.includes('cabine') || low.includes('sugador') || low.includes('luminária') || low.includes('luminaria') || low.includes('derm')) {
    return { warehouse_code: 'DEP2', floor: 'P1', aisle: 'B', shelf: shelfNum, level, summary: 'DEP2 · P1 · Rua B' };
  }
  if (low.includes('pincel') || low.includes('pincéis') || low.includes('lixa')) {
    return { warehouse_code: 'DEP1', floor: 'P1', aisle: 'D', shelf: shelfNum, level, summary: 'DEP1 · P1 · Rua D' };
  }
  return { warehouse_code: 'DEP1', floor: 'P1', aisle: index % 2 === 0 ? 'A' : 'E', shelf: shelfNum, level, summary: `DEP1 · P1 · Rua ${index % 2 === 0 ? 'A' : 'E'}` };
};

const inferPackInfo = (desc?: string): { uomType: UomType; multiplier: number; label: string } | null => {
  if (!desc) return null;
  const cxMatch = desc.match(/(?:cx|caixa)\s*(?:c\/|com|\/)\s*(\d+)/i);
  if (cxMatch) {
    const qty = parseInt(cxMatch[1], 10);
    if (qty > 1 && qty <= 500) return { uomType: 'CX', multiplier: qty, label: `Caixa (${qty} un)` };
  }
  const pctMatch = desc.match(/(?:pacote|pct)\s*(?:c\/|com|\/)\s*(\d+)/i);
  if (pctMatch) {
    const qty = parseInt(pctMatch[1], 10);
    if (qty > 1 && qty <= 500) return { uomType: 'PCT', multiplier: qty, label: `Pacote (${qty} un)` };
  }
  if (/m[ií]nimo\s+de\s+12|\b12\s*un|d[uú]zia/i.test(desc)) {
    return { uomType: 'DZ', multiplier: 12, label: 'Dúzia (12 un)' };
  }
  return null;
};

const extractVolume = (name: string, category: string): string => {
  const combined = `${name} ${category}`;
  const mlMatch = combined.match(/\b(\d+(?:[.,]\d+)?\s*ml)\b/i);
  if (mlMatch) return mlMatch[1].replace(/\s+/g, '').toLowerCase();
  const gMatch = combined.match(/\b(\d+(?:[.,]\d+)?\s*g)\b/i);
  if (gMatch) return gMatch[1].replace(/\s+/g, '').toLowerCase();
  const mmMatch = combined.match(/\b(\d+(?:-\d+)?\s*mm)\b/i);
  if (mmMatch) return mmMatch[1].replace(/\s+/g, '').toLowerCase();
  return 'Peça';
};

const extractVariantColorTag = (label: string, isNailPolish: boolean): string | undefined => {
  const trimmed = label.trim();
  const hashMatch = trimmed.match(/#([A-Za-z0-9]{1,5})\b/) || trimmed.match(/\b([0-9]{1,4})#/);
  if (hashMatch) return `#${hashMatch[1]}`;
  if (isNailPolish && /^\d{1,3}$/.test(trimmed)) {
    return `#${trimmed}`;
  }
  return undefined;
};

/**
 * Extracts declared color count from product names like "(261cores)", "(80 cores)", "(72cores)".
 * Used to auto-expand nail polish collections that were listed without individual variants in Kyte.
 */
const extractDeclaredColorCount = (name: string): number | null => {
  const match = name.match(/(?:\(|\b)(\d{2,3})\s*cores\b/i);
  if (!match) return null;
  const n = parseInt(match[1], 10);
  if (Number.isFinite(n) && n >= 10 && n <= 400) return n;
  return null;
};

const buildNumberedColorVariants = (
  prodId: string,
  uniqueProductSku: string,
  collectionCode: string,
  colorCount: number,
  options: {
    volume: string;
    factoryBarcode?: string;
    boxBarcode?: string;
    packagingInfo?: string;
    unitsPerBox: number;
    stockPerColor: number;
    zone: { warehouse_code: string; floor: string; aisle: string; shelf: string; level: string };
    imageUrl?: string;
    usedVariantSkus: Set<string>;
    usedBarcodes: Set<string>;
  }
): ProductVariant[] => {
  const padLen = colorCount >= 100 ? 3 : 2;
  const list: ProductVariant[] = [];
  for (let i = 1; i <= colorCount; i++) {
    const padded = String(i).padStart(padLen, '0');
    const vSku = makeUniqueKey(`${uniqueProductSku}-${padded}`, options.usedVariantSkus);
    const vId = `${prodId}-cor-${padded}`;
    const unBarcode = makeUniqueKey(`UN-${vSku}`, options.usedBarcodes);
    const stock = options.stockPerColor;
    list.push({
      id: vId,
      product_id: prodId,
      variant_sku: vSku,
      aroma_flavor: `Cor ${padded}`,
      collection_code: !collectionCode.startsWith('KYTE-') ? collectionCode : undefined,
      color_code: `#${padded}`,
      color_name: `Cor ${padded}`,
      volume: options.volume,
      factory_barcode: options.factoryBarcode,
      box_barcode: options.boxBarcode,
      packaging_info: options.packagingInfo,
      unit_label: 'Peça',
      stock_units: stock,
      boxes_count: stock === 0 ? 0 : Math.max(1, Math.floor(stock / options.unitsPerBox)),
      units_per_box: options.unitsPerBox,
      is_mixed_box: false,
      floor: options.zone.floor,
      aisle: options.zone.aisle,
      shelf: options.zone.shelf,
      level: options.zone.level,
      warehouse_code: options.zone.warehouse_code,
      image_url: options.imageUrl,
      uoms: [
        {
          id: `uom-${vId}-un`,
          variant_id: vId,
          uom_type: 'UN',
          description: 'Unidade Padrão',
          multiplier: 1,
          barcode: unBarcode,
          is_default_sale: true,
        },
      ],
    });
  }
  return list;
};

const makeUniqueKey = (base: string, used: Set<string>): string => {
  const clean = base.replace(/[^A-Z0-9#-]/gi, '').replace(/-+/g, '-').replace(/^-|-$/g, '').toUpperCase() || 'SKU';
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  let seq = 2;
  while (used.has(`${clean}-${String(seq).padStart(2, '0')}`)) {
    seq += 1;
  }
  const unique = `${clean}-${String(seq).padStart(2, '0')}`;
  used.add(unique);
  return unique;
};

const extractModelSuffix = (item: CompactKyteProduct): string => {
  if (item.tag) {
    return item.tag.replace('#', '').toUpperCase();
  }
  // Check for distinguishing packaging in description (e.g. "pacote c/12" vs "cada")
  const desc = (item.d || '').toLowerCase();
  if (/pacote\s*c\/(\d+)|cx\/(\d+)|caixa\s*c\/(\d+)/i.test(desc)) {
    const m = desc.match(/(?:pacote\s*c\/|cx\/|caixa\s*c\/)(\d+)/i);
    if (m) return `CX${m[1]}`;
  }
  return '';
};

const hydrateKyteProduct = (
  item: CompactKyteProduct,
  idx: number,
  usedProductSkus: Set<string>,
  usedVariantSkus: Set<string>,
  usedBarcodes: Set<string>
): Product & { variants: ProductVariant[] } => {
  const prodId = `kyte-${item.id}`;
  const parentImg = resolveKyteImage(item.img);
  const zone = assignWarehouseZone(item.cat, idx);
  const pack = inferPackInfo(item.d);
  const isNailPolish = /esmalte/i.test(`${item.cat} ${item.n}`);
  const extractedVol = extractVolume(item.n, item.cat);
  const hasExpiry = /gel|esmalte|cola|prep|removedor|monomer|óleo|oleo|espuma|henna|lash/i.test(
    `${item.cat} ${item.n}`
  );

  // Unique product-level SKU (preserves factory family code in supplier_code, adds #model/pack suffix if needed)
  const suffix = extractModelSuffix(item);
  const rawProductSku = suffix && !item.c.toUpperCase().endsWith(`-${suffix}`) ? `${item.c}-${suffix}` : item.c;
  const uniqueProductSku = makeUniqueKey(rawProductSku, usedProductSkus);

  // Deterministic realistic mock stock per variant (0 if Kyte marked ESGOTADO)
  const basePerVar = ((idx * 17) % 8 + 2) * 12; // 24 to 108 un

  const buildUniqueUoms = (vId: string, vSku: string, rawBarcode?: string): ProductUom[] => {
    const preferredUnBarcode = rawBarcode && !usedBarcodes.has(rawBarcode.toUpperCase())
      ? rawBarcode.toUpperCase()
      : `UN-${vSku}`;
    const unBarcode = makeUniqueKey(preferredUnBarcode, usedBarcodes);

    const uoms: ProductUom[] = [
      {
        id: `uom-${vId}-un`,
        variant_id: vId,
        uom_type: 'UN',
        description: 'Unidade Padrão',
        multiplier: 1,
        barcode: unBarcode,
        is_default_sale: true,
      },
    ];
    if (pack) {
      const packBarcode = makeUniqueKey(`${pack.uomType}-${vSku}`, usedBarcodes);
      uoms.push({
        id: `uom-${vId}-${pack.uomType.toLowerCase()}`,
        variant_id: vId,
        uom_type: pack.uomType,
        description: pack.label,
        multiplier: pack.multiplier,
        barcode: packBarcode,
        is_default_sale: false,
      });
    }
    return uoms;
  };

  const declaredColors = isNailPolish ? extractDeclaredColorCount(item.n) : null;

  const variants: ProductVariant[] =
    item.v && item.v.length > 0
      ? item.v.map((v, vIdx) => {
          const colorTag = extractVariantColorTag(v.lbl, isNailPolish) || item.tag;
          const cleanSuffix = colorTag ? colorTag.replace('#', '') : `V${vIdx + 1}`;
          const candidateVarSku = v.c || `${uniqueProductSku}-${cleanSuffix}`;
          const vSku = makeUniqueKey(candidateVarSku, usedVariantSkus);
          const vId = `kyte-var-${v.id}`;
          const vImg = resolveKyteImage(v.img) || parentImg;
          const vStock = v.out || item.out ? 0 : basePerVar;
          const vVol = extractVolume(v.lbl, '') !== 'Peça' ? extractVolume(v.lbl, '') : extractedVol;

          return {
            id: vId,
            product_id: prodId,
            variant_sku: vSku,
            aroma_flavor: v.lbl,
            color_name: v.lbl.trim(),
            collection_code: isNailPolish && !item.c.startsWith('KYTE-') ? item.c : undefined,
            color_code: colorTag,
            volume: vVol,
            factory_barcode: v.bc || item.bc || undefined,
            box_barcode: v.bcBox || item.bcBox || undefined,
            packaging_info: item.d || undefined,
            unit_label: 'Peça',
            stock_units: vStock,
            boxes_count: vStock === 0 ? 0 : Math.max(1, Math.floor(vStock / (v.boxQty || item.boxQty || pack?.multiplier || 12))),
            units_per_box: v.boxQty || item.boxQty || pack?.multiplier || 12,
            is_mixed_box: false,
            floor: zone.floor,
            aisle: zone.aisle,
            shelf: zone.shelf,
            level: zone.level,
            warehouse_code: zone.warehouse_code,
            image_url: vImg,
            uoms: buildUniqueUoms(vId, vSku, v.bc),
          };
        })
      : declaredColors
      ? buildNumberedColorVariants(prodId, uniqueProductSku, item.c, declaredColors, {
          volume: extractedVol,
          factoryBarcode: item.bc || undefined,
          boxBarcode: item.bcBox || undefined,
          packagingInfo: item.d || undefined,
          unitsPerBox: item.boxQty || pack?.multiplier || 12,
          stockPerColor: item.out ? 0 : 24,
          zone,
          imageUrl: parentImg,
          usedVariantSkus,
          usedBarcodes,
        })
      : [
          (() => {
            const vId = `kyte-var-${item.id}`;
            const vSku = makeUniqueKey(uniqueProductSku, usedVariantSkus);
            const vStock = item.out ? 0 : basePerVar;

            return {
              id: vId,
              product_id: prodId,
              variant_sku: vSku,
              aroma_flavor: undefined,
              collection_code: isNailPolish && !item.c.startsWith('KYTE-') ? item.c : undefined,
              color_code: item.tag,
              volume: extractedVol,
              factory_barcode: item.bc || undefined,
              box_barcode: item.bcBox || undefined,
              packaging_info: item.d || undefined,
              unit_label: 'Peça',
              stock_units: vStock,
              boxes_count: vStock === 0 ? 0 : Math.max(1, Math.floor(vStock / (item.boxQty || pack?.multiplier || 12))),
              units_per_box: item.boxQty || pack?.multiplier || 12,
              is_mixed_box: false,
              floor: zone.floor,
              aisle: zone.aisle,
              shelf: zone.shelf,
              level: zone.level,
              warehouse_code: zone.warehouse_code,
              image_url: parentImg,
              uoms: buildUniqueUoms(vId, vSku, item.bc),
            };
          })(),
        ];

  const totalUnits = variants.reduce((acc, v) => acc + (v.stock_units || 0), 0);

  return {
    id: prodId,
    sku_helenbox: uniqueProductSku,
    supplier_code: item.c,
    name_pt: item.n,
    brand: 'Helen Color',
    category: item.cat,
    has_expiry: hasExpiry,
    image_url: parentImg,
    total_stock_units: totalUnits,
    variants_count: variants.length,
    location_summary: zone.summary,
    variants,
  };
};

const deriveGroupParentName = (items: CompactKyteProduct[]): string => {
  if (items.length === 1) return items[0].n;

  // Find shared meaningful words across at least 60% of the items in the family
  const wordCounts = new Map<string, { display: string; count: number; firstPos: number }>();
  items.forEach((it) => {
    const seen = new Set<string>();
    const words = it.n
      .replace(/[()\/]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !/^#?\d+#?$/.test(w));
    words.forEach((w, idx) => {
      const key = w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (seen.has(key)) return;
      seen.add(key);
      const prev = wordCounts.get(key);
      if (prev) {
        prev.count += 1;
        prev.firstPos = Math.min(prev.firstPos, idx);
      } else {
        wordCounts.set(key, { display: w, count: 1, firstPos: idx });
      }
    });
  });

  const threshold = Math.ceil(items.length * 0.6);
  const shared = Array.from(wordCounts.values())
    .filter((entry) => entry.count >= threshold)
    .sort((a, b) => a.firstPos - b.firstPos)
    .map((entry) => entry.display);

  const sharedTitle = shared.join(' ').trim();
  if (sharedTitle.length >= 8) {
    return sharedTitle.charAt(0).toUpperCase() + sharedTitle.slice(1);
  }

  return `${items[0].cat} (${items[0].c})`;
};

const hydrateKyteFamilyGroup = (
  groupItems: CompactKyteProduct[],
  groupIdx: number,
  usedProductSkus: Set<string>,
  usedVariantSkus: Set<string>,
  usedBarcodes: Set<string>
): Product & { variants: ProductVariant[] } => {
  if (groupItems.length === 1) {
    return hydrateKyteProduct(groupItems[0], groupIdx, usedProductSkus, usedVariantSkus, usedBarcodes);
  }

  const first = groupItems[0];
  const prodId = `kyte-grp-${first.c.toLowerCase()}-${groupIdx}`;
  const parentImg = resolveKyteImage(first.img);
  const zone = assignWarehouseZone(first.cat, groupIdx);
  const isNailPolish = /esmalte/i.test(`${first.cat} ${first.n}`);
  const hasExpiry = /gel|esmalte|cola|prep|removedor|monomer|óleo|oleo|espuma|henna|lash/i.test(
    `${first.cat} ${first.n}`
  );
  const uniqueProductSku = makeUniqueKey(first.c, usedProductSkus);

  // If this family group is a nail-polish collection declaring e.g. "(261cores)" with no explicit variants,
  // expand the full numbered color chart (001..261) instead of creating duplicate placeholder rows.
  const hasExplicitChildVariants = groupItems.some((it) => it.v && it.v.length > 0);
  const groupDeclaredColors =
    isNailPolish && !hasExplicitChildVariants
      ? groupItems.reduce<number | null>((best, it) => {
          const c = extractDeclaredColorCount(it.n);
          return c && (!best || c > best) ? c : best;
        }, null)
      : null;

  if (groupDeclaredColors) {
    const sharedBc = groupItems.find((it) => it.bc)?.bc;
    const sharedBcBox = groupItems.find((it) => it.bcBox)?.bcBox;
    const sharedBoxQty = groupItems.find((it) => it.boxQty)?.boxQty || 12;
    const extractedVol = extractVolume(first.n, first.cat);
    const expandedVariants = buildNumberedColorVariants(prodId, uniqueProductSku, first.c, groupDeclaredColors, {
      volume: extractedVol,
      factoryBarcode: sharedBc || undefined,
      boxBarcode: sharedBcBox || undefined,
      packagingInfo: first.d || undefined,
      unitsPerBox: sharedBoxQty,
      stockPerColor: groupItems.every((it) => it.out) ? 0 : 24,
      zone,
      imageUrl: parentImg,
      usedVariantSkus,
      usedBarcodes,
    });
    const totalUnits = expandedVariants.reduce((acc, v) => acc + (v.stock_units || 0), 0);
    return {
      id: prodId,
      sku_helenbox: uniqueProductSku,
      supplier_code: first.c,
      name_pt: deriveGroupParentName(groupItems),
      brand: 'Helen Color',
      category: first.cat,
      has_expiry: hasExpiry,
      image_url: parentImg,
      total_stock_units: totalUnits,
      variants_count: expandedVariants.length,
      location_summary: zone.summary,
      variants: expandedVariants,
    };
  }

  const variants: ProductVariant[] = [];
  const seenExplicitLabels = new Set<string>();

  groupItems.forEach((item, childIdx) => {
    // If another sibling in the same family already lists explicit Kyte variants (e.g. Unidade with 41 colors
    // vs Caixa c/ 12 with v: 0), skip the redundant v: 0 placeholder row so only real Kyte variations appear.
    if (hasExplicitChildVariants && (!item.v || item.v.length === 0)) {
      return;
    }

    const childImg = resolveKyteImage(item.img) || parentImg;
    const pack = inferPackInfo(item.d);
    const extractedVol = extractVolume(item.n, item.cat);
    const basePerVar = (((groupIdx + childIdx) * 17) % 8 + 2) * 12;

    const buildUoms = (vId: string, vSku: string, rawBarcode?: string): ProductUom[] => {
      const preferredUn =
        rawBarcode && !usedBarcodes.has(rawBarcode.toUpperCase()) ? rawBarcode.toUpperCase() : `UN-${vSku}`;
      const unBarcode = makeUniqueKey(preferredUn, usedBarcodes);
      const uoms: ProductUom[] = [
        {
          id: `uom-${vId}-un`,
          variant_id: vId,
          uom_type: 'UN',
          description: 'Unidade Padrão',
          multiplier: 1,
          barcode: unBarcode,
          is_default_sale: true,
        },
      ];
      if (pack) {
        uoms.push({
          id: `uom-${vId}-${pack.uomType.toLowerCase()}`,
          variant_id: vId,
          uom_type: pack.uomType,
          description: pack.label,
          multiplier: pack.multiplier,
          barcode: makeUniqueKey(`${pack.uomType}-${vSku}`, usedBarcodes),
          is_default_sale: false,
        });
      }
      return uoms;
    };

    if (item.v && item.v.length > 0) {
      item.v.forEach((v, vIdx) => {
        const cleanLbl = v.lbl.trim();
        const dedupKey = cleanLbl.toLowerCase();
        if (seenExplicitLabels.has(dedupKey)) return;
        seenExplicitLabels.add(dedupKey);

        const colorTag = extractVariantColorTag(cleanLbl, isNailPolish) || item.tag;
        const cleanSuffix = colorTag ? colorTag.replace('#', '') : cleanLbl.replace(/[^A-Za-z0-9-]/g, '') || `V${childIdx + 1}-${vIdx + 1}`;
        const candidateSku = v.c || `${uniqueProductSku}-${cleanSuffix}`;
        const vSku = makeUniqueKey(candidateSku, usedVariantSkus);
        const vId = `kyte-var-${v.id}`;
        const vStock = v.out || item.out ? 0 : basePerVar;
        const vVol = extractVolume(cleanLbl, '') !== 'Peça' ? extractVolume(cleanLbl, '') : extractedVol;

        variants.push({
          id: vId,
          product_id: prodId,
          variant_sku: vSku,
          aroma_flavor: cleanLbl,
          color_name: cleanLbl,
          collection_code: !first.c.startsWith('KYTE-') ? first.c : undefined,
          color_code: colorTag,
          volume: vVol,
          factory_barcode: v.bc || item.bc || undefined,
          box_barcode: v.bcBox || item.bcBox || undefined,
          packaging_info: item.d || undefined,
          unit_label: 'Peça',
          stock_units: vStock,
          boxes_count: vStock === 0 ? 0 : Math.max(1, Math.floor(vStock / (v.boxQty || item.boxQty || pack?.multiplier || 12))),
          units_per_box: v.boxQty || item.boxQty || pack?.multiplier || 12,
          is_mixed_box: false,
          floor: zone.floor,
          aisle: zone.aisle,
          shelf: zone.shelf,
          level: zone.level,
          warehouse_code: zone.warehouse_code,
          image_url: resolveKyteImage(v.img) || childImg,
          uoms: buildUoms(vId, vSku, v.bc),
        });
      });
    } else {
      const suffix = extractModelSuffix(item);
      const candidateSku = suffix ? `${uniqueProductSku}-${suffix}` : `${uniqueProductSku}-${String(childIdx + 1).padStart(2, '0')}`;
      const vSku = makeUniqueKey(candidateSku, usedVariantSkus);
      const vId = `kyte-var-${item.id}`;
      const vStock = item.out ? 0 : basePerVar;

      variants.push({
        id: vId,
        product_id: prodId,
        variant_sku: vSku,
        aroma_flavor: item.n,
        collection_code: !first.c.startsWith('KYTE-') ? first.c : undefined,
        color_code: item.tag,
        volume: extractedVol,
        factory_barcode: item.bc || undefined,
        box_barcode: item.bcBox || undefined,
        packaging_info: item.d || undefined,
        unit_label: 'Peça',
        stock_units: vStock,
        boxes_count: vStock === 0 ? 0 : Math.max(1, Math.floor(vStock / (item.boxQty || pack?.multiplier || 12))),
        units_per_box: item.boxQty || pack?.multiplier || 12,
        is_mixed_box: false,
        floor: zone.floor,
        aisle: zone.aisle,
        shelf: zone.shelf,
        level: zone.level,
        warehouse_code: zone.warehouse_code,
        image_url: childImg,
        uoms: buildUoms(vId, vSku, item.bc),
      });
    }
  });

  const totalUnits = variants.reduce((acc, v) => acc + (v.stock_units || 0), 0);

  return {
    id: prodId,
    sku_helenbox: uniqueProductSku,
    supplier_code: first.c,
    name_pt: deriveGroupParentName(groupItems),
    brand: 'Helen Color',
    category: first.cat,
    has_expiry: hasExpiry,
    image_url: parentImg,
    total_stock_units: totalUnits,
    variants_count: variants.length,
    location_summary: zone.summary,
    variants,
  };
};

let cachedKyteProducts: (Product & { variants: ProductVariant[] })[] | null = null;
let inflightPromise: Promise<(Product & { variants: ProductVariant[] })[]> | null = null;

/**
 * Carrega todos os 3.040 produtos oficiais do catálogo Kyte Helen Color
 * agrupando automaticamente itens da mesma família (mesmo código + mesma categoria)
 * em um único produto-pai com todas as cores/modelos como variações.
 */
export const loadKyteCatalogProducts = async (): Promise<(Product & { variants: ProductVariant[] })[]> => {
  if (cachedKyteProducts) return cachedKyteProducts;
  if (inflightPromise) return inflightPromise;

  inflightPromise = fetch('/data/kyte-catalog.json')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<KyteCatalogPayload>;
    })
    .then((payload) => {
      const rawProducts = payload.products || [];

      // Group items with same real factory code + same category into one product family
      const groups: CompactKyteProduct[][] = [];
      const groupIndexByKey = new Map<string, number>();

      for (const item of rawProducts) {
        const isRealCode = Boolean(item.c && !item.c.startsWith('KYTE-'));
        if (isRealCode) {
          const key = `${item.c.toUpperCase()}||${item.cat.toLowerCase()}`;
          const existingIdx = groupIndexByKey.get(key);
          if (existingIdx !== undefined) {
            groups[existingIdx].push(item);
          } else {
            groupIndexByKey.set(key, groups.length);
            groups.push([item]);
          }
        } else {
          groups.push([item]);
        }
      }

      const usedProductSkus = new Set<string>();
      const usedVariantSkus = new Set<string>();
      const usedBarcodes = new Set<string>();

      const hydrated = groups.map((groupItems, idx) =>
        hydrateKyteFamilyGroup(groupItems, idx, usedProductSkus, usedVariantSkus, usedBarcodes)
      );

      cachedKyteProducts = hydrated;
      return hydrated;
    })
    .catch((err) => {
      console.warn('Não foi possível carregar o catálogo Kyte:', err);
      inflightPromise = null;
      return [];
    });

  return inflightPromise;
};

/**
 * Mescla produtos base (Invoices / iniciais) + todos os 3.040 produtos do catálogo Kyte,
 * garantindo unicidade absoluta de sku_helenbox, variant_sku e barcode em todo o sistema.
 */
export const mergeCatalogWithKyte = (
  baseProducts: (Product & { variants: ProductVariant[] })[],
  kyteProducts: (Product & { variants: ProductVariant[] })[],
  deletedIds: Set<string>,
  updatedById: Record<string, Product & { variants: ProductVariant[] }>
): (Product & { variants: ProductVariant[] })[] => {
  const existingIds = new Set<string>();
  const usedProductSkus = new Set<string>();
  const usedVariantSkus = new Set<string>();
  const usedBarcodes = new Set<string>();
  const result: (Product & { variants: ProductVariant[] })[] = [];

  for (const p of baseProducts) {
    if (deletedIds.has(p.id) || existingIds.has(p.id)) continue;
    const effective = updatedById[p.id] || p;
    result.push(effective);
    existingIds.add(effective.id);
    if (effective.sku_helenbox) usedProductSkus.add(effective.sku_helenbox.toUpperCase());
    for (const v of effective.variants) {
      if (v.variant_sku) usedVariantSkus.add(v.variant_sku.toUpperCase());
      for (const u of v.uoms || []) {
        if (u.barcode) usedBarcodes.add(u.barcode.toUpperCase());
      }
    }
  }

  for (const kp of kyteProducts) {
    if (deletedIds.has(kp.id) || existingIds.has(kp.id)) continue;
    const rawEffective = updatedById[kp.id] || kp;
    const uniqueProdSku = makeUniqueKey(rawEffective.sku_helenbox, usedProductSkus);
    const uniqueVariants = rawEffective.variants.map((v) => {
      const uniqueVarSku = makeUniqueKey(v.variant_sku, usedVariantSkus);
      const uniqueUoms = (v.uoms || []).map((u) => ({
        ...u,
        barcode: makeUniqueKey(u.barcode, usedBarcodes),
      }));
      return {
        ...v,
        variant_sku: uniqueVarSku,
        uoms: uniqueUoms,
      };
    });

    result.push({
      ...rawEffective,
      sku_helenbox: uniqueProdSku,
      variants: uniqueVariants,
    });
    existingIds.add(rawEffective.id);
  }

  return result;
};
