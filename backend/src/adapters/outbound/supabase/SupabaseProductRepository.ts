import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  PaginatedResult,
  ProductBarcodeEntity,
  ProductEntity,
  ProductVariantEntity,
} from '../../../domain/entities/index.js';
import type {
  CreateProductInput,
  IProductRepository,
  ListProductsFilter,
  UpdateProductInput,
} from '../../../domain/ports/out/repositories.js';
import { DomainError, NotFoundError } from '../../../domain/errors/DomainError.js';

export function hydrateProductEntity(
  rawProd: Record<string, unknown>,
  rawVariants: Record<string, unknown>[],
  rawBarcodes: ProductBarcodeEntity[]
): ProductEntity {
  const variants: ProductVariantEntity[] = rawVariants.map((rv) => {
    const vId = String(rv.id);
    const matchingUnit = rawBarcodes
      .filter((b) => b.kind === 'UNIT' && (!b.variant_id || b.variant_id === vId))
      .map((b) => b.barcode);
    const matchingBox = rawBarcodes
      .filter((b) => b.kind === 'BOX' && (!b.variant_id || b.variant_id === vId))
      .map((b) => b.barcode);

    const uniqueUnit = Array.from(new Set(matchingUnit));
    const uniqueBox = Array.from(new Set(matchingBox));

    return {
      id: vId,
      product_id: String(rv.product_id),
      variant_sku: String(rv.variant_sku),
      aroma_flavor: (rv.aroma_flavor as string) ?? null,
      color_tone: (rv.color_tone as string) ?? null,
      collection_code: (rv.collection_code as string) ?? null,
      color_code: (rv.color_code as string) ?? null,
      color_name: (rv.color_name as string) ?? null,
      hex_color: (rv.hex_color as string) ?? null,
      volume: String(rv.volume || 'Peça'),
      unit_label: String(rv.unit_label || 'Peça'),
      packaging_info: (rv.packaging_info as string) ?? null,
      stock_units: Number(rv.stock_units || 0),
      boxes_count: Number(rv.boxes_count || 0),
      units_per_box: Number(rv.units_per_box || 12),
      is_mixed_box: Boolean(rv.is_mixed_box),
      box_numbers: (rv.box_numbers as string) ?? null,
      warehouse_code: String(rv.warehouse_code || 'DEP1'),
      floor_code: String(rv.floor_code || 'P1'),
      aisle_code: String(rv.aisle_code || 'A'),
      image_url: (rv.image_url as string) ?? null,
      expiration_date: (rv.expiration_date as string) ?? null,
      factory_barcode: uniqueUnit[0],
      extra_unit_barcodes: uniqueUnit.length > 1 ? uniqueUnit.slice(1) : undefined,
      box_barcode: uniqueBox[0],
      extra_box_barcodes: uniqueBox.length > 1 ? uniqueBox.slice(1) : undefined,
    };
  });

  const firstVar = variants[0];
  const totalUnits = variants.reduce((acc, v) => acc + v.stock_units, 0);
  const locationSummary = firstVar
    ? `${firstVar.warehouse_code} · ${firstVar.floor_code} · Rua ${firstVar.aisle_code}`
    : 'DEP1 · P1 · Rua A';

  return {
    id: String(rawProd.id),
    external_kyte_id: (rawProd.external_kyte_id as string) ?? null,
    sku_helenbox: String(rawProd.sku_helenbox),
    supplier_code: String(rawProd.supplier_code),
    name_pt: String(rawProd.name_pt),
    name_cn: (rawProd.name_cn as string) ?? null,
    brand: String(rawProd.brand || 'Helen Color'),
    category: String(rawProd.category),
    has_expiry: Boolean(rawProd.has_expiry),
    image_url: (rawProd.image_url as string) ?? null,
    total_stock_units: totalUnits,
    variants_count: variants.length,
    location_summary: locationSummary,
    variants,
    barcodes: rawBarcodes,
  };
}

export class SupabaseProductRepository implements IProductRepository {
  constructor(private readonly db: SupabaseClient) {}

