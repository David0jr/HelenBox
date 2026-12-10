import type { AuthActor, BarcodeKind } from '../../domain/entities/index.js';
import type { IAuditRepository, IBarcodeRepository, IProductRepository } from '../../domain/ports/out/repositories.js';
import { NotFoundError, ValidationError } from '../../domain/errors/DomainError.js';

export class BarcodeUseCases {
  constructor(
    private readonly barcodeRepo: IBarcodeRepository,
    private readonly productRepo: IProductRepository,
    private readonly auditRepo: IAuditRepository
  ) {}

  /**
   * Resolve qualquer EAN ou SKU em relação N:M (retorna TODOS os produtos/cores vinculados).
   */
  async resolveBarcode(rawCode: string) {
    const clean = rawCode.trim();
    if (!clean) throw new ValidationError('Código de barras vazio.');
    const matches = await this.barcodeRepo.resolveByCode(clean);
    return {
      scannedCode: clean,
      isSharedAcrossProducts: matches.length > 1,
      matches,
    };
  }

  /**
   * Vincula um EAN (Frasco ou Caixinha) a um produto ou variação SEM apagar vínculos existentes (N:M).
   */
  async linkBarcode(
    actor: AuthActor,
    input: {
      barcode: string;
      productId: string;
      variantId?: string | null;
      kind: BarcodeKind;
      multiplier?: number;
    }
  ) {
    const clean = input.barcode.trim();
    if (!clean) throw new ValidationError('Código de barras obrigatório.');

    const product = await this.productRepo.findById(input.productId);
    if (!product) throw new NotFoundError('Produto não encontrado para vínculo.');

    const multiplier = input.kind === 'BOX' ? Math.max(2, input.multiplier || 12) : 1;

    const record = await this.barcodeRepo.linkBarcode({
      barcode: clean,
      productId: input.productId,
      variantId: input.variantId ?? null,
      kind: input.kind,
      multiplier,
      actorId: actor.id,
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'LINK_BARCODE',
      location: product.location_summary,
      target_id: product.supplier_code,
      details: `Vinculou EAN ${clean} (${input.kind === 'BOX' ? `Caixinha ${multiplier} un` : 'Unidade 1 un'}) ao produto ${product.name_pt} (${product.supplier_code})`,
    });

    return { record, product };
  }

  async unlinkBarcode(actor: AuthActor, barcodeId: string): Promise<void> {
    await this.barcodeRepo.unlinkBarcode(barcodeId);
    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'UNLINK_BARCODE',
      target_id: barcodeId,
      details: `Removeu vínculo de código de barras (${barcodeId})`,
    });
  }
}
