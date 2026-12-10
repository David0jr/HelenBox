import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ChevronRight,
  Edit2,
  Link2,
  Loader2,
  Package,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { Order, Product, ProductVariant } from '../types';
import {
  buildOcrCandidatesFromMatches,
  extractColorNumber,
  formatVariantShortLabel,
  type ProductBarcodeMatch,
} from '../lib/barcodeLookup';
import {
  resolveLabelCodeWithOcr,
  type BarcodeScanCapture,
} from '../lib/labelOcr';
import { ProductThumb } from './ProductThumb';
import { useViewport } from '../hooks/useViewport';

export interface ResolvedBarcodeSelection {
  product: Product & { variants: ProductVariant[] };
  variant: ProductVariant;
  unitKind: 'UNIT' | 'BOX';
  multiplier: number;
  resolvedByOcr?: boolean;
  ocrMatchedCode?: string | null;
}

interface SharedBarcodeResolverModalProps {
  isOpen: boolean;
  scannedCode: string;
  matches: ProductBarcodeMatch[];
  capture?: BarcodeScanCapture | null;
  activeOrder?: Order | null;
  mode: 'picking' | 'lookup' | 'relocate';
  initialLinkMode?: boolean;
  allProducts?: (Product & { variants: ProductVariant[] })[];
  onLinkAnotherProduct?: (
    productId: string,
    barcode: string,
    targetType: 'UNIT' | 'BOX',
    boxMultiplier?: number
  ) => (Product & { variants: ProductVariant[] }) | null;
  onEditProduct?: (product: Product & { variants: ProductVariant[] }, variant?: ProductVariant) => void;
  onCreateNewWithBarcode?: (barcode: string) => void;
  onResolve: (selection: ResolvedBarcodeSelection) => void;
  onClose: () => void;
}

