import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowRightLeft,
  Check,
  MapPin,
  ChevronDown,
  Search,
  Package,
  X,
  ZoomIn,
  Camera,
  ArrowRight,
} from 'lucide-react';
import type { Product, ProductVariant, Warehouse } from '../shared/types';
import type { NavTab } from '../widgets/Sidebar/Sidebar';
import { audioFeedback, playSuccessSound } from '../shared/lib/audioFeedback';
import { BackButton } from '../shared/ui/BackButton';
import { CameraBarcodeScannerModal } from '../shared/ui/CameraBarcodeScannerModal';
import { SharedBarcodeResolverModal } from '../shared/ui/SharedBarcodeResolverModal';
import {
  findAllCatalogMatchesByBarcode,
  type ProductBarcodeMatch,
} from '../shared/lib/barcodeLookup';
import type { BarcodeScanCapture } from '../shared/lib/labelOcr';

import { useNavigate } from 'react-router-dom';
import { useApp } from '../app/context/AppContext';
import { useAuth } from '../features/auth';
import { TAB_ROUTE_MAP } from '../widgets/Sidebar/Sidebar';
import { useViewport } from '../shared/hooks/useViewport';

interface RelocatePageProps {
  products?: (Product & { variants: ProductVariant[] })[];
  warehouses?: Warehouse[];
  onGoBack?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onRelocateSuccess?: (newLocation: string, qty: number, productName: string) => void;
}

interface SessionTransfer {
  id: string;
  productName: string;
  sku: string;
  origin: string;
  destination: string;
  qty: number;
  operator: string;
  time: string;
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
  const { user: currentUser } = useAuth();
  const { isMobile, isCompact } = useViewport();

  const products = propProducts || appContext.products;
  const warehouses = propWarehouses || appContext.warehouses;
  const storageFloors = appContext.storageFloors;
  const storageAisles = appContext.storageAisles;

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

  const allVariants = useMemo(() => {
    const list: { product: Product; variant: ProductVariant }[] = [];
    products.forEach((p) => {
      p.variants.forEach((v) => {
        list.push({ product: p, variant: v });
      });
    });
    return list;
  }, [products]);

  const [selectedVariantId, setSelectedVariantId] = useState<string>(allVariants[0]?.variant.id || '');
  const currentSelection = useMemo(() => {
    return allVariants.find((i) => i.variant.id === selectedVariantId) || allVariants[0];
  }, [allVariants, selectedVariantId]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Camera scanner state
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraFeedback, setCameraFeedback] = useState<{ text: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [relocateResolver, setRelocateResolver] = useState<{
    scannedCode: string;
    matches: ProductBarcodeMatch[];
    capture?: BarcodeScanCapture | null;
  } | null>(null);

  // Session transfers for crisp Origin -> Destination display
  const [sessionTransfers, setSessionTransfers] = useState<SessionTransfer[]>([]);

  // Modal de Zoom da Imagem do produto
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string; sku: string } | null>(null);