  async list(filter: ListProductsFilter): Promise<PaginatedResult<ProductEntity>> {
    const { page, limit, search, category, warehouseCode, floorCode, aisleCode } = filter;
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    // Se houver busca por EAN na tabela product_barcodes, inclui esses product_ids
    let barcodeProductIds: string[] = [];
    if (search && search.trim().length >= 4) {
      const { data: bcRows } = await this.db
        .from('product_barcodes')
        .select('product_id')
        .ilike('barcode', `%${search.trim()}%`)
        .limit(50);
      barcodeProductIds = Array.from(new Set((bcRows || []).map((r) => String(r.product_id))));
    }

    // Se filtrar por localização física (Galpão / Piso / Rua), filtra primeiro pelas variantes
    let locationProductIds: string[] | null = null;
    if (warehouseCode || floorCode || aisleCode) {
      let vq = this.db.from('product_variants').select('product_id');
      if (warehouseCode) vq = vq.eq('warehouse_code', warehouseCode);
      if (floorCode) vq = vq.eq('floor_code', floorCode);
      if (aisleCode) vq = vq.eq('aisle_code', aisleCode);
      const { data: vRows } = await vq.limit(5000);
      locationProductIds = Array.from(new Set((vRows || []).map((r) => String(r.product_id))));
      if (locationProductIds.length === 0) {
        return { items: [], total: 0, page, limit, totalPages: 1 };
      }
    }

    let query = this.db
      .from('products')
      .select('*, product_variants(*), product_barcodes(*)', { count: 'exact' })
      .order('name_pt', { ascending: true });

    if (category && category !== 'ALL') {
      query = query.eq('category', category);
    }

    if (locationProductIds) {
      query = query.in('id', locationProductIds);
    }

    if (search && search.trim()) {
      const q = search.trim();
      const orParts = [
        `name_pt.ilike.%${q}%`,
        `supplier_code.ilike.%${q}%`,
        `sku_helenbox.ilike.%${q}%`,
        `category.ilike.%${q}%`,
      ];
      if (barcodeProductIds.length > 0) {
        orParts.push(`id.in.(${barcodeProductIds.join(',')})`);
      }
      query = query.or(orParts.join(','));
    }

    const { data, count, error } = await query.range(from, to);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const items = (data || []).map((row: Record<string, unknown>) =>
      hydrateProductEntity(
        row,
        (row.product_variants as Record<string, unknown>[]) || [],
        (row.product_barcodes as ProductBarcodeEntity[]) || []
      )
    );

    const total = count || 0;
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listAllCatalog(): Promise<ProductEntity[]> {
    const fetchAllRows = async <T extends Record<string, unknown>>(
      table: string,
      orderCol: string
    ): Promise<T[]> => {
      const { count, error: countErr } = await this.db
        .from(table)
        .select('id', { count: 'exact', head: true });
      if (countErr) throw new DomainError(countErr.message, 'DB_ERROR', 500);

      const total = count || 0;
      if (total === 0) return [];

      const PAGE = 1000;
      const promises: Array<Promise<T[]>> = [];
      for (let from = 0; from < total; from += PAGE) {
        const to = Math.min(total - 1, from + PAGE - 1);
        promises.push(
          Promise.resolve(
            this.db
              .from(table)
              .select('*')
              .order(orderCol, { ascending: true })
              .range(from, to)
          ).then(({ data, error }) => {
            if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
            return (data || []) as T[];
          })
        );
      }

      const chunks = await Promise.all(promises);
      return chunks.flat();
    };

    const [rawProducts, rawVariants, rawBarcodes] = await Promise.all([
      fetchAllRows<Record<string, unknown>>('products', 'name_pt'),
      fetchAllRows<Record<string, unknown>>('product_variants', 'variant_sku'),
      fetchAllRows<Record<string, unknown>>('product_barcodes', 'created_at'),
    ]);

    const variantsByProduct = new Map<string, Record<string, unknown>[]>();
    for (const v of rawVariants) {
      const pid = String(v.product_id);
      const arr = variantsByProduct.get(pid);
      if (arr) arr.push(v);
      else variantsByProduct.set(pid, [v]);
    }

    const barcodesByProduct = new Map<string, ProductBarcodeEntity[]>();
    for (const b of rawBarcodes) {
      const pid = String(b.product_id);
      const entity = b as unknown as ProductBarcodeEntity;
      const arr = barcodesByProduct.get(pid);
      if (arr) arr.push(entity);
      else barcodesByProduct.set(pid, [entity]);
    }

    return rawProducts.map((p) => {
      const pid = String(p.id);
      return hydrateProductEntity(
        p,
        variantsByProduct.get(pid) || [],
        barcodesByProduct.get(pid) || []
      );
    });
  }

  async findById(id: string): Promise<ProductEntity | null> {
    const { data, error } = await this.db
      .from('products')
      .select('*, product_variants(*), product_barcodes(*)')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    if (!data) return null;

    return hydrateProductEntity(
      data as Record<string, unknown>,
      ((data as Record<string, unknown>).product_variants as Record<string, unknown>[]) || [],
      ((data as Record<string, unknown>).product_barcodes as ProductBarcodeEntity[]) || []
    );
  }

  async findVariantById(
    variantId: string
  ): Promise<{ product: ProductEntity; variant: ProductVariantEntity } | null> {
    const { data: vRow } = await this.db
      .from('product_variants')
      .select('product_id')
      .eq('id', variantId)
      .maybeSingle();
    if (!vRow) return null;

    const product = await this.findById(String(vRow.product_id));
    if (!product) return null;
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) return null;
    return { product, variant };
  }

