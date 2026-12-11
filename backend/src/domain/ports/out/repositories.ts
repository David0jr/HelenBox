import type {
  AuthActor,
  AuditLogEntity,
  BarcodeKind,
  BarcodeResolutionMatch,
  MovementType,
  OrderChannel,
  OrderDivergenceEntity,
  OrderEntity,
  OrderStatus,
  PaginatedResult,
  ProductBarcodeEntity,
  ProductEntity,
  ProductVariantEntity,
  StockMovementEntity,
  StorageAisleEntity,
  StorageFloorEntity,
  WarehouseEntity,
} from '../../entities/index.js';

export interface IWarehouseRepository {
  listWarehouses(): Promise<WarehouseEntity[]>;
  listFloors(warehouseCode?: string): Promise<StorageFloorEntity[]>;
  listAisles(warehouseCode?: string, floorCode?: string): Promise<StorageAisleEntity[]>;
  createWarehouse(input: Omit<WarehouseEntity, 'id' | 'created_at'>): Promise<WarehouseEntity>;
  updateWarehouse(id: string, input: Partial<Pick<WarehouseEntity, 'code' | 'name' | 'address' | 'active'>>): Promise<WarehouseEntity>;
  deleteWarehouse(id: string): Promise<void>;
  createFloor(input: Omit<StorageFloorEntity, 'id'>): Promise<StorageFloorEntity>;
  updateFloor(
    id: string,
    input: Partial<Pick<StorageFloorEntity, 'code' | 'name' | 'description'>>
  ): Promise<StorageFloorEntity>;
  deleteFloor(id: string): Promise<void>;
  createAisle(input: Omit<StorageAisleEntity, 'id'>): Promise<StorageAisleEntity>;
  updateAisle(id: string, input: Partial<Pick<StorageAisleEntity, 'code' | 'name' | 'description'>>): Promise<StorageAisleEntity>;
  deleteAisle(id: string): Promise<void>;
}

export interface ListProductsFilter {
  search?: string;
  category?: string;
  stockStatus?: 'ALL' | 'IN_STOCK' | 'OUT_OF_STOCK' | 'MIXED_BOX';
  warehouseCode?: string;
  floorCode?: string;
  aisleCode?: string;
  page: number;
  limit: number;
}

export interface CreateProductInput {
  sku_helenbox: string;
  supplier_code: string;
  name_pt: string;
  name_cn?: string | null;
  brand?: string;
  category: string;
  has_expiry?: boolean;
  image_url?: string | null;
  variants: Array<Omit<ProductVariantEntity, 'id' | 'product_id'>>;
  barcodes?: Array<{ barcode: string; kind: BarcodeKind; multiplier: number; variant_sku?: string }>;
}

export interface UpdateProductInput {
  name_pt?: string;
  supplier_code?: string;
  category?: string;
  image_url?: string | null;
  variant?: {
    id: string;
    variant_sku?: string;
    aroma_flavor?: string | null;
    packaging_info?: string | null;
    stock_units?: number;
    boxes_count?: number;
    units_per_box?: number;
    is_mixed_box?: boolean;
    box_numbers?: string | null;
    warehouse_code?: string;
    floor_code?: string;
    aisle_code?: string;
  };
  variants?: Array<{
    id: string;
    variant_sku?: string;
    aroma_flavor?: string | null;
    packaging_info?: string | null;
    stock_units?: number;
    boxes_count?: number;
    units_per_box?: number;
    is_mixed_box?: boolean;
    box_numbers?: string | null;
    warehouse_code?: string;
    floor_code?: string;
    aisle_code?: string;
  }>;
  unit_barcodes?: string[];
  box_barcodes?: string[];
  apply_barcodes_to_all?: boolean;
}

