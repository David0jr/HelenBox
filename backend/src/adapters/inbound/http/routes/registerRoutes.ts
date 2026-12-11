import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { WarehouseUseCases } from '../../../../application/use-cases/WarehouseUseCases.js';
import type { ProductUseCases } from '../../../../application/use-cases/ProductUseCases.js';
import type { BarcodeUseCases } from '../../../../application/use-cases/BarcodeUseCases.js';
import type { OrderUseCases } from '../../../../application/use-cases/OrderUseCases.js';
import type { MovementAuditUseCases } from '../../../../application/use-cases/MovementAuditUseCases.js';
import type { SyncMigrationUseCase } from '../../../../application/use-cases/SyncMigrationUseCase.js';
import type { IAuthVerifier } from '../../../../domain/ports/out/repositories.js';
import { createAuthPreHandler } from '../authMiddleware.js';

export interface RouteDependencies {
  authVerifier: IAuthVerifier;
  warehouseUseCases: WarehouseUseCases;
  productUseCases: ProductUseCases;
  barcodeUseCases: BarcodeUseCases;
  orderUseCases: OrderUseCases;
  movementAuditUseCases: MovementAuditUseCases;
  syncMigrationUseCase: SyncMigrationUseCase;
}

export function registerRoutes(app: FastifyInstance, deps: RouteDependencies): void {
  const requireAuth = createAuthPreHandler(deps.authVerifier);

  // =========================================================================
  // HEALTH CHECK (público — usado por Render / Railway / Fly.io)
  // =========================================================================
  app.get('/health', async () => ({
    status: 'ok',
    service: 'helenbox-backend',
    architecture: 'hexagonal',
    timestamp: new Date().toISOString(),
  }));

  // =========================================================================
  // DASHBOARD SUMMARY
  // =========================================================================
  app.get('/api/dashboard/summary', { preHandler: requireAuth }, async () => {
    return deps.productUseCases.getDashboardSummary();
  });

  // =========================================================================
  // GALPÕES -> PISOS -> RUAS (SEM PRATELEIRAS)
  // =========================================================================
  app.get('/api/warehouses/structure', { preHandler: requireAuth }, async () => {
    return deps.warehouseUseCases.getFullStructure();
  });

  app.post('/api/warehouses', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        code: z.string().min(1).max(20),
        name: z.string().min(2).max(120),
        address: z.string().optional(),
      })
      .parse(req.body);
    const created = await deps.warehouseUseCases.createWarehouse(req.actor, body);
    return reply.code(201).send(created);
  });

  app.patch('/api/warehouses/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z
      .object({
        code: z.string().min(1).max(20).optional(),
        name: z.string().min(1).max(120).optional(),
        address: z.string().optional(),
      })
      .parse(req.body);
    return deps.warehouseUseCases.updateWarehouse(req.actor, id, body);
  });

  app.delete('/api/warehouses/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await deps.warehouseUseCases.deleteWarehouse(req.actor, id);
    return reply.code(204).send();
  });

  app.post('/api/warehouses/floors', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        warehouse_code: z.string().min(1),
        code: z.string().min(1),
        name: z.string().min(1),
        description: z.string().optional(),
      })
      .parse(req.body);
    const created = await deps.warehouseUseCases.createFloor(req.actor, body);
    return reply.code(201).send(created);
  });

  app.patch('/api/warehouses/floors/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z
      .object({
        code: z.string().min(1).max(20).optional(),
        name: z.string().min(1).max(80).optional(),
        description: z.string().nullable().optional(),
      })
      .parse(req.body);
    return deps.warehouseUseCases.updateFloor(req.actor, id, body);
  });

  app.delete('/api/warehouses/floors/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await deps.warehouseUseCases.deleteFloor(req.actor, id);
    return reply.code(204).send();
  });

  app.post('/api/warehouses/aisles', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        warehouse_code: z.string().min(1),
        floor_code: z.string().min(1),
        code: z.string().min(1),
        name: z.string().optional(),
        description: z.string().optional(),
      })
      .parse(req.body);
    const created = await deps.warehouseUseCases.createAisle(req.actor, body);
    return reply.code(201).send(created);
  });

  app.patch('/api/warehouses/aisles/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z
      .object({
        code: z.string().min(1).max(20).optional(),
        name: z.string().min(1).max(80).optional(),
        description: z.string().nullable().optional(),
      })
      .parse(req.body);
    return deps.warehouseUseCases.updateAisle(req.actor, id, body);
  });

  app.delete('/api/warehouses/aisles/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await deps.warehouseUseCases.deleteAisle(req.actor, id);
    return reply.code(204).send();
  });

  // =========================================================================
  // PRODUTOS E REALOCAÇÃO
  // =========================================================================
  app.get('/api/products', { preHandler: requireAuth }, async (req) => {
    const query = z
      .object({
        search: z.string().optional(),
        category: z.string().optional(),
        stockStatus: z.enum(['ALL', 'IN_STOCK', 'OUT_OF_STOCK', 'MIXED_BOX']).optional(),
        warehouseCode: z.string().optional(),
        floorCode: z.string().optional(),
        aisleCode: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(10),
      })
      .parse(req.query);
    return deps.productUseCases.listProducts(query);
  });

  app.get('/api/products/catalog', { preHandler: requireAuth }, async () => {
    const items = await deps.productUseCases.listAllCatalog();
    return { items, total: items.length };
  });

  app.get('/api/products/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return deps.productUseCases.getProductById(id);
  });

  app.post('/api/products', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        sku_helenbox: z.string().min(1),
        supplier_code: z.string().min(1),
        name_pt: z.string().min(1),
        name_cn: z.string().nullable().optional(),
        brand: z.string().optional(),
        category: z.string().min(1),
        has_expiry: z.boolean().optional(),
        image_url: z.string().nullable().optional(),
        variants: z
          .array(
            z.object({
              variant_sku: z.string().min(1),
              aroma_flavor: z.string().nullable().optional(),
              color_tone: z.string().nullable().optional(),
              collection_code: z.string().nullable().optional(),
              color_code: z.string().nullable().optional(),
              color_name: z.string().nullable().optional(),
              hex_color: z.string().nullable().optional(),
              volume: z.string().default('Peça'),
              unit_label: z.string().default('Peça'),
              packaging_info: z.string().nullable().optional(),
              stock_units: z.number().int().min(0).default(0),
              boxes_count: z.number().int().min(0).default(0),
              units_per_box: z.number().int().min(1).default(12),
              is_mixed_box: z.boolean().default(false),
              box_numbers: z.string().nullable().optional(),
              warehouse_code: z.string().default('DEP1'),
              floor_code: z.string().default('P1'),
              aisle_code: z.string().default('A'),
              image_url: z.string().nullable().optional(),
            })
          )
          .min(1),
        barcodes: z
          .array(
            z.object({
              barcode: z.string().min(1),
              kind: z.enum(['UNIT', 'BOX']),
              multiplier: z.number().int().min(1),
            })
          )
          .optional(),
      })
      .parse(req.body);

    const created = await deps.productUseCases.createProduct(req.actor, body);
    return reply.code(201).send(created);
  });

  app.patch('/api/products/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z
      .object({
        name_pt: z.string().optional(),
        supplier_code: z.string().optional(),
        category: z.string().optional(),
        image_url: z.string().nullable().optional(),
        variant: z
          .object({
            id: z.string().uuid(),
            variant_sku: z.string().optional(),
            aroma_flavor: z.string().nullable().optional(),
            packaging_info: z.string().nullable().optional(),
            stock_units: z.number().int().min(0).optional(),
            boxes_count: z.number().int().min(0).optional(),
            units_per_box: z.number().int().min(1).optional(),
            is_mixed_box: z.boolean().optional(),
            box_numbers: z.string().nullable().optional(),
            warehouse_code: z.string().optional(),
            floor_code: z.string().optional(),
            aisle_code: z.string().optional(),
          })
          .optional(),
        variants: z
          .array(
            z.object({
              id: z.string().uuid(),
              variant_sku: z.string().optional(),
              aroma_flavor: z.string().nullable().optional(),
              packaging_info: z.string().nullable().optional(),
              stock_units: z.number().int().min(0).optional(),
              boxes_count: z.number().int().min(0).optional(),
              units_per_box: z.number().int().min(1).optional(),
              is_mixed_box: z.boolean().optional(),
              box_numbers: z.string().nullable().optional(),
              warehouse_code: z.string().optional(),
              floor_code: z.string().optional(),
              aisle_code: z.string().optional(),
            })
          )
          .optional(),
        unit_barcodes: z.array(z.string()).optional(),
        box_barcodes: z.array(z.string()).optional(),
        apply_barcodes_to_all: z.boolean().optional(),
      })
      .parse(req.body);

    return deps.productUseCases.updateProduct(req.actor, id, body);
  });

  app.delete('/api/products/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await deps.productUseCases.deleteProduct(req.actor, id);
    return reply.code(204).send();
  });

  app.delete('/api/products/:id/variants/:variantId', { preHandler: requireAuth }, async (req, reply) => {
    const { id, variantId } = z
      .object({ id: z.string().uuid(), variantId: z.string().uuid() })
      .parse(req.params);
    await deps.productUseCases.deleteProductVariant(req.actor, id, variantId);
    return reply.code(204).send();
  });

  app.post('/api/products/relocate', { preHandler: requireAuth }, async (req) => {
    const body = z
      .object({
        variantId: z.string().uuid(),
        warehouseCode: z.string().min(1),
        floorCode: z.string().min(1),
        aisleCode: z.string().min(1),
        quantityUnits: z.number().int().min(1).optional(),
        notes: z.string().optional(),
      })
      .parse(req.body);

    return deps.productUseCases.relocateVariant(req.actor, body);
  });

  // =========================================================================
  // CÓDIGOS DE BARRAS N:M (RESOLUÇÃO + VÍNCULO CUMULATIVO)
  // =========================================================================
  app.get('/api/barcodes/resolve/:code', { preHandler: requireAuth }, async (req) => {
    const { code } = z.object({ code: z.string().min(1) }).parse(req.params);
    return deps.barcodeUseCases.resolveBarcode(code);
  });

  app.post('/api/barcodes/link', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        barcode: z.string().min(1),
        productId: z.string().uuid(),
        variantId: z.string().uuid().nullable().optional(),
        kind: z.enum(['UNIT', 'BOX']).default('UNIT'),
        multiplier: z.number().int().min(1).optional(),
      })
      .parse(req.body);

    const result = await deps.barcodeUseCases.linkBarcode(req.actor, body);
    return reply.code(201).send(result);
  });

  app.delete('/api/barcodes/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await deps.barcodeUseCases.unlinkBarcode(req.actor, id);
    return reply.code(204).send();
  });

  // =========================================================================
  // PEDIDOS, TRAVA ATÔMICA (1 PEDIDO POR VEZ) E BIPAGEM
  // =========================================================================
  app.get('/api/orders', { preHandler: requireAuth }, async (req) => {
    const query = z
      .object({
        status: z.enum(['PENDING', 'PICKING', 'CHECKED', 'DISPATCHED']).optional(),
        channel: z.enum(['SHOPEE', 'KYTE', 'MANUAL']).optional(),
        operatorName: z.string().optional(),
        search: z.string().optional(),
      })
      .parse(req.query);
    return deps.orderUseCases.listOrders(query);
  });

  app.get('/api/orders/me/active', { preHandler: requireAuth }, async (req) => {
    const active = await deps.orderUseCases.getMyActiveOrder(req.actor);
    return { activeOrder: active };
  });

  app.get('/api/orders/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return deps.orderUseCases.getOrderById(id);
  });

  app.post('/api/orders', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        order_number: z.string().min(1),
        channel: z.enum(['SHOPEE', 'KYTE', 'MANUAL']),
        customer_name: z.string().min(1),
        customer_phone: z.string().nullable().optional(),
        seller_name: z.string().nullable().optional(),
        external_source: z.string().nullable().optional(),
        raw_receipt_text: z.string().nullable().optional(),
        notes: z.string().nullable().optional(),
        items: z
          .array(
            z.object({
              product_id: z.string().uuid().nullable().optional(),
              variant_id: z.string().uuid().nullable().optional(),
              variant_sku: z.string().min(1),
              product_name: z.string().min(1),
              collection_code: z.string().nullable().optional(),
              color_code: z.string().nullable().optional(),
              uom_type: z.string().optional(),
              quantity_ordered: z.number().int().min(1),
              matched_in_catalog: z.boolean().optional(),
            })
          )
          .min(1),
      })
      .parse(req.body);

    const created = await deps.orderUseCases.createOrder(req.actor, body);
    return reply.code(201).send(created);
  });

  app.post('/api/orders/:id/claim', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return deps.orderUseCases.claimOrder(req.actor, id);
  });

  app.post('/api/orders/:id/cancel-picking', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return deps.orderUseCases.cancelPicking(req.actor, id);
  });

  app.post('/api/orders/:id/scan', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z
      .object({
        itemId: z.string().uuid(),
        incrementBy: z.number().int().min(1).default(1),
        scannedCode: z.string().min(1),
      })
      .parse(req.body);
    return deps.orderUseCases.scanOrderItem(req.actor, { orderId: id, ...body });
  });

  app.post('/api/orders/:id/items/:itemId/decrement', { preHandler: requireAuth }, async (req) => {
    const { id, itemId } = z.object({ id: z.string().uuid(), itemId: z.string().uuid() }).parse(req.params);
    return deps.orderUseCases.decrementOrderItem(req.actor, id, itemId);
  });

  app.delete('/api/orders/:id/items/:itemId', { preHandler: requireAuth }, async (req) => {
    const { id, itemId } = z.object({ id: z.string().uuid(), itemId: z.string().uuid() }).parse(req.params);
    return deps.orderUseCases.removeOrderItem(req.actor, id, itemId);
  });

  app.post('/api/orders/:id/divergences', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z
      .object({
        scannedCode: z.string().min(1),
        divergenceType: z.enum(['NOT_IN_ORDER', 'QUANTITY_EXCEEDED', 'WRONG_COLOR', 'OTHER']),
        reason: z.string().min(2),
      })
      .parse(req.body);
    const created = await deps.orderUseCases.registerDivergence(req.actor, { orderId: id, ...body });
    return reply.code(201).send(created);
  });

  app.post('/api/orders/:id/finalize', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return deps.orderUseCases.finalizeOrder(req.actor, id);
  });

  app.patch('/api/orders/:id/status', { preHandler: requireAuth }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { status } = z.object({ status: z.enum(['PENDING', 'PICKING', 'CHECKED', 'DISPATCHED']) }).parse(req.body);
    return deps.orderUseCases.changeStatus(req.actor, id, status);
  });

  // =========================================================================
  // MOVIMENTAÇÕES E AUDITORIA (PAGINAÇÃO DE 10 ITENS + FILTRO DE DATA)
  // =========================================================================
  app.get('/api/movements', { preHandler: requireAuth }, async (req) => {
    const query = z
      .object({
        movementType: z.enum(['IN_INVOICE', 'OUT_ORDER', 'TRANSFER', 'ADJUST']).optional(),
        search: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(10),
      })
      .parse(req.query);
    return deps.movementAuditUseCases.listMovements(query);
  });

  app.get('/api/audit-logs', { preHandler: requireAuth }, async (req) => {
    const query = z
      .object({
        category: z.enum(['ALL', 'PICKING', 'DIVERGENCE', 'STOCK', 'ACCESS']).default('ALL'),
        search: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(10),
      })
      .parse(req.query);
    return deps.movementAuditUseCases.listAuditLogs(query);
  });

  // =========================================================================
  // MIGRAÇÃO 1-CLIQUE DO CACHE DO CELULAR (localStorage -> Supabase)
  // =========================================================================
  app.post('/api/sync/local-migration', { preHandler: requireAuth }, async (req) => {
    const body = z
      .object({
        warehouses: z.array(z.object({ code: z.string(), name: z.string(), address: z.string().optional() })).optional(),
        floors: z
          .array(
            z.object({
              warehouse_code: z.string(),
              code: z.string(),
              name: z.string(),
              description: z.string().optional(),
            })
          )
          .optional(),
        aisles: z
          .array(
            z.object({
              warehouse_code: z.string(),
              floor_code: z.string(),
              code: z.string(),
              name: z.string(),
              description: z.string().optional(),
            })
          )
          .optional(),
        barcodeLinks: z
          .array(
            z.object({
              supplier_code: z.string(),
              barcode: z.string(),
              kind: z.enum(['UNIT', 'BOX']),
              multiplier: z.number().int().min(1).optional(),
            })
          )
          .optional(),
      })
      .parse(req.body);

    return deps.syncMigrationUseCase.execute(req.actor, body);
  });
}