  async create(input: CreateProductInput): Promise<ProductEntity> {
    const { data: createdProd, error: prodErr } = await this.db
      .from('products')
      .insert({
        sku_helenbox: input.sku_helenbox,
        supplier_code: input.supplier_code,
        name_pt: input.name_pt,
        name_cn: input.name_cn || null,
        brand: input.brand || 'Helen Color',
        category: input.category,
        has_expiry: Boolean(input.has_expiry),
        image_url: input.image_url || null,
      })
      .select()
      .single();

    if (prodErr || !createdProd) {
      throw new DomainError(prodErr?.message || 'Erro ao criar produto.', 'DB_ERROR', 500);
    }

    const productId = String(createdProd.id);

    if (input.variants.length > 0) {
      const variantsToInsert = input.variants.map((v) => ({
        product_id: productId,
        variant_sku: v.variant_sku,
        aroma_flavor: v.aroma_flavor || null,
        color_tone: v.color_tone || null,
        collection_code: v.collection_code || null,
        color_code: v.color_code || null,
        color_name: v.color_name || null,
        hex_color: v.hex_color || null,
        volume: v.volume || 'Peça',
        unit_label: v.unit_label || 'Peça',
        packaging_info: v.packaging_info || null,
        stock_units: v.stock_units || 0,
        boxes_count: v.boxes_count || 0,
        units_per_box: v.units_per_box || 12,
        is_mixed_box: Boolean(v.is_mixed_box),
        box_numbers: v.box_numbers || null,
        warehouse_code: v.warehouse_code || 'DEP1',
        floor_code: v.floor_code || 'P1',
        aisle_code: v.aisle_code || 'A',
        image_url: v.image_url || input.image_url || null,
      }));
      const { error: varErr } = await this.db.from('product_variants').insert(variantsToInsert);
      if (varErr) throw new DomainError(varErr.message, 'DB_ERROR', 500);
    }

    if (input.barcodes && input.barcodes.length > 0) {
      const bcToInsert = input.barcodes.map((b) => ({
        barcode: b.barcode.trim(),
        product_id: productId,
        variant_id: null,
        kind: b.kind,
        multiplier: b.multiplier,
      }));
      await this.db.from('product_barcodes').upsert(bcToInsert, {
        onConflict: 'barcode,product_id,variant_id,kind',
      });
    }

    const full = await this.findById(productId);
    if (!full) throw new DomainError('Produto criado não localizado.', 'DB_ERROR', 500);
    return full;
  }

  async update(id: string, input: UpdateProductInput): Promise<ProductEntity> {
    const existing = await this.findById(id);
    if (!existing) throw new NotFoundError('Produto não encontrado.');

    const prodUpdates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.name_pt !== undefined) prodUpdates.name_pt = input.name_pt;
    if (input.supplier_code !== undefined) prodUpdates.supplier_code = input.supplier_code;
    if (input.category !== undefined) prodUpdates.category = input.category;
    if (input.image_url !== undefined) prodUpdates.image_url = input.image_url;

    const { error: pErr } = await this.db.from('products').update(prodUpdates).eq('id', id);
    if (pErr) throw new DomainError(pErr.message, 'DB_ERROR', 500);

    const variantsToUpdate =
      input.variants && input.variants.length > 0
        ? input.variants
        : input.variant
        ? [input.variant]
        : [];

    for (const varItem of variantsToUpdate) {
      const { id: varId, ...varFields } = varItem;
      const { error: vErr } = await this.db
        .from('product_variants')
        .update({ ...varFields, updated_at: new Date().toISOString() })
        .eq('id', varId);
      if (vErr) throw new DomainError(vErr.message, 'DB_ERROR', 500);
    }

