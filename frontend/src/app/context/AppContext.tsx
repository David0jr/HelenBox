import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  helenboxApi,
  isBackendApiEnabled,
  API_BASE_URL,
  type LocalMigrationPayload,
  type LocalMigrationSummary,
} from '../../shared/api/helenboxApi';
import { getVariantUnitBarcodes, getVariantBoxBarcodes } from '../../shared/lib/barcodeLookup';
import type {
  Product,
  ProductVariant,
  ProductUom,
  Warehouse,
  StorageFloor,
  StorageAisle,
  StorageShelf,
  TeamMember,
  ActionAuditLog,
  Order,
  SupplierInvoice,
  InvoiceItem,
} from '../../shared/types';
import {
  INITIAL_PRODUCTS,
  INITIAL_ORDERS,
  INITIAL_WAREHOUSES,
  INITIAL_TEAM_MEMBERS,
  INITIAL_LOGS,
  INITIAL_INVOICES,
} from '../../shared/mockData';
import { useAuth } from '../../features/auth';
import { loadKyteCatalogProducts, mergeCatalogWithKyte } from '../../shared/lib/kyteCatalogLoader';

interface ProductsDeltaStorage {
  added: (Product & { variants: ProductVariant[] })[];
  updatedById: Record<string, Product & { variants: ProductVariant[] }>;
  deletedIds: string[];
}

const PRODUCTS_DELTA_KEY = 'helenbox_products_delta_v5';

const readProductsDelta = (): ProductsDeltaStorage => {
  try {
    const raw = localStorage.getItem(PRODUCTS_DELTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        added: Array.isArray(parsed.added) ? parsed.added : [],
        updatedById: parsed.updatedById && typeof parsed.updatedById === 'object' ? parsed.updatedById : {},
        deletedIds: Array.isArray(parsed.deletedIds) ? parsed.deletedIds : [],
      };
    }
  } catch {
    // ignore
  }
  return { added: [], updatedById: {}, deletedIds: [] };
};

const writeProductsDelta = (delta: ProductsDeltaStorage) => {
  try {
    localStorage.setItem(PRODUCTS_DELTA_KEY, JSON.stringify(delta));
  } catch {
    // ignore storage quota errors
  }
};

export interface InvoiceImportProcessResult {
  matchedCount: number;
  totalPieces: number;
  totalBoxes: number;
  newItems: InvoiceItem[];
  firstInvoiceId: string;
}

export interface InvoiceConfirmFeedResult {
  fedCount: number;
  fedPiecesTotal: number;
  fedBoxesTotal: number;
  pendingNewSkusCount: number;
}

interface AppContextValue {
  // Backend Connectivity & Local Phone Migration
  backendStatus: 'LOCAL' | 'CONNECTED' | 'OFFLINE';
  backendUrl: string;
  isSyncingBackend: boolean;
  refreshFromBackend: () => Promise<boolean>;
  syncLocalPhoneDataToBackend: () => Promise<LocalMigrationSummary>;

  // Theme
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Warehouses & Storage Locations CRUD
  warehouses: Warehouse[];
  currentWarehouse: Warehouse;
  setCurrentWarehouse: (warehouse: Warehouse) => void;
  addWarehouse: (warehouse: Omit<Warehouse, 'id'> | Warehouse) => void;
  updateWarehouse: (warehouse: Warehouse) => void;
  deleteWarehouse: (warehouseId: string) => void;

  storageFloors: StorageFloor[];
  addStorageFloor: (floor: Omit<StorageFloor, 'id'> | StorageFloor) => void;
  updateStorageFloor: (floor: StorageFloor) => void;
  deleteStorageFloor: (floorId: string) => void;

  storageAisles: StorageAisle[];
  addStorageAisle: (aisle: Omit<StorageAisle, 'id'> | StorageAisle) => void;
  updateStorageAisle: (aisle: StorageAisle) => void;
  deleteStorageAisle: (aisleId: string) => void;

  storageShelves: StorageShelf[];
  addStorageShelf: (shelf: Omit<StorageShelf, 'id'> | StorageShelf) => void;
  updateStorageShelf: (shelf: StorageShelf) => void;
  deleteStorageShelf: (shelfId: string) => void;

