import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Search,
  ArrowRightLeft,
  Edit2,
  Trash2,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Layers,
} from 'lucide-react';
import type { Product, ProductVariant, Warehouse, StorageAisle } from '../shared/types';
import type { NavTab } from '../widgets/Sidebar/Sidebar';
import { BackButton } from '../shared/ui/BackButton';
import { ProductThumb } from '../shared/ui/ProductThumb';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../app/context/AppContext';
import { TAB_ROUTE_MAP } from '../widgets/Sidebar/Sidebar';
import { useViewport } from '../shared/hooks/useViewport';

interface WarehouseMapPageProps {
  currentWarehouse?: Warehouse;
  warehouses?: Warehouse[];
  onSelectWarehouse?: (w: Warehouse) => void;
  products?: (Product & { variants: ProductVariant[] })[];
  onOpenRelocateModal?: (product: Product, variant?: ProductVariant) => void;
  onGoBack?: () => void;
  onNavigate?: (tab: NavTab) => void;
}

const SHORT_WAREHOUSE_LABEL = (w: Warehouse) => {
  const clean = w.name.split('(')[0].replace(/\s*-\s*/g, ' · ').trim();
  return clean || w.name;
};

const ITEMS_PER_PAGE = 10;

export const WarehouseMapPage: React.FC<WarehouseMapPageProps> = ({
  currentWarehouse: propCurrentWarehouse,
  warehouses: propWarehouses,
  onSelectWarehouse: propOnSelectWarehouse,
  products: propProducts,
  onOpenRelocateModal: propOnOpenRelocateModal,
  onNavigate: propOnNavigate,
}) => {
  const navigate = useNavigate();
  const appContext = useApp();
  const { isMobile, isCompact } = useViewport();

  const warehouses = propWarehouses || appContext.warehouses;
  const currentWarehouse = propCurrentWarehouse || appContext.currentWarehouse;
  const onSelectWarehouse = propOnSelectWarehouse || appContext.setCurrentWarehouse;
  const products = propProducts || appContext.products;
  const storageFloors = appContext.storageFloors;
  const storageAisles = appContext.storageAisles;

  const onNavigate = (tab: NavTab) => {
    if (propOnNavigate) {
      propOnNavigate(tab);
    } else {
      navigate(TAB_ROUTE_MAP[tab] || '/dashboard');
    }
  };

  const openRelocate = (product: Product, variant?: ProductVariant) => {
    if (propOnOpenRelocateModal) {
      propOnOpenRelocateModal(product, variant);
    } else {
      appContext.openRelocateModal(product, variant);
    }
  };

  // Pisos do galpão ativo
  const activeFloors = useMemo(() => {
    const list = storageFloors.filter((f) => f.warehouse_code === currentWarehouse.code);
    if (list.length > 0) return list;
    return [
      {
        id: `virtual-p1-${currentWarehouse.code}`,
        warehouse_code: currentWarehouse.code,
        code: 'P1',
        name: 'Piso 1',
      },
    ];
  }, [storageFloors, currentWarehouse.code]);

  const [selectedFloorCode, setSelectedFloorCode] = useState<string>('P1');

  const activeFloor = useMemo(() => {
    return activeFloors.find((f) => f.code === selectedFloorCode) || activeFloors[0];
  }, [activeFloors, selectedFloorCode]);

  // Ruas do piso ativo no galpão ativo
  const activeAisles = useMemo(() => {
    return storageAisles.filter(
      (a) =>
        a.warehouse_code === currentWarehouse.code &&
        (a.floor_code || 'P1') === activeFloor.code
    );
  }, [storageAisles, currentWarehouse.code, activeFloor.code]);

  const [selectedAisleCode, setSelectedAisleCode] = useState<string>('A');
  const [mobileViewingAisle, setMobileViewingAisle] = useState<boolean>(false);
  const [productSearch, setProductSearch] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Dropdown menus (`...`) — fecha ao clicar fora ou apertar Esc
  const [openMenu, setOpenMenu] = useState<'warehouse' | 'floor' | 'aisle' | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Element) || !target.closest('[data-hb-menu="true"]')) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', handleOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const activeAisle = useMemo(() => {
    return activeAisles.find((a) => a.code === selectedAisleCode) || activeAisles[0] || null;
  }, [activeAisles, selectedAisleCode]);

  // Reset pagination & search when switching warehouse/floor/aisle
  useEffect(() => {
    setCurrentPage(1);
    setProductSearch('');
  }, [currentWarehouse.code, activeFloor.code, activeAisle?.code]);

  // Contagem de ruas por piso
  const aisleCountByFloor = useMemo(() => {
    const map = new Map<string, number>();
    storageAisles.forEach((a) => {
      if (a.warehouse_code !== currentWarehouse.code) return;
      const fc = a.floor_code || 'P1';
      map.set(fc, (map.get(fc) || 0) + 1);
    });
    return map;
  }, [storageAisles, currentWarehouse.code]);

  // Estatísticas de SKUs e peças por rua (no piso ativo)
  const aisleStats = useMemo(() => {
    const map = new Map<string, { skuCount: number; totalPieces: number }>();
    products.forEach((prod) => {
      prod.variants.forEach((v) => {
        const wh = v.warehouse_code || 'DEP1';
        const fl = v.floor || 'P1';
        const ai = v.aisle || 'A';
        if (wh === currentWarehouse.code && fl === activeFloor.code) {
          const prev = map.get(ai) || { skuCount: 0, totalPieces: 0 };
          prev.skuCount += 1;
          prev.totalPieces += v.stock_units || 0;
          map.set(ai, prev);
        }
      });
    });
    return map;
  }, [products, currentWarehouse.code, activeFloor.code]);

  // Produtos da rua selecionada
  const aisleProducts = useMemo(() => {
    if (!activeAisle) return [];
    const list: { product: Product & { variants: ProductVariant[] }; variant: ProductVariant }[] = [];
    const q = productSearch.trim().toLowerCase();

    products.forEach((prod) => {
      prod.variants.forEach((v) => {
        const wh = v.warehouse_code || 'DEP1';
        const fl = v.floor || 'P1';
        const ai = v.aisle || 'A';
        if (wh !== currentWarehouse.code || fl !== activeFloor.code || ai !== activeAisle.code) return;

        if (q) {
          const hit =
            prod.name_pt.toLowerCase().includes(q) ||
            prod.supplier_code.toLowerCase().includes(q) ||
            v.variant_sku.toLowerCase().includes(q) ||
            (v.aroma_flavor && v.aroma_flavor.toLowerCase().includes(q)) ||
            (v.factory_barcode && v.factory_barcode.toLowerCase().includes(q)) ||
            (v.box_barcode && v.box_barcode.toLowerCase().includes(q));
          if (!hit) return;
        }
        list.push({ product: prod, variant: v });
      });
    });
    return list;
  }, [products, currentWarehouse.code, activeFloor.code, activeAisle, productSearch]);

  // ============================================================================
  // MODAIS CRUD (GALPÃO, PISO, RUA, EXCLUSÃO)
  // ============================================================================
  const [whModal, setWhModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    code: string;
    name: string;
    address: string;
  } | null>(null);

  const [floorModal, setFloorModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    code: string;
    name: string;
    description: string;
  } | null>(null);

  const [aisleModal, setAisleModal] = useState<{
    mode: 'create' | 'edit';
    id?: string;
    code: string;
    name: string;
    description: string;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'warehouse' | 'floor' | 'aisle';
    id: string;
    title: string;
    subtitle: string;
  } | null>(null);

  const openCreateWarehouse = () => {
    const nextNum = warehouses.length + 1;
    setOpenMenu(null);
    setWhModal({
      mode: 'create',
      code: `DEP${nextNum}`,
      name: `Galpão ${nextNum}`,
      address: '',
    });
  };

  const openEditWarehouse = () => {
    setOpenMenu(null);
    setWhModal({
      mode: 'edit',
      id: currentWarehouse.id,
      code: currentWarehouse.code,
      name: currentWarehouse.name,
      address: currentWarehouse.address || '',
    });
  };

  const handleSaveWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!whModal) return;
    const cleanCode = whModal.code.trim().toUpperCase() || `DEP${warehouses.length + 1}`;
    const cleanName = whModal.name.trim() || cleanCode;

    if (whModal.mode === 'create') {
      const newWh: Warehouse = {
        id: `wh-${Date.now()}`,
        code: cleanCode,
        name: cleanName,
        address: whModal.address.trim() || 'Endereço não informado',
        active: true,
      };
      appContext.addWarehouse(newWh);
      onSelectWarehouse(newWh);
      setSelectedFloorCode('P1');
      setSelectedAisleCode('A');
    } else if (whModal.id) {
      appContext.updateWarehouse({
        ...currentWarehouse,
        id: whModal.id,
        code: cleanCode,
        name: cleanName,
        address: whModal.address.trim() || currentWarehouse.address,
      });
    }
    setWhModal(null);
  };

  const openCreateFloor = () => {
    const nextNum = activeFloors.length + 1;
    setOpenMenu(null);
    setFloorModal({
      mode: 'create',
      code: `${nextNum}A`,
      name: `${nextNum}º Andar`,
      description: '',
    });
  };

  const openEditFloor = (targetFloor = activeFloor) => {
    setOpenMenu(null);
    setFloorModal({
      mode: 'edit',
      id: targetFloor.id,
      code: targetFloor.code,
      name: targetFloor.name,
      description: targetFloor.description || '',
    });
  };

  const handleSaveFloor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!floorModal) return;
    const cleanCode = floorModal.code.trim().toUpperCase() || `P${activeFloors.length + 1}`;
    const cleanName = floorModal.name.trim() || `Piso ${cleanCode.replace(/^P/i, '')}`;

    if (floorModal.mode === 'create') {
      appContext.addStorageFloor({
        warehouse_code: currentWarehouse.code,
        code: cleanCode,
        name: cleanName,
        description: floorModal.description.trim() || undefined,
      });
      setSelectedFloorCode(cleanCode);
      setMobileViewingAisle(false);
    } else if (floorModal.id) {
      appContext.updateStorageFloor({
        id: floorModal.id,
        warehouse_code: currentWarehouse.code,
        code: cleanCode,
        name: cleanName,
        description: floorModal.description.trim() || undefined,
      });
      setSelectedFloorCode(cleanCode);
    }
    setFloorModal(null);
  };

  const openCreateAisle = () => {
    const existingLetters = new Set(activeAisles.map((a) => a.code.toUpperCase()));
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let nextLetter = `R${activeAisles.length + 1}`;
    for (const ch of alphabet) {
      if (!existingLetters.has(ch)) {
        nextLetter = ch;
        break;
      }
    }
    setOpenMenu(null);
    setAisleModal({
      mode: 'create',
      code: nextLetter,
      name: `Rua ${nextLetter}`,
      description: '',
    });
  };

  const openEditAisle = (aisle: StorageAisle) => {
    setOpenMenu(null);
    setAisleModal({
      mode: 'edit',
      id: aisle.id,
      code: aisle.code,
      name: aisle.name,
      description: aisle.description || '',
    });
  };

  const handleSaveAisle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aisleModal) return;
    const cleanCode = aisleModal.code.trim().toUpperCase() || 'A';
    const cleanName = aisleModal.name.trim() || `Rua ${cleanCode}`;

    if (aisleModal.mode === 'create') {
      appContext.addStorageAisle({
        warehouse_code: currentWarehouse.code,
        floor_code: activeFloor.code,
        code: cleanCode,
        name: cleanName,
        description: aisleModal.description.trim() || undefined,
      });
      setSelectedAisleCode(cleanCode);
    } else if (aisleModal.id) {
      appContext.updateStorageAisle({
        id: aisleModal.id,
        warehouse_code: currentWarehouse.code,
        floor_code: activeFloor.code,
        code: cleanCode,
        name: cleanName,
        description: aisleModal.description.trim() || undefined,
      });
      setSelectedAisleCode(cleanCode);
    }
    setAisleModal(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.type === 'warehouse') {
      appContext.deleteWarehouse(deleteTarget.id);
      setSelectedFloorCode('P1');
      setSelectedAisleCode('A');
    } else if (deleteTarget.type === 'floor') {
      appContext.deleteStorageFloor(deleteTarget.id);
      setSelectedFloorCode('P1');
      setMobileViewingAisle(false);
    } else if (deleteTarget.type === 'aisle') {
      appContext.deleteStorageAisle(deleteTarget.id);
      setMobileViewingAisle(false);
    }
    setDeleteTarget(null);
  };

  // ============================================================================
  // RENDER: PAINEL DE PRODUTOS DA RUA SELECIONADA
  // ============================================================================
  const renderAisleDetailPanel = () => {
    if (!activeAisle) {
      return (
        <div
          className="card"
          style={{
            padding: '40px 24px',
            borderRadius: '16px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: '12px',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'var(--bg-surface-hover)',
              border: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
            }}
          >
            <Layers size={20} />
          </div>
          <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Nenhuma rua cadastrada em {activeFloor.name}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateAisle}
            style={{ borderRadius: '10px', minHeight: '40px', fontSize: '13px' }}
          >
            <Plus size={15} />
            <span>Adicionar Rua</span>
          </button>
        </div>
      );
    }

    const totalPages = Math.max(1, Math.ceil(aisleProducts.length / ITEMS_PER_PAGE));
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * ITEMS_PER_PAGE;
    const endIdx = Math.min(aisleProducts.length, startIdx + ITEMS_PER_PAGE);
    const visibleItems = aisleProducts.slice(startIdx, endIdx);

    const getVisiblePageNumbers = (): (number | 'ellipsis')[] => {
      if (totalPages <= 5) {
        return Array.from({ length: totalPages }, (_, i) => i + 1);
      }
      const pages: (number | 'ellipsis')[] = [1];
      const windowStart = Math.max(2, safePage - 1);
      const windowEnd = Math.min(totalPages - 1, safePage + 1);
      if (windowStart > 2) pages.push('ellipsis');
      for (let p = windowStart; p <= windowEnd; p++) pages.push(p);
      if (windowEnd < totalPages - 1) pages.push('ellipsis');
      pages.push(totalPages);
      return pages;
    };

    return (
      <div
        className="card"
        style={{
          padding: 0,
          borderRadius: isMobile ? '14px' : '16px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header da Rua */}
        <div
          style={{
            padding: isMobile ? '14px 16px' : '18px 20px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              {isMobile && (
                <BackButton
                  variant="icon"
                  onClick={() => setMobileViewingAisle(false)}
                  ariaLabel="Voltar para ruas"
                />
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h2
                    style={{
                      fontSize: isMobile ? '15.5px' : '16px',
                      fontWeight: 700,
                      margin: 0,
                      color: 'var(--text-primary)',
                    }}
                  >
                    {activeAisle.name} · {activeFloor.name}
                  </h2>
                  <span
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                    }}
                  >
                    {aisleProducts.length.toLocaleString('pt-BR')}{' '}
                    {aisleProducts.length === 1 ? 'produto' : 'produtos'}
                  </span>
                </div>
                {activeAisle.description && (
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {activeAisle.description}
                  </div>
                )}
              </div>
            </div>

            {/* Menu discreto (...) da Rua */}
            <div data-hb-menu="true" style={{ position: 'relative' }}>
              <button
                type="button"
                className="hb-icon-btn"
                onClick={() => setOpenMenu(openMenu === 'aisle' ? null : 'aisle')}
                aria-label="Opções da rua"
                style={{ width: '34px', height: '34px' }}
              >
                <MoreHorizontal size={16} />
              </button>

              {openMenu === 'aisle' && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '40px',
                    width: '176px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-light)',
                    borderRadius: '12px',
                    boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
                    padding: '6px',
                    zIndex: 50,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => openEditAisle(activeAisle)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-primary)',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <Edit2 size={13.5} color="var(--text-secondary)" />
                    <span>Editar rua</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setDeleteTarget({
                        type: 'aisle',
                        id: activeAisle.id,
                        title: `Excluir ${activeAisle.name}?`,
                        subtitle: `${activeAisle.name} será removida de ${activeFloor.name} (${currentWarehouse.code}).`,
                      });
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--color-danger)',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <Trash2 size={13.5} />
                    <span>Excluir rua</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Busca dentro da rua */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              height: '40px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-surface-hover)',
            }}
          >
            <Search size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
            <input
              type="text"
              placeholder="Buscar produto nesta rua..."
              value={productSearch}
              onChange={(e) => {
                setProductSearch(e.target.value);
                setCurrentPage(1);
              }}
              style={{
                flex: 1,
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: 'var(--text-primary)',
                fontSize: isMobile ? '16px' : '13px',
              }}
            />
            {productSearch && (
              <button
                type="button"
                onClick={() => setProductSearch('')}
                style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                aria-label="Limpar busca"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Lista de Produtos Alocados na Rua */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {visibleItems.length === 0 ? (
            <div
              style={{
                padding: '36px 20px',
                textAlign: 'center',
                fontSize: '13px',
                color: 'var(--text-muted)',
              }}
            >
              {productSearch
                ? `Nenhum produto encontrado para "${productSearch}" em ${activeAisle.name}.`
                : `Nenhum produto alocado em ${activeAisle.name} (${activeFloor.name}).`}
            </div>
          ) : (
            visibleItems.map(({ product, variant }, idx) => {
              const stock = variant.stock_units || 0;
              const img = variant.image_url || product.image_url;
              return (
                <div
                  key={variant.id}
                  onClick={() => appContext.openDetailModal(product, variant)}
                  style={{
                    padding: isMobile ? '12px 16px' : '13px 20px',
                    borderBottom:
                      idx < visibleItems.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    cursor: 'pointer',
                    background: 'var(--bg-card)',
                    transition: 'background var(--transition-fast)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                    <ProductThumb
                      src={img}
                      alt={variant.variant_sku}
                      hexColor={variant.hex_color}
                      size={40}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '13.5px',
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {product.name_pt}
                      </div>
                      <div
                        style={{
                          fontSize: '11.5px',
                          color: 'var(--text-muted)',
                          marginTop: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {variant.variant_sku} · {currentWarehouse.code} · {activeFloor.code} · {activeAisle.name}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '8px' : '14px', flexShrink: 0 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {stock.toLocaleString('pt-BR')} pç
                      </div>
                      {variant.boxes_count ? (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {variant.boxes_count} cx
                        </div>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        openRelocate(product, variant);
                      }}
                      style={{
                        minHeight: '32px',
                        padding: '0 12px',
                        borderRadius: '9px',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      Realocar
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {aisleProducts.length > ITEMS_PER_PAGE && (
            <div
              style={{
                padding: isMobile ? '12px 14px' : '12px 20px',
                borderTop: '1px solid var(--border-light)',
                background: 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500 }}>
                {startIdx + 1}–{endIdx} de {aisleProducts.length.toLocaleString('pt-BR')} SKUs
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
                  aria-label="Página anterior"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
                    opacity: safePage <= 1 ? 0.35 : 1,
                    padding: 0,
                  }}
                >
                  <ChevronLeft size={15} />
                </button>

                {isMobile ? (
                  <span
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      padding: '0 10px',
                    }}
                  >
                    {safePage} / {totalPages}
                  </span>
                ) : (
                  getVisiblePageNumbers().map((entry, idx) =>
                    entry === 'ellipsis' ? (
                      <span
                        key={`el-${idx}`}
                        style={{
                          padding: '0 6px',
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                        }}
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={entry}
                        type="button"
                        onClick={() => setCurrentPage(entry)}
                        style={{
                          minWidth: '32px',
                          height: '32px',
                          padding: '0 8px',
                          borderRadius: '8px',
                          border:
                            entry === safePage
                              ? '1px solid var(--helen-black)'
                              : '1px solid var(--border-light)',
                          background: entry === safePage ? 'var(--helen-black)' : 'var(--bg-card)',
                          color: entry === safePage ? '#FFFFFF' : 'var(--text-secondary)',
                          fontSize: '12px',
                          fontWeight: entry === safePage ? 700 : 500,
                          cursor: 'pointer',
                        }}
                      >
                        {entry}
                      </button>
                    )
                  )
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage(Math.min(totalPages, safePage + 1))}
                  aria-label="Próxima página"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
                    opacity: safePage >= totalPages ? 0.35 : 1,
                    padding: 0,
                  }}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px' }}>
      {/* BARRA SUPERIOR: GALPÕES + AÇÕES PRINCIPAIS */}
      <div
        style={{
          display: 'flex',
          flexDirection: isCompact ? 'column' : 'row',
          alignItems: isCompact ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        {/* Seletor de Galpões + Novo Galpão + Menu */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: isMobile ? 'nowrap' : 'wrap',
            overflowX: isMobile ? 'auto' : 'visible',
          }}
          className={isMobile ? 'hb-hide-scrollbar' : undefined}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px',
              borderRadius: 'var(--radius-pill)',
              background: 'var(--bg-surface-hover)',
              border: '1px solid var(--border-light)',
              flexShrink: 0,
            }}
          >
            {warehouses.map((w) => {
              const active = w.id === currentWarehouse.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    onSelectWarehouse(w);
                    setSelectedFloorCode('P1');
                    setSelectedAisleCode('A');
                    setMobileViewingAisle(false);
                    setOpenMenu(null);
                  }}
                  style={{
                    height: '32px',
                    padding: isMobile ? '0 12px' : '0 14px',
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: active ? 'var(--helen-black)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--text-secondary)',
                    fontSize: '12.5px',
                    fontWeight: active ? 600 : 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  {isMobile ? w.name.split('-')[0].split('(')[0].trim() : SHORT_WAREHOUSE_LABEL(w)}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={openCreateWarehouse}
            style={{
              height: '36px',
              padding: '0 12px',
              borderRadius: 'var(--radius-pill)',
              border: '1px dashed var(--border-hover)',
              background: 'transparent',
              color: 'var(--text-secondary)',
              fontSize: '12px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <Plus size={13.5} />
            <span>Galpão</span>
          </button>

          {/* Menu (...) do Galpão */}
          <div data-hb-menu="true" style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              className="hb-icon-btn"
              onClick={() => setOpenMenu(openMenu === 'warehouse' ? null : 'warehouse')}
              aria-label="Opções do galpão"
              style={{ width: '34px', height: '34px' }}
            >
              <MoreHorizontal size={16} />
            </button>

            {openMenu === 'warehouse' && (
              <div
                style={{
                  position: 'absolute',
                  left: isMobile ? 'auto' : 0,
                  right: isMobile ? 0 : 'auto',
                  top: '40px',
                  width: '180px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-light)',
                  borderRadius: '12px',
                  boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
                  padding: '6px',
                  zIndex: 50,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px',
                }}
              >
                <button
                  type="button"
                  onClick={openEditWarehouse}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text-primary)',
                    fontSize: '12.5px',
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <Edit2 size={13.5} color="var(--text-secondary)" />
                  <span>Editar galpão</span>
                </button>
                {warehouses.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setDeleteTarget({
                        type: 'warehouse',
                        id: currentWarehouse.id,
                        title: `Excluir ${currentWarehouse.name}?`,
                        subtitle: 'O galpão será removido da lista de depósitos ativos.',
                      });
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--color-danger)',
                      fontSize: '12.5px',
                      fontWeight: 500,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <Trash2 size={13.5} />
                    <span>Excluir galpão</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Ações à direita (Desktop/Tablet) */}
        {!isMobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={openCreateAisle}
              style={{ height: '38px', borderRadius: '10px', padding: '0 14px', fontSize: '12.5px' }}
            >
              <Plus size={14} />
              <span>Nova Rua</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('relocate')}
              style={{ height: '38px', borderRadius: '10px', padding: '0 16px', fontSize: '12.5px' }}
            >
              <ArrowRightLeft size={14} />
              <span>Realocar Carga</span>
            </button>
          </div>
        )}
      </div>

      {/* BARRA DE PISOS / ANDARES (Piso 1 · Piso 2 · Piso 3 · +) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--border-light)',
          gap: '12px',
        }}
      >
        <div
          className="hb-hide-scrollbar"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: isMobile ? '16px' : '22px',
            overflowX: 'auto',
          }}
        >
          {activeFloors.map((fl) => {
            const active = fl.code === activeFloor.code;
            const count = aisleCountByFloor.get(fl.code) || 0;
            return (
              <div
                key={fl.id}
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  borderBottom: active ? '2px solid var(--helen-black)' : '2px solid transparent',
                  flexShrink: 0,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFloorCode(fl.code);
                    setMobileViewingAisle(false);
                    setOpenMenu(null);
                  }}
                  style={{
                    padding: '10px 2px 12px',
                    border: 'none',
                    background: 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontSize: '13.5px',
                    fontWeight: active ? 700 : 500,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'color var(--transition-fast)',
                  }}
                >
                  <span>{fl.name}</span>
                  {!isMobile && (
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: '9999px',
                        background: 'var(--bg-surface-hover)',
                        border: '1px solid var(--border-light)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {count} {count === 1 ? 'rua' : 'ruas'}
                    </span>
                  )}
                </button>

                {active && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditFloor(fl);
                    }}
                    title={`Renomear ${fl.name}`}
                    aria-label={`Renomear ${fl.name}`}
                    style={{
                      width: '24px',
                      height: '24px',
                      marginBottom: '2px',
                      borderRadius: '6px',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <Edit2 size={12.5} />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={openCreateFloor}
            title="Adicionar novo andar"
            aria-label="Adicionar novo andar"
            style={{
              width: '28px',
              height: '28px',
              marginBottom: '2px',
              borderRadius: '9999px',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-card)',
              color: 'var(--text-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Plus size={14} />
          </button>
        </div>

        {/* Menu discreto do Piso ativo (Editar / Excluir Piso) */}
        <div data-hb-menu="true" style={{ position: 'relative', flexShrink: 0, paddingBottom: '4px' }}>
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'floor' ? null : 'floor')}
            aria-label="Opções do piso"
            style={{
              height: '28px',
              padding: '0 8px',
              borderRadius: '8px',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <MoreHorizontal size={16} />
          </button>

          {openMenu === 'floor' && (
            <div
              style={{
                position: 'absolute',
                right: 0,
                top: '34px',
                width: '176px',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-light)',
                borderRadius: '12px',
                boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12)',
                padding: '6px',
                zIndex: 50,
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              <button
                type="button"
                onClick={() => openEditFloor(activeFloor)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-primary)',
                  fontSize: '12.5px',
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Edit2 size={13.5} color="var(--text-secondary)" />
                <span>Editar {activeFloor.name}</span>
              </button>
              {activeFloors.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setDeleteTarget({
                      type: 'floor',
                      id: activeFloor.id,
                      title: `Excluir ${activeFloor.name}?`,
                      subtitle: `Todas as ruas vinculadas a ${activeFloor.name} serão removidas deste galpão.`,
                    });
                  }}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--color-danger)',
                    fontSize: '12.5px',
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <Trash2 size={13.5} />
                  <span>Excluir piso</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ÁREA PRINCIPAL: MASTER-DETAIL (Desktop) OU PILHA COM VOLTAR (Mobile) */}
      {isMobile && mobileViewingAisle ? (
        renderAisleDetailPanel()
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isCompact ? '1fr' : 'minmax(290px, 38%) 1fr',
            gap: isMobile ? '14px' : '20px',
            alignItems: 'start',
          }}
        >
          {/* COLUNA ESQUERDA: RUAS DO PISO ATIVO */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 2px',
              }}
            >
              <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                Ruas · {activeFloor.name}
              </span>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                ({activeAisles.length})
              </span>
            </div>

            {activeAisles.length === 0 ? (
              <div
                className="card"
                style={{
                  padding: '28px 18px',
                  borderRadius: '14px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  Nenhuma rua cadastrada neste piso.
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={openCreateAisle}
                  style={{ minHeight: '38px', borderRadius: '10px', fontSize: '12.5px' }}
                >
                  <Plus size={14} />
                  <span>Cadastrar Rua</span>
                </button>
              </div>
            ) : (
              activeAisles.map((aisle) => {
                const isSelected = !isMobile && activeAisle?.code === aisle.code;
                const stats = aisleStats.get(aisle.code) || { skuCount: 0, totalPieces: 0 };

                return (
                  <button
                    key={aisle.id}
                    type="button"
                    onClick={() => {
                      setSelectedAisleCode(aisle.code);
                      if (isMobile) {
                        setMobileViewingAisle(true);
                      }
                    }}
                    style={{
                      width: '100%',
                      padding: isMobile ? '13px 14px' : '14px 16px',
                      borderRadius: '14px',
                      border: isSelected ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                      background: isSelected ? 'var(--bg-surface-hover)' : 'var(--bg-card)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'border-color var(--transition-fast), background var(--transition-fast)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '10px',
                          background: isSelected ? 'var(--helen-black)' : 'var(--bg-surface-hover)',
                          border: isSelected ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                          color: isSelected ? '#FFFFFF' : 'var(--text-primary)',
                          fontSize: '14px',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {aisle.code}
                      </div>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: '14px',
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            lineHeight: 1.25,
                          }}
                        >
                          {aisle.name}
                        </div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: 'var(--text-secondary)',
                            marginTop: '2px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {aisle.description || `${currentWarehouse.code} · ${activeFloor.name}`}
                        </div>
                        {isMobile && (
                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {stats.skuCount.toLocaleString('pt-BR')} SKUs · {stats.totalPieces.toLocaleString('pt-BR')} pç
                          </div>
                        )}
                      </div>
                    </div>

                    {isMobile ? (
                      <ChevronRight size={17} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    ) : (
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {stats.skuCount.toLocaleString('pt-BR')} SKUs
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>
                          {stats.totalPieces.toLocaleString('pt-BR')} pç
                        </div>
                      </div>
                    )}
                  </button>
                );
              })
            )}

            {/* Ações rápidas no Mobile abaixo da lista de ruas */}
            {isMobile && (
              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={openCreateAisle}
                  style={{ flex: 1, minHeight: '44px', borderRadius: '12px', fontSize: '13px', justifyContent: 'center' }}
                >
                  <Plus size={15} />
                  <span>Nova Rua</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onNavigate('relocate')}
                  style={{ flex: 1, minHeight: '44px', borderRadius: '12px', fontSize: '13px', justifyContent: 'center' }}
                >
                  <ArrowRightLeft size={15} />
                  <span>Realocar</span>
                </button>
              </div>
            )}
          </div>

          {/* COLUNA DIREITA (Desktop/Tablet): PRODUTOS DA RUA SELECIONADA */}
          {!isMobile && renderAisleDetailPanel()}
        </div>
      )}

      {/* MODAL: NOVO / EDITAR GALPÃO */}
      {whModal &&
        createPortal(
          <div
            className="modal-overlay"
            onClick={() => setWhModal(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: isMobile ? 'flex-end' : 'center',
              justifyContent: 'center',
              zIndex: 10000,
              padding: isMobile ? '0' : '16px',
            }}
          >
            <form
              className={isMobile ? 'card hb-mobile-sheet' : 'card'}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveWarehouse}
              style={{
                width: '100%',
                maxWidth: isMobile ? '100%' : '420px',
                borderRadius: isMobile ? '20px 20px 0 0' : '16px',
                padding: isMobile ? '16px 18px calc(24px + env(safe-area-inset-bottom, 0px))' : '22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                  {whModal.mode === 'create' ? 'Novo Galpão' : 'Editar Galpão'}
                </h3>
                <button type="button" className="hb-icon-btn" onClick={() => setWhModal(null)} style={{ width: '32px', height: '32px' }}>
                  <X size={15} />
                </button>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Nome do Galpão
                </label>
                <input
                  type="text"
                  required
                  value={whModal.name}
                  onChange={(e) => setWhModal({ ...whModal, name: e.target.value })}
                  placeholder="Ex: Galpão 1 · Matriz"
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: isMobile ? '16px' : '13px',
                    outline: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    Sigla
                  </label>
                  <input
                    type="text"
                    required
                    value={whModal.code}
                    onChange={(e) => setWhModal({ ...whModal, code: e.target.value.toUpperCase() })}
                    placeholder="DEP4"
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      fontWeight: 600,
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    Endereço (opcional)
                  </label>
                  <input
                    type="text"
                    value={whModal.address}
                    onChange={(e) => setWhModal({ ...whModal, address: e.target.value })}
                    placeholder="Rua / Cidade"
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setWhModal(null)} style={{ flex: 1, minHeight: '42px', borderRadius: '12px' }}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 1.3, minHeight: '42px', borderRadius: '12px' }}>
                  <Check size={15} />
                  <span>Salvar</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL: NOVO / EDITAR PISO (ANDAR) */}
      {floorModal &&
        createPortal(
          <div
            className="modal-overlay"
            onClick={() => setFloorModal(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: isMobile ? 'flex-end' : 'center',
              justifyContent: 'center',
              zIndex: 10000,
              padding: isMobile ? '0' : '16px',
            }}
          >
            <form
              className={isMobile ? 'card hb-mobile-sheet' : 'card'}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveFloor}
              style={{
                width: '100%',
                maxWidth: isMobile ? '100%' : '400px',
                borderRadius: isMobile ? '20px 20px 0 0' : '16px',
                padding: isMobile ? '16px 18px calc(24px + env(safe-area-inset-bottom, 0px))' : '22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                  {floorModal.mode === 'create' ? 'Novo Andar / Piso' : 'Editar Andar / Piso'}
                </h3>
                <button type="button" className="hb-icon-btn" onClick={() => setFloorModal(null)} style={{ width: '32px', height: '32px' }}>
                  <X size={15} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    Nome do Andar / Piso
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={floorModal.name}
                    onChange={(e) => setFloorModal({ ...floorModal, name: e.target.value })}
                    placeholder="Ex: 4º Andar, 5º Andar, 7º Andar, Térreo"
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    Sigla
                  </label>
                  <input
                    type="text"
                    required
                    value={floorModal.code}
                    onChange={(e) => setFloorModal({ ...floorModal, code: e.target.value.toUpperCase() })}
                    placeholder="4A"
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      fontWeight: 600,
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setFloorModal(null)} style={{ flex: 1, minHeight: '42px', borderRadius: '12px' }}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 1.3, minHeight: '42px', borderRadius: '12px' }}>
                  <Check size={15} />
                  <span>Salvar</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL: NOVA / EDITAR RUA */}
      {aisleModal &&
        createPortal(
          <div
            className="modal-overlay"
            onClick={() => setAisleModal(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: isMobile ? 'flex-end' : 'center',
              justifyContent: 'center',
              zIndex: 10000,
              padding: isMobile ? '0' : '16px',
            }}
          >
            <form
              className={isMobile ? 'card hb-mobile-sheet' : 'card'}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveAisle}
              style={{
                width: '100%',
                maxWidth: isMobile ? '100%' : '420px',
                borderRadius: isMobile ? '20px 20px 0 0' : '16px',
                padding: isMobile ? '16px 18px calc(24px + env(safe-area-inset-bottom, 0px))' : '22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                    {aisleModal.mode === 'create' ? 'Nova Rua' : 'Editar Rua'}
                  </h3>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {currentWarehouse.code} · {activeFloor.name}
                  </div>
                </div>
                <button type="button" className="hb-icon-btn" onClick={() => setAisleModal(null)} style={{ width: '32px', height: '32px' }}>
                  <X size={15} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    Letra
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={aisleModal.code}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setAisleModal({
                        ...aisleModal,
                        code: val,
                        name: aisleModal.mode === 'create' ? `Rua ${val}` : aisleModal.name,
                      });
                    }}
                    placeholder="F"
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      fontWeight: 700,
                      textAlign: 'center',
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    Nome da Rua
                  </label>
                  <input
                    type="text"
                    required
                    value={aisleModal.name}
                    onChange={(e) => setAisleModal({ ...aisleModal, name: e.target.value })}
                    placeholder="Ex: Rua F"
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Setor / Categoria (opcional)
                </label>
                <input
                  type="text"
                  value={aisleModal.description}
                  onChange={(e) => setAisleModal({ ...aisleModal, description: e.target.value })}
                  placeholder="Ex: Esmaltes em Gel"
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: isMobile ? '16px' : '13px',
                    outline: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setAisleModal(null)} style={{ flex: 1, minHeight: '42px', borderRadius: '12px' }}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 1.3, minHeight: '42px', borderRadius: '12px' }}>
                  <Check size={15} />
                  <span>Salvar</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL: CONFIRMAR EXCLUSÃO */}
      {deleteTarget &&
        createPortal(
          <div
            className="modal-overlay"
            onClick={() => setDeleteTarget(null)}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: isMobile ? 'flex-end' : 'center',
              justifyContent: 'center',
              zIndex: 10000,
              padding: isMobile ? '0' : '16px',
            }}
          >
            <div
              className={isMobile ? 'card hb-mobile-sheet' : 'card'}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: isMobile ? '100%' : '390px',
                borderRadius: isMobile ? '20px 20px 0 0' : '16px',
                padding: isMobile ? '16px 18px calc(24px + env(safe-area-inset-bottom, 0px))' : '22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {deleteTarget.title}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {deleteTarget.subtitle}
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} style={{ flex: 1, minHeight: '42px', borderRadius: '12px' }}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmDelete}
                  style={{ flex: 1.2, minHeight: '42px', borderRadius: '12px' }}
                >
                  Excluir
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
