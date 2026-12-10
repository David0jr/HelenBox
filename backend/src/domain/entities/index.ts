export type UserRole = 'ADMIN' | 'OPERATOR';

export interface AuthActor {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface WarehouseEntity {
  id: string;
  code: string;
  name: string;
  address: string;
  active: boolean;
  created_at?: string;
}

export interface StorageFloorEntity {
  id: string;
  warehouse_code: string;
  code: string;
  name: string;
  description?: string | null;
}

export interface StorageAisleEntity {
  id: string;
  warehouse_code: string;
  floor_code: string;
  code: string;
  name: string;
  description?: string | null;
}

export type BarcodeKind = 'UNIT' | 'BOX';

export interface ProductBarcodeEntity {
  id: string;
  barcode: string;
  product_id: string;
  variant_id?: string | null;
  kind: BarcodeKind;
  multiplier: number;
  created_at?: string;
}

export interface ProductVariantEntity {
  id: string;
  product_id: string;
  variant_sku: string;
  aroma_flavor?: string | null;
  color_tone?: string | null;
  collection_code?: string | null;
  color_code?: string | null;
  color_name?: string | null;
  hex_color?: string | null;
  volume: string;
  unit_label: string;
  packaging_info?: string | null;
  stock_units: number;
  boxes_count: number;
  units_per_box: number;
  is_mixed_box: boolean;
  box_numbers?: string | null;
  warehouse_code: string;
  floor_code: string;
  aisle_code: string;
  image_url?: string | null;
  expiration_date?: string | null;
  // Derived convenience barcode arrays populated from product_barcodes (N:M)
  factory_barcode?: string;
  extra_unit_barcodes?: string[];
  box_barcode?: string;
  extra_box_barcodes?: string[];
}

export interface ProductEntity {
  id: string;
  external_kyte_id?: string | null;
  sku_helenbox: string;
  supplier_code: string;
  name_pt: string;
  name_cn?: string | null;
  brand: string;
  category: string;
  has_expiry: boolean;
  image_url?: string | null;
  total_stock_units: number;
  variants_count: number;
  location_summary: string;
  variants: ProductVariantEntity[];
  barcodes?: ProductBarcodeEntity[];
}

export interface BarcodeResolutionMatch {
  product: ProductEntity;
  matchedVariants: ProductVariantEntity[];
  unitKind: BarcodeKind;
  multiplier: number;
  isExactVariantMatch: boolean;
}

export type OrderChannel = 'SHOPEE' | 'KYTE' | 'MANUAL';
export type OrderStatus = 'PENDING' | 'PICKING' | 'CHECKED' | 'DISPATCHED';

export interface OrderItemEntity {
  id: string;
  order_id: string;
  product_id?: string | null;
  variant_id?: string | null;
  variant_sku: string;
  product_name: string;
  collection_code?: string | null;
  color_code?: string | null;
  uom_type: string;
  quantity_ordered: number;
  quantity_scanned: number;
  status: 'PENDING' | 'CHECKED';
  matched_in_catalog: boolean;
}

export interface OrderDivergenceEntity {
  id: string;
  order_id: string;
  scanned_code: string;
  divergence_type: 'NOT_IN_ORDER' | 'QUANTITY_EXCEEDED' | 'WRONG_COLOR' | 'OTHER';
  reason: string;
  operator_id?: string | null;
  operator_name: string;
  created_at: string;
}

export interface OrderEntity {
  id: string;
  order_number: string;
  channel: OrderChannel;
  customer_name: string;
  customer_phone?: string | null;
  seller_name?: string | null;
  status: OrderStatus;
  assigned_to_id?: string | null;
  assigned_to_name?: string | null;
  locked_at?: string | null;
  total_items: number;
  scanned_items: number;
  has_divergence: boolean;
  external_source?: string | null;
  raw_receipt_text?: string | null;
  notes?: string | null;
  created_at: string;
  items: OrderItemEntity[];
  divergences: OrderDivergenceEntity[];
}

export type MovementType = 'IN_INVOICE' | 'OUT_ORDER' | 'TRANSFER' | 'ADJUST';

export interface StockMovementEntity {
  id: string;
  product_id?: string | null;
  variant_id?: string | null;
  variant_sku?: string | null;
  product_name: string;
  movement_type: MovementType;
  quantity_units: number;
  uom_detected: string;
  barcode_scanned?: string | null;
  from_address?: string | null;
  to_address?: string | null;
  order_id?: string | null;
  order_number?: string | null;
  channel?: string | null;
  user_id?: string | null;
  user_name: string;
  notes?: string | null;
  created_at: string;
}

export interface AuditLogEntity {
  id: string;
  user_id?: string | null;
  user_name: string;
  action_type: string;
  location?: string | null;
  target_id?: string | null;
  query_term?: string | null;
  details?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