  // Products CRUD & Orders
  products: (Product & { variants: ProductVariant[] })[];
  addProduct: (
    newProduct: Product & { variants: ProductVariant[] },
    options?: { fromPendingInvoice?: boolean }
  ) => void;
  updateProduct: (updatedProduct: Product & { variants: ProductVariant[] }) => void;
  linkBarcodeToProduct: (
    productId: string,
    barcode: string,
    options?: {
      variantId?: string;
      applyToAllVariants?: boolean;
      targetType?: 'UNIT' | 'BOX';
      boxMultiplier?: number;
    }
  ) => (Product & { variants: ProductVariant[] }) | null;
  deleteProduct: (productId: string) => void;
  deleteProductVariant: (productId: string, variantId: string) => void;
  relocateProductVariant: (
    variantId: string,
    target: { warehouse_code: string; floor?: string; aisle: string; shelf?: string; level?: string }
  ) => void;
  orders: Order[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  activePickingOrderId: string | null;
  setActivePickingOrderId: React.Dispatch<React.SetStateAction<string | null>>;

  // Invoices CRUD & Conferência / Confirmação
  invoices: SupplierInvoice[];
  setInvoices: React.Dispatch<React.SetStateAction<SupplierInvoice[]>>;
  findProductBySku: (
    sku: string
  ) => { product: Product & { variants: ProductVariant[] }; variant: ProductVariant } | null;
  processImportedInvoices: (imported: SupplierInvoice[]) => InvoiceImportProcessResult;
  toggleCheckInvoiceItem: (invoiceId: string, itemId: string, customCheckedQty?: number) => void;
  checkAllInvoiceItems: (invoiceId: string, checked: boolean) => void;
  feedProductStockFromInvoiceItem: (invoiceId: string, itemId: string) => void;
  confirmAndFeedInvoiceToSystem: (invoiceId: string) => InvoiceConfirmFeedResult;
  updateInvoiceHeader: (invoiceId: string, updates: Partial<SupplierInvoice>) => void;
  deleteInvoice: (invoiceId: string) => void;
  addInvoiceItem: (invoiceId: string, newItem: Omit<InvoiceItem, 'id' | 'invoice_id'>) => void;
  updateInvoiceItem: (invoiceId: string, itemId: string, updates: Partial<InvoiceItem>) => void;
  deleteInvoiceItem: (invoiceId: string, itemId: string) => void;
  pendingInvoiceItems: InvoiceItem[];
  setPendingInvoiceItems: React.Dispatch<React.SetStateAction<InvoiceItem[]>>;

  // Team & Logs
  teamMembers: TeamMember[];
  setTeamMembers: React.Dispatch<React.SetStateAction<TeamMember[]>>;
  logs: ActionAuditLog[];
  setLogs: React.Dispatch<React.SetStateAction<ActionAuditLog[]>>;

  // Actions
  handleRelocateSuccess: (newLocation: string, qty: number, productName?: string) => void;
  handleUpdateMember: (updated: TeamMember) => void;
  handleAddMember: (newMember: TeamMember) => void;
  handleDeleteMember: (memberId: string) => void;

  // Modals
  relocateTarget: {
    isOpen: boolean;
    productName: string;
    variant?: ProductVariant;
  };
  openRelocateModal: (product?: Product & { variants?: ProductVariant[] }, variant?: ProductVariant) => void;
  closeRelocateModal: () => void;

  labelModalTarget: {
    isOpen: boolean;
    productName: string;
    variant?: ProductVariant;
    uom?: ProductUom;
  };
  openLabelModal: (product: Product & { variants?: ProductVariant[] }, variant?: ProductVariant, uom?: ProductUom) => void;
  closeLabelModal: () => void;

  detailModalTarget: {
    isOpen: boolean;
    product: (Product & { variants: ProductVariant[] }) | null;
    variant?: ProductVariant;
  };
  openDetailModal: (product: Product & { variants?: ProductVariant[] }, variant?: ProductVariant) => void;
  closeDetailModal: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function matchSkuInProducts(
  productsList: (Product & { variants: ProductVariant[] })[],
  rawSku: string
): { product: Product & { variants: ProductVariant[] }; variant: ProductVariant } | null {
  const target = rawSku.trim().toUpperCase();
  if (!target) return null;

  for (const prod of productsList) {
    for (const v of prod.variants) {
      if (v.variant_sku.trim().toUpperCase() === target) {
        return { product: prod, variant: v };
      }
    }
    if (
      prod.sku_helenbox.trim().toUpperCase() === target ||
      prod.supplier_code.trim().toUpperCase() === target
    ) {
      return { product: prod, variant: prod.variants[0] };
    }
  }
  return null;
}

function recalculateInvoiceTotals(inv: SupplierInvoice): SupplierInvoice {
  const totalItems = inv.items.length;
  const totalPieces = inv.items.reduce((acc, it) => acc + (it.quantity_pcs || 0), 0);
  const ownBoxes = inv.items.reduce((acc, it) => acc + (it.master_boxes || 0), 0);
  const hasMixed = inv.items.some((it) => it.is_mixed_box);
  const mixedBoxes = inv.mixed_boxes !== undefined ? inv.mixed_boxes : hasMixed ? 1 : 0;
  const totalBoxes = ownBoxes + mixedBoxes;

  const allFed = totalItems > 0 && inv.items.every((it) => it.stock_fed);

  return {
    ...inv,
    total_items: totalItems,
    total_pieces: totalPieces,
    own_boxes: ownBoxes,
    mixed_boxes: mixedBoxes,
    total_boxes: totalBoxes,
    status: allFed ? 'RECONCILED' : inv.status === 'RECONCILED' ? 'PENDING' : inv.status,
  };
}

const DEFAULT_FLOORS: StorageFloor[] = [
  { id: 'floor-dep1-p1', warehouse_code: 'DEP1', code: 'P1', name: 'Piso 1', description: 'Térreo — Giro Rápido' },
  { id: 'floor-dep1-p2', warehouse_code: 'DEP1', code: 'P2', name: 'Piso 2', description: 'Estoque & Coleções' },
  { id: 'floor-dep1-p3', warehouse_code: 'DEP1', code: 'P3', name: 'Piso 3', description: 'Caixas Master & Reserva' },
  { id: 'floor-dep2-p1', warehouse_code: 'DEP2', code: 'P1', name: 'Piso 1', description: 'Expedição Shopee' },
  { id: 'floor-dep2-p2', warehouse_code: 'DEP2', code: 'P2', name: 'Piso 2', description: 'Pulmão & Reserva' },
  { id: 'floor-dep3-p1', warehouse_code: 'DEP3', code: 'P1', name: 'Piso 1', description: 'Área de Loja' },
];

const DEFAULT_AISLES: StorageAisle[] = [
  { id: 'aisle-dep1-p1-a', warehouse_code: 'DEP1', floor_code: 'P1', code: 'A', name: 'Rua A', description: 'Esmaltes & Cuidados' },
  { id: 'aisle-dep1-p1-b', warehouse_code: 'DEP1', floor_code: 'P1', code: 'B', name: 'Rua B', description: 'Esmaltes em Gel' },
  { id: 'aisle-dep1-p1-c', warehouse_code: 'DEP1', floor_code: 'P1', code: 'C', name: 'Rua C', description: 'Géis Construtores' },
  { id: 'aisle-dep1-p1-d', warehouse_code: 'DEP1', floor_code: 'P1', code: 'D', name: 'Rua D', description: 'Pincéis & Lixas' },
  { id: 'aisle-dep1-p1-e', warehouse_code: 'DEP1', floor_code: 'P1', code: 'E', name: 'Rua E', description: 'Preparadores' },
  { id: 'aisle-dep1-p2-a', warehouse_code: 'DEP1', floor_code: 'P2', code: 'A', name: 'Rua A', description: 'Cílios & Lash' },
  { id: 'aisle-dep1-p2-b', warehouse_code: 'DEP1', floor_code: 'P2', code: 'B', name: 'Rua B', description: 'Coleções Sazonais' },
  { id: 'aisle-dep1-p2-c', warehouse_code: 'DEP1', floor_code: 'P2', code: 'C', name: 'Rua C', description: 'Equipamentos' },
  { id: 'aisle-dep1-p3-a', warehouse_code: 'DEP1', floor_code: 'P3', code: 'A', name: 'Rua A', description: 'Caixas Master' },
  { id: 'aisle-dep1-p3-b', warehouse_code: 'DEP1', floor_code: 'P3', code: 'B', name: 'Rua B', description: 'Embalagens' },
  { id: 'aisle-dep2-p1-a', warehouse_code: 'DEP2', floor_code: 'P1', code: 'A', name: 'Rua A', description: 'Separação Rápida' },
  { id: 'aisle-dep2-p1-b', warehouse_code: 'DEP2', floor_code: 'P1', code: 'B', name: 'Rua B', description: 'Cabines & Motores' },
  { id: 'aisle-dep2-p2-a', warehouse_code: 'DEP2', floor_code: 'P2', code: 'A', name: 'Rua A', description: 'Estoque Reserva' },
  { id: 'aisle-dep3-p1-a', warehouse_code: 'DEP3', floor_code: 'P1', code: 'A', name: 'Rua A', description: 'Balcão & Vitrine' },
];

const DEFAULT_SHELVES: StorageShelf[] = [
  { id: 'shelf-dep1-a-01', warehouse_code: 'DEP1', aisle_code: 'A', code: '01', name: 'Armário 01', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-a-02', warehouse_code: 'DEP1', aisle_code: 'A', code: '02', name: 'Armário 02', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-a-03', warehouse_code: 'DEP1', aisle_code: 'A', code: '03', name: 'Armário 03', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-a-04', warehouse_code: 'DEP1', aisle_code: 'A', code: '04', name: 'Armário 04', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-b-01', warehouse_code: 'DEP1', aisle_code: 'B', code: '01', name: 'Armário 01', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-b-02', warehouse_code: 'DEP1', aisle_code: 'B', code: '02', name: 'Armário 02', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-b-03', warehouse_code: 'DEP1', aisle_code: 'B', code: '03', name: 'Armário 03', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-b-04', warehouse_code: 'DEP1', aisle_code: 'B', code: '04', name: 'Armário 04', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-c-01', warehouse_code: 'DEP1', aisle_code: 'C', code: '01', name: 'Armário 01', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-c-02', warehouse_code: 'DEP1', aisle_code: 'C', code: '02', name: 'Armário 02', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-d-01', warehouse_code: 'DEP1', aisle_code: 'D', code: '01', name: 'Armário 01', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-d-02', warehouse_code: 'DEP1', aisle_code: 'D', code: '02', name: 'Armário 02', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-e-01', warehouse_code: 'DEP1', aisle_code: 'E', code: '01', name: 'Armário 01', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-e-02', warehouse_code: 'DEP1', aisle_code: 'E', code: '02', name: 'Armário 02', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep1-e-03', warehouse_code: 'DEP1', aisle_code: 'E', code: '03', name: 'Armário 03', levels: ['N1', 'N2', 'N3'] },
  { id: 'shelf-dep2-a-01', warehouse_code: 'DEP2', aisle_code: 'A', code: '01', name: 'Armário 01', levels: ['N1', 'N2'] },
  { id: 'shelf-dep2-b-01', warehouse_code: 'DEP2', aisle_code: 'B', code: '01', name: 'Armário 01', levels: ['N1', 'N2'] },
];

export const AppContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, updateUserProfile } = useAuth();

  // Backend Connectivity State
  const [backendStatus, setBackendStatus] = useState<'LOCAL' | 'CONNECTED' | 'OFFLINE'>(() =>
    isBackendApiEnabled() ? 'OFFLINE' : 'LOCAL'
  );
  const [isSyncingBackend, setIsSyncingBackend] = useState(false);
  const [syncErrorBanner, setSyncErrorBanner] = useState<string | null>(null);
  const backendConnectedRef = useRef(false);

  const isUuidLike = (val?: string | null) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  const reportDbSyncError = useCallback((action: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Falha de comunicação com o servidor.';
    console.error(`[HelenBox DB] ${action}:`, err);
    setSyncErrorBanner(`Erro ao salvar (${action}): ${msg}`);
    setTimeout(() => {
      setSyncErrorBanner((prev) => (prev && prev.includes(action) ? null : prev));
    }, 6000);
  }, []);