  // Outside-click & Esc dismissal for search dropdown and lightbox
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setPreviewImage(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const matchingVariants = useMemo(() => {
    if (!searchQuery.trim()) return allVariants.slice(0, 8);
    const q = searchQuery.toLowerCase().trim();
    return allVariants
      .filter(
        ({ product, variant }) =>
          variant.variant_sku.toLowerCase().includes(q) ||
          product.name_pt.toLowerCase().includes(q) ||
          product.supplier_code.toLowerCase().includes(q) ||
          (variant.factory_barcode && variant.factory_barcode.toLowerCase().includes(q)) ||
          (variant.box_barcode && variant.box_barcode.toLowerCase().includes(q)) ||
          (variant.aroma_flavor && variant.aroma_flavor.toLowerCase().includes(q)) ||
          (variant.collection_code && variant.collection_code.toLowerCase().includes(q)) ||
          (variant.color_code && variant.color_code.toLowerCase().includes(q))
      )
      .slice(0, 10);
  }, [allVariants, searchQuery]);

  // Galpão / Piso / Rua de destino
  const [destWarehouseCode, setDestWarehouseCode] = useState<string>(
    currentSelection?.variant.warehouse_code || warehouses[0]?.code || 'DEP1'
  );

  const availableFloors = useMemo(() => {
    const list = storageFloors.filter((f) => f.warehouse_code === destWarehouseCode);
    return list.length > 0
      ? list
      : [{ id: 'fallback-p1', warehouse_code: destWarehouseCode, code: 'P1', name: 'Piso 1' }];
  }, [storageFloors, destWarehouseCode]);

  const [destFloorCode, setDestFloorCode] = useState<string>(
    currentSelection?.variant.floor || availableFloors[0]?.code || 'P1'
  );

  const activeFloor = useMemo(() => {
    return availableFloors.find((f) => f.code === destFloorCode) || availableFloors[0];
  }, [availableFloors, destFloorCode]);

  const availableAisles = useMemo(() => {
    return storageAisles.filter(
      (a) => a.warehouse_code === destWarehouseCode && (a.floor_code || 'P1') === activeFloor.code
    );
  }, [storageAisles, destWarehouseCode, activeFloor.code]);

  const [destAisleCode, setDestAisleCode] = useState<string>(() => availableAisles[0]?.code || 'A');

  const activeAisle = useMemo(() => {
    const match = availableAisles.find((a) => a.code === destAisleCode);
    return match || availableAisles[0] || null;
  }, [availableAisles, destAisleCode]);

  const [qty, setQty] = useState<number>(currentSelection?.variant.stock_units || 12);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const currentOriginLocation = currentSelection
    ? `${currentSelection.variant.warehouse_code || 'DEP1'} · ${currentSelection.variant.floor || 'P1'} · Rua ${currentSelection.variant.aisle || 'A'}`
    : 'DEP1 · P1 · Rua A';

  const destinationLocation = `${destWarehouseCode} · ${activeFloor.code} · Rua ${activeAisle?.code || destAisleCode}`;
  const currentImageUrl = currentSelection?.variant.image_url || currentSelection?.product.image_url;
  const maxStock = Math.max(1, currentSelection?.variant.stock_units || 1);

  const handleCameraDetected = (rawCode: string, capture?: BarcodeScanCapture | null) => {
    const clean = rawCode.trim();
    if (!clean) return;

    const matches = findAllCatalogMatchesByBarcode(products, clean);
    if (matches.length === 0) {
      audioFeedback.playScanError();
      setCameraFeedback({ text: `Código "${clean}" não localizado no catálogo.`, type: 'error' });
      setTimeout(() => setCameraFeedback(null), 3000);
      return;
    }

    audioFeedback.playScanSuccess();
    setIsCameraOpen(false);
    setCameraFeedback(null);

    if (matches.length === 1 && (matches[0].isExactVariantMatch || matches[0].matchedVariants.length === 1)) {
      const targetVar = matches[0].matchedVariants[0];
      setSelectedVariantId(targetVar.id);
      setQty(targetVar.stock_units || 12);
      setSearchQuery('');
      setIsSearchOpen(false);
      return;
    }

    setRelocateResolver({
      scannedCode: clean,
      matches,
      capture: capture ?? null,
    });
  };

  const handleConfirmRelocate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSelection) return;

    const targetAisle = activeAisle?.code || destAisleCode || 'A';
    const originSnapshot = currentOriginLocation;

    appContext.relocateProductVariant(currentSelection.variant.id, {
      warehouse_code: destWarehouseCode,
      floor: activeFloor.code,
      aisle: targetAisle,
    });

