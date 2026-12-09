import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowRightLeft,
  Check,
  Building2,
  MapPin,
  ChevronDown,
  History,
  Search,
  Package,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Product, ProductVariant, Warehouse } from '../shared/types';
import type { NavTab } from '../widgets/Sidebar/Sidebar';
import { HashtagSwatch } from '../shared/ui/HashtagSwatch';
import { playSuccessSound } from '../shared/lib/audioFeedback';
import { BackButton } from '../shared/ui/BackButton';

import { useNavigate } from 'react-router-dom';
import { useApp } from '../app/context/AppContext';
import { TAB_ROUTE_MAP } from '../widgets/Sidebar/Sidebar';
import { useViewport } from '../shared/hooks/useViewport';

interface RelocatePageProps {
  products?: (Product & { variants: ProductVariant[] })[];
  warehouses?: Warehouse[];
  onGoBack?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRelocateSuccess?: (newLocation: string, qty: number, productName: string) => void;
}

export const RelocatePage: React.FC<RelocatePageProps> = ({
  products: propProducts,
  warehouses: propWarehouses,
  onGoBack,
  onNavigate: propOnNavigate,
  onRelocateSuccess: propOnRelocateSuccess,
}) => {
  const navigate = useNavigate();
  const appContext = useApp();
  const { isMobile, isCompact } = useViewport();

  const products = propProducts || appContext.products;
  const warehouses = propWarehouses || appContext.warehouses;
  const storageAisles = appContext.storageAisles;
  const storageShelves = appContext.storageShelves;

  const onNavigate = (tab: NavTab) => {
    if (propOnNavigate) {
      propOnNavigate(tab);
    } else {
      navigate(TAB_ROUTE_MAP[tab] || '/dashboard');
    }
  };

  const onRelocateSuccess = (newLocation: string, qty: number, productName: string) => {
    if (propOnRelocateSuccess) {
      propOnRelocateSuccess(newLocation, qty, productName);
    } else {
      appContext.handleRelocateSuccess(newLocation, qty, productName);
    }
  };

  // Lista plana de variações de produtos
  const allVariants = useMemo(() => {
    const list: { product: Product; variant: ProductVariant }[] = [];
    products.forEach((p) => {
      p.variants.forEach((v) => {
        list.push({ product: p, variant: v });
      });
    });
    return list;
  }, [products]);

  // Variação selecionada
  const [selectedVariantId, setSelectedVariantId] = useState<string>(allVariants[0]?.variant.id || '');
  const currentSelection = useMemo(() => {
    return allVariants.find((i) => i.variant.id === selectedVariantId) || allVariants[0];
  }, [allVariants, selectedVariantId]);

  // Campo de busca digitável com dropdown de autocomplete para produtos
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Fechar dropdown de busca ao clicar fora
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filtragem rápida de produtos pelo que o usuário digita
  const matchingVariants = useMemo(() => {
    if (!searchQuery.trim()) return allVariants.slice(0, 8);
    const q = searchQuery.toLowerCase().trim();
    return allVariants.filter(
      ({ product, variant }) =>
        variant.variant_sku.toLowerCase().includes(q) ||
        product.name_pt.toLowerCase().includes(q) ||
        product.supplier_code.toLowerCase().includes(q) ||
        (variant.aroma_flavor && variant.aroma_flavor.toLowerCase().includes(q)) ||
        (variant.collection_code && variant.collection_code.toLowerCase().includes(q)) ||
        (variant.color_code && variant.color_code.toLowerCase().includes(q))
    ).slice(0, 10);
  }, [allVariants, searchQuery]);

  // Galpão de destino
  const [destWarehouseCode, setDestWarehouseCode] = useState<string>(
    currentSelection?.variant.warehouse_code || warehouses[0]?.code || 'DEP1'
  );

  // Ruas disponíveis no galpão selecionado
  const availableAisles = useMemo(() => {
    return storageAisles.filter((a) => a.warehouse_code === destWarehouseCode);
  }, [storageAisles, destWarehouseCode]);

  const [destAisleCode, setDestAisleCode] = useState<string>(() => availableAisles[0]?.code || 'A');

  const activeAisle = useMemo(() => {
    const match = availableAisles.find((a) => a.code === destAisleCode);
    return match || availableAisles[0] || null;
  }, [availableAisles, destAisleCode]);

  // Armários disponíveis na rua selecionada
  const availableShelves = useMemo(() => {
    if (!activeAisle) return [];
    return storageShelves.filter(
      (s) => s.warehouse_code === destWarehouseCode && s.aisle_code === activeAisle.code
    );
  }, [storageShelves, destWarehouseCode, activeAisle]);

  const [destShelfCode, setDestShelfCode] = useState<string>(() => availableShelves[0]?.code || '01');

  const activeShelf = useMemo(() => {
    const match = availableShelves.find((s) => s.code === destShelfCode);
    return match || availableShelves[0] || null;
  }, [availableShelves, destShelfCode]);

  // Níveis disponíveis do armário selecionado
  const availableLevels = useMemo(() => {
    if (activeShelf?.levels && activeShelf.levels.length > 0) {
      return activeShelf.levels;
    }
    return ['N1', 'N2', 'N3'];
  }, [activeShelf]);

  const [destLevel, setDestLevel] = useState<string>(() => availableLevels[0] || 'N1');

  // Quantidade a mover (padrão todo o saldo ou 1)
  const [qty, setQty] = useState<number>(currentSelection?.variant.stock_units || 10);

  // Feedback de sucesso
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string>('');

  // Modal de Zoom da Imagem do produto
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string; sku: string } | null>(null);

  // Endereçamento formatado de origem e destino
  const currentOriginLocation = currentSelection
    ? `${currentSelection.variant.warehouse_code || 'DEP1'} • Rua ${currentSelection.variant.aisle || 'A'} • Armário P-${currentSelection.variant.shelf || '01'} (${currentSelection.variant.level || 'N1'})`
    : 'Localização Desconhecida';

  const destinationLocation = `${destWarehouseCode} • Rua ${activeAisle?.code || destAisleCode} • Armário P-${activeShelf?.code || destShelfCode} (${destLevel})`;

  // Imagem do produto atual
  const currentImageUrl = currentSelection?.variant.image_url || currentSelection?.product.image_url;

  // Submissão da transferência
  const handleConfirmRelocate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSelection) return;

    const targetAisle = activeAisle?.code || destAisleCode || 'A';
    const targetShelf = activeShelf?.code || destShelfCode || '01';

    appContext.relocateProductVariant(currentSelection.variant.id, {
      warehouse_code: destWarehouseCode,
      aisle: targetAisle,
      shelf: targetShelf,
      level: destLevel,
    });

    playSuccessSound();
    setIsSuccess(true);
    const msg = `Transferência de ${qty.toLocaleString('pt-BR')} peças de "${currentSelection.product.name_pt}" para ${destinationLocation} concluída!`;
    setSuccessMessage(msg);

    onRelocateSuccess(destinationLocation, qty, currentSelection.product.name_pt);

    setTimeout(() => {
      setIsSuccess(false);
    }, 4000);
  };

  // Histórico recente dos logs da ação RELOCATE
  const recentRelocations = useMemo(() => {
    return appContext.logs.filter((l) => l.action_type === 'RELOCATE').slice(0, 5);
  }, [appContext.logs]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', textAlign: 'left' }}>
      {/* 1. CABEÇALHO DA PÁGINA NO FORMATO LIMPO (+MONEY) */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {onGoBack && !isMobile && <BackButton onClick={onGoBack} />}
          {!isMobile && (
            <h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.025em' }}>
              Realocar Carga
            </h1>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onNavigate('warehouse')}
          style={{
            height: '36px',
            padding: '0 16px',
            borderRadius: 'var(--radius-pill)',
            fontSize: '12.5px',
            fontWeight: 500,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <MapPin size={13} color="var(--text-secondary)" />
          <span>Ver Mapa do Galpão</span>
        </button>
      </div>

      {/* Alerta de Sucesso Limpo */}
      {isSuccess && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 18px',
            borderRadius: '12px',
            background: 'var(--color-success-bg)',
            border: '1px solid var(--color-success-border)',
            color: 'var(--color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <Check size={16} />
          <span>{successMessage}</span>
        </div>
      )}

      {/* 2. LAYOUT PRINCIPAL (2 COLUNAS Desktop, 1 COLUNA Tablet/Mobile) */}
      <div style={{ display: 'grid', gridTemplateColumns: isCompact ? '1fr' : 'minmax(0, 1.4fr) minmax(320px, 1fr)', gap: isMobile ? '14px' : '18px' }}>
        {/* Formulário Principal de Transferência */}
        <div className="card" style={{ padding: isMobile ? '16px' : '24px', borderRadius: isMobile ? '12px' : '16px', background: 'var(--bg-card)' }}>
          <form onSubmit={handleConfirmRelocate} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* 1. Buscar / Digitar Código ou Nome do Produto */}
            <div ref={searchContainerRef} style={{ position: 'relative' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                1. Produto / Carga de Origem <span style={{ color: 'var(--helen-red)' }}>*</span>
              </label>

              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Digite o código (SKU) ou nome do produto para buscar..."
                  value={searchQuery}
                  onFocus={() => setIsSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearchOpen(true);
                  }}
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 36px 0 38px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontWeight: 500,
                    fontSize: '13px',
                    outline: 'none',
                  }}
                />
                <Search
                  size={15}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)' }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setIsSearchOpen(false);
                    }}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      padding: '4px',
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Dropdown de Resultados da Busca */}
              {isSearchOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    left: 0,
                    right: 0,
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-light)',
                    borderRadius: '12px',
                    boxShadow: '0 12px 30px rgba(0, 0, 0, 0.12)',
                    zIndex: 50,
                    maxHeight: '260px',
                    overflowY: 'auto',
                    padding: '6px',
                  }}
                >
                  {matchingVariants.length === 0 ? (
                    <div style={{ padding: '14px', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
                      Nenhum produto encontrado com "{searchQuery}".
                    </div>
                  ) : (
                    matchingVariants.map(({ product, variant }) => {
                      const isSelected = variant.id === currentSelection?.variant.id;
                      const thumb = variant.image_url || product.image_url;

                      return (
                        <div
                          key={variant.id}
                          onClick={() => {
                            setSelectedVariantId(variant.id);
                            setQty(variant.stock_units || 1);
                            setSearchQuery('');
                            setIsSearchOpen(false);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            background: isSelected ? 'var(--bg-surface-hover)' : 'transparent',
                            cursor: 'pointer',
                            transition: 'background var(--transition-fast)',
                          }}
                          onMouseEnter={(e) => {
                            if (!isSelected) e.currentTarget.style.background = 'var(--bg-surface-hover)';
                          }}
                          onMouseLeave={(e) => {
                            if (!isSelected) e.currentTarget.style.background = 'transparent';
                          }}
                        >
                          <div
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '6px',
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--border-light)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              flexShrink: 0,
                            }}
                          >
                            {thumb ? (
                              <img src={thumb} alt={product.name_pt} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <Package size={16} color="var(--text-muted)" />
                            )}
                          </div>

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 700, color: 'var(--helen-red)' }}>
                                {variant.variant_sku}
                              </span>
                              <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                                {product.name_pt}
                              </span>
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              Saldo: <strong>{(variant.stock_units || 0).toLocaleString('pt-BR')} un</strong> • {variant.warehouse_code || 'DEP1'} - Rua {variant.aisle || 'A'}-{variant.shelf || '01'}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Cartão Profissional do Endereço Atual & Produto */}
            {currentSelection && (
              <div
                style={{
                  padding: '16px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-light)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                }}
              >
                {/* Foto do Produto com Zoom */}
                <div
                  onClick={() =>
                    currentImageUrl &&
                    setPreviewImage({
                      url: currentImageUrl,
                      name: currentSelection.product.name_pt,
                      sku: currentSelection.variant.variant_sku,
                    })
                  }
                  title={currentImageUrl ? 'Clique para expandir a foto' : undefined}
                  style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-card)',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    position: 'relative',
                    cursor: currentImageUrl ? 'zoom-in' : 'default',
                  }}
                >
                  {currentImageUrl ? (
                    <>
                      <img
                        src={currentImageUrl}
                        alt={currentSelection.product.name_pt}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          right: '2px',
                          bottom: '2px',
                          width: '16px',
                          height: '16px',
                          borderRadius: '4px',
                          background: 'rgba(15, 23, 42, 0.65)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          pointerEvents: 'none',
                        }}
                      >
                        <ZoomIn size={10} />
                      </div>
                    </>
                  ) : (
                    <Package size={24} color="var(--text-muted)" />
                  )}
                </div>

                {/* Dados Técnicos e Endereço */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-light)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {currentSelection.variant.variant_sku}
                    </span>
                    <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {currentSelection.product.name_pt}
                    </span>
                    {currentSelection.variant.collection_code && (
                      <HashtagSwatch
                        collectionCode={currentSelection.variant.collection_code}
                        colorCode={currentSelection.variant.color_code}
                        hexColor={currentSelection.variant.hex_color}
                        size="sm"
                      />
                    )}
                  </div>

                  {/* Descrição / Detalhe do Produto */}
                  <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '4px', lineHeight: 1.4 }}>
                    {currentSelection.variant.aroma_flavor ||
                      currentSelection.variant.packaging_info ||
                      currentSelection.product.category ||
                      'Produto catalogado no estoque'}
                  </div>

                  {/* Localização e Saldo Atual */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', fontSize: '11.5px', flexWrap: 'wrap' }}>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Endereço Atual:</span>
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{currentOriginLocation}</span>
                    <span style={{ color: 'var(--border-hover)' }}>•</span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Saldo:</span>
                    <span style={{ color: '#10B981', fontWeight: 700 }}>
                      {(currentSelection.variant.stock_units || 0).toLocaleString('pt-BR')} peças
                    </span>
                    {currentSelection.variant.boxes_count ? (
                      <span style={{ color: 'var(--text-muted)' }}>({currentSelection.variant.boxes_count} cx)</span>
                    ) : null}
                  </div>
                </div>
              </div>
            )}

            {/* 2. Coordenadas de Destino */}
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
                2. Destino da Carga <span style={{ color: 'var(--helen-red)' }}>*</span>
              </label>

              {/* Seletor Pílula de Galpão de Destino */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  background: 'var(--bg-surface-hover)',
                  padding: '4px',
                  borderRadius: 'var(--radius-pill)',
                  border: '1px solid var(--border-light)',
                  gap: '2px',
                  marginBottom: '14px',
                  width: 'fit-content',
                }}
              >
                {warehouses.map((wh) => {
                  const isActive = wh.code === destWarehouseCode;
                  return (
                    <button
                      key={wh.id}
                      type="button"
                      onClick={() => {
                        setDestWarehouseCode(wh.code);
                        const nextAisles = storageAisles.filter((a) => a.warehouse_code === wh.code);
                        if (nextAisles[0]) {
                          setDestAisleCode(nextAisles[0].code);
                          const nextShelves = storageShelves.filter(
                            (s) => s.warehouse_code === wh.code && s.aisle_code === nextAisles[0].code
                          );
                          if (nextShelves[0]) setDestShelfCode(nextShelves[0].code);
                        }
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 14px',
                        fontSize: '12px',
                        fontWeight: isActive ? 600 : 500,
                        borderRadius: 'var(--radius-pill)',
                        border: 'none',
                        background: isActive ? 'var(--helen-black)' : 'transparent',
                        color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                        cursor: 'pointer',
                        transition: 'all var(--transition-fast)',
                      }}
                    >
                      <Building2 size={13} />
                      <span>{wh.name || wh.code}</span>
                    </button>
                  );
                })}
              </div>

              {/* Grid: Rua, Armário, Nível */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px' }}>
                {/* Rua */}
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                    Rua / Corredor
                  </label>
                  <div style={{ position: 'relative' }}>
                    <select
                      value={activeAisle?.code || destAisleCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        setDestAisleCode(code);
                        const nextShelves = storageShelves.filter(
                          (s) => s.warehouse_code === destWarehouseCode && s.aisle_code === code
                        );
                        if (nextShelves[0]) setDestShelfCode(nextShelves[0].code);
                      }}
                      style={{
                        width: '100%',
                        height: '42px',
                        padding: '0 30px 0 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-primary)',
                        fontWeight: 500,
                        fontSize: '13px',
                        outline: 'none',
                        appearance: 'none',
                        WebkitAppearance: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {availableAisles.length === 0 ? (
                        <option value="A">Rua A</option>
                      ) : (
                        availableAisles.map((a) => (
                          <option key={a.id} value={a.code}>
                            {a.name || `Rua ${a.code}`}
                          </option>
                        ))
                      )}
                    </select>
                    <ChevronDown
                      size={14}
                      color="var(--text-muted)"
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                    />
                  </div>
                </div>

                {/* Armário */}
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                    Armário / Prateleira
                  </label>
                  <div style={{ position: 'relative' }}>
                    <select
                      value={activeShelf?.code || destShelfCode}
                      onChange={(e) => setDestShelfCode(e.target.value)}
                      style={{
                        width: '100%',
                        height: '42px',
                        padding: '0 30px 0 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-primary)',
                        fontWeight: 500,
                        fontSize: '13px',
                        outline: 'none',
                        appearance: 'none',
                        WebkitAppearance: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {availableShelves.length === 0 ? (
                        <option value="01">Armário 01 (P-01)</option>
                      ) : (
                        availableShelves.map((s) => (
                          <option key={s.id} value={s.code}>
                            {s.name || `Armário ${s.code}`} (P-{s.code})
                          </option>
                        ))
                      )}
                    </select>
                    <ChevronDown
                      size={14}
                      color="var(--text-muted)"
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                    />
                  </div>
                </div>

                {/* Nível */}
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                    Nível / Andar
                  </label>
                  <div style={{ position: 'relative' }}>
                    <select
                      value={destLevel}
                      onChange={(e) => setDestLevel(e.target.value)}
                      style={{
                        width: '100%',
                        height: '42px',
                        padding: '0 30px 0 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-primary)',
                        fontWeight: 500,
                        fontSize: '13px',
                        outline: 'none',
                        appearance: 'none',
                        WebkitAppearance: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {availableLevels.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      size={14}
                      color="var(--text-muted)"
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Quantidade a Transferir */}
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                3. Quantidade em Peças
              </label>
              <div style={{ maxWidth: '240px' }}>
                <input
                  type="number"
                  min="1"
                  max={currentSelection?.variant.stock_units || 999999}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value)))}
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 600,
                    fontSize: '13.5px',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            {/* Ações no Rodapé do Form */}
            <div style={{ paddingTop: '16px', borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onGoBack}
                style={{ height: '40px', padding: '0 20px', borderRadius: 'var(--radius-pill)', fontSize: '13px' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{
                  height: '40px',
                  padding: '0 24px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '13px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'var(--helen-black)',
                }}
              >
                <ArrowRightLeft size={14} />
                <span>Confirmar Transferência</span>
              </button>
            </div>
          </form>
        </div>

        {/* Coluna Direita: Histórico Limpo de Transferências */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {/* Histórico Limpo de Transferências */}
          <div className="card" style={{ padding: '20px', borderRadius: '16px', background: 'var(--bg-card)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
              <History size={15} color="var(--text-muted)" />
              <h3 style={{ fontSize: '14px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                Últimas Transferências
              </h3>
            </div>

            {recentRelocations.length === 0 ? (
              <div style={{ padding: '16px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                Nenhuma transferência registrada nesta sessão.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {recentRelocations.map((log) => (
                  <div
                    key={log.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-light)',
                      fontSize: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{log.user_name}</span>
                      <span style={{ color: 'var(--text-muted)', fontSize: '10.5px' }}>{log.created_at}</span>
                    </div>
                    <div style={{ color: 'var(--text-secondary)', marginTop: '3px', fontSize: '11.5px', lineHeight: 1.4 }}>
                      {log.details}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal Lightbox de Zoom da Foto do Produto */}
      {previewImage && (
        <div
          className="modal-overlay"
          onClick={() => setPreviewImage(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 130,
            padding: '20px',
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '560px',
              width: '100%',
              padding: '20px',
              borderRadius: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 700,
                    fontSize: '11.5px',
                    color: '#FFFFFF',
                    background: 'var(--helen-black)',
                    padding: '2px 8px',
                    borderRadius: '5px',
                  }}
                >
                  {previewImage.sku}
                </span>
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginLeft: '8px' }}>
                  {previewImage.name}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPreviewImage(null)}
                style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                width: '100%',
                background: 'var(--bg-surface)',
                borderRadius: '12px',
                border: '1px solid var(--border-light)',
                padding: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={previewImage.url}
                alt={previewImage.name}
                style={{
                  width: '100%',
                  maxHeight: '480px',
                  objectFit: 'contain',
                  borderRadius: '8px',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