  // Theme state
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('helenbox_theme') as 'light' | 'dark') || 'light';
  });

  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
    localStorage.setItem('helenbox_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  // Warehouses state & persistence
  const [warehouses, setWarehouses] = useState<Warehouse[]>(() => {
    try {
      const saved = localStorage.getItem('helenbox_warehouses_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return INITIAL_WAREHOUSES;
  });

  const [currentWarehouse, setCurrentWarehouse] = useState<Warehouse>(
    () => warehouses[0] || INITIAL_WAREHOUSES[0]
  );

  useEffect(() => {
    try {
      localStorage.setItem('helenbox_warehouses_v2', JSON.stringify(warehouses));
    } catch {
      // ignore
    }
  }, [warehouses]);

  // Storage Floors, Aisles & Shelves state & persistence
  const [storageFloors, setStorageFloors] = useState<StorageFloor[]>(() => {
    try {
      const saved = localStorage.getItem('helenbox_storage_floors_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_FLOORS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('helenbox_storage_floors_v1', JSON.stringify(storageFloors));
    } catch {
      // ignore
    }
  }, [storageFloors]);

  const [storageAisles, setStorageAisles] = useState<StorageAisle[]>(() => {
    try {
      const saved = localStorage.getItem('helenbox_storage_aisles_v3');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((a: StorageAisle) => ({
            ...a,
            floor_code: a.floor_code || 'P1',
          }));
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_AISLES;
  });

  useEffect(() => {
    try {
      localStorage.setItem('helenbox_storage_aisles_v3', JSON.stringify(storageAisles));
    } catch {
      // ignore
    }
  }, [storageAisles]);

  const [storageShelves, setStorageShelves] = useState<StorageShelf[]>(() => {
    try {
      const saved = localStorage.getItem('helenbox_storage_shelves_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_SHELVES;
  });

  useEffect(() => {
    try {
      localStorage.setItem('helenbox_storage_shelves_v2', JSON.stringify(storageShelves));
    } catch {
      // ignore
    }
  }, [storageShelves]);

  const addWarehouse = (w: Omit<Warehouse, 'id'> | Warehouse) => {
    const id = 'id' in w && w.id ? w.id : `wh-${Date.now()}`;
    const newWh: Warehouse = { ...w, id };
    setWarehouses((prev) => [...prev, newWh]);
    // Seed Piso 1 and Rua A automatically for new warehouses
    setStorageFloors((prev) => {
      if (prev.some((f) => f.warehouse_code === newWh.code)) return prev;
      return [
        ...prev,
        {
          id: `floor-${newWh.code.toLowerCase()}-p1-${Date.now()}`,
          warehouse_code: newWh.code,
          code: 'P1',
          name: 'Piso 1',
        },
      ];
    });
    setStorageAisles((prev) => {
      if (prev.some((a) => a.warehouse_code === newWh.code)) return prev;
      return [
        ...prev,
        {
          id: `aisle-${newWh.code.toLowerCase()}-p1-a-${Date.now()}`,
          warehouse_code: newWh.code,
          floor_code: 'P1',
          code: 'A',
          name: 'Rua A',
          description: 'Geral',
        },
      ];
    });
    if (isBackendApiEnabled() && backendConnectedRef.current) {
      helenboxApi
        .createWarehouse({ code: newWh.code, name: newWh.name, address: newWh.address })
        .then(async (created) => {
          // Recarrega estrutura real do banco para substituir IDs temporários de galpão, P1 e Rua A pelos UUIDs reais
          const structure = await helenboxApi.getWarehouseStructure();
          setWarehouses(structure.warehouses);
          setStorageFloors(structure.floors);
          setStorageAisles(structure.aisles);
          setCurrentWarehouse(structure.warehouses.find((w) => w.id === created.id) || created);
        })
        .catch((err) => reportDbSyncError('Criar galpão', err));
    }
  };

  const updateWarehouse = (updated: Warehouse) => {
    const prevWh = warehouses.find((w) => w.id === updated.id);
    setWarehouses((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
    if (currentWarehouse.id === updated.id) {
      setCurrentWarehouse(updated);
    }
    if (prevWh && prevWh.code !== updated.code) {
      setStorageFloors((prev) =>
        prev.map((f) => (f.warehouse_code === prevWh.code ? { ...f, warehouse_code: updated.code } : f))
      );
      setStorageAisles((prev) =>
        prev.map((a) => (a.warehouse_code === prevWh.code ? { ...a, warehouse_code: updated.code } : a))
      );
      setProducts((prev) =>
        prev.map((p) => {
          const hasMatch = p.variants.some((v) => v.warehouse_code === prevWh.code);
          if (!hasMatch) return p;
          const nextVariants = p.variants.map((v) =>
            v.warehouse_code === prevWh.code ? { ...v, warehouse_code: updated.code } : v
          );
          const firstV = nextVariants[0];
          return {
            ...p,
            variants: nextVariants,
            location_summary: firstV
              ? `${firstV.warehouse_code} · ${firstV.floor || 'P1'} · Rua ${firstV.aisle || 'A'}`
              : p.location_summary,
          };
        })
      );
    }
    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(updated.id)) {
      helenboxApi
        .updateWarehouse(updated.id, {
          code: updated.code,
          name: updated.name,
          address: updated.address,
        })
        .then((saved) => {
          setWarehouses((prev) => prev.map((w) => (w.id === saved.id ? saved : w)));
          setCurrentWarehouse((prev) => (prev.id === saved.id ? saved : prev));
        })
        .catch((err) => reportDbSyncError('Editar galpão', err));
    }
  };

  const deleteWarehouse = (warehouseId: string) => {
    const targetWh = warehouses.find((w) => w.id === warehouseId);
    setWarehouses((prev) => {
      const remaining = prev.filter((w) => w.id !== warehouseId);
      if (currentWarehouse.id === warehouseId && remaining.length > 0) {
        setCurrentWarehouse(remaining[0]);
      }
      return remaining;
    });
    if (targetWh) {
      setStorageFloors((prev) => prev.filter((f) => f.warehouse_code !== targetWh.code));
      setStorageAisles((prev) => prev.filter((a) => a.warehouse_code !== targetWh.code));
    }
    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(warehouseId)) {
      helenboxApi
        .deleteWarehouse(warehouseId)
        .catch((err) => reportDbSyncError('Excluir galpão', err));
    }
  };

  const addStorageFloor = (f: Omit<StorageFloor, 'id'> | StorageFloor) => {
    const id = 'id' in f && f.id ? f.id : `floor-${Date.now()}`;
    const newFloor: StorageFloor = { ...f, id };
    setStorageFloors((prev) => [...prev, newFloor]);
    if (isBackendApiEnabled() && backendConnectedRef.current) {
      helenboxApi
        .createFloor({
          warehouse_code: newFloor.warehouse_code,
          code: newFloor.code,
          name: newFloor.name,
          description: newFloor.description,
        })
        .then((created) => {
          setStorageFloors((prev) => prev.map((item) => (item.id === id ? created : item)));
        })
        .catch((err) => reportDbSyncError('Criar andar', err));
    }
  };

  const updateStorageFloor = (updated: StorageFloor) => {
    const prevFloor = storageFloors.find((f) => f.id === updated.id);
    setStorageFloors((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
    if (prevFloor && prevFloor.code !== updated.code) {
      setStorageAisles((prev) =>
        prev.map((a) =>
          a.warehouse_code === prevFloor.warehouse_code && a.floor_code === prevFloor.code
            ? { ...a, floor_code: updated.code }
            : a
        )
      );
      setProducts((prev) =>
        prev.map((p) => {
          const hasMatch = p.variants.some(
            (v) => v.warehouse_code === prevFloor.warehouse_code && (v.floor || 'P1') === prevFloor.code
          );
          if (!hasMatch) return p;
          const nextVariants = p.variants.map((v) =>
            v.warehouse_code === prevFloor.warehouse_code && (v.floor || 'P1') === prevFloor.code
              ? { ...v, floor: updated.code }
              : v
          );
          const firstV = nextVariants[0];
          return {
            ...p,
            variants: nextVariants,
            location_summary: firstV
              ? `${firstV.warehouse_code} · ${firstV.floor || 'P1'} · Rua ${firstV.aisle || 'A'}`
              : p.location_summary,
          };
        })
      );
    }
    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(updated.id)) {
      helenboxApi
        .updateFloor(updated.id, {
          code: updated.code,
          name: updated.name,
          description: updated.description ?? null,
        })
        .then((saved) => {
          setStorageFloors((prev) => prev.map((f) => (f.id === saved.id ? saved : f)));
        })
        .catch((err) => reportDbSyncError('Editar andar', err));
    }
  };

  const deleteStorageFloor = (floorId: string) => {
    const targetFloor = storageFloors.find((f) => f.id === floorId);
    setStorageFloors((prev) => prev.filter((f) => f.id !== floorId));
    if (targetFloor) {
      setStorageAisles((prev) =>
        prev.filter((a) => !(a.warehouse_code === targetFloor.warehouse_code && a.floor_code === targetFloor.code))
      );
    }
    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(floorId)) {
      helenboxApi
        .deleteFloor(floorId)
        .catch((err) => reportDbSyncError('Excluir andar', err));
    }
  };

  const addStorageAisle = (a: Omit<StorageAisle, 'id'> | StorageAisle) => {
    const id = 'id' in a && a.id ? a.id : `aisle-${Date.now()}`;
    const newAisle: StorageAisle = { ...a, floor_code: a.floor_code || 'P1', id };
    setStorageAisles((prev) => [...prev, newAisle]);
    if (isBackendApiEnabled() && backendConnectedRef.current) {
      helenboxApi
        .createAisle({
          warehouse_code: newAisle.warehouse_code,
          floor_code: newAisle.floor_code || 'P1',
          code: newAisle.code,
          name: newAisle.name,
          description: newAisle.description,
        })
        .then((created) => {
          setStorageAisles((prev) => prev.map((item) => (item.id === id ? created : item)));
        })
        .catch((err) => reportDbSyncError('Criar rua', err));
    }
  };

  const updateStorageAisle = (updated: StorageAisle) => {
    const prevAisle = storageAisles.find((a) => a.id === updated.id);
    setStorageAisles((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    if (prevAisle && prevAisle.code !== updated.code) {
      setProducts((prev) =>
        prev.map((p) => {
          const hasMatch = p.variants.some(
            (v) =>
              v.warehouse_code === prevAisle.warehouse_code &&
              (v.floor || 'P1') === (prevAisle.floor_code || 'P1') &&
              (v.aisle || 'A') === prevAisle.code
          );
          if (!hasMatch) return p;
          const nextVariants = p.variants.map((v) =>
            v.warehouse_code === prevAisle.warehouse_code &&
            (v.floor || 'P1') === (prevAisle.floor_code || 'P1') &&
            (v.aisle || 'A') === prevAisle.code
              ? { ...v, aisle: updated.code }
              : v
          );
          const firstV = nextVariants[0];
          return {
            ...p,
            variants: nextVariants,
            location_summary: firstV
              ? `${firstV.warehouse_code} · ${firstV.floor || 'P1'} · Rua ${firstV.aisle || 'A'}`
              : p.location_summary,
          };
        })
      );
    }
    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(updated.id)) {
      helenboxApi
        .updateAisle(updated.id, {
          code: updated.code,
          name: updated.name,
          description: updated.description ?? null,
        })
        .then((saved) => {
          setStorageAisles((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
        })
        .catch((err) => reportDbSyncError('Editar rua', err));
    }
  };

  const deleteStorageAisle = (aisleId: string) => {
    const targetAisle = storageAisles.find((a) => a.id === aisleId);
    setStorageAisles((prev) => prev.filter((a) => a.id !== aisleId));
    if (targetAisle) {
      setStorageShelves((prev) =>
        prev.filter((s) => !(s.warehouse_code === targetAisle.warehouse_code && s.aisle_code === targetAisle.code))
      );
    }
    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(aisleId)) {
      helenboxApi
        .deleteAisle(aisleId)
        .catch((err) => reportDbSyncError('Excluir rua', err));
    }
  };

  const addStorageShelf = (s: Omit<StorageShelf, 'id'> | StorageShelf) => {
    const id = 'id' in s && s.id ? s.id : `shelf-${Date.now()}`;
    const newShelf: StorageShelf = { ...s, id };
    setStorageShelves((prev) => [...prev, newShelf]);
  };

  const updateStorageShelf = (updated: StorageShelf) => {
    setStorageShelves((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const deleteStorageShelf = (shelfId: string) => {
    setStorageShelves((prev) => prev.filter((s) => s.id !== shelfId));
  };

  // Products Store: Em modo conectado ao backend, carrega 100% do PostgreSQL (UUIDs reais e estoque real).
  // Em modo local (sem VITE_API_URL), usa INITIAL_PRODUCTS + catálogo Kyte + delta localStorage.
  const [products, setProducts] = useState<(Product & { variants: ProductVariant[] })[]>(() => {
    if (isBackendApiEnabled()) return [];
    const delta = readProductsDelta();
    const deletedSet = new Set(delta.deletedIds);
    return mergeCatalogWithKyte([...delta.added, ...INITIAL_PRODUCTS], [], deletedSet, delta.updatedById);
  });

  useEffect(() => {
    if (isBackendApiEnabled()) return;
    let active = true;
    loadKyteCatalogProducts().then((kyteProducts) => {
      if (!active || kyteProducts.length === 0) return;
      const delta = readProductsDelta();
      const deletedSet = new Set(delta.deletedIds);
      setProducts((prev) => mergeCatalogWithKyte(prev, kyteProducts, deletedSet, delta.updatedById));
    });
    return () => {
      active = false;
    };
  }, []);

  // Invoices state with persistence
  const [invoices, setInvoices] = useState<SupplierInvoice[]>(() => {
    if (isBackendApiEnabled()) return [];
    try {
      const saved = localStorage.getItem('helenbox_invoices_v4');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return INITIAL_INVOICES;
  });

  useEffect(() => {
    if (isBackendApiEnabled()) return;
    try {
      localStorage.setItem('helenbox_invoices_v4', JSON.stringify(invoices));
    } catch {
      // ignore storage quota errors
    }
  }, [invoices]);

  // Queue of new items from Invoice sent to NewProductPage
  const [pendingInvoiceItems, setPendingInvoiceItems] = useState<InvoiceItem[]>(() => {
    try {
      const saved = sessionStorage.getItem('helenbox_pending_invoice_items');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('helenbox_pending_invoice_items', JSON.stringify(pendingInvoiceItems));
    } catch {
      // ignore
    }
  }, [pendingInvoiceItems]);

  const findProductBySku = useCallback(
    (sku: string) => {
      return matchSkuInProducts(products, sku);
    },
    [products]
  );

  // ============================================================================
  // CRUD DE PRODUTOS
  // ============================================================================
  const addProduct = (
    newProd: Product & { variants: ProductVariant[] },
    options?: { fromPendingInvoice?: boolean }
  ) => {
    const isFromInvoice = Boolean(options?.fromPendingInvoice);

    // Se veio do pré-cadastro de um Invoice pendente, cadastra o SKU no catálogo com estoque 0
    // para que o estoque só seja alimentado quando o usuário clicar em "Confirmar e Alimentar Sistema" no Invoice.
    const productToSave: Product & { variants: ProductVariant[] } = isFromInvoice
      ? {
          ...newProd,
          total_stock_units: 0,
          variants: newProd.variants.map((v) => ({
            ...v,
            stock_units: 0,
            qty_original: 0,
            boxes_count: 0,
          })),
        }
      : newProd;

    setProducts((prev) => [productToSave, ...prev]);
    const delta = readProductsDelta();
    delta.added = [productToSave, ...delta.added.filter((p) => p.id !== productToSave.id)];
    delta.deletedIds = delta.deletedIds.filter((id) => id !== productToSave.id);
    writeProductsDelta(delta);

    if (isBackendApiEnabled() && backendConnectedRef.current) {
      helenboxApi
        .createProduct(productToSave)
        .then((created) => {
          setProducts((prev) => prev.map((p) => (p.id === productToSave.id ? created : p)));
        })
        .catch((err) => reportDbSyncError('Cadastrar produto', err));
    }

    const candidateSkus = new Set(
      [
        productToSave.supplier_code,
        productToSave.sku_helenbox,
        ...productToSave.variants.map((v) => v.variant_sku),
      ]
        .filter(Boolean)
        .map((s) => s.trim().toUpperCase())
    );

    const newVariantId = productToSave.variants[0]?.id || `var-${productToSave.id}-0`;

    // Vincular o SKU recém-cadastrado nos itens de Invoice correspondentes (mantendo stock_fed: false até o usuário confirmar no Invoice)
    setInvoices((prevInvoices) =>
      prevInvoices.map((inv) => {
        let changed = false;
        const updatedItems = inv.items.map((it) => {
          if (candidateSkus.has(it.supplier_code.trim().toUpperCase())) {
            changed = true;
            return {
              ...it,
              matched_variant_id: newVariantId,
              stock_fed: it.stock_fed ?? false,
            };
          }
          return it;
        });
        if (!changed) return inv;
        return recalculateInvoiceTotals({
          ...inv,
          items: updatedItems,
        });
      })
    );

    setPendingInvoiceItems((prev) =>
      prev.filter((it) => !candidateSkus.has(it.supplier_code.trim().toUpperCase()))
    );

    const newLog: ActionAuditLog = {
      id: `log-${Date.now()}`,
      user_name: user?.name || 'Administrador',
      action_type: 'CREATE_PRODUCT',
      location: productToSave.location_summary || 'Galpão 1',
      details: isFromInvoice
        ? `Cadastrou o novo SKU ${productToSave.sku_helenbox} (${productToSave.name_pt}) no catálogo. Aguardando confirmação no Invoice para alimentar estoque.`
        : `Cadastrou o produto ${productToSave.name_pt} (SKU: ${productToSave.sku_helenbox} / Fornecedor: ${productToSave.supplier_code})`,
      created_at: 'Agora mesmo',
    };
    setLogs((prev) => [newLog, ...prev]);
  };

  const updateProduct = (updatedProd: Product & { variants: ProductVariant[] }) => {
    const recalculatedTotal = updatedProd.variants.reduce((acc, v) => acc + (v.stock_units || 0), 0);
    const firstVar = updatedProd.variants[0];
    const locSummary = firstVar
      ? `${firstVar.warehouse_code || 'DEP1'} · ${firstVar.floor || 'P1'} · Rua ${firstVar.aisle || 'A'}`
      : updatedProd.location_summary;

    const normalizedProd: Product & { variants: ProductVariant[] } = {
      ...updatedProd,
      variants_count: updatedProd.variants.length,
      total_stock_units: recalculatedTotal,
      location_summary: locSummary,
    };

    const prevProd = products.find((p) => p.id === normalizedProd.id);

    setProducts((prev) => prev.map((p) => (p.id === normalizedProd.id ? normalizedProd : p)));
    if (!isBackendApiEnabled()) {
      const delta = readProductsDelta();
      delta.updatedById[normalizedProd.id] = normalizedProd;
      writeProductsDelta(delta);
    }

    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(normalizedProd.id)) {
      const unitCodes = firstVar ? getVariantUnitBarcodes(firstVar) : [];
      const boxCodes = firstVar ? getVariantBoxBarcodes(firstVar) : [];

      // Envia todas as variações que foram modificadas (ou a primeira variação se nenhuma diferir)
      const prevVarMap = new Map((prevProd?.variants || []).map((v) => [v.id, v]));
      const changedVariants = normalizedProd.variants.filter((v) => {
        if (!isUuidLike(v.id)) return false;
        const old = prevVarMap.get(v.id);
        if (!old) return true;
        return (
          old.variant_sku !== v.variant_sku ||
          old.aroma_flavor !== v.aroma_flavor ||
          old.packaging_info !== v.packaging_info ||
          old.stock_units !== v.stock_units ||
          old.boxes_count !== v.boxes_count ||
          old.units_per_box !== v.units_per_box ||
          Boolean(old.is_mixed_box) !== Boolean(v.is_mixed_box) ||
          old.box_numbers !== v.box_numbers ||
          old.warehouse_code !== v.warehouse_code ||
          old.floor !== v.floor ||
          old.aisle !== v.aisle
        );
      });

      const variantsPayload = (changedVariants.length > 0 ? changedVariants : firstVar && isUuidLike(firstVar.id) ? [firstVar] : []).map(
        (v) => ({
          id: v.id,
          variant_sku: v.variant_sku,
          aroma_flavor: v.aroma_flavor || null,
          packaging_info: v.packaging_info || null,
          stock_units: v.stock_units,
          boxes_count: v.boxes_count,
          units_per_box: v.units_per_box,
          is_mixed_box: Boolean(v.is_mixed_box),
          box_numbers: v.box_numbers || null,
          warehouse_code: v.warehouse_code,
          floor_code: v.floor || 'P1',
          aisle_code: v.aisle || 'A',
        })
      );

      helenboxApi
        .updateProduct(normalizedProd.id, {
          name_pt: normalizedProd.name_pt,
          supplier_code: normalizedProd.supplier_code,
          category: normalizedProd.category,
          variants: variantsPayload.length > 0 ? variantsPayload : undefined,
          unit_barcodes: unitCodes,
          box_barcodes: boxCodes,
          apply_barcodes_to_all: normalizedProd.variants.length > 1,
        })
        .then((saved) => {
          setProducts((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
        })
        .catch((err) => reportDbSyncError('Editar produto', err));
    }

    setLogs((prev) => [
      {
        id: `log-upd-prod-${Date.now()}`,
        user_name: user?.name || 'Administrador',
        action_type: 'CREATE_PRODUCT',
        location: normalizedProd.location_summary || 'Galpão 1',
        details: `Editou informações do produto ${normalizedProd.name_pt} (${normalizedProd.supplier_code})`,
        created_at: 'Agora mesmo',
      },
      ...prev,
    ]);
  };

  const linkBarcodeToProduct = (
    productId: string,
    rawBarcode: string,
    options?: {
      variantId?: string;
      applyToAllVariants?: boolean;
      targetType?: 'UNIT' | 'BOX';
      boxMultiplier?: number;
    }
  ): (Product & { variants: ProductVariant[] }) | null => {
    const cleanBarcode = rawBarcode.trim();
    if (!cleanBarcode) return null;

    const target = products.find((p) => p.id === productId);
    if (!target) return null;

    const applyAll = options?.applyToAllVariants !== false;
    const isBox = options?.targetType === 'BOX';
    const boxQty = Math.max(2, options?.boxMultiplier || 12);

    const updatedVariants = target.variants.map((v) => {
      const shouldUpdate = applyAll || !options?.variantId || v.id === options.variantId;
      if (!shouldUpdate) return v;
      if (isBox) {
        const existingPrimary = v.box_barcode?.trim();
        const existingExtras = (v.extra_box_barcodes || []).filter(Boolean);
        if (!existingPrimary || existingPrimary.toLowerCase() === cleanBarcode.toLowerCase()) {
          return {
            ...v,
            box_barcode: cleanBarcode,
            units_per_box: boxQty,
          };
        }
        const alreadyInExtras = existingExtras.some((c) => c.toLowerCase() === cleanBarcode.toLowerCase());
        return {
          ...v,
          extra_box_barcodes: alreadyInExtras ? existingExtras : [...existingExtras, cleanBarcode],
          units_per_box: v.units_per_box || boxQty,
        };
      }
      const existingPrimary = v.factory_barcode?.trim();
      const existingExtras = (v.extra_unit_barcodes || []).filter(Boolean);
      if (!existingPrimary || existingPrimary.toLowerCase() === cleanBarcode.toLowerCase()) {
        return {
          ...v,
          factory_barcode: cleanBarcode,
        };
      }
      const alreadyInExtras = existingExtras.some((c) => c.toLowerCase() === cleanBarcode.toLowerCase());
      return {
        ...v,
        extra_unit_barcodes: alreadyInExtras ? existingExtras : [...existingExtras, cleanBarcode],
      };
    });

    const updatedProd: Product & { variants: ProductVariant[] } = {
      ...target,
      variants: updatedVariants,
    };

    setProducts((prev) => prev.map((p) => (p.id === updatedProd.id ? updatedProd : p)));
    const delta = readProductsDelta();
    delta.updatedById[updatedProd.id] = updatedProd;
    writeProductsDelta(delta);

    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(updatedProd.id)) {
      helenboxApi
        .linkBarcode({
          barcode: cleanBarcode,
          productId: updatedProd.id,
          variantId: applyAll ? null : isUuidLike(options?.variantId) ? options?.variantId || null : null,
          kind: isBox ? 'BOX' : 'UNIT',
          multiplier: isBox ? boxQty : 1,
        })
        .catch((err) => reportDbSyncError('Vincular EAN', err));
    }

    setLogs((prev) => [
      {
        id: `log-link-ean-${Date.now()}`,
        user_name: user?.name || 'Operador',
        action_type: 'CREATE_PRODUCT',
        location: updatedProd.location_summary || 'Galpão 1',
        details: isBox
          ? `Vinculou EAN de Caixinha (${boxQty} un) ${cleanBarcode} ao produto ${updatedProd.name_pt} (${updatedProd.supplier_code})`
          : `Vinculou EAN de Unidade (Frasco) ${cleanBarcode} ao produto ${updatedProd.name_pt} (${updatedProd.supplier_code})`,
        created_at: 'Agora mesmo',
      },
      ...prev,
    ]);

    return updatedProd;
  };

  const deleteProduct = (productId: string) => {
    const target = products.find((p) => p.id === productId);
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    const delta = readProductsDelta();
    delta.added = delta.added.filter((p) => p.id !== productId);
    delete delta.updatedById[productId];
    if (!delta.deletedIds.includes(productId)) delta.deletedIds.push(productId);
    writeProductsDelta(delta);

    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(productId)) {
      helenboxApi
        .deleteProduct(productId)
        .catch((err) => reportDbSyncError('Excluir produto', err));
    }

    if (target) {
      setLogs((prev) => [
        {
          id: `log-del-prod-${Date.now()}`,
          user_name: user?.name || 'Administrador',
          action_type: 'CREATE_PRODUCT',
          location: target.location_summary || 'Galpão 1',
          details: `Excluiu o produto ${target.name_pt} (SKU: ${target.supplier_code}) do catálogo.`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }
  };

  const deleteProductVariant = (productId: string, variantId: string) => {
    setProducts((prev) => {
      const targetProd = prev.find((p) => p.id === productId);
      if (!targetProd) return prev;
      if (targetProd.variants.length <= 1) {
        return prev.filter((p) => p.id !== productId);
      }
      const nextVariants = targetProd.variants.filter((v) => v.id !== variantId);
      const nextTotal = nextVariants.reduce((acc, v) => acc + (v.stock_units || 0), 0);
      return prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              variants: nextVariants,
              variants_count: nextVariants.length,
              total_stock_units: nextTotal,
            }
          : p
      );
    });
    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(productId) && isUuidLike(variantId)) {
      helenboxApi
        .deleteProductVariant(productId, variantId)
        .catch((err) => reportDbSyncError('Excluir variação', err));
    }
  };

  const relocateProductVariant = (
    variantId: string,
    target: { warehouse_code: string; floor?: string; aisle: string; shelf?: string; level?: string }
  ) => {
    const targetFloor = target.floor || 'P1';
    setProducts((prev) => {
      const nextList = prev.map((p) => {
        const hasVariant = p.variants.some((v) => v.id === variantId);
        if (!hasVariant) return p;

        const updatedVariants = p.variants.map((v) => {
          if (v.id !== variantId) return v;
          return {
            ...v,
            warehouse_code: target.warehouse_code,
            floor: targetFloor,
            aisle: target.aisle,
            shelf: target.shelf || v.shelf,
            level: target.level || v.level,
          };
        });

        const firstV = updatedVariants[0];
        const summary = firstV
          ? `${firstV.warehouse_code || 'DEP1'} · ${firstV.floor || 'P1'} · Rua ${firstV.aisle || 'A'}`
          : p.location_summary;

        const updatedProd = {
          ...p,
          variants: updatedVariants,
          location_summary: summary,
        };

        const delta = readProductsDelta();
        delta.updatedById[updatedProd.id] = updatedProd;
        writeProductsDelta(delta);

        return updatedProd;
      });
      return nextList;
    });

    if (isBackendApiEnabled() && backendConnectedRef.current && isUuidLike(variantId)) {
      helenboxApi
        .relocateVariant({
          variantId,
          warehouseCode: target.warehouse_code,
          floorCode: targetFloor,
          aisleCode: target.aisle,
        })
        .catch((err) => reportDbSyncError('Realocar carga', err));
    }
  };

  // ============================================================================
  // IMPORTAÇÃO, CONFERÊNCIA, CONFIRMAÇÃO E CRUD DE INVOICES
  // ============================================================================

  /**
   * 1. Importa a planilha APENAS para conferência (NÃO alimenta o estoque direto).
   * O usuário irá verificar os itens, conferir a carga, editar/excluir se necessário
   * e só depois clicar em "Confirmar e Alimentar Sistema".
   */
  const processImportedInvoices = (imported: SupplierInvoice[]): InvoiceImportProcessResult => {
    let matchedCount = 0;
    let totalPieces = 0;
    let totalBoxes = 0;
    const newItemsMap = new Map<string, InvoiceItem>();

    const stagedInvoices: SupplierInvoice[] = imported.map((inv) => {
      totalPieces += inv.total_pieces || 0;
      totalBoxes += inv.total_boxes || 0;

      const updatedItems = inv.items.map((item) => {
        const match = matchSkuInProducts(products, item.supplier_code);
        if (match) {
          matchedCount++;
          return {
            ...item,
            matched_variant_id: match.variant.id,
            stock_fed: false, // Aguardando conferência e confirmação manual do usuário
            physical_checked_qty: 0,
          };
        } else {
          const normSku = item.supplier_code.trim().toUpperCase();
          if (!newItemsMap.has(normSku)) {
            newItemsMap.set(normSku, {
              ...item,
              stock_fed: false,
              physical_checked_qty: 0,
            });
          }
          return {
            ...item,
            matched_variant_id: undefined,
            stock_fed: false,
            physical_checked_qty: 0,
          };
        }
      });

      return {
        ...inv,
        status: 'PENDING', // Pendente de conferência e confirmação
        items: updatedItems,
      };
    });

    setInvoices((prev) => {
      const next = [...prev];
      for (const stagedInv of stagedInvoices) {
        const existingIdx = next.findIndex(
          (i) =>
            i.id === stagedInv.id ||
            (i.upload_date === stagedInv.upload_date && i.container_type === stagedInv.container_type)
        );
        if (existingIdx >= 0) {
          next[existingIdx] = { ...stagedInv, id: next[existingIdx].id };
        } else {
          next.unshift(stagedInv);
        }
      }
      return next;
    });

    const newItems = Array.from(newItemsMap.values());
    const firstInvoiceId = stagedInvoices[0]?.id || '';

    setLogs((prev) => [
      {
        id: `log-inv-imp-${Date.now()}`,
        user_name: user?.name || 'Administrador',
        action_type: 'INVOICE_IMPORT',
        target_id: stagedInvoices[0]?.invoice_number || 'Invoice',
        details: `Importou planilha para conferência: ${matchedCount} SKUs encontrados no catálogo e ${newItems.length} SKUs novos. Aguardando conferência e confirmação para alimentar estoque.`,
        created_at: 'Agora mesmo',
      },
      ...prev,
    ]);

    return {
      matchedCount,
      totalPieces,
      totalBoxes,
      newItems,
      firstInvoiceId,
    };
  };

  /**
   * 2. Marca ou desmarca um item do Invoice como fisicamente conferido.
   */
  const toggleCheckInvoiceItem = (invoiceId: string, itemId: string, customCheckedQty?: number) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const updatedItems = inv.items.map((it) => {
          if (it.id !== itemId) return it;
          const nextCheckedQty =
            customCheckedQty !== undefined
              ? customCheckedQty
              : it.physical_checked_qty > 0
              ? 0
              : it.quantity_pcs;
          return {
            ...it,
            physical_checked_qty: nextCheckedQty,
          };
        });
        return {
          ...inv,
          items: updatedItems,
        };
      })
    );
  };

  /**
   * 3. Marca ou desmarca todos os itens de um Invoice como fisicamente conferidos.
   */
  const checkAllInvoiceItems = (invoiceId: string, checked: boolean) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const updatedItems = inv.items.map((it) => ({
          ...it,
          physical_checked_qty: checked ? it.quantity_pcs : it.stock_fed ? it.quantity_pcs : 0,
        }));
        return {
          ...inv,
          items: updatedItems,
        };
      })
    );
  };

  /**
   * 4. Confirma e alimenta o estoque de 1 item específico do Invoice.
   */
  const feedProductStockFromInvoiceItem = (invoiceId: string, itemId: string) => {
    const targetInv = invoices.find((i) => i.id === invoiceId);
    const targetItem = targetInv?.items.find((it) => it.id === itemId);
    if (!targetInv || !targetItem || targetItem.stock_fed) return;

    const match = matchSkuInProducts(products, targetItem.supplier_code);
    if (!match) return;

    const qtyToFeed =
      targetItem.physical_checked_qty > 0 ? targetItem.physical_checked_qty : targetItem.quantity_pcs;

    setProducts((prev) =>
      prev.map((prod) => {
        if (prod.id !== match.product.id) return prod;
        const updatedVariants = prod.variants.map((v) => {
          if (v.id !== match.variant.id) return v;
          const addedBoxes = targetItem.master_boxes || 0;
          return {
            ...v,
            stock_units: (v.stock_units || 0) + qtyToFeed,
            qty_original: (v.qty_original || 0) + (targetItem.qty_original || qtyToFeed),
            boxes_count: (v.boxes_count || 0) + addedBoxes,
            units_per_box: targetItem.units_per_box || v.units_per_box,
            is_mixed_box: targetItem.is_mixed_box ?? v.is_mixed_box,
            box_numbers: targetItem.box_numbers || v.box_numbers,
            packaging_info: targetItem.packaging_info || v.packaging_info,
          };
        });
        const newTotalStock = updatedVariants.reduce((acc, v) => acc + (v.stock_units || 0), 0);
        return {
          ...prod,
          total_stock_units: newTotalStock,
          variants: updatedVariants,
        };
      })
    );

    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const updatedItems = inv.items.map((it) =>
          it.id === itemId
            ? {
                ...it,
                matched_variant_id: match.variant.id,
                stock_fed: true,
                physical_checked_qty: qtyToFeed,
              }
            : it
        );
        const allFed = updatedItems.every((it) => it.stock_fed);
        return {
          ...inv,
          status: allFed ? 'RECONCILED' : 'PROCESSED',
          items: updatedItems,
        };
      })
    );
  };

  /**
   * 5. Confirma o Invoice inteiro após conferência e alimenta o sistema com todos os SKUs existentes pendentes.
   */
  const confirmAndFeedInvoiceToSystem = (invoiceId: string): InvoiceConfirmFeedResult => {
    const targetInv = invoices.find((i) => i.id === invoiceId);
    if (!targetInv) {
      return { fedCount: 0, fedPiecesTotal: 0, fedBoxesTotal: 0, pendingNewSkusCount: 0 };
    }

    let fedCount = 0;
    let fedPiecesTotal = 0;
    let fedBoxesTotal = 0;
    let pendingNewSkusCount = 0;

    const stockAdditionsByVariant = new Map<
      string,
      {
        addedUnits: number;
        addedOrig: number;
        addedBoxes: number;
        unitsPerBox?: number;
        isMixed?: boolean;
        boxNumbers?: string;
        packagingInfo?: string;
      }
    >();

    const updatedItems = targetInv.items.map((item) => {
      const match = matchSkuInProducts(products, item.supplier_code);
      if (!match) {
        pendingNewSkusCount++;
        return item;
      }

      if (item.stock_fed) {
        return {
          ...item,
          matched_variant_id: match.variant.id,
          physical_checked_qty: item.physical_checked_qty > 0 ? item.physical_checked_qty : item.quantity_pcs,
        };
      }

      const qtyToFeed = item.physical_checked_qty > 0 ? item.physical_checked_qty : item.quantity_pcs;
      fedCount++;
      fedPiecesTotal += qtyToFeed;
      fedBoxesTotal += item.master_boxes || 0;

      const prevAdd = stockAdditionsByVariant.get(match.variant.id) || {
        addedUnits: 0,
        addedOrig: 0,
        addedBoxes: 0,
      };
      stockAdditionsByVariant.set(match.variant.id, {
        addedUnits: prevAdd.addedUnits + qtyToFeed,
        addedOrig: prevAdd.addedOrig + (item.qty_original || qtyToFeed),
        addedBoxes: prevAdd.addedBoxes + (item.master_boxes || 0),
        unitsPerBox: item.units_per_box || prevAdd.unitsPerBox,
        isMixed: item.is_mixed_box ?? prevAdd.isMixed,
        boxNumbers: item.box_numbers || prevAdd.boxNumbers,
        packagingInfo: item.packaging_info || prevAdd.packagingInfo,
      });

      return {
        ...item,
        matched_variant_id: match.variant.id,
        stock_fed: true,
        physical_checked_qty: qtyToFeed,
      };
    });

    if (stockAdditionsByVariant.size > 0) {
      setProducts((prev) =>
        prev.map((prod) => {
          const hasAnyMatch = prod.variants.some((v) => stockAdditionsByVariant.has(v.id));
          if (!hasAnyMatch) return prod;

          const updatedVariants = prod.variants.map((v) => {
            const addition = stockAdditionsByVariant.get(v.id);
            if (!addition) return v;
            return {
              ...v,
              stock_units: (v.stock_units || 0) + addition.addedUnits,
              qty_original: (v.qty_original || 0) + addition.addedOrig,
              boxes_count: (v.boxes_count || 0) + addition.addedBoxes,
              units_per_box: addition.unitsPerBox || v.units_per_box,
              is_mixed_box: addition.isMixed ?? v.is_mixed_box,
              box_numbers: addition.boxNumbers || v.box_numbers,
              packaging_info: addition.packagingInfo || v.packaging_info,
            };
          });

          const newTotalStock = updatedVariants.reduce((acc, v) => acc + (v.stock_units || 0), 0);
          return {
            ...prod,
            total_stock_units: newTotalStock,
            variants: updatedVariants,
          };
        })
      );
    }

    const allFed = updatedItems.every((it) => it.stock_fed);
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invoiceId
          ? {
              ...inv,
              status: allFed ? 'RECONCILED' : 'PROCESSED',
              items: updatedItems,
            }
          : inv
      )
    );

    if (fedCount > 0) {
      setLogs((prev) => [
        {
          id: `log-inv-conf-${Date.now()}`,
          user_name: user?.name || 'Administrador',
          action_type: 'INVOICE_IMPORT',
          target_id: targetInv.invoice_number,
          details: `Confirmou conferência do ${targetInv.invoice_number} e alimentou o estoque: ${fedCount} SKUs (+${fedPiecesTotal.toLocaleString('pt-BR')} peças / ${fedBoxesTotal} caixas).`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }

    return {
      fedCount,
      fedPiecesTotal,
      fedBoxesTotal,
      pendingNewSkusCount,
    };
  };

  /**
   * 6. CRUD: Editar Cabeçalho do Invoice
   */
  const updateInvoiceHeader = (invoiceId: string, updates: Partial<SupplierInvoice>) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        return {
          ...inv,
          ...updates,
        };
      })
    );
  };

  /**
   * 7. CRUD: Excluir Invoice
   */
  const deleteInvoice = (invoiceId: string) => {
    const target = invoices.find((i) => i.id === invoiceId);
    setInvoices((prev) => prev.filter((i) => i.id !== invoiceId));
    if (target) {
      setLogs((prev) => [
        {
          id: `log-inv-del-${Date.now()}`,
          user_name: user?.name || 'Administrador',
          action_type: 'INVOICE_IMPORT',
          target_id: target.invoice_number,
          details: `Excluiu o invoice "${target.invoice_number}".`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }
  };

  /**
   * 8. CRUD: Adicionar Item ao Invoice
   */
  const addInvoiceItem = (invoiceId: string, newItemData: Omit<InvoiceItem, 'id' | 'invoice_id'>) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const match = matchSkuInProducts(products, newItemData.supplier_code);
        const newItem: InvoiceItem = {
          ...newItemData,
          id: `item-${invoiceId}-${Date.now()}`,
          invoice_id: invoiceId,
          line_number: inv.items.length + 1,
          matched_variant_id: match?.variant.id,
          stock_fed: false,
          physical_checked_qty: newItemData.physical_checked_qty ?? 0,
        };
        return recalculateInvoiceTotals({
          ...inv,
          items: [...inv.items, newItem],
        });
      })
    );
  };

  /**
   * 9. CRUD: Editar Item do Invoice
   */
  const updateInvoiceItem = (invoiceId: string, itemId: string, updates: Partial<InvoiceItem>) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const updatedItems = inv.items.map((it) => {
          if (it.id !== itemId) return it;
          const nextSku = updates.supplier_code !== undefined ? updates.supplier_code : it.supplier_code;
          const match = matchSkuInProducts(products, nextSku);
          return {
            ...it,
            ...updates,
            matched_variant_id: match?.variant.id,
          };
        });
        return recalculateInvoiceTotals({
          ...inv,
          items: updatedItems,
        });
      })
    );
  };

  /**
   * 10. CRUD: Excluir Item do Invoice
   */
  const deleteInvoiceItem = (invoiceId: string, itemId: string) => {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const updatedItems = inv.items.filter((it) => it.id !== itemId);
        return recalculateInvoiceTotals({
          ...inv,
          items: updatedItems,
        });
      })
    );
  };

  const ORDERS_STORAGE_KEY = 'helenbox_orders_v1';
  const ACTIVE_PICKING_KEY = 'helenbox_active_picking_order_v1';

  const [orders, setOrders] = useState<Order[]>(() => {
    if (isBackendApiEnabled()) return [];
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return INITIAL_ORDERS;
  });

  useEffect(() => {
    if (isBackendApiEnabled()) return;
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders]);

  const [activePickingOrderId, setActivePickingOrderId] = useState<string | null>(() => {
    if (isBackendApiEnabled()) return null;
    try {
      const saved = localStorage.getItem(ACTIVE_PICKING_KEY);
      return saved || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (isBackendApiEnabled()) return;
    try {
      if (activePickingOrderId) {
        localStorage.setItem(ACTIVE_PICKING_KEY, activePickingOrderId);
      } else {
        localStorage.removeItem(ACTIVE_PICKING_KEY);
      }
    } catch {
      // ignore
    }
  }, [activePickingOrderId]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() =>
    isBackendApiEnabled() ? [] : INITIAL_TEAM_MEMBERS
  );
  const [logs, setLogs] = useState<ActionAuditLog[]>(() =>
    isBackendApiEnabled() ? [] : INITIAL_LOGS
  );

  // Relocate Modal State
  const [relocateTarget, setRelocateTarget] = useState<{
    isOpen: boolean;
    productName: string;
    variant?: ProductVariant;
  }>({
    isOpen: false,
    productName: '',
  });

  // Barcode Thermal Label Modal State
  const [labelModalTarget, setLabelModalTarget] = useState<{
    isOpen: boolean;
    productName: string;
    variant?: ProductVariant;
    uom?: ProductUom;
  }>({
    isOpen: false,
    productName: '',
  });

  // Product Specification / Details Modal State
  const [detailModalTarget, setDetailModalTarget] = useState<{
    isOpen: boolean;
    product: (Product & { variants: ProductVariant[] }) | null;
    variant?: ProductVariant;
  }>({
    isOpen: false,
    product: null,
    variant: undefined,
  });

  const openRelocateModal = (product?: Product & { variants?: ProductVariant[] }, variant?: ProductVariant) => {
    setRelocateTarget({
      isOpen: true,
      productName: product ? product.name_pt : products[0]?.name_pt || '',
      variant: variant || (product?.variants ? product.variants[0] : products[0]?.variants[0]),
    });
  };

  const closeRelocateModal = () => {
    setRelocateTarget((prev) => ({ ...prev, isOpen: false }));
  };

  const openLabelModal = (
    product: Product & { variants?: ProductVariant[] },
    variant?: ProductVariant,
    uom?: ProductUom
  ) => {
    setLabelModalTarget({
      isOpen: true,
      productName: product.name_pt,
      variant: variant || (product.variants ? product.variants[0] : undefined),
      uom: uom || variant?.uoms?.[0],
    });
  };

  const closeLabelModal = () => {
    setLabelModalTarget((prev) => ({ ...prev, isOpen: false }));
  };

  const openDetailModal = (
    product: Product & { variants?: ProductVariant[] },
    variant?: ProductVariant
  ) => {
    const fullProd = products.find((p) => p.id === product.id) || (product as Product & { variants: ProductVariant[] });
    const targetVariant = variant || fullProd?.variants?.[0];
    setDetailModalTarget({
      isOpen: true,
      product: fullProd,
      variant: targetVariant,
    });
  };

  const closeDetailModal = () => {
    setDetailModalTarget((prev) => ({ ...prev, isOpen: false }));
  };

  const handleRelocateSuccess = (newLocation: string, qty: number, targetName?: string) => {
    const prodName = targetName || relocateTarget.productName || 'Produtos';
    const newLog: ActionAuditLog = {
      id: `log-${Date.now()}`,
      user_name: user?.name || 'Administrador',
      action_type: 'RELOCATE',
      location: newLocation,
      details: `Transferiu ${qty} caixas de ${prodName} para ${newLocation}`,
      created_at: 'Agora mesmo',
    };
    setLogs((prev) => [newLog, ...prev]);
  };

  const handleUpdateMember = (updated: TeamMember) => {
    setTeamMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    if (user && updated.id === user.id) {
      updateUserProfile({ name: updated.name, email: updated.email });
    }
  };

  const handleAddMember = (newMember: TeamMember) => {
    setTeamMembers((prev) => [...prev, newMember]);
    setLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        user_name: user?.name || 'Administrador',
        action_type: 'LOGIN',
        details: `Cadastrou o novo colaborador ${newMember.name} (${newMember.role})`,
        created_at: 'Agora mesmo',
      },
      ...prev,
    ]);
  };

  const handleDeleteMember = (memberId: string) => {
    const target = teamMembers.find((m) => m.id === memberId);
    setTeamMembers((prev) => prev.filter((m) => m.id !== memberId));
    if (target) {
      setLogs((prev) => [
        {
          id: `log-del-user-${Date.now()}`,
          user_name: user?.name || 'Administrador',
          action_type: 'LOGIN',
          details: `Removeu o colaborador ${target.name} da equipe.`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }
  };

  // ============================================================================
  // CONEXÃO COM BACKEND HEXAGONAL + MIGRAÇÃO SEGURA DE DADOS LOCAIS DO APARELHO
  // ============================================================================
  const refreshFromBackend = useCallback(async (): Promise<boolean> => {
    if (!isBackendApiEnabled()) {
      backendConnectedRef.current = false;
      setBackendStatus('LOCAL');
      return false;
    }

    setIsSyncingBackend(true);
    try {
      await helenboxApi.health();
      backendConnectedRef.current = true;
      setBackendStatus('CONNECTED');

      // Aguarda login real do Supabase Auth antes de consultar rotas protegidas
      if (!user) {
        return true;
      }

      const [structureRes, ordersRes, activeOrderRes, logsRes, catalogRes] = await Promise.allSettled([
        helenboxApi.getWarehouseStructure(),
        helenboxApi.listOrders(),
        helenboxApi.getMyActiveOrder(),
        helenboxApi.listAuditLogs({ page: 1, limit: 100 }),
        helenboxApi.listAllCatalog(),
      ]);

      if (structureRes.status === 'fulfilled') {
        const { warehouses: whs, floors: fls, aisles: ais } = structureRes.value;
        if (whs.length > 0) {
          setWarehouses(whs);
          setCurrentWarehouse((prev) => whs.find((w) => w.code === prev.code) || whs[0]);
        }
        setStorageFloors(fls);
        setStorageAisles(ais);
      }

      if (ordersRes.status === 'fulfilled') {
        setOrders(ordersRes.value);
      }

      if (activeOrderRes.status === 'fulfilled') {
        setActivePickingOrderId(activeOrderRes.value.activeOrder?.id || null);
      }

      if (logsRes.status === 'fulfilled') {
        setLogs(logsRes.value.items);
      }

      if (catalogRes.status === 'fulfilled') {
        setProducts(catalogRes.value.items);
      }

      setTeamMembers((prev) => {
        if (prev.some((m) => m.id === user.id)) return prev;
        return [
          {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            active: true,
            email_verified: true,
            last_login: 'Agora',
            permissions: {},
          },
          ...prev,
        ];
      });

      return true;
    } catch {
      backendConnectedRef.current = false;
      setBackendStatus('OFFLINE');
      return false;
    } finally {
      setIsSyncingBackend(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isBackendApiEnabled()) return;
    void refreshFromBackend();
  }, [refreshFromBackend, user?.id]);

  const syncLocalPhoneDataToBackend = useCallback(async (): Promise<LocalMigrationSummary> => {
    if (!isBackendApiEnabled()) {
      throw new Error('Backend não configurado. Defina VITE_API_URL no frontend/.env.');
    }

    setIsSyncingBackend(true);
    try {
      const delta = readProductsDelta();
      const touchedProducts = [...delta.added, ...Object.values(delta.updatedById)];

      const barcodeLinksMap = new Map<
        string,
        { supplier_code: string; barcode: string; kind: 'UNIT' | 'BOX'; multiplier?: number }
      >();

      for (const prod of touchedProducts) {
        const supplierCode = (prod.supplier_code || '').trim();
        if (!supplierCode) continue;
        for (const v of prod.variants || []) {
          for (const code of getVariantUnitBarcodes(v)) {
            const key = `${supplierCode.toUpperCase()}|${code}|UNIT`;
            if (!barcodeLinksMap.has(key)) {
              barcodeLinksMap.set(key, {
                supplier_code: supplierCode,
                barcode: code,
                kind: 'UNIT',
                multiplier: 1,
              });
            }
          }
          for (const code of getVariantBoxBarcodes(v)) {
            const key = `${supplierCode.toUpperCase()}|${code}|BOX`;
            if (!barcodeLinksMap.has(key)) {
              barcodeLinksMap.set(key, {
                supplier_code: supplierCode,
                barcode: code,
                kind: 'BOX',
                multiplier: Math.max(2, v.units_per_box || 12),
              });
            }
          }
        }
      }

      const payload: LocalMigrationPayload = {
        warehouses: warehouses.map((w) => ({
          code: w.code,
          name: w.name,
          address: w.address,
        })),
        floors: storageFloors.map((f) => ({
          warehouse_code: f.warehouse_code,
          code: f.code,
          name: f.name,
          description: f.description,
        })),
        aisles: storageAisles.map((a) => ({
          warehouse_code: a.warehouse_code,
          floor_code: a.floor_code || 'P1',
          code: a.code,
          name: a.name,
          description: a.description,
        })),
        barcodeLinks: Array.from(barcodeLinksMap.values()),
      };

      const summary = await helenboxApi.migrateLocalPhoneData(payload);
      await refreshFromBackend();
      return summary;
    } finally {
      setIsSyncingBackend(false);
    }
  }, [warehouses, storageFloors, storageAisles, refreshFromBackend]);

  const value: AppContextValue = {
    backendStatus,
    backendUrl: API_BASE_URL,
    isSyncingBackend,
    refreshFromBackend,
    syncLocalPhoneDataToBackend,
    theme,
    toggleTheme,
    warehouses,
    currentWarehouse,
    setCurrentWarehouse,
    addWarehouse,
    updateWarehouse,
    deleteWarehouse,
    storageFloors,
    addStorageFloor,
    updateStorageFloor,
    deleteStorageFloor,
    storageAisles,
    addStorageAisle,
    updateStorageAisle,
    deleteStorageAisle,
    storageShelves,
    addStorageShelf,
    updateStorageShelf,
    deleteStorageShelf,
    products,
    addProduct,
    updateProduct,
    linkBarcodeToProduct,
    deleteProduct,
    deleteProductVariant,
    relocateProductVariant,
    orders,
    setOrders,
    activePickingOrderId,
    setActivePickingOrderId,
    invoices,
    setInvoices,
    findProductBySku,
    processImportedInvoices,
    toggleCheckInvoiceItem,
    checkAllInvoiceItems,
    feedProductStockFromInvoiceItem,
    confirmAndFeedInvoiceToSystem,
    updateInvoiceHeader,
    deleteInvoice,
    addInvoiceItem,
    updateInvoiceItem,
    deleteInvoiceItem,
    pendingInvoiceItems,
    setPendingInvoiceItems,
    teamMembers,
    setTeamMembers,
    logs,
    setLogs,
    handleRelocateSuccess,
    handleUpdateMember,
    handleAddMember,
    handleDeleteMember,
    relocateTarget,
    openRelocateModal,
    closeRelocateModal,
    labelModalTarget,
    openLabelModal,
    closeLabelModal,
    detailModalTarget,
    openDetailModal,
    closeDetailModal,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      {syncErrorBanner && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            left: 'auto',
            maxWidth: '420px',
            zIndex: 12000,
            background: '#111827',
            color: '#FFFFFF',
            padding: '12px 16px',
            borderRadius: '12px',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
            fontSize: '12.5px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <span>{syncErrorBanner}</span>
          <button
            type="button"
            onClick={() => setSyncErrorBanner(null)}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#9CA3AF',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 700,
              padding: '2px 4px',
            }}
          >
            OK
          </button>
        </div>
      )}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextValue => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppContextProvider');
  }
  return context;
};
