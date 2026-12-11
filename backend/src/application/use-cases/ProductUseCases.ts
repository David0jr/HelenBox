import type { AuthActor, ProductEntity } from '../../domain/entities/index.js';
import type {
  CreateProductInput,
  IAuditRepository,
  IMovementRepository,
  IProductRepository,
  ListProductsFilter,
  UpdateProductInput,
} from '../../domain/ports/out/repositories.js';
import { NotFoundError, ValidationError } from '../../domain/errors/DomainError.js';

export class ProductUseCases {
  constructor(
    private readonly productRepo: IProductRepository,
    private readonly movementRepo: IMovementRepository,
    private readonly auditRepo: IAuditRepository
  ) {}

  async listProducts(filter: ListProductsFilter) {
    return this.productRepo.list({
      ...filter,
      page: Math.max(1, filter.page || 1),
      limit: Math.min(100, Math.max(1, filter.limit || 10)),
    });
  }

  async listAllCatalog(): Promise<ProductEntity[]> {
    return this.productRepo.listAllCatalog();
  }

  async getProductById(id: string): Promise<ProductEntity> {
    const product = await this.productRepo.findById(id);
    if (!product) throw new NotFoundError('Produto não encontrado.');
    return product;
  }

  async createProduct(actor: AuthActor, input: CreateProductInput): Promise<ProductEntity> {
    if (!input.name_pt.trim() || !input.supplier_code.trim()) {
      throw new ValidationError('Nome e código do produto são obrigatórios.');
    }
    const created = await this.productRepo.create(input);

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'CREATE_PRODUCT',
      location: created.location_summary,
      target_id: created.sku_helenbox,
      details: `Cadastrou produto ${created.name_pt} (${created.supplier_code})`,
    });

    return created;
  }

  async updateProduct(actor: AuthActor, productId: string, input: UpdateProductInput): Promise<ProductEntity> {
    const updated = await this.productRepo.update(productId, input);

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'UPDATE_PRODUCT',
      location: updated.location_summary,
      target_id: updated.sku_helenbox,
      details: `Atualizou produto ${updated.name_pt} (${updated.supplier_code})`,
    });

    return updated;
  }

  async deleteProduct(actor: AuthActor, productId: string): Promise<void> {
    const existing = await this.productRepo.findById(productId);
    if (!existing) throw new NotFoundError('Produto não encontrado.');

    await this.productRepo.deleteProduct(productId);
    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'DELETE_PRODUCT',
      location: existing.location_summary,
      target_id: existing.sku_helenbox,
      details: `Excluiu produto ${existing.name_pt} (${existing.supplier_code})`,
    });
  }

  async deleteProductVariant(actor: AuthActor, productId: string, variantId: string): Promise<void> {
    await this.productRepo.deleteVariant(productId, variantId);
    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'DELETE_PRODUCT',
      target_id: variantId,
      details: `Removeu variação ${variantId} do produto ${productId}`,
    });
  }

  async relocateVariant(
    actor: AuthActor,
    input: {
      variantId: string;
      warehouseCode: string;
      floorCode: string;
      aisleCode: string;
      quantityUnits?: number;
      notes?: string;
    }
  ) {
    const result = await this.productRepo.relocateVariant(input.variantId, {
      warehouse_code: input.warehouseCode.trim().toUpperCase(),
      floor_code: input.floorCode.trim().toUpperCase(),
      aisle_code: input.aisleCode.trim().toUpperCase(),
    });

    const movedQty = Math.max(1, input.quantityUnits || result.variant.stock_units || 1);

    await this.movementRepo.create({
      product_id: result.product.id,
      variant_id: result.variant.id,
      variant_sku: result.variant.variant_sku,
      product_name: result.product.name_pt,
      movement_type: 'TRANSFER',
      quantity_units: movedQty,
      uom_detected: 'UN',
      from_address: result.previousAddress,
      to_address: result.newAddress,
      user_id: actor.id,
      user_name: actor.name,
      notes: input.notes || null,
    });

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'RELOCATE',
      location: result.newAddress,
      target_id: result.variant.variant_sku,
      details: `Realocou ${movedQty} pç de ${result.product.name_pt} (${result.previousAddress} → ${result.newAddress})`,
    });

    return result;
  }

  async getDashboardSummary() {
    return this.productRepo.getDashboardSummary();
  }
}