    // Sincroniza lista de EANs (N:M) se informada na edição
    const targetVariantId = input.apply_barcodes_to_all ? null : input.variant?.id || null;
    if (input.unit_barcodes) {
      for (const code of input.unit_barcodes) {
        const clean = code.trim();
        if (!clean) continue;
        await this.db.from('product_barcodes').upsert(
          { barcode: clean, product_id: id, variant_id: targetVariantId, kind: 'UNIT', multiplier: 1 },
          { onConflict: 'barcode,product_id,variant_id,kind' }
        );
      }
    }
    if (input.box_barcodes) {
      const boxQty = Math.max(2, input.variant?.units_per_box || 12);
      for (const code of input.box_barcodes) {
        const clean = code.trim();
        if (!clean) continue;
        await this.db.from('product_barcodes').upsert(
          { barcode: clean, product_id: id, variant_id: targetVariantId, kind: 'BOX', multiplier: boxQty },
          { onConflict: 'barcode,product_id,variant_id,kind' }
        );
      }
    }

    const refreshed = await this.findById(id);
    if (!refreshed) throw new NotFoundError('Produto não encontrado após atualização.');
    return refreshed;
  }

  async deleteProduct(id: string): Promise<void> {
    const { error } = await this.db.from('products').delete().eq('id', id);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
  }

  async deleteVariant(_productId: string, variantId: string): Promise<void> {
    const { error } = await this.db.from('product_variants').delete().eq('id', variantId);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
  }

  async relocateVariant(
    variantId: string,
    target: { warehouse_code: string; floor_code: string; aisle_code: string }
  ): Promise<{ product: ProductEntity; variant: ProductVariantEntity; previousAddress: string; newAddress: string }> {
    const found = await this.findVariantById(variantId);
    if (!found) throw new NotFoundError('Variação/SKU não encontrada.');

    const previousAddress = `${found.variant.warehouse_code} · ${found.variant.floor_code} · Rua ${found.variant.aisle_code}`;
    const newAddress = `${target.warehouse_code} · ${target.floor_code} · Rua ${target.aisle_code}`;

    const { error } = await this.db
      .from('product_variants')
      .update({
        warehouse_code: target.warehouse_code,
        floor_code: target.floor_code,
        aisle_code: target.aisle_code,
        updated_at: new Date().toISOString(),
      })
      .eq('id', variantId);

    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    const refreshed = await this.findVariantById(variantId);
    if (!refreshed) throw new NotFoundError('Variação não localizada após realocação.');

    return {
      product: refreshed.product,
      variant: refreshed.variant,
      previousAddress,
      newAddress,
    };
  }

  async adjustVariantStock(variantId: string, deltaUnits: number): Promise<ProductVariantEntity> {
    const found = await this.findVariantById(variantId);
    if (!found) throw new NotFoundError('Variação não encontrada.');

    const nextStock = Math.max(0, found.variant.stock_units + deltaUnits);
    const nextBoxes = Math.floor(nextStock / Math.max(1, found.variant.units_per_box || 12));

    const { error } = await this.db
      .from('product_variants')
      .update({
        stock_units: nextStock,
        boxes_count: nextBoxes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', variantId);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);

    return { ...found.variant, stock_units: nextStock, boxes_count: nextBoxes };
  }

  async getDashboardSummary() {
    const [{ count: totalProducts }, { count: totalVariantsCount }] = await Promise.all([
      this.db.from('products').select('id', { count: 'exact', head: true }),
      this.db.from('product_variants').select('id', { count: 'exact', head: true }),
    ]);

    const totalVariants = totalVariantsCount || 0;
    const PAGE_SIZE = 1000;
    let totalBoxes = 0;
    let totalUnits = 0;
    let lowStockCount = 0;

    for (let from = 0; from < totalVariants; from += PAGE_SIZE) {
      const { data: chunk } = await this.db
        .from('product_variants')
        .select('stock_units, boxes_count')
        .range(from, from + PAGE_SIZE - 1);

      for (const r of chunk || []) {
        const units = Number(r.stock_units || 0);
        totalBoxes += Number(r.boxes_count || 0);
        totalUnits += units;
        if (units <= 6) lowStockCount += 1;
      }
    }

    return {
      totalProducts: totalProducts || 0,
      totalVariants,
      totalBoxes,
      totalUnits,
      lowStockCount,
    };
  }
}
