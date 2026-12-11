import type {
  ActionAuditLog,
  Order,
  OrderStatus,
  Product,
  ProductVariant,
  StockMovement,
  StorageAisle,
  StorageFloor,
  Warehouse,
} from '../types';
import { getAccessToken } from './supabaseBrowserClient';
import { getVariantBoxBarcodes, getVariantUnitBarcodes } from '../lib/barcodeLookup';

const RAW_API_URL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = RAW_API_URL;
export const isBackendApiEnabled = (): boolean => Boolean(RAW_API_URL);

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!RAW_API_URL) {
    throw new ApiClientError('VITE_API_URL não configurada.', 0, 'API_DISABLED');
  }

  const token = await getAccessToken();
  const headers: Record<string, string> = {
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${RAW_API_URL}${path}`, {
    ...init,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiClientError(
      payload?.message || `Erro HTTP ${response.status}`,
      response.status,
      payload?.error || 'HTTP_ERROR'
    );
  }

  return payload as T;
}

// Normaliza resposta do backend (floor_code / aisle_code) para o formato do frontend (floor / aisle)
function mapBackendProductToFrontend(raw: Record<string, unknown>): Product & { variants: ProductVariant[] } {
  const rawVariants = Array.isArray(raw.variants) ? (raw.variants as Record<string, unknown>[]) : [];
  const variants: ProductVariant[] = rawVariants.map((v) => ({
    id: String(v.id),
    product_id: String(v.product_id),
    variant_sku: String(v.variant_sku),
    aroma_flavor: (v.aroma_flavor as string) || undefined,
    color_tone: (v.color_tone as string) || undefined,
    collection_code: (v.collection_code as string) || undefined,
    color_code: (v.color_code as string) || undefined,
    color_name: (v.color_name as string) || undefined,
    hex_color: (v.hex_color as string) || undefined,
    volume: String(v.volume || 'Peça'),
    unit_label: String(v.unit_label || 'Peça'),
    packaging_info: (v.packaging_info as string) || undefined,
    stock_units: Number(v.stock_units || 0),
    boxes_count: Number(v.boxes_count || 0),
    units_per_box: Number(v.units_per_box || 12),
    is_mixed_box: Boolean(v.is_mixed_box),
    box_numbers: (v.box_numbers as string) || undefined,
    warehouse_code: String(v.warehouse_code || 'DEP1'),
    floor: String(v.floor_code || v.floor || 'P1'),
    aisle: String(v.aisle_code || v.aisle || 'A'),
    image_url: (v.image_url as string) || undefined,
    factory_barcode: (v.factory_barcode as string) || undefined,
    extra_unit_barcodes: Array.isArray(v.extra_unit_barcodes)
      ? (v.extra_unit_barcodes as string[])
      : undefined,
    box_barcode: (v.box_barcode as string) || undefined,
    extra_box_barcodes: Array.isArray(v.extra_box_barcodes)
      ? (v.extra_box_barcodes as string[])
      : undefined,
  }));

  return {
    id: String(raw.id),
    sku_helenbox: String(raw.sku_helenbox),
    supplier_code: String(raw.supplier_code),
    name_pt: String(raw.name_pt),
    name_cn: (raw.name_cn as string) || undefined,
    brand: String(raw.brand || 'Helen Color'),
    category: String(raw.category),
    has_expiry: Boolean(raw.has_expiry),
    image_url: (raw.image_url as string) || undefined,
    total_stock_units: Number(raw.total_stock_units || 0),
    variants_count: Number(raw.variants_count || variants.length),
    location_summary: String(raw.location_summary || 'DEP1 · P1 · Rua A'),
    variants,
  };
}

export interface LocalMigrationPayload {
  warehouses?: Array<{ code: string; name: string; address?: string }>;
  floors?: Array<{ warehouse_code: string; code: string; name: string; description?: string }>;
  aisles?: Array<{ warehouse_code: string; floor_code: string; code: string; name: string; description?: string }>;
  barcodeLinks?: Array<{
    supplier_code: string;
    barcode: string;
    kind: 'UNIT' | 'BOX';
    multiplier?: number;
  }>;
}

export interface LocalMigrationSummary {
  warehousesSynced: number;
  floorsSynced: number;
  aislesSynced: number;
  barcodesLinked: number;
  skipped: number;
}

export const helenboxApi = {
  // Health check
  health: () =>
    apiRequest<{ status: string; service: string; architecture: string; timestamp: string }>('/health'),

  // Dashboard
  getDashboardSummary: () =>
    apiRequest<{
      totalProducts: number;
      totalVariants: number;
      totalBoxes: number;
      totalUnits: number;
      lowStockCount: number;
    }>('/api/dashboard/summary'),

  // Galpões -> Pisos -> Ruas
  getWarehouseStructure: () =>
    apiRequest<{ warehouses: Warehouse[]; floors: StorageFloor[]; aisles: StorageAisle[] }>(
      '/api/warehouses/structure'
    ),

  createWarehouse: (input: { code: string; name: string; address?: string }) =>
    apiRequest<Warehouse>('/api/warehouses', { method: 'POST', body: JSON.stringify(input) }),

  updateWarehouse: (id: string, input: { code?: string; name?: string; address?: string }) =>
    apiRequest<Warehouse>(`/api/warehouses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  deleteWarehouse: (id: string) =>
    apiRequest<void>(`/api/warehouses/${id}`, { method: 'DELETE' }),

  createFloor: (input: { warehouse_code: string; code: string; name: string; description?: string }) =>
    apiRequest<StorageFloor>('/api/warehouses/floors', { method: 'POST', body: JSON.stringify(input) }),

  updateFloor: (id: string, input: { code?: string; name?: string; description?: string | null }) =>
    apiRequest<StorageFloor>(`/api/warehouses/floors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  deleteFloor: (id: string) =>
    apiRequest<void>(`/api/warehouses/floors/${id}`, { method: 'DELETE' }),

  createAisle: (input: {
    warehouse_code: string;
    floor_code: string;
    code: string;
    name?: string;
    description?: string;
  }) => apiRequest<StorageAisle>('/api/warehouses/aisles', { method: 'POST', body: JSON.stringify(input) }),

  updateAisle: (id: string, input: { code?: string; name?: string; description?: string | null }) =>
    apiRequest<StorageAisle>(`/api/warehouses/aisles/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  deleteAisle: (id: string) =>
    apiRequest<void>(`/api/warehouses/aisles/${id}`, { method: 'DELETE' }),

  // Produtos
  listProducts: async (params?: {
    search?: string;
    category?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.category) qs.set('category', params.category);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const res = await apiRequest<{
      items: Record<string, unknown>[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`/api/products${qs.toString() ? `?${qs.toString()}` : ''}`);
    return {
      ...res,
      items: res.items.map(mapBackendProductToFrontend),
    };
  },

  listAllCatalog: async () => {
    const res = await apiRequest<{
      items: Record<string, unknown>[];
      total: number;
    }>('/api/products/catalog');
    return {
      total: res.total,
      items: res.items.map(mapBackendProductToFrontend),
    };
  },

  createProduct: async (product: Product & { variants: ProductVariant[] }) => {
    const barcodes: Array<{ barcode: string; kind: 'UNIT' | 'BOX'; multiplier: number }> = [];
    const seenBc = new Set<string>();
    for (const v of product.variants) {
      for (const code of getVariantUnitBarcodes(v)) {
        const key = `UNIT:${code.toLowerCase()}`;
        if (!seenBc.has(key)) {
          seenBc.add(key);
          barcodes.push({ barcode: code, kind: 'UNIT', multiplier: 1 });
        }
      }
      for (const code of getVariantBoxBarcodes(v)) {
        const key = `BOX:${code.toLowerCase()}`;
        if (!seenBc.has(key)) {
          seenBc.add(key);
          barcodes.push({ barcode: code, kind: 'BOX', multiplier: Math.max(2, v.units_per_box || 12) });
        }
      }
    }

    const body = {
      sku_helenbox: product.sku_helenbox,
      supplier_code: product.supplier_code,
      name_pt: product.name_pt,
      name_cn: product.name_cn || null,
      brand: product.brand || 'Helen Color',
      category: product.category,
      has_expiry: product.has_expiry,
      image_url: product.image_url || null,
      variants: product.variants.map((v) => ({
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
        floor_code: v.floor || 'P1',
        aisle_code: v.aisle || 'A',
        image_url: v.image_url || null,
      })),
      ...(barcodes.length > 0 ? { barcodes } : {}),
    };
    const res = await apiRequest<Record<string, unknown>>('/api/products', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return mapBackendProductToFrontend(res);
  },

  updateProduct: async (
    productId: string,
    payload: {
      name_pt?: string;
      supplier_code?: string;
      category?: string;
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
  ) => {
    const res = await apiRequest<Record<string, unknown>>(`/api/products/${productId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return mapBackendProductToFrontend(res);
  },

  deleteProduct: (productId: string) =>
    apiRequest<void>(`/api/products/${productId}`, { method: 'DELETE' }),

  deleteProductVariant: (productId: string, variantId: string) =>
    apiRequest<void>(`/api/products/${productId}/variants/${variantId}`, { method: 'DELETE' }),

  relocateVariant: (input: {
    variantId: string;
    warehouseCode: string;
    floorCode: string;
    aisleCode: string;
    quantityUnits?: number;
  }) =>
    apiRequest<{ previousAddress: string; newAddress: string }>('/api/products/relocate', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // Códigos de Barras N:M
  resolveBarcode: async (code: string) => {
    const res = await apiRequest<{
      scannedCode: string;
      isSharedAcrossProducts: boolean;
      matches: Array<{
        product: Record<string, unknown>;
        matchedVariants: Record<string, unknown>[];
        unitKind: 'UNIT' | 'BOX';
        multiplier: number;
        isExactVariantMatch: boolean;
      }>;
    }>(`/api/barcodes/resolve/${encodeURIComponent(code)}`);

    return {
      ...res,
      matches: res.matches.map((m) => {
        const hydratedProd = mapBackendProductToFrontend(m.product);
        const matchedIds = new Set(m.matchedVariants.map((v) => String(v.id)));
        return {
          product: hydratedProd,
          matchedVariants: hydratedProd.variants.filter((v) => matchedIds.has(v.id)),
          unitKind: m.unitKind,
          multiplier: m.multiplier,
          isExactVariantMatch: m.isExactVariantMatch,
        };
      }),
    };
  },

  linkBarcode: (input: {
    barcode: string;
    productId: string;
    variantId?: string | null;
    kind: 'UNIT' | 'BOX';
    multiplier?: number;
  }) =>
    apiRequest<{ record: unknown; product: Record<string, unknown> }>('/api/barcodes/link', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // Pedidos & Bipagem
  listOrders: (params?: { status?: OrderStatus; channel?: string; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.channel) qs.set('channel', params.channel);
    if (params?.search) qs.set('search', params.search);
    return apiRequest<Order[]>(`/api/orders${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  getMyActiveOrder: () => apiRequest<{ activeOrder: Order | null }>('/api/orders/me/active'),

  createOrder: (order: {
    order_number: string;
    channel: 'SHOPEE' | 'KYTE' | 'MANUAL';
    customer_name: string;
    seller_name?: string;
    raw_receipt_text?: string;
    items: Array<{
      variant_sku: string;
      product_name: string;
      collection_code?: string;
      color_code?: string;
      uom_type?: string;
      quantity_ordered: number;
    }>;
  }) => apiRequest<Order>('/api/orders', { method: 'POST', body: JSON.stringify(order) }),

  claimOrder: (orderId: string) =>
    apiRequest<Order>(`/api/orders/${orderId}/claim`, { method: 'POST' }),

  cancelPicking: (orderId: string) =>
    apiRequest<Order>(`/api/orders/${orderId}/cancel-picking`, { method: 'POST' }),

  scanOrderItem: (orderId: string, input: { itemId: string; incrementBy: number; scannedCode: string }) =>
    apiRequest<Order>(`/api/orders/${orderId}/scan`, { method: 'POST', body: JSON.stringify(input) }),

  decrementOrderItem: (orderId: string, itemId: string) =>
    apiRequest<Order>(`/api/orders/${orderId}/items/${itemId}/decrement`, { method: 'POST' }),

  removeOrderItem: (orderId: string, itemId: string) =>
    apiRequest<Order>(`/api/orders/${orderId}/items/${itemId}`, { method: 'DELETE' }),

  registerDivergence: (
    orderId: string,
    input: {
      scannedCode: string;
      divergenceType: 'NOT_IN_ORDER' | 'QUANTITY_EXCEEDED' | 'WRONG_COLOR' | 'OTHER';
      reason: string;
    }
  ) =>
    apiRequest<unknown>(`/api/orders/${orderId}/divergences`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  finalizeOrder: (orderId: string) =>
    apiRequest<Order>(`/api/orders/${orderId}/finalize`, { method: 'POST' }),

  changeOrderStatus: (orderId: string, status: OrderStatus) =>
    apiRequest<Order>(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Movimentações & Auditoria
  listMovements: (params?: { movementType?: string; search?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.movementType) qs.set('movementType', params.movementType);
    if (params?.search) qs.set('search', params.search);
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return apiRequest<{
      items: StockMovement[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      totals: { totalInUnits: number; totalOutUnits: number; totalTransfers: number };
    }>(`/api/movements${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  listAuditLogs: (params?: { category?: string; search?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    return apiRequest<{
      items: ActionAuditLog[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`/api/audit-logs${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  // Migração 1-clique do cache do celular para o banco
  migrateLocalPhoneData: (payload: LocalMigrationPayload) =>
    apiRequest<LocalMigrationSummary>('/api/sync/local-migration', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
