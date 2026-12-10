import type { AuthActor, BarcodeKind } from '../../domain/entities/index.js';
import type {
  IAuditRepository,
  IBarcodeRepository,
  IProductRepository,
  IWarehouseRepository,
} from '../../domain/ports/out/repositories.js';

export interface LocalPhoneMigrationPayload {
  warehouses?: Array<{ code: string; name: string; address?: string }>;
  floors?: Array<{ warehouse_code: string; code: string; name: string; description?: string }>;
  aisles?: Array<{ warehouse_code: string; floor_code: string; code: string; name: string; description?: string }>;
  barcodeLinks?: Array<{
    supplier_code: string;
    barcode: string;
    kind: BarcodeKind;
    multiplier?: number;
  }>;
}

/**
 * Caso de uso dedicado para migrar em 1 clique tudo o que já foi cadastrado/vinculado
 * no localStorage do celular do usuário direto para o banco Supabase sem retrabalho.
 */
export class SyncMigrationUseCase {
  constructor(
    private readonly warehouseRepo: IWarehouseRepository,
    private readonly productRepo: IProductRepository,
    private readonly barcodeRepo: IBarcodeRepository,
    private readonly auditRepo: IAuditRepository
  ) {}

  async execute(actor: AuthActor, payload: LocalPhoneMigrationPayload) {
    const summary = {
      warehousesSynced: 0,
      floorsSynced: 0,
      aislesSynced: 0,
      barcodesLinked: 0,
      skipped: 0,
    };

    for (const wh of payload.warehouses || []) {
      try {
        await this.warehouseRepo.createWarehouse({
          code: wh.code.trim().toUpperCase(),
          name: wh.name.trim(),
          address: wh.address || '',
          active: true,
        });
        summary.warehousesSynced += 1;
      } catch {
        summary.skipped += 1;
      }
    }

    for (const fl of payload.floors || []) {
      try {
        await this.warehouseRepo.createFloor({
          warehouse_code: fl.warehouse_code.trim().toUpperCase(),
          code: fl.code.trim().toUpperCase(),
          name: fl.name.trim(),
          description: fl.description || null,
        });
        summary.floorsSynced += 1;
      } catch {
        summary.skipped += 1;
      }
    }

    for (const aisle of payload.aisles || []) {
      try {
        await this.warehouseRepo.createAisle({
          warehouse_code: aisle.warehouse_code.trim().toUpperCase(),
          floor_code: aisle.floor_code.trim().toUpperCase(),
          code: aisle.code.trim().toUpperCase(),
          name: aisle.name.trim(),
          description: aisle.description || null,
        });
        summary.aislesSynced += 1;
      } catch {
        summary.skipped += 1;
      }
    }

    for (const link of payload.barcodeLinks || []) {
      const searchRes = await this.productRepo.list({
        search: link.supplier_code,
        page: 1,
        limit: 5,
      });
      const exact = searchRes.items.find(
        (p) =>
          p.supplier_code.toLowerCase() === link.supplier_code.trim().toLowerCase() ||
          p.sku_helenbox.toLowerCase() === link.supplier_code.trim().toLowerCase()
      );
      if (!exact) {
        summary.skipped += 1;
        continue;
      }
      try {
        await this.barcodeRepo.linkBarcode({
          barcode: link.barcode.trim(),
          productId: exact.id,
          variantId: null,
          kind: link.kind,
          multiplier: link.kind === 'BOX' ? Math.max(2, link.multiplier || 12) : 1,
          actorId: actor.id,
        });
        summary.barcodesLinked += 1;
      } catch {
        summary.skipped += 1;
      }
    }

    await this.auditRepo.create({
      user_id: actor.id,
      user_name: actor.name,
      action_type: 'LOCAL_SYNC_MIGRATION',
      location: 'Sistema',
      details: `Migrou dados locais do celular: ${summary.barcodesLinked} EANs, ${summary.aislesSynced} ruas, ${summary.floorsSynced} pisos`,
      metadata: summary,
    });

    return summary;
  }
}