export interface IProductRepository {
  list(filter: ListProductsFilter): Promise<PaginatedResult<ProductEntity>>;
  listAllCatalog(): Promise<ProductEntity[]>;
  findById(id: string): Promise<ProductEntity | null>;
  findVariantById(variantId: string): Promise<{ product: ProductEntity; variant: ProductVariantEntity } | null>;
  create(input: CreateProductInput): Promise<ProductEntity>;
  update(id: string, input: UpdateProductInput): Promise<ProductEntity>;
  deleteProduct(id: string): Promise<void>;
  deleteVariant(productId: string, variantId: string): Promise<void>;
  relocateVariant(
    variantId: string,
    target: { warehouse_code: string; floor_code: string; aisle_code: string }
  ): Promise<{ product: ProductEntity; variant: ProductVariantEntity; previousAddress: string; newAddress: string }>;
  adjustVariantStock(variantId: string, deltaUnits: number): Promise<ProductVariantEntity>;
  getDashboardSummary(): Promise<{
    totalProducts: number;
    totalVariants: number;
    totalBoxes: number;
    totalUnits: number;
    lowStockCount: number;
  }>;
}

export interface IBarcodeRepository {
  resolveByCode(code: string): Promise<BarcodeResolutionMatch[]>;
  linkBarcode(input: {
    barcode: string;
    productId: string;
    variantId?: string | null;
    kind: BarcodeKind;
    multiplier: number;
    actorId?: string | null;
  }): Promise<ProductBarcodeEntity>;
  unlinkBarcode(barcodeId: string): Promise<void>;
  listByProduct(productId: string): Promise<ProductBarcodeEntity[]>;
}

export interface ListOrdersFilter {
  status?: OrderStatus;
  channel?: OrderChannel;
  operatorName?: string;
  search?: string;
}

export interface CreateOrderInput {
  order_number: string;
  channel: OrderChannel;
  customer_name: string;
  customer_phone?: string | null;
  seller_name?: string | null;
  external_source?: string | null;
  raw_receipt_text?: string | null;
  notes?: string | null;
  items: Array<{
    product_id?: string | null;
    variant_id?: string | null;
    variant_sku: string;
    product_name: string;
    collection_code?: string | null;
    color_code?: string | null;
    uom_type?: string;
    quantity_ordered: number;
    matched_in_catalog?: boolean;
  }>;
}

export interface ClaimOrderResult {
  ok: boolean;
  errorCode?: string;
  message: string;
  order?: OrderEntity;
}

export interface IOrderRepository {
  list(filter: ListOrdersFilter): Promise<OrderEntity[]>;
  findById(id: string): Promise<OrderEntity | null>;
  findActivePickingByUser(userId: string): Promise<OrderEntity | null>;
  create(input: CreateOrderInput): Promise<OrderEntity>;
  claimForPicking(orderId: string, actor: AuthActor): Promise<ClaimOrderResult>;
  cancelPicking(orderId: string, actor: AuthActor): Promise<OrderEntity>;
  updateItemScanned(orderId: string, itemId: string, nextQuantityScanned: number): Promise<OrderEntity>;
  removeOrderItem(orderId: string, itemId: string): Promise<OrderEntity>;
  registerDivergence(input: {
    orderId: string;
    scannedCode: string;
    divergenceType: OrderDivergenceEntity['divergence_type'];
    reason: string;
    actor: AuthActor;
  }): Promise<OrderDivergenceEntity>;
  updateStatus(orderId: string, status: OrderStatus, actor?: AuthActor): Promise<OrderEntity>;
}

export interface ListMovementsFilter {
  movementType?: MovementType;
  search?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  limit: number;
}

export interface IMovementRepository {
  list(filter: ListMovementsFilter): Promise<PaginatedResult<StockMovementEntity>>;
  create(input: Omit<StockMovementEntity, 'id' | 'created_at'>): Promise<StockMovementEntity>;
  getTotals(filter: Pick<ListMovementsFilter, 'startDate' | 'endDate' | 'search'>): Promise<{
    totalInUnits: number;
    totalOutUnits: number;
    totalTransfers: number;
  }>;
}

export interface ListAuditFilter {
  category?: 'ALL' | 'PICKING' | 'DIVERGENCE' | 'STOCK' | 'ACCESS';
  search?: string;
  startDate?: string;
  endDate?: string;
  page: number;
  limit: number;
}

export interface IAuditRepository {
  list(filter: ListAuditFilter): Promise<PaginatedResult<AuditLogEntity>>;
  create(input: Omit<AuditLogEntity, 'id' | 'created_at'>): Promise<AuditLogEntity>;
}

export interface IAuthVerifier {
  verifyBearerToken(token: string): Promise<AuthActor | null>;
}
