import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  BarcodeKind,
  BarcodeResolutionMatch,
  ProductBarcodeEntity,
} from '../../../domain/entities/index.js';
import type { IBarcodeRepository } from '../../../domain/ports/out/repositories.js';
import { hydrateProductEntity } from './SupabaseProductRepository.js';
import { DomainError } from '../../../domain/errors/DomainError.js';

export class SupabaseBarcodeRepository implements IBarcodeRepository {
  constructor(private readonly db: SupabaseClient) {}

  async resolveByCode(rawCode: string): Promise<BarcodeResolutionMatch[]> {
    const clean = rawCode.trim();
    if (!clean) return [];

    // 1. Busca TODOS os vínculos N:M em product_barcodes (case-insensitive)
    const { data: bcRows, error: bcErr } = await this.db
      .from('product_barcodes')
      .select('*')
      .ilike('barcode', clean);
    if (bcErr) throw new DomainError(bcErr.message, 'DB_ERROR', 500);

    // 2. Também aceita leitura direta por SKU exato de variação ou código do produto
    const [{ data: varRows }, { data: prodCodeRows }] = await Promise.all([
      this.db.from('product_variants').select('id, product_id').ilike('variant_sku', clean),
      this.db
        .from('products')
        .select('id')
        .or(`sku_helenbox.ilike.${clean},supplier_code.ilike.${clean}`),
    ]);

    const productIds = new Set<string>();
    (bcRows || []).forEach((r) => productIds.add(String(r.product_id)));
    (varRows || []).forEach((r) => productIds.add(String(r.product_id)));
    (prodCodeRows || []).forEach((r) => productIds.add(String(r.id)));

    if (productIds.size === 0) return [];

    const { data: productsData, error: prodErr } = await this.db
      .from('products')
      .select('*, product_variants(*), product_barcodes(*)')
      .in('id', Array.from(productIds));
    if (prodErr) throw new DomainError(prodErr.message, 'DB_ERROR', 500);

    const exactVarIds = new Set((varRows || []).map((v) => String(v.id)));
    const matches: BarcodeResolutionMatch[] = [];

    for (const row of productsData || []) {
      const prod = hydrateProductEntity(
        row as Record<string, unknown>,
        ((row as Record<string, unknown>).product_variants as Record<string, unknown>[]) || [],
        ((row as Record<string, unknown>).product_barcodes as ProductBarcodeEntity[]) || []
      );

      const prodBcHits = (bcRows || []).filter((b) => String(b.product_id) === prod.id);
      const boxHit = prodBcHits.find((b) => b.kind === 'BOX');
      const unitHit = prodBcHits.find((b) => b.kind === 'UNIT');

      const unitKind: BarcodeKind = boxHit && !unitHit ? 'BOX' : 'UNIT';
      const multiplier = unitKind === 'BOX' ? Number(boxHit?.multiplier || 12) : 1;

      // Determina quais variantes correspondem (exata se SKU exato ou barcode vinculado a 1 variante)
      const specificVarIds = new Set<string>(
        prodBcHits.filter((b) => b.variant_id).map((b) => String(b.variant_id))
      );
      prod.variants.forEach((v) => {
        if (exactVarIds.has(v.id)) specificVarIds.add(v.id);
      });

      const hasCollectionLevelMatch =
        prodBcHits.some((b) => !b.variant_id) ||
        (prodCodeRows || []).some((p) => String(p.id) === prod.id);

      const matchedVariants =
        !hasCollectionLevelMatch && specificVarIds.size > 0
          ? prod.variants.filter((v) => specificVarIds.has(v.id))
          : prod.variants;

      if (matchedVariants.length > 0) {
        matches.push({
          product: prod,
          matchedVariants,
          unitKind,
          multiplier,
          isExactVariantMatch: !hasCollectionLevelMatch && matchedVariants.length === 1,
        });
      }
    }

    return matches;
  }

  async linkBarcode(input: {
    barcode: string;
    productId: string;
    variantId?: string | null;
    kind: BarcodeKind;
    multiplier: number;
    actorId?: string | null;
  }): Promise<ProductBarcodeEntity> {
    const { data, error } = await this.db
      .from('product_barcodes')
      .upsert(
        {
          barcode: input.barcode.trim(),
          product_id: input.productId,
          variant_id: input.variantId ?? null,
          kind: input.kind,
          multiplier: input.multiplier,
          created_by: input.actorId ?? null,
        },
        { onConflict: 'barcode,product_id,variant_id,kind' }
      )
      .select()
      .single();

    if (error || !data) throw new DomainError(error?.message || 'Erro ao vincular EAN.', 'DB_ERROR', 500);
    return data as ProductBarcodeEntity;
  }

  async unlinkBarcode(barcodeId: string): Promise<void> {
    const { error } = await this.db.from('product_barcodes').delete().eq('id', barcodeId);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
  }

  async listByProduct(productId: string): Promise<ProductBarcodeEntity[]> {
    const { data, error } = await this.db
      .from('product_barcodes')
      .select('*')
      .eq('product_id', productId);
    if (error) throw new DomainError(error.message, 'DB_ERROR', 500);
    return (data || []) as ProductBarcodeEntity[];
  }
}
