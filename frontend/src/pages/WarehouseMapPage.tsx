import React, { useState, useMemo } from 'react';
import {
  MapPin,
  Building2,
  Plus,
  Search,
  ArrowRightLeft,
  Edit2,
  Trash2,
  Boxes,
  X,
  Check,
  AlertTriangle,
  ChevronDown,
} from 'lucide-react';
import type { Product, ProductVariant, Warehouse, StorageAisle, StorageShelf } from '../shared/types';
import type { NavTab } from '../widgets/Sidebar/Sidebar';
import { BackButton } from '../shared/ui/BackButton';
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

export const WarehouseMapPage: React.FC<WarehouseMapPageProps> = ({
  currentWarehouse: propCurrentWarehouse,
  warehouses: propWarehouses,
  onSelectWarehouse: propOnSelectWarehouse,
  products: propProducts,
  onGoBack,
  onNavigate: propOnNavigate,
}) => {
  const navigate = useNavigate();
  const appContext = useApp();
  const { isMobile } = useViewport();

  const warehouses = propWarehouses || appContext.warehouses;
  const currentWarehouse = propCurrentWarehouse || appContext.currentWarehouse;
  const onSelectWarehouse = propOnSelectWarehouse || appContext.setCurrentWarehouse;
  const products = propProducts || appContext.products;

  const storageAisles = appContext.storageAisles;
  const storageShelves = appContext.storageShelves;

  const onNavigate = (tab: NavTab) => {
    if (propOnNavigate) {
      propOnNavigate(tab);
    } else {
      navigate(TAB_ROUTE_MAP[tab] || '/dashboard');
    }
  };

  // Filtro de busca textual
  const [searchTerm, setSearchTerm] = useState('');

  // Ruas do galpão ativo
  const activeAisles = useMemo(() => {
    return storageAisles.filter((a) => a.warehouse_code === currentWarehouse.code);
  }, [storageAisles, currentWarehouse.code]);

  // Rua selecionada (padrão primeira do galpão ou 'A')
  const [selectedAisleCode, setSelectedAisleCode] = useState<string>('A');

  // Assegurar que a rua selecionada existe no galpão ativo
  const activeAisle = useMemo(() => {
    const match = activeAisles.find((a) => a.code === selectedAisleCode);
    return match || activeAisles[0] || null;
  }, [activeAisles, selectedAisleCode]);

  // Armários/prateleiras da rua selecionada
  const activeShelves = useMemo(() => {
    if (!activeAisle) return [];
    return storageShelves.filter(
      (s) => s.warehouse_code === currentWarehouse.code && s.aisle_code === activeAisle.code
    );
  }, [storageShelves, currentWarehouse.code, activeAisle]);

  // Armário selecionado (padrão primeiro ou '01')
  const [selectedShelfCode, setSelectedShelfCode] = useState<string>('01');

  // Assegurar que o armário selecionado existe na rua ativa
  const activeShelf = useMemo(() => {
    const match = activeShelves.find((s) => s.code === selectedShelfCode);
    return match || activeShelves[0] || null;
  }, [activeShelves, selectedShelfCode]);

  // Mapeamento dinâmico de produtos alocados por posição
  // Chave: `${warehouse_code}|${aisle}|${shelf}`
  const productsByCoordinate = useMemo(() => {
    const map = new Map<string, { product: Product; variant: ProductVariant }[]>();

    products.forEach((prod) => {
      prod.variants.forEach((v) => {
        const wh = v.warehouse_code || 'DEP1';
        const aisle = v.aisle || 'A';
        const shelf = v.shelf || '01';
        const key = `${wh}|${aisle}|${shelf}`;

        const list = map.get(key) || [];
        list.push({ product: prod, variant: v });
        map.set(key, list);
      });
    });

    return map;
  }, [products]);

  // Estatísticas agregadas por rua
  const aisleStats = useMemo(() => {
    const stats = new Map<string, { skuCount: number; totalPieces: number }>();

    activeAisles.forEach((a) => {
      let skus = 0;
      let pieces = 0;

      products.forEach((prod) => {
        prod.variants.forEach((v) => {
          const wh = v.warehouse_code || 'DEP1';
          const aisle = v.aisle || 'A';
          if (wh === currentWarehouse.code && aisle === a.code) {
            skus += 1;
            pieces += v.stock_units || 0;
          }
        });
      });

      stats.set(a.code, { skuCount: skus, totalPieces: pieces });
    });

    return stats;
  }, [activeAisles, products, currentWarehouse.code]);

  // Filtro de busca de ruas e armários
  const displayedAisles = useMemo(() => {
    if (!searchTerm.trim()) return activeAisles;
    const q = searchTerm.toLowerCase().trim();
    return activeAisles.filter(
      (a) =>
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.description && a.description.toLowerCase().includes(q))
    );
  }, [activeAisles, searchTerm]);

  const displayedShelves = useMemo(() => {
    if (!searchTerm.trim()) return activeShelves;
    const q = searchTerm.toLowerCase().trim();
    return activeShelves.filter(
      (s) =>
        s.code.toLowerCase().includes(q) ||
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.description && s.description.toLowerCase().includes(q)) ||
        `p-${s.code}`.toLowerCase().includes(q)
    );
  }, [activeShelves, searchTerm]);

  // Estados dos Modais de CRUD
  const [warehouseModal, setWarehouseModal] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    data: { id?: string; code: string; name: string; address: string };
  } | null>(null);

  const [aisleModal, setAisleModal] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    data: { id?: string; warehouse_code: string; code: string; name: string; description: string };
  } | null>(null);

  const [shelfModal, setShelfModal] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    data: {
      id?: string;
      warehouse_code: string;
      aisle_code: string;
      code: string;
      name: string;
      levels: string;
      description: string;
    };
  } | null>(null);

  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    type: 'warehouse' | 'aisle' | 'shelf';
    id: string;
    title: string;
    message: string;
  } | null>(null);

  // Handlers para CRUD de Galpão
  const handleSaveWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!warehouseModal) return;
    const { mode, data } = warehouseModal;

    const code = data.code.trim().toUpperCase() || 'DEP1';
    const name = data.name.trim() || `Galpão ${code}`;
    const address = data.address.trim() || 'Unidade Helen Color';

    if (mode === 'create') {
      const newWh: Warehouse = {
        id: `wh-${Date.now()}`,
        code,
        name,
        address,
        active: true,
      };
      appContext.addWarehouse(newWh);
      onSelectWarehouse(newWh);
    } else if (data.id) {
      appContext.updateWarehouse({
        id: data.id,
        code,
        name,
        address,
        active: true,
      });
    }

    setWarehouseModal(null);
  };

  // Handlers para CRUD de Rua
  const handleSaveAisle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aisleModal) return;
    const { mode, data } = aisleModal;

    const code = data.code.trim().toUpperCase() || 'A';
    const name = data.name.trim() || `Rua ${code}`;
    const description = data.description.trim() || undefined;

    if (mode === 'create') {
      const newAisle: StorageAisle = {
        id: `aisle-${Date.now()}`,
        warehouse_code: data.warehouse_code,
        code,
        name,
        description,
      };
      appContext.addStorageAisle(newAisle);

      // Criar automaticamente prateleira padrão 01 se for rua nova
      const defaultShelf: StorageShelf = {
        id: `shelf-${Date.now()}-01`,
        warehouse_code: data.warehouse_code,
        aisle_code: code,
        code: '01',
        name: 'Armário 01',
        levels: ['N1', 'N2', 'N3'],
      };
      appContext.addStorageShelf(defaultShelf);

      setSelectedAisleCode(code);
      setSelectedShelfCode('01');
    } else if (data.id) {
      appContext.updateStorageAisle({
        id: data.id,
        warehouse_code: data.warehouse_code,
        code,
        name,
        description,
      });
      setSelectedAisleCode(code);
    }

    setAisleModal(null);
  };

  // Handlers para CRUD de Armário / Prateleira
  const handleSaveShelf = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shelfModal) return;
    const { mode, data } = shelfModal;

    const code = data.code.trim().toUpperCase() || '01';
    const name = data.name.trim() || `Armário ${code}`;
    const description = data.description.trim() || undefined;
    const levelsArr = data.levels
      .split(',')
      .map((l) => l.trim())
      .filter(Boolean);

    if (mode === 'create') {
      const newShelf: StorageShelf = {
        id: `shelf-${Date.now()}`,
        warehouse_code: data.warehouse_code,
        aisle_code: data.aisle_code,
        code,
        name,
        levels: levelsArr.length > 0 ? levelsArr : ['N1', 'N2', 'N3'],
        description,
      };
      appContext.addStorageShelf(newShelf);
      setSelectedShelfCode(code);
    } else if (data.id) {
      appContext.updateStorageShelf({
        id: data.id,
        warehouse_code: data.warehouse_code,
        aisle_code: data.aisle_code,
        code,
        name,
        levels: levelsArr.length > 0 ? levelsArr : ['N1', 'N2', 'N3'],
        description,
      });
      setSelectedShelfCode(code);
    }

    setShelfModal(null);
  };

  // Handler de Exclusão Unificado
  const handleExecuteDelete = () => {
    if (!deleteConfirmModal) return;
    const { type, id } = deleteConfirmModal;

    if (type === 'warehouse') {
      appContext.deleteWarehouse(id);
    } else if (type === 'aisle') {
      appContext.deleteStorageAisle(id);
    } else if (type === 'shelf') {
      appContext.deleteStorageShelf(id);
    }

    setDeleteConfirmModal(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', textAlign: 'left' }}>
      {/* 1. BARRA SUPERIOR CORPORATIVA HELENBOX */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
          paddingBottom: '2px',
        }}
      >
        {/* Lado Esquerdo: Voltar + Seletor Pílula de Galpão + Ação de Novo Galpão */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', maxWidth: '100%' }}>
          {onGoBack && !isMobile && <BackButton onClick={onGoBack} />}

          {/* Pílulas de Seleção de Galpão */}
          <div
            className="hb-hide-scrollbar"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: 'var(--bg-surface-hover)',
              padding: '4px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              gap: '2px',
              overflowX: 'auto',
              maxWidth: '100%',
            }}
          >
            {warehouses.map((wh) => {
              const isActive = wh.code === currentWarehouse.code;
              return (
                <button
                  key={wh.id}
                  type="button"
                  onClick={() => onSelectWarehouse(wh)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 16px',
                    fontSize: '12.5px',
                    fontWeight: isActive ? 700 : 500,
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: isActive ? 'var(--helen-black)' : 'transparent',
                    color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  <Building2 size={13} style={{ opacity: isActive ? 1 : 0.7 }} />
                  <span>{wh.name || wh.code}</span>
                  <span
                    style={{
                      fontSize: '10.5px',
                      opacity: 0.75,
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 700,
                      marginLeft: '2px',
                    }}
                  >
                    ({wh.code})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Botão + Novo Galpão */}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              setWarehouseModal({
                isOpen: true,
                mode: 'create',
                data: { code: `DEP${warehouses.length + 1}`, name: '', address: '' },
              })
            }
            style={{
              height: '34px',
              padding: '0 12px',
              borderRadius: 'var(--radius-pill)',
              border: '1px dashed var(--border-light)',
              fontSize: '12px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
            title="Cadastrar novo galpão ou estoque"
          >
            <Plus size={13} />
            <span>Novo Galpão</span>
          </button>

          {/* Botão Editar Galpão Atual */}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              setWarehouseModal({
                isOpen: true,
                mode: 'edit',
                data: {
                  id: currentWarehouse.id,
                  code: currentWarehouse.code,
                  name: currentWarehouse.name,
                  address: currentWarehouse.address,
                },
              })
            }
            style={{ width: '32px', height: '32px', padding: 0, borderRadius: '50%' }}
            title="Editar dados deste galpão"
          >
            <Edit2 size={13} />
          </button>

          {/* Botão Excluir Galpão (apenas se houver mais de 1) */}
          {warehouses.length > 1 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() =>
                setDeleteConfirmModal({
                  type: 'warehouse',
                  id: currentWarehouse.id,
                  title: `Excluir Galpão ${currentWarehouse.name}?`,
                  message: `Atenção: remover este galpão (${currentWarehouse.code}) afetará a visualização das ruas associadas. Tem certeza?`,
                })
              }
              style={{ width: '32px', height: '32px', padding: 0, borderRadius: '50%', color: 'var(--color-danger)' }}
              title="Excluir este galpão"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>

        {/* Lado Direito: Busca + Ações Rápidas (+ Nova Rua, + Novo Armário, Realocar) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 auto', justifyContent: isMobile ? 'stretch' : 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minWidth: '160px', maxWidth: isMobile ? '100%' : '300px', flex: isMobile ? '1 1 100%' : '1 1 auto' }}>
            <input
              type="text"
              placeholder="Buscar rua ou armário..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                height: '38px',
                padding: '0 14px 0 34px',
                borderRadius: 'var(--radius-pill)',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                outline: 'none',
              }}
            />
            <Search
              size={13}
              color="var(--text-muted)"
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
            />
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              setAisleModal({
                isOpen: true,
                mode: 'create',
                data: {
                  warehouse_code: currentWarehouse.code,
                  code: String.fromCharCode(65 + activeAisles.length),
                  name: `Rua ${String.fromCharCode(65 + activeAisles.length)}`,
                  description: '',
                },
              })
            }
            style={{
              height: '38px',
              padding: '0 14px',
              borderRadius: 'var(--radius-pill)',
              fontSize: '12px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Plus size={14} />
            <span>Nova Rua</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (!activeAisle) return;
              const nextNumber = String(activeShelves.length + 1).padStart(2, '0');
              setShelfModal({
                isOpen: true,
                mode: 'create',
                data: {
                  warehouse_code: currentWarehouse.code,
                  aisle_code: activeAisle.code,
                  code: nextNumber,
                  name: `Armário ${nextNumber}`,
                  levels: 'N1, N2, N3',
                  description: '',
                },
              });
            }}
            style={{
              height: '38px',
              padding: '0 14px',
              borderRadius: 'var(--radius-pill)',
              fontSize: '12px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
            }}
          >
            <Plus size={14} />
            <span>Novo Armário</span>
          </button>

          {onNavigate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate('relocate')}
              style={{
                height: '38px',
                padding: '0 16px',
                borderRadius: 'var(--radius-pill)',
                fontSize: '12.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
              }}
            >
              <ArrowRightLeft size={14} />
              <span>Realocar Carga</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. NÍVEL 1: RUAS DO GALPÃO ATIVO */}
      <div className="card" style={{ padding: '18px 20px', borderRadius: '16px', background: 'var(--bg-card)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '14px',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
              Corredores & Ruas ({currentWarehouse.name})
            </h2>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Selecione uma rua para visualizar e gerenciar seus armários e prateleiras
            </div>
          </div>

          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
            {displayedAisles.length} {displayedAisles.length === 1 ? 'rua cadastrada' : 'ruas cadastradas'}
          </div>
        </div>

        {displayedAisles.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}>
            <MapPin size={32} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Nenhuma rua encontrada neste galpão
            </div>
            <div style={{ fontSize: '12px', marginTop: '4px' }}>
              Clique em "+ Nova Rua" para começar a mapear o seu galpão.
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(230px, 1fr))',
              gap: isMobile ? '10px' : '12px',
            }}
          >
            {displayedAisles.map((a) => {
              const isSelected = activeAisle?.code === a.code;
              const stats = aisleStats.get(a.code) || { skuCount: 0, totalPieces: 0 };
              const shelfCount = storageShelves.filter(
                (s) => s.warehouse_code === currentWarehouse.code && s.aisle_code === a.code
              ).length;

              return (
                <div
                  key={a.id}
                  onClick={() => {
                    setSelectedAisleCode(a.code);
                    // Selecionar o primeiro armário daquela rua
                    const firstShelf = storageShelves.find(
                      (s) => s.warehouse_code === currentWarehouse.code && s.aisle_code === a.code
                    );
                    if (firstShelf) setSelectedShelfCode(firstShelf.code);
                  }}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: isSelected ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                    background: isSelected ? 'var(--bg-surface-hover)' : 'var(--bg-card)',
                    boxShadow: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: '86px',
                  }}
                >
                  {/* Linha Superior: Nome da Rua + Ações Discretas */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 800,
                          color: 'var(--text-primary)',
                        }}
                      >
                        {a.name || `Rua ${a.code}`}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border-light)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {a.code}
                      </span>
                    </div>

                    <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setAisleModal({
                            isOpen: true,
                            mode: 'edit',
                            data: {
                              id: a.id,
                              warehouse_code: a.warehouse_code,
                              code: a.code,
                              name: a.name,
                              description: a.description || '',
                            },
                          })
                        }
                        style={{ width: '26px', height: '26px', padding: 0, borderRadius: '50%' }}
                        title="Editar rua"
                      >
                        <Edit2 size={12} />
                      </button>

                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setDeleteConfirmModal({
                            type: 'aisle',
                            id: a.id,
                            title: `Excluir Rua ${a.name}?`,
                            message: `Deseja excluir a Rua ${a.name} (${a.code}) deste galpão? Todos os armários e prateleiras vinculados a ela serão removidos.`,
                          })
                        }
                        style={{ width: '26px', height: '26px', padding: 0, borderRadius: '50%', color: 'var(--color-danger)' }}
                        title="Excluir rua"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Linha Inferior: Quantidade de Armários e Total em Peças */}
                  <div style={{ marginTop: '8px' }}>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {shelfCount} {shelfCount === 1 ? 'armário' : 'armários'} •{' '}
                      <span style={{ color: stats.skuCount > 0 ? '#10B981' : 'var(--text-muted)' }}>
                        {stats.skuCount} {stats.skuCount === 1 ? 'SKU' : 'SKUs'} ({stats.totalPieces.toLocaleString('pt-BR')} pç)
                      </span>
                    </div>
                    {a.description && (
                      <div
                        style={{
                          fontSize: '11px',
                          color: 'var(--text-muted)',
                          marginTop: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {a.description}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. NÍVEL 2: ARMÁRIOS / PRATELEIRAS DA RUA SELECIONADA */}
      {activeAisle && (
        <div className="card" style={{ padding: '18px 20px', borderRadius: '16px', background: 'var(--bg-card)' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '14px',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                Armários & Prateleiras na {activeAisle.name || `Rua ${activeAisle.code}`}
              </h3>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Gerencie os armários, prateleiras e níveis físicos cadastrados nesta rua
              </div>
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const nextNumber = String(activeShelves.length + 1).padStart(2, '0');
                setShelfModal({
                  isOpen: true,
                  mode: 'create',
                  data: {
                    warehouse_code: currentWarehouse.code,
                    aisle_code: activeAisle.code,
                    code: nextNumber,
                    name: `Armário ${nextNumber}`,
                    levels: 'N1, N2, N3',
                    description: '',
                  },
                });
              }}
              style={{
                borderRadius: 'var(--radius-pill)',
                fontSize: '11.5px',
                padding: '4px 12px',
                border: '1px dashed var(--border-light)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Plus size={13} />
              <span>Adicionar Armário</span>
            </button>
          </div>

          {displayedShelves.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--text-muted)' }}>
              <Boxes size={28} style={{ margin: '0 auto 6px', opacity: 0.3 }} />
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                Nenhum armário cadastrado na {activeAisle.name}
              </div>
              <div style={{ fontSize: '11.5px', marginTop: '2px' }}>
                Clique em "+ Adicionar Armário" para criar estantes ou prateleiras nesta rua.
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(200px, 1fr))',
                gap: isMobile ? '10px' : '12px',
              }}
            >
              {displayedShelves.map((sh) => {
                const isSelected = activeShelf?.code === sh.code;
                const coordKey = `${currentWarehouse.code}|${activeAisle.code}|${sh.code}`;
                const productsInShelf = productsByCoordinate.get(coordKey) || [];
                const totalUnits = productsInShelf.reduce((acc, curr) => acc + (curr.variant.stock_units || 0), 0);
                const hasProducts = productsInShelf.length > 0;

                return (
                  <div
                    key={sh.id}
                    onClick={() => setSelectedShelfCode(sh.code)}
                    style={{
                      padding: '14px 16px',
                      borderRadius: '12px',
                      border: isSelected ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                      background: isSelected ? 'var(--bg-surface-hover)' : 'var(--bg-card)',
                      boxShadow: 'none',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      position: 'relative',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                        {sh.name || `Armário ${sh.code}`}
                      </div>

                      <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setShelfModal({
                              isOpen: true,
                              mode: 'edit',
                              data: {
                                id: sh.id,
                                warehouse_code: sh.warehouse_code,
                                aisle_code: sh.aisle_code,
                                code: sh.code,
                                name: sh.name || `Armário ${sh.code}`,
                                levels: (sh.levels || ['N1', 'N2', 'N3']).join(', '),
                                description: sh.description || '',
                              },
                            })
                          }
                          style={{ width: '24px', height: '24px', padding: 0, borderRadius: '50%' }}
                          title="Editar armário"
                        >
                          <Edit2 size={11.5} />
                        </button>

                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setDeleteConfirmModal({
                              type: 'shelf',
                              id: sh.id,
                              title: `Excluir Armário ${sh.code}?`,
                              message: `Deseja remover o Armário/Prateleira ${sh.code} da Rua ${activeAisle.name}?`,
                            })
                          }
                          style={{ width: '24px', height: '24px', padding: 0, borderRadius: '50%', color: 'var(--color-danger)' }}
                          title="Excluir armário"
                        >
                          <Trash2 size={11.5} />
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: '20px',
                        fontWeight: 800,
                        color: 'var(--text-primary)',
                        marginTop: '4px',
                      }}
                    >
                      P-{sh.code}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                      {hasProducts ? (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '5px',
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#10B981',
                          }}
                        >
                          {productsInShelf.length} {productsInShelf.length === 1 ? 'SKU' : 'SKUs'} ({totalUnits.toLocaleString('pt-BR')} pç)
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 600,
                            padding: '2px 7px',
                            borderRadius: '5px',
                            background: 'var(--bg-surface-hover)',
                            color: 'var(--text-muted)',
                            border: '1px solid var(--border-light)',
                          }}
                        >
                          Vazio / Disponível
                        </span>
                      )}
                    </div>

                    {sh.levels && sh.levels.length > 0 && (
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '6px', fontWeight: 500 }}>
                        Níveis: {sh.levels.join(' • ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: CADASTRAR OU EDITAR GALPÃO (ESTOQUE)                             */}
      {/* ========================================================================= */}
      {warehouseModal && (
        <div
          className="modal-overlay"
          onClick={() => setWarehouseModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 120,
            padding: '16px',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveWarehouse}
            style={{
              width: '100%',
              maxWidth: '520px',
              padding: '28px',
              borderRadius: '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              boxShadow: '0 25px 60px -10px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              textAlign: 'left',
            }}
          >
            {/* Cabeçalho Limpo no Padrão HelenBox */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '14px', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--helen-red)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {warehouseModal.mode === 'create' ? 'NOVO ESTOQUE' : 'EDITAR GALPÃO'}
                </div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '3px 0 0', color: 'var(--text-primary)', letterSpacing: '-0.3px' }}>
                  {warehouseModal.mode === 'create' ? 'Cadastrar Novo Galpão' : warehouseModal.data.name || `Galpão ${warehouseModal.data.code}`}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setWarehouseModal(null)}
                style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Código <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="DEP1"
                  value={warehouseModal.data.code}
                  onChange={(e) =>
                    setWarehouseModal({
                      ...warehouseModal,
                      data: { ...warehouseModal.data, code: e.target.value.toUpperCase() },
                    })
                  }
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 800,
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Nome do Galpão <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: Galpão 1 - Matriz (São Paulo)"
                  value={warehouseModal.data.name}
                  onChange={(e) =>
                    setWarehouseModal({
                      ...warehouseModal,
                      data: { ...warehouseModal.data, name: e.target.value },
                    })
                  }
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontWeight: 600,
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                Endereço / Identificação do Local
              </label>
              <input
                type="text"
                placeholder="Ex: Av. das Nações, 1420 - Galpão 4, SP"
                value={warehouseModal.data.address}
                onChange={(e) =>
                  setWarehouseModal({
                    ...warehouseModal,
                    data: { ...warehouseModal.data, address: e.target.value },
                  })
                }
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontWeight: 600,
                  outline: 'none',
                }}
              />
            </div>

            {/* Rodapé de Ações */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px', paddingTop: '16px', borderTop: '1px solid var(--border-light)' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setWarehouseModal(null)}
                style={{ height: '40px', padding: '0 20px', borderRadius: 'var(--radius-pill)', fontSize: '13px' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  height: '40px',
                  padding: '0 22px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '13px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'var(--helen-black)',
                  boxShadow: 'none',
                }}
              >
                <Check size={15} />
                <span>{warehouseModal.mode === 'create' ? 'Cadastrar Galpão' : 'Salvar Alterações'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: CADASTRAR OU EDITAR RUA                                          */}
      {/* ========================================================================= */}
      {aisleModal && (
        <div
          className="modal-overlay"
          onClick={() => setAisleModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 120,
            padding: '16px',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveAisle}
            style={{
              width: '100%',
              maxWidth: '520px',
              padding: '28px',
              borderRadius: '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              boxShadow: '0 25px 60px -10px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              textAlign: 'left',
            }}
          >
            {/* Cabeçalho Limpo no Padrão HelenBox */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '14px', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--helen-red)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {aisleModal.mode === 'create' ? 'NOVO CORREDOR' : 'EDITAR RUA'}
                </div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '3px 0 0', color: 'var(--text-primary)', letterSpacing: '-0.3px' }}>
                  {aisleModal.mode === 'create' ? 'Cadastrar Nova Rua' : aisleModal.data.name || `Rua ${aisleModal.data.code}`}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setAisleModal(null)}
                style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                Galpão de Destino <span style={{ color: 'var(--helen-red)' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <select
                  value={aisleModal.data.warehouse_code}
                  onChange={(e) =>
                    setAisleModal({
                      ...aisleModal,
                      data: { ...aisleModal.data, warehouse_code: e.target.value },
                    })
                  }
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 34px 0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontWeight: 700,
                    outline: 'none',
                    appearance: 'none',
                    WebkitAppearance: 'none',
                    cursor: 'pointer',
                  }}
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.code}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={15}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Código da Rua <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: A, B, E"
                  value={aisleModal.data.code}
                  onChange={(e) =>
                    setAisleModal({
                      ...aisleModal,
                      data: {
                        ...aisleModal.data,
                        code: e.target.value.toUpperCase(),
                        name:
                          aisleModal.mode === 'create'
                            ? `Rua ${e.target.value.toUpperCase()}`
                            : aisleModal.data.name,
                      },
                    })
                  }
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 800,
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Nome de Exibição <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: Rua E - Acessórios"
                  value={aisleModal.data.name}
                  onChange={(e) =>
                    setAisleModal({
                      ...aisleModal,
                      data: { ...aisleModal.data, name: e.target.value },
                    })
                  }
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontWeight: 600,
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                Descrição / Categoria de Itens
              </label>
              <input
                type="text"
                placeholder="Ex: Esmaltes em Gel, Pincéis, Lixas, Cabines..."
                value={aisleModal.data.description}
                onChange={(e) =>
                  setAisleModal({
                    ...aisleModal,
                    data: { ...aisleModal.data, description: e.target.value },
                  })
                }
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontWeight: 600,
                  outline: 'none',
                }}
              />
            </div>

            {/* Rodapé de Ações */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px', paddingTop: '16px', borderTop: '1px solid var(--border-light)' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAisleModal(null)}
                style={{ height: '40px', padding: '0 20px', borderRadius: 'var(--radius-pill)', fontSize: '13px' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  height: '40px',
                  padding: '0 22px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '13px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'var(--helen-black)',
                  boxShadow: 'none',
                }}
              >
                <Check size={15} />
                <span>{aisleModal.mode === 'create' ? 'Cadastrar Rua' : 'Salvar Alterações'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: CADASTRAR OU EDITAR ARMÁRIO / PRATELEIRA                         */}
      {/* ========================================================================= */}
      {shelfModal && (
        <div
          className="modal-overlay"
          onClick={() => setShelfModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 120,
            padding: '16px',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveShelf}
            style={{
              width: '100%',
              maxWidth: '520px',
              padding: '24px 28px',
              borderRadius: '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              boxShadow: '0 25px 60px -10px rgba(0, 0, 0, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px',
              textAlign: 'left',
            }}
          >
            {/* Cabeçalho Limpo no Padrão HelenBox */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '14px', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    color: 'var(--helen-red)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                  }}
                >
                  {shelfModal.mode === 'create' ? 'NOVO CADASTRO' : 'EDITAR ARMÁRIO'}
                </div>
                <h3
                  style={{
                    fontSize: '18px',
                    fontWeight: 800,
                    margin: '3px 0 0',
                    color: 'var(--text-primary)',
                    letterSpacing: '-0.3px',
                  }}
                >
                  {shelfModal.mode === 'create' ? 'Cadastrar Novo Armário' : shelfModal.data.name || `Armário ${shelfModal.data.code}`}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShelfModal(null)}
                style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Galpão e Rua de Armazenamento */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Galpão <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <select
                    value={shelfModal.data.warehouse_code}
                    onChange={(e) =>
                      setShelfModal({
                        ...shelfModal,
                        data: { ...shelfModal.data, warehouse_code: e.target.value },
                      })
                    }
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 34px 0 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: '13px',
                      fontWeight: 700,
                      outline: 'none',
                      appearance: 'none',
                      WebkitAppearance: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.code}>
                        {w.name} ({w.code})
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Rua de Armazenamento <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <select
                    value={shelfModal.data.aisle_code}
                    onChange={(e) =>
                      setShelfModal({
                        ...shelfModal,
                        data: { ...shelfModal.data, aisle_code: e.target.value },
                      })
                    }
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: '0 34px 0 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: '13px',
                      fontWeight: 700,
                      outline: 'none',
                      appearance: 'none',
                      WebkitAppearance: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    {storageAisles
                      .filter((a) => a.warehouse_code === shelfModal.data.warehouse_code)
                      .map((a) => (
                        <option key={a.id} value={a.code}>
                          {a.name || `Rua ${a.code}`}
                        </option>
                      ))}
                  </select>
                  <ChevronDown
                    size={15}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                </div>
              </div>
            </div>

            {/* Número / Código e Nome de Identificação */}
            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Número / Código <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="01"
                  value={shelfModal.data.code}
                  onChange={(e) =>
                    setShelfModal({
                      ...shelfModal,
                      data: {
                        ...shelfModal.data,
                        code: e.target.value.toUpperCase(),
                        name:
                          shelfModal.mode === 'create'
                            ? `Armário ${e.target.value.toUpperCase()}`
                            : shelfModal.data.name,
                      },
                    })
                  }
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 800,
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Nome de Identificação <span style={{ color: 'var(--helen-red)' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: Armário 01 ou Prateleira 01"
                  value={shelfModal.data.name}
                  onChange={(e) =>
                    setShelfModal({
                      ...shelfModal,
                      data: { ...shelfModal.data, name: e.target.value },
                    })
                  }
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontWeight: 600,
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            {/* Níveis do Armário com Seleção Direta */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Níveis Físicos do Armário
                </label>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Selecione os andares do armário
                </span>
              </div>

              {/* Pílulas de Seleção Direta de Níveis */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {[
                  { id: 'N1', label: 'N1 (Inferior / Picking)' },
                  { id: 'N2', label: 'N2 (Intermediário)' },
                  { id: 'N3', label: 'N3 (Superior / Pulmão)' },
                  { id: 'N4', label: 'N4 (Aéreo)' },
                ].map((preset) => {
                  const currentArr = shelfModal.data.levels.split(',').map((x) => x.trim()).filter(Boolean);
                  const isChecked = currentArr.includes(preset.id);

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        let nextArr: string[];
                        if (isChecked) {
                          nextArr = currentArr.filter((x) => x !== preset.id);
                        } else {
                          nextArr = [...currentArr, preset.id].sort();
                        }
                        setShelfModal({
                          ...shelfModal,
                          data: { ...shelfModal.data, levels: nextArr.join(', ') },
                        });
                      }}
                      style={{
                        padding: '7px 14px',
                        borderRadius: 'var(--radius-pill)',
                        border: isChecked ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: isChecked ? 'var(--helen-black)' : 'var(--bg-surface)',
                        color: isChecked ? '#FFFFFF' : 'var(--text-secondary)',
                        fontSize: '12px',
                        fontWeight: isChecked ? 700 : 500,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      {isChecked && <Check size={13} />}
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rodapé com Botões no Padrão HelenBox */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px', paddingTop: '16px', borderTop: '1px solid var(--border-light)' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShelfModal(null)}
                style={{ height: '38px', padding: '0 18px', borderRadius: 'var(--radius-pill)', fontSize: '12.5px' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  height: '38px',
                  padding: '0 20px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12.5px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'var(--helen-black)',
                }}
              >
                <Check size={14} />
                <span>{shelfModal.mode === 'create' ? 'Cadastrar Armário' : 'Salvar Alterações'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: CONFIRMAÇÃO DE EXCLUSÃO (GALPÃO, RUA OU ARMÁRIO)                */}
      {/* ========================================================================= */}
      {deleteConfirmModal && (
        <div
          className="modal-overlay"
          onClick={() => setDeleteConfirmModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 130,
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '440px',
              padding: '28px',
              borderRadius: '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              boxShadow: '0 25px 60px -10px rgba(0, 0, 0, 0.3)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  background: 'var(--color-danger-bg)',
                  color: 'var(--color-danger)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={20} />
              </div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
                {deleteConfirmModal.title}
              </div>
            </div>

            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {deleteConfirmModal.message}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px', paddingTop: '14px', borderTop: '1px solid var(--border-light)' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDeleteConfirmModal(null)}
                style={{ height: '38px', padding: '0 18px', borderRadius: 'var(--radius-pill)', fontSize: '12.5px' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleExecuteDelete}
                style={{
                  height: '38px',
                  padding: '0 20px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12.5px',
                  background: 'var(--color-danger)',
                  borderColor: 'var(--color-danger)',
                }}
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