    const now = new Date();
    const timeLabel = `Hoje, ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    setSessionTransfers((prev) => [
      {
        id: `tr-${Date.now()}`,
        productName: currentSelection.product.name_pt,
        sku: currentSelection.variant.variant_sku,
        origin: originSnapshot,
        destination: destinationLocation,
        qty,
        operator: (currentUser?.name || 'Operador').replace(/\s*\(.*?\)\s*/g, '').split(' ')[0],
        time: timeLabel,
      },
      ...prev.slice(0, 7),
    ]);

    playSuccessSound();
    setSuccessMessage(
      `${qty.toLocaleString('pt-BR')} pç de ${currentSelection.product.name_pt} movidas para ${destinationLocation}.`
    );

    onRelocateSuccess(destinationLocation, qty, currentSelection.product.name_pt);

    setTimeout(() => {
      setSuccessMessage(null);
    }, 4500);
  };

  const recentLogRelocations = useMemo(() => {
    return appContext.logs.filter((l) => l.action_type === 'RELOCATE').slice(0, 6);
  }, [appContext.logs]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px', textAlign: 'left' }}>
      {/* Clean Header Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {onGoBack && !isMobile && <BackButton onClick={onGoBack} />}
          {!isMobile && (
            <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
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
            padding: '0 14px',
            borderRadius: '10px',
            fontSize: '12.5px',
            fontWeight: 600,
            width: isMobile ? '100%' : 'auto',
            justifyContent: 'center',
          }}
        >
          <MapPin size={14} color="var(--text-secondary)" />
          <span>Ver Mapa do Galpão</span>
        </button>
      </div>

      {/* Monochrome Success Toast */}
      {successMessage && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-hover)',
            color: 'var(--text-primary)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Check size={15} />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
            aria-label="Fechar"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 2-Column Main Layout (Desktop) / 1-Column (Mobile & Tablet) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isCompact ? '1fr' : 'minmax(0, 1.15fr) minmax(320px, 1fr)',
          gap: isMobile ? '14px' : '18px',
          alignItems: 'start',
        }}
      >
        {/* Left Card: Nova Transferência */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            borderRadius: '16px',
            padding: isMobile ? '16px' : '22px',
          }}
        >
          <h2 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 16px', color: 'var(--text-primary)' }}>
            Nova Transferência
          </h2>

          <form onSubmit={handleConfirmRelocate} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* 1. Produto + Botão Câmera */}
            <div ref={searchContainerRef} style={{ position: 'relative' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: '6px',
                }}
              >
                Produto
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                  <input
                    type="text"
                    placeholder="Buscar código, nome ou EAN..."
                    value={searchQuery}
                    onFocus={() => setIsSearchOpen(true)}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setIsSearchOpen(true);
                    }}
                    style={{
                      width: '100%',
                      height: '42px',
                      padding: searchQuery ? '0 34px 0 36px' : '0 14px 0 36px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontWeight: 500,
                      fontSize: isMobile ? '16px' : '13px',
                      outline: 'none',
                    }}
                  />
                  <Search
                    size={15}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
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
                        right: '8px',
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

                <button
                  type="button"
                  onClick={() => {
                    audioFeedback.unlock();
                    setCameraFeedback(null);
                    setIsCameraOpen(true);
                  }}
                  title="Ler código de barras com a câmera"
                  aria-label="Ler código de barras com a câmera"
                  style={{
                    height: '42px',
                    width: '42px',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'var(--helen-black)',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <Camera size={17} />
                </button>
              </div>

              {/* Autocomplete Dropdown */}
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
                    boxShadow: '0 12px 28px rgba(17, 24, 39, 0.12)',
                    zIndex: 50,
                    maxHeight: '260px',
                    overflowY: 'auto',
                    padding: '6px',
                  }}
                >
                  {matchingVariants.length === 0 ? (
                    <div style={{ padding: '14px', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
                      Nenhum produto encontrado para "{searchQuery}".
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
                            setQty(variant.stock_units || 12);
                            setSearchQuery('');
                            setIsSearchOpen(false);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '9px 10px',
                            borderRadius: '8px',
                            background: isSelected ? 'var(--bg-surface-hover)' : 'transparent',
                            cursor: 'pointer',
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
                              borderRadius: '8px',
                              background: 'var(--bg-surface-hover)',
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
                              <Package size={15} color="var(--text-muted)" />
                            )}
                          </div>

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: '13px',
                                fontWeight: 600,
                                color: 'var(--text-primary)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {product.name_pt}
                            </div>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              <span style={{ fontFamily: 'var(--font-mono)' }}>{variant.variant_sku}</span>
                              {' · '}
                              {(variant.stock_units || 0).toLocaleString('pt-BR')} pç ·{' '}
                              {variant.warehouse_code || 'DEP1'} · {variant.floor || 'P1'} · Rua {variant.aisle || 'A'}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Selected Product Monochrome Summary Card */}
            {currentSelection && (
              <div
                style={{
                  padding: '14px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <div
                  onClick={() =>
                    currentImageUrl &&
                    setPreviewImage({
                      url: currentImageUrl,
                      name: currentSelection.product.name_pt,
                      sku: currentSelection.variant.variant_sku,
                    })
                  }
                  title={currentImageUrl ? 'Ampliar foto' : undefined}
                  style={{
                    width: '48px',
                    height: '48px',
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
                          width: '15px',
                          height: '15px',
                          borderRadius: '4px',
                          background: 'rgba(17, 24, 39, 0.65)',
                          color: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          pointerEvents: 'none',
                        }}
                      >
                        <ZoomIn size={9} />
                      </div>
                    </>
                  ) : (
                    <Package size={20} color="var(--text-muted)" />
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {currentSelection.product.name_pt}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      {currentSelection.variant.variant_sku}
                    </span>
                    {' · '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {(currentSelection.variant.stock_units || 0).toLocaleString('pt-BR')} pç
                    </strong>
                    {currentSelection.variant.boxes_count ? ` (${currentSelection.variant.boxes_count} cx)` : ''}
                  </div>
                  <div
                    style={{
                      fontSize: '11.5px',
                      color: 'var(--text-muted)',
                      marginTop: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <span>Origem:</span>
                    <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{currentOriginLocation}</strong>
                  </div>
                </div>
              </div>
            )}

            {/* 2. Destino */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '6px',
                  }}
                >
                  Destino
                </label>

                <div
                  className="hb-hide-scrollbar"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    overflowX: 'auto',
                    paddingBottom: '2px',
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
                          const nextFloors = storageFloors.filter((f) => f.warehouse_code === wh.code);
                          const nextFl = nextFloors[0]?.code || 'P1';
                          setDestFloorCode(nextFl);
                          const nextAisles = storageAisles.filter(
                            (a) => a.warehouse_code === wh.code && (a.floor_code || 'P1') === nextFl
                          );
                          if (nextAisles[0]) setDestAisleCode(nextAisles[0].code);
                        }}
                        style={{
                          padding: '7px 14px',
                          fontSize: '12.5px',
                          fontWeight: isActive ? 600 : 500,
                          borderRadius: '10px',
                          border: isActive ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                          background: isActive ? 'var(--helen-black)' : 'var(--bg-card)',
                          color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {wh.name || wh.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '10px' }}>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                      marginBottom: '5px',
                    }}
                  >
                    Piso / Andar
                  </label>
                  <div style={{ position: 'relative' }}>
                    <select
                      value={activeFloor.code}
                      onChange={(e) => {
                        const flCode = e.target.value;
                        setDestFloorCode(flCode);
                        const nextAisles = storageAisles.filter(
                          (a) => a.warehouse_code === destWarehouseCode && (a.floor_code || 'P1') === flCode
                        );
                        if (nextAisles[0]) setDestAisleCode(nextAisles[0].code);
                      }}
                      style={{
                        width: '100%',
                        height: '42px',
                        padding: '0 32px 0 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-primary)',
                        fontWeight: 500,
                        fontSize: isMobile ? '16px' : '13px',
                        outline: 'none',
                        appearance: 'none',
                        WebkitAppearance: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {availableFloors.map((f) => (
                        <option key={f.id} value={f.code}>
                          {f.name} ({f.code})
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      size={14}
                      color="var(--text-muted)"
                      style={{ position: 'absolute', right: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                    />
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: 'var(--text-muted)',
                      marginBottom: '5px',
                    }}
                  >
                    Rua
                  </label>
                  <div style={{ position: 'relative' }}>
                    <select
                      value={activeAisle?.code || destAisleCode}
                      onChange={(e) => setDestAisleCode(e.target.value)}
                      style={{
                        width: '100%',
                        height: '42px',
                        padding: '0 32px 0 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-primary)',
                        fontWeight: 500,
                        fontSize: isMobile ? '16px' : '13px',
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
                            {a.description ? ` · ${a.description}` : ''}
                          </option>
                        ))
                      )}
                    </select>
                    <ChevronDown
                      size={14}
                      color="var(--text-muted)"
                      style={{ position: 'absolute', right: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Quantidade + Atalhos Rápidos (12 / 24 / Tudo) */}
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: '6px',
                }}
              >
                Quantidade (peças)
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="number"
                  min="1"
                  max={maxStock}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value)))}
                  style={{
                    width: isMobile ? '120px' : '150px',
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 700,
                    fontSize: isMobile ? '16px' : '14px',
                    outline: 'none',
                  }}
                />

                {[
                  { label: '12', value: Math.min(12, maxStock) },
                  { label: '24', value: Math.min(24, maxStock) },
                  { label: 'Tudo', value: maxStock },
                ].map((preset) => {
                  const active = qty === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setQty(preset.value)}
                      style={{
                        height: '42px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: active ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: active ? 'var(--helen-black)' : 'var(--bg-card)',
                        color: active ? '#FFFFFF' : 'var(--text-secondary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Confirm CTA */}
            <button
              type="submit"
              className="btn btn-primary"
              style={{
                width: '100%',
                height: '44px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: 600,
                justifyContent: 'center',
                marginTop: '4px',
              }}
            >
              <ArrowRightLeft size={15} />
              <span>Confirmar Transferência</span>
            </button>
          </form>
        </div>

        {/* Right Card: Transferências Recentes */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            borderRadius: '16px',
            padding: isMobile ? '16px' : '22px',
          }}
        >
          <h2 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 14px', color: 'var(--text-primary)' }}>
            Transferências Recentes
          </h2>

          {sessionTransfers.length === 0 && recentLogRelocations.length === 0 ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
              Nenhuma transferência registrada ainda.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {sessionTransfers.map((tr) => (
                <div
                  key={tr.id}
                  style={{
                    padding: '12px 0',
                    borderBottom: '1px solid var(--border-light)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {tr.productName}
                    </div>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '11.5px',
                        color: 'var(--text-secondary)',
                        marginTop: '4px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>{tr.origin}</span>
                      <ArrowRight size={11} color="var(--text-muted)" />
                      <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{tr.destination}</strong>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {tr.operator} · {tr.time}
                    </div>
                  </div>

                  <span
                    style={{
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      fontVariantNumeric: 'tabular-nums',
                      flexShrink: 0,
                    }}
                  >
                    {tr.qty.toLocaleString('pt-BR')} pç
                  </span>
                </div>
              ))}

              {recentLogRelocations.map((log, idx) => (
                <div
                  key={log.id}
                  style={{
                    padding: '12px 0',
                    borderBottom: idx === recentLogRelocations.length - 1 ? 'none' : '1px solid var(--border-light)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '3px',
                  }}
                >
                  <div style={{ fontSize: '12.5px', fontWeight: 500, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                    {log.details}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {log.user_name} · {log.created_at}
                  </div>
                </div>
              ))}
            </div>
          )}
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
            backgroundColor: 'rgba(17, 24, 39, 0.72)',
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
              maxWidth: '520px',
              width: '100%',
              padding: '20px',
              borderRadius: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <div style={{ minWidth: 0 }}>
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
                onClick={() => setPreviewImage(null)}
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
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
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                width: '100%',
                background: 'var(--bg-surface-hover)',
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
                style={{ width: '100%', maxHeight: '440px', objectFit: 'contain', borderRadius: '8px' }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Câmera para Selecionar Produto na Realocação */}
      <CameraBarcodeScannerModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onDetected={(code, capture) => handleCameraDetected(code, capture)}
        mode="lookup"
        subtitle="Ler Produto para Realocar"
        feedback={cameraFeedback}
        paused={Boolean(relocateResolver)}
      />

      {/* Seletor Inteligente de EAN Compartilhado / Cores na Realocação */}
      <SharedBarcodeResolverModal
        isOpen={Boolean(relocateResolver)}
        scannedCode={relocateResolver?.scannedCode || ''}
        matches={relocateResolver?.matches || []}
        capture={relocateResolver?.capture}
        mode="relocate"
        allProducts={products}
        onLinkAnotherProduct={(prodId, bc, targetType, boxQty) =>
          appContext.linkBarcodeToProduct(prodId, bc, {
            applyToAllVariants: true,
            targetType,
            boxMultiplier: boxQty,
          })
        }
        onResolve={(sel) => {
          setRelocateResolver(null);
          setSelectedVariantId(sel.variant.id);
          setQty(sel.variant.stock_units || 12);
          setSearchQuery('');
          setIsSearchOpen(false);
        }}
        onClose={() => setRelocateResolver(null)}
      />
    </div>
  );
};