export const SharedBarcodeResolverModal: React.FC<SharedBarcodeResolverModalProps> = ({
  isOpen,
  scannedCode,
  matches,
  capture,
  activeOrder,
  mode,
  initialLinkMode = false,
  allProducts = [],
  onLinkAnotherProduct,
  onEditProduct,
  onCreateNewWithBarcode,
  onResolve,
  onClose,
}) => {
  const { isMobile } = useViewport();

  // Step state: null => Step 1 (pick product), ProductBarcodeMatch => Step 2 (pick color/variant)
  const [selectedMatch, setSelectedMatch] = useState<ProductBarcodeMatch | null>(null);
  const [ocrStatus, setOcrStatus] = useState<'idle' | 'scanning' | 'matched' | 'fallback'>('idle');
  const [ocrHintText, setOcrHintText] = useState<string | null>(null);
  const [colorQuery, setColorQuery] = useState('');
  const [productQuery, setProductQuery] = useState('');

  // Inline "Vincular este EAN a outro produto" state
  const [isLinkingAnother, setIsLinkingAnother] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkUnitType, setLinkUnitType] = useState<'UNIT' | 'BOX'>('UNIT');
  const [linkBoxQty, setLinkBoxQty] = useState('12');

  const colorInputRef = useRef<HTMLInputElement>(null);
  const onResolveRef = useRef(onResolve);
  onResolveRef.current = onResolve;

  // Reset modal state whenever a new scan opens it
  useEffect(() => {
    if (!isOpen) return;
    setColorQuery('');
    setProductQuery('');
    setIsLinkingAnother(initialLinkMode || matches.length === 0);
    setLinkSearch('');
    setOcrHintText(null);

    if (matches.length === 1 && !initialLinkMode) {
      setSelectedMatch(matches[0]);
      setLinkUnitType(matches[0].unitKind);
    } else {
      setSelectedMatch(null);
      setLinkUnitType(matches[0]?.unitKind || 'UNIT');
    }
  }, [isOpen, scannedCode, matches, initialLinkMode]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Run automatic local OCR on captured label when opened from camera
  useEffect(() => {
    if (!isOpen || !capture || matches.length === 0) {
      setOcrStatus('idle');
      return;
    }

    let cancelled = false;
    setOcrStatus('scanning');

    const candidates = buildOcrCandidatesFromMatches(matches);
    resolveLabelCodeWithOcr(capture, candidates, 2400).then((res) => {
      if (cancelled) return;

      // Case 1: OCR matched a specific product among shared EAN candidates
      const matchedProd = res.matchedCandidateId
        ? matches.find((m) => m.product.id === res.matchedCandidateId) || null
        : matches.length === 1
        ? matches[0]
        : null;

      if (matchedProd) {
        const variants = matchedProd.matchedVariants.length > 0
          ? matchedProd.matchedVariants
          : matchedProd.product.variants;

        // If product has only 1 variant -> auto-resolve immediately!
        if (variants.length === 1 && res.matchedCandidateId) {
          setOcrStatus('matched');
          onResolveRef.current({
            product: matchedProd.product,
            variant: variants[0],
            unitKind: matchedProd.unitKind,
            multiplier: matchedProd.multiplier,
            resolvedByOcr: true,
            ocrMatchedCode: res.matchedToken,
          });
          return;
        }

        // If product has multiple numbered colors AND OCR also read the color number (e.g. "RZJY-17(221#)")
        if (variants.length > 1 && res.detectedColorNumber !== null) {
          const colorMatch = variants.find((v) => extractColorNumber(v) === res.detectedColorNumber);
          if (colorMatch) {
            setOcrStatus('matched');
            onResolveRef.current({
              product: matchedProd.product,
              variant: colorMatch,
              unitKind: matchedProd.unitKind,
              multiplier: matchedProd.multiplier,
              resolvedByOcr: true,
              ocrMatchedCode: res.matchedToken
                ? `${res.matchedToken} #${res.detectedColorNumber}`
                : `#${res.detectedColorNumber}`,
            });
            return;
          }
        }

        // Otherwise OCR identified the collection (e.g. RZJY-17) -> jump straight to Step 2 (color picker)!
        if (res.matchedCandidateId) {
          setOcrStatus('matched');
          setOcrHintText(`Etiqueta lida: ${res.matchedToken || matchedProd.product.supplier_code}`);
          setSelectedMatch(matchedProd);
          return;
        }
      }

      setOcrStatus('fallback');
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, capture, scannedCode, matches]);

  // Focus numeric color input when entering Step 2 on desktop
  useEffect(() => {
    if (isOpen && selectedMatch && !isMobile && !isLinkingAnother) {
      const t = setTimeout(() => colorInputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [isOpen, selectedMatch, isMobile, isLinkingAnother]);

  // Helper: check if a product/variant is present in the active picking order
  const orderVariantIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeOrder) return set;
    for (const it of activeOrder.items) {
      if (it.variant_id) set.add(it.variant_id);
      if (it.variant_sku) set.add(it.variant_sku.toLowerCase());
      if (it.collection_code) set.add(it.collection_code.toLowerCase());
    }
    return set;
  }, [activeOrder]);

  const isProductInActiveOrder = (m: ProductBarcodeMatch): boolean => {
    if (!activeOrder) return false;
    if (m.product.variants.some((v) => orderVariantIds.has(v.id))) return true;
    const sup = m.product.supplier_code.toLowerCase();
    const sku = m.product.sku_helenbox.toLowerCase();
    return activeOrder.items.some(
      (it) =>
        (it.collection_code && it.collection_code.toLowerCase() === sup) ||
        (it.variant_sku &&
          (it.variant_sku.toLowerCase().startsWith(sup) || it.variant_sku.toLowerCase().startsWith(sku)))
    );
  };

  // Filtered Step 1 product list (products in active order first)
  const sortedStep1Matches = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const filtered = q
      ? matches.filter(
          (m) =>
            m.product.name_pt.toLowerCase().includes(q) ||
            m.product.supplier_code.toLowerCase().includes(q) ||
            m.product.sku_helenbox.toLowerCase().includes(q)
        )
      : matches;

    return [...filtered].sort((a, b) => {
      const aIn = isProductInActiveOrder(a) ? 0 : 1;
      const bIn = isProductInActiveOrder(b) ? 0 : 1;
      if (aIn !== bIn) return aIn - bIn;
      return a.product.supplier_code.localeCompare(b.product.supplier_code, 'pt-BR');
    });
  }, [matches, productQuery, activeOrder]);

  // Step 2 variants (colors/letters/kits) sorted naturally: letters A..Z first, then numbered colors 1..261
  const step2Variants = useMemo(() => {
    if (!selectedMatch) return [];
    const list =
      selectedMatch.matchedVariants.length > 0
        ? selectedMatch.matchedVariants
        : selectedMatch.product.variants;

    const sorted = [...list].sort((a, b) => {
      const la = formatVariantShortLabel(a);
      const lb = formatVariantShortLabel(b);
      const aIsLetter = /^[A-Za-z]/.test(la);
      const bIsLetter = /^[A-Za-z]/.test(lb);
      if (aIsLetter && !bIsLetter) return -1;
      if (!aIsLetter && bIsLetter) return 1;
      if (aIsLetter && bIsLetter) return la.localeCompare(lb, 'pt-BR', { numeric: true });
      const na = extractColorNumber(a);
      const nb = extractColorNumber(b);
      if (na !== null && nb !== null) return na - nb;
      return la.localeCompare(lb, 'pt-BR', { numeric: true });
    });

    const q = colorQuery.trim().toLowerCase().replace(/^#/, '');
    if (!q) return sorted;

    const numericQ = /^\d+$/.test(q) ? parseInt(q, 10) : null;
    return sorted.filter((v) => {
      const shortLbl = formatVariantShortLabel(v).toLowerCase();
      if (shortLbl.includes(q)) return true;
      const num = extractColorNumber(v);
      if (numericQ !== null && num !== null) {
        return num === numericQ || String(num).startsWith(q) || String(num).padStart(3, '0').includes(q);
      }
      return (
        v.variant_sku.toLowerCase().includes(q) ||
        (v.color_code && v.color_code.toLowerCase().includes(q)) ||
        (v.aroma_flavor && v.aroma_flavor.toLowerCase().includes(q)) ||
        (v.color_name && v.color_name.toLowerCase().includes(q))
      );
    });
  }, [selectedMatch, colorQuery]);

  // Use compact chip grid when variants are short color numbers (#001..#261) OR short letters/codes (A, B, C, K-1)
  const hasLetterVariants = useMemo(
    () => step2Variants.some((v) => /^[A-Za-z]/.test(formatVariantShortLabel(v))),
    [step2Variants]
  );

  const isCompactChipGrid = useMemo(() => {
    if (step2Variants.length < 4) return false;
    const shortCount = step2Variants.filter((v) => formatVariantShortLabel(v).length <= 10).length;
    return shortCount >= Math.floor(step2Variants.length * 0.7);
  }, [step2Variants]);

  // Variants of selectedMatch that belong to the active picking order
  const orderMatchedStep2Variants = useMemo(() => {
    if (!activeOrder || !selectedMatch) return [];
    return step2Variants
      .map((v) => {
        const orderItem = activeOrder.items.find((it) => {
          if (it.variant_id && it.variant_id === v.id) return true;
          if (it.variant_sku && it.variant_sku.toLowerCase() === v.variant_sku.toLowerCase()) return true;
          if (
            it.color_code &&
            v.color_code &&
            it.color_code.replace('#', '') === v.color_code.replace('#', '') &&
            (!it.collection_code ||
              it.collection_code.toLowerCase() === (v.collection_code || selectedMatch.product.supplier_code).toLowerCase())
          ) {
            return true;
          }
          return false;
        });
        return orderItem ? { variant: v, orderItem } : null;
      })
      .filter((x): x is { variant: ProductVariant; orderItem: Order['items'][number] } => Boolean(x));
  }, [activeOrder, selectedMatch, step2Variants]);

  // Candidates for inline "+ Vincular este EAN a outro produto"
  const linkCandidates = useMemo(() => {
    if (!isLinkingAnother) return [];
    const alreadyIds = new Set(matches.map((m) => m.product.id));
    const q = linkSearch.trim().toLowerCase();
    const pool = allProducts.filter((p) => !alreadyIds.has(p.id));
    if (!q) return pool.slice(0, 12);
    return pool
      .filter(
        (p) =>
          p.name_pt.toLowerCase().includes(q) ||
          p.supplier_code.toLowerCase().includes(q) ||
          p.sku_helenbox.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [isLinkingAnother, linkSearch, allProducts, matches]);

  if (!isOpen) return null;

  const handlePickProduct = (m: ProductBarcodeMatch) => {
    const vars = m.matchedVariants.length > 0 ? m.matchedVariants : m.product.variants;
    if (vars.length <= 1 && vars[0]) {
      onResolve({
        product: m.product,
        variant: vars[0],
        unitKind: m.unitKind,
        multiplier: m.multiplier,
      });
      return;
    }
    setColorQuery('');
    setSelectedMatch(m);
  };

  const handlePickVariant = (variant: ProductVariant) => {
    if (!selectedMatch) return;
    onResolve({
      product: selectedMatch.product,
      variant,
      unitKind: selectedMatch.unitKind,
      multiplier: selectedMatch.multiplier,
    });
  };

  const handleLinkProductNow = (prod: Product & { variants: ProductVariant[] }) => {
    if (!onLinkAnotherProduct) return;
    const boxQty = Math.max(2, parseInt(linkBoxQty, 10) || 12);
    const updated = onLinkAnotherProduct(prod.id, scannedCode, linkUnitType, boxQty);
    const resolvedProd = updated || prod;
    const nextMatch: ProductBarcodeMatch = {
      product: resolvedProd,
      matchedVariants: resolvedProd.variants,
      unitKind: linkUnitType,
      multiplier: linkUnitType === 'BOX' ? boxQty : 1,
      isExactVariantMatch: resolvedProd.variants.length === 1,
      ocrTokens: [resolvedProd.supplier_code, resolvedProd.sku_helenbox].filter(Boolean),
    };
    setIsLinkingAnother(false);
    handlePickProduct(nextMatch);
  };

  const modalContent = (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10020,
        background: 'rgba(17, 24, 39, 0.56)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? '0' : '20px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: isMobile ? '100%' : '520px',
          maxHeight: isMobile ? '88dvh' : '84vh',
          background: 'var(--bg-card)',
          borderRadius: isMobile ? '20px 20px 0 0' : '16px',
          border: '1px solid var(--border-light)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.24)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          paddingBottom: isMobile ? 'env(safe-area-inset-bottom, 0px)' : '0',
        }}
      >
        {/* Mobile grab bar */}
        {isMobile && (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '10px' }}>
            <div style={{ width: '38px', height: '4px', borderRadius: '9999px', background: 'var(--border-hover)' }} />
          </div>
        )}

        {/* Header */}
        <div
          style={{
            padding: isMobile ? '12px 16px 12px' : '16px 20px 14px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            {(selectedMatch && matches.length > 1) || (isLinkingAnother && matches.length > 0) ? (
              <button
                type="button"
                onClick={() => {
                  if (isLinkingAnother) {
                    setIsLinkingAnother(false);
                  } else {
                    setSelectedMatch(null);
                    setColorQuery('');
                  }
                }}
                aria-label="Voltar"
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-surface-hover)',
                  color: 'var(--text-primary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <ArrowLeft size={15} />
              </button>
            ) : null}

            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {isLinkingAnother
                  ? matches.length === 0
                    ? 'Código não cadastrado'
                    : 'Vincular EAN a outro produto'
                  : selectedMatch
                  ? `${selectedMatch.product.supplier_code} · Escolha a cor`
                  : 'Código compartilhado'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                EAN {scannedCode}
                {selectedMatch
                  ? ` · ${selectedMatch.unitKind === 'BOX' ? `Caixinha (+${selectedMatch.multiplier} un)` : 'Unidade (1 un)'}`
                  : ` · ${matches.length} produtos`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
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

        {/* Non-blocking OCR status banner */}
        {ocrStatus === 'scanning' && !isLinkingAnother && (
          <div
            style={{
              padding: '9px 18px',
              background: 'var(--bg-surface-hover)',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              color: 'var(--text-secondary)',
            }}
          >
            <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
            <span>Lendo código impresso na etiqueta automaticamente...</span>
          </div>
        )}

        {ocrHintText && !isLinkingAnother && (
          <div
            style={{
              padding: '8px 18px',
              background: 'var(--bg-surface-hover)',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-primary)',
            }}
          >
            <Sparkles size={13} />
            <span>{ocrHintText}</span>
          </div>
        )}

        {/* BODY */}
        <div style={{ padding: isMobile ? '14px 16px' : '16px 20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {isLinkingAnother ? (
            /* INLINE LINK ANOTHER PRODUCT */
            <>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setLinkUnitType('UNIT')}
                  style={{
                    flex: 1,
                    height: '36px',
                    borderRadius: '10px',
                    border: linkUnitType === 'UNIT' ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                    background: linkUnitType === 'UNIT' ? 'var(--helen-black)' : 'var(--bg-card)',
                    color: linkUnitType === 'UNIT' ? '#FFFFFF' : 'var(--text-secondary)',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Unidade / Frasco (1 un)
                </button>
                <button
                  type="button"
                  onClick={() => setLinkUnitType('BOX')}
                  style={{
                    flex: 1,
                    height: '36px',
                    borderRadius: '10px',
                    border: linkUnitType === 'BOX' ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                    background: linkUnitType === 'BOX' ? 'var(--helen-black)' : 'var(--bg-card)',
                    color: linkUnitType === 'BOX' ? '#FFFFFF' : 'var(--text-secondary)',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Caixinha ({linkBoxQty || '12'} un)
                </button>
              </div>

              {linkUnitType === 'BOX' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 500 }}>Unidades por caixa:</span>
                  <input
                    type="number"
                    min="2"
                    value={linkBoxQty}
                    onChange={(e) => setLinkBoxQty(e.target.value)}
                    style={{
                      width: '84px',
                      height: '34px',
                      padding: '0 10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      fontWeight: 600,
                      outline: 'none',
                    }}
                  />
                </div>
              )}

              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Digite o código (ex: HTJM-1002, CGJ-4002, RZJY-24)..."
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  autoFocus={!isMobile}
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 12px 0 36px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: isMobile ? '16px' : '13px',
                    outline: 'none',
                  }}
                />
                <Search
                  size={15}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {linkCandidates.length === 0 ? (
                  <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                    Nenhum produto encontrado.
                  </div>
                ) : (
                  linkCandidates.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => handleLinkProductNow(prod)}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-card)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                        <ProductThumb src={prod.image_url} alt={prod.name_pt} size={38} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                            {prod.supplier_code}
                            {prod.variants.length > 1 ? ` · ${prod.variants.length} cores` : ''}
                          </div>
                          <div
                            style={{
                              fontSize: '12px',
                              color: 'var(--text-secondary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {prod.name_pt}
                          </div>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 600,
                          color: '#FFFFFF',
                          background: 'var(--helen-black)',
                          padding: '5px 10px',
                          borderRadius: '8px',
                          flexShrink: 0,
                        }}
                      >
                        Vincular
                      </span>
                    </button>
                  ))
                )}
              </div>

              {onCreateNewWithBarcode && matches.length === 0 && (
                <button
                  type="button"
                  onClick={() => onCreateNewWithBarcode(scannedCode)}
                  style={{
                    width: '100%',
                    height: '42px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-surface-hover)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '7px',
                    cursor: 'pointer',
                    marginTop: '6px',
                  }}
                >
                  <Plus size={15} />
                  <span>Cadastrar como novo produto</span>
                </button>
              )}
            </>
          ) : !selectedMatch ? (
            /* STEP 1: PICK PRODUCT / COLLECTION SHARING THIS EAN */
            <>
              <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                Selecione o código impresso na etiqueta do produto que está na sua mão:
              </div>

              {matches.length > 4 && (
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    placeholder="Filtrar código (ex: RZJY-17, CGJ-3644)..."
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    style={{
                      width: '100%',
                      height: '38px',
                      padding: '0 12px 0 34px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: isMobile ? '16px' : '13px',
                      outline: 'none',
                    }}
                  />
                  <Search
                    size={14}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {sortedStep1Matches.map((m) => {
                  const inOrder = isProductInActiveOrder(m);
                  const varCount = m.matchedVariants.length || m.product.variants.length;

                  return (
                    <div
                      key={m.product.id}
                      onClick={() => handlePickProduct(m)}
                      style={{
                        width: '100%',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        border: inOrder ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: 'var(--bg-card)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                        <ProductThumb src={m.product.image_url} alt={m.product.name_pt} size={44} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                color: '#FFFFFF',
                                background: 'var(--helen-black)',
                                padding: '2px 8px',
                                borderRadius: '6px',
                              }}
                            >
                              {m.product.supplier_code}
                            </span>
                            {varCount > 1 && (
                              <span
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  color: 'var(--text-secondary)',
                                  background: 'var(--bg-surface-hover)',
                                  border: '1px solid var(--border-light)',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                }}
                              >
                                {varCount} cores
                              </span>
                            )}
                            {inOrder && (
                              <span
                                style={{
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                  color: 'var(--text-primary)',
                                  background: 'var(--bg-surface-hover)',
                                  border: '1px solid var(--border-hover)',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                }}
                              >
                                No pedido
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: '13px',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                              marginTop: '4px',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {m.product.name_pt}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {m.product.location_summary} · {(m.product.total_stock_units || 0).toLocaleString('pt-BR')} pç
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        {mode === 'lookup' && onEditProduct && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditProduct(m.product, m.matchedVariants[0] || m.product.variants[0]);
                            }}
                            title="Editar produto"
                            style={{
                              height: '32px',
                              padding: '0 10px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              background: 'var(--bg-surface-hover)',
                              color: 'var(--text-primary)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              cursor: 'pointer',
                            }}
                          >
                            <Edit2 size={12} />
                            <span>Editar</span>
                          </button>
                        )}
                        <ChevronRight size={16} color="var(--text-muted)" />
                      </div>
                    </div>
                  );
                })}
              </div>

              {onLinkAnotherProduct && allProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsLinkingAnother(true)}
                  style={{
                    width: '100%',
                    height: '40px',
                    borderRadius: '10px',
                    border: '1px dashed var(--border-hover)',
                    background: 'var(--bg-surface-hover)',
                    color: 'var(--text-primary)',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '7px',
                    cursor: 'pointer',
                    marginTop: '4px',
                  }}
                >
                  <Link2 size={14} />
                  <span>Não está na lista? Vincular também a outro produto</span>
                </button>
              )}
            </>
          ) : (
            /* STEP 2: PICK EXACT COLOR (e.g. 001..261 for RZJY-17, 01..80 for RZJY-24, 01..72 for RZJY-161) */
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '12px',
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                }}
              >
                <ProductThumb src={selectedMatch.product.image_url} alt={selectedMatch.product.name_pt} size={40} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {selectedMatch.product.name_pt}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {selectedMatch.product.variants.length} cores disponíveis · {selectedMatch.product.location_summary}
                  </div>
                </div>
                {mode === 'lookup' && onEditProduct && (
                  <button
                    type="button"
                    onClick={() => onEditProduct(selectedMatch.product, selectedMatch.matchedVariants[0] || selectedMatch.product.variants[0])}
                    style={{
                      height: '32px',
                      padding: '0 10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <Edit2 size={12} />
                    <span>Editar</span>
                  </button>
                )}
              </div>

              {/* Instant color number search */}
              <div style={{ position: 'relative' }}>
                <input
                  ref={colorInputRef}
                  type="text"
                  inputMode={isCompactChipGrid && !hasLetterVariants ? 'numeric' : 'text'}
                  placeholder={
                    hasLetterVariants
                      ? 'Digite a letra, kit ou nº da cor (ex: A, B, K-1, 12)...'
                      : isCompactChipGrid
                      ? `Digite o nº da cor (1 a ${selectedMatch.product.variants.length})...`
                      : 'Buscar cor, letra ou kit...'
                  }
                  value={colorQuery}
                  onChange={(e) => setColorQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && step2Variants.length === 1) {
                      e.preventDefault();
                      handlePickVariant(step2Variants[0]);
                    }
                  }}
                  style={{
                    width: '100%',
                    height: '42px',
                    padding: colorQuery ? '0 36px 0 36px' : '0 14px 0 36px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: isMobile ? '16px' : '13.5px',
                    fontWeight: 600,
                    outline: 'none',
                  }}
                />
                <Search
                  size={15}
                  color="var(--text-muted)"
                  style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                />
                {colorQuery && (
                  <button
                    type="button"
                    onClick={() => setColorQuery('')}
                    style={{
                      position: 'absolute',
                      right: '8px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: '4px',
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Highlighted colors present in the active picking order */}
              {mode === 'picking' && orderMatchedStep2Variants.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                    Cores deste pedido
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {orderMatchedStep2Variants.map(({ variant, orderItem }) => (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => handlePickVariant(variant)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: '10px',
                          border: '1.5px solid var(--helen-black)',
                          background: 'var(--helen-black)',
                          color: '#FFFFFF',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <span>{formatVariantShortLabel(variant)}</span>
                        <span style={{ opacity: 0.78, fontSize: '11px' }}>
                          {orderItem.quantity_scanned}/{orderItem.quantity_ordered}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Full Color Grid (e.g. #001 .. #261) OR Variant List */}
              {step2Variants.length === 0 ? (
                <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                  <Package size={22} style={{ margin: '0 auto 6px', opacity: 0.4 }} />
                  Nenhuma cor encontrada para "{colorQuery}".
                </div>
              ) : isCompactChipGrid ? (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: hasLetterVariants
                      ? 'repeat(auto-fill, minmax(76px, 1fr))'
                      : 'repeat(auto-fill, minmax(66px, 1fr))',
                    gap: '7px',
                  }}
                >
                  {step2Variants.map((v) => {
                    const label = formatVariantShortLabel(v);
                    const out = (v.stock_units || 0) === 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handlePickVariant(v)}
                        style={{
                          minHeight: '44px',
                          padding: '4px 6px',
                          borderRadius: '10px',
                          border: '1px solid var(--border-light)',
                          background: 'var(--bg-card)',
                          color: out ? 'var(--text-muted)' : 'var(--text-primary)',
                          fontSize: label.length > 6 ? '11.5px' : '13px',
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          opacity: out ? 0.55 : 1,
                        }}
                      >
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {step2Variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handlePickVariant(v)}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-card)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {v.aroma_flavor || v.color_code || v.variant_sku}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {v.variant_sku}
                        </div>
                      </div>
                      <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', flexShrink: 0 }}>
                        {(v.stock_units || 0).toLocaleString('pt-BR')} pç
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {onLinkAnotherProduct && allProducts.length > 0 && matches.length === 1 && (
                <button
                  type="button"
                  onClick={() => setIsLinkingAnother(true)}
                  style={{
                    width: '100%',
                    height: '38px',
                    borderRadius: '10px',
                    border: '1px dashed var(--border-hover)',
                    background: 'var(--bg-surface-hover)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    marginTop: '4px',
                  }}
                >
                  <Link2 size={13} />
                  <span>Vincular este EAN também a outra coleção/produto</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
