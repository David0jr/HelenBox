import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Plus,
  Barcode,
  ArrowRightLeft,
  Package,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  X,
  Edit2,
  Trash2,
  Check,
  Camera,
  MoreHorizontal,
  Eye,
} from 'lucide-react';
import type { Product, ProductVariant, ProductUom } from '../shared/types';
import { BackButton } from '../shared/ui/BackButton';
import { ProductThumb } from '../shared/ui/ProductThumb';
import { ProductDetailModal } from '../shared/ui/ProductDetailModal';
import { CameraBarcodeScannerModal } from '../shared/ui/CameraBarcodeScannerModal';
import { SharedBarcodeResolverModal } from '../shared/ui/SharedBarcodeResolverModal';
import { PaginationBar } from '../shared/ui/PaginationBar';
import {
  findAllCatalogMatchesByBarcode,
  getVariantBoxBarcodes,
  getVariantUnitBarcodes,
  type ProductBarcodeMatch,
} from '../shared/lib/barcodeLookup';
import type { BarcodeScanCapture } from '../shared/lib/labelOcr';
import { audioFeedback } from '../shared/lib/audioFeedback';
import { useNavigate, useLocation } from 'react-router-dom';
import { useViewport } from '../shared/hooks/useViewport';

import { useApp } from '../app/context/AppContext';

const formatUnifiedAddress = (v?: ProductVariant, fallback?: string): string => {
  if (v) {
    return `${v.warehouse_code || 'DEP1'} · ${v.floor || 'P1'} · Rua ${v.aisle || 'A'}`;
  }
  if (!fallback) return 'DEP1 · P1 · Rua A';
  return fallback.replace(/\s*\([^)]*\)/g, '').trim();
};

interface ProductsPageProps {
  products?: (Product & { variants: ProductVariant[] })[];
  onOpenLabelModal?: (product: Product, variant?: ProductVariant, uom?: ProductUom) => void;
  onOpenRelocateModal?: (product: Product, variant?: ProductVariant) => void;
  onAddNewProduct?: () => void;
  onGoBack?: () => void;
}

export const ProductsPage: React.FC<ProductsPageProps> = ({
  products: propProducts,
  onOpenLabelModal: propOnOpenLabelModal,
  onOpenRelocateModal: propOnOpenRelocateModal,
  onAddNewProduct: propOnAddNewProduct,
  onGoBack,
}) => {
  const appContext = useApp();
  const products = propProducts || appContext.products;
  const navigate = useNavigate();
  const location = useLocation();
  const { isMobile, isTablet } = useViewport();
  const onOpenLabelModal = propOnOpenLabelModal || appContext.openLabelModal;
  const onOpenRelocateModal = propOnOpenRelocateModal || appContext.openRelocateModal;
  const onAddNewProduct = propOnAddNewProduct || (() => navigate('/produtos/novo'));

  const [activeTab, setActiveTab] = useState<'ALL' | 'IN_STOCK' | 'MIXED_BOX' | 'OUT_OF_STOCK'>('ALL');
  const [filterText, setFilterText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [isScanCameraOpen, setIsScanCameraOpen] = useState(false);
  const [scanCameraFeedback, setScanCameraFeedback] = useState<{ text: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [variantFilterByProduct, setVariantFilterByProduct] = useState<Record<string, string>>({});
  const [showAllVariantsByProduct, setShowAllVariantsByProduct] = useState<Record<string, boolean>>({});
  const [catalogResolver, setCatalogResolver] = useState<{
    scannedCode: string;
    matches: ProductBarcodeMatch[];
    capture?: BarcodeScanCapture | null;
    initialLinkMode?: boolean;
  } | null>(null);
  const PAGE_SIZE = 10;

  // Support deep-linking straight to Edit Modal (e.g. from global ProductDetailModal "Editar" button)
  useEffect(() => {
    const state = location.state as { editProductId?: string; editVariantId?: string } | null;
    if (!state?.editProductId || products.length === 0) return;
    const found = products.find((p) => p.id === state.editProductId);
    if (found) {
      const targetVar = state.editVariantId
        ? found.variants.find((v) => v.id === state.editVariantId)
        : found.variants[0];
      openEditProductModal(found, targetVar);
      window.history.replaceState({}, document.title);
    }
  }, [location.state, products]);

  useEffect(() => {
    if (!openMenuKey) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-hb-menu="true"]')) return;
      setOpenMenuKey(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuKey(null);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuKey]);

  const handleOpenCatalogScanner = () => {
    audioFeedback.unlock();
    setScanCameraFeedback(null);
    setIsScanCameraOpen(true);
  };

  const handleCatalogBarcodeDetected = (rawCode: string, capture?: BarcodeScanCapture | null) => {
    const clean = rawCode.trim();
    if (!clean) return;

    const matches = findAllCatalogMatchesByBarcode(products, clean);
    if (matches.length === 0) {
      audioFeedback.playScanError();
      setIsScanCameraOpen(false);
      setScanCameraFeedback(null);
      // Open resolver directly in link/create mode so operator can bind this EAN and edit immediately
      setCatalogResolver({
        scannedCode: clean,
        matches: [],
        capture: capture ?? null,
        initialLinkMode: true,
      });
      return;
    }

    audioFeedback.playScanSuccess();
    setIsScanCameraOpen(false);
    setScanCameraFeedback(null);

    if (matches.length === 1 && (matches[0].isExactVariantMatch || matches[0].matchedVariants.length === 1)) {
      setSelectedVariantModal({
        product: matches[0].product,
        variant: matches[0].matchedVariants[0],
      });
      return;
    }

    // Shared EAN (e.g. CGJ-3644 vs CGJ-4002PK, HTJM-1001/1002/1003, RZJY-17/22/24/161) OR multi-color polish
    setCatalogResolver({
      scannedCode: clean,
      matches,
      capture: capture ?? null,
      initialLinkMode: false,
    });
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [filterText, selectedCategory, activeTab]);
  const [expandedProductIds, setExpandedProductIds] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('helenbox_products_expanded');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch {
      // Ignore parse errors
    }
    const initial: Record<string, boolean> = {};
    products.forEach((p) => {
      initial[p.id] = false;
    });
    return initial;
  });
  const [selectedVariantModal, setSelectedVariantModal] = useState<{
    product: Product & { variants: ProductVariant[] };
    variant: ProductVariant;
  } | null>(null);

  const [previewImage, setPreviewImage] = useState<{
    url: string;
    code: string;
    name: string;
    subtitle?: string;
  } | null>(null);

  // Estado dos Modais de CRUD de Produto e Variação
  const [editBarcodeCameraTarget, setEditBarcodeCameraTarget] = useState<'UNIT' | 'BOX' | null>(null);
  const [editingProductForm, setEditingProductForm] = useState<{
    product: Product & { variants: ProductVariant[] };
    name_pt: string;
    supplier_code: string;
    category: string;
    variant_id: string;
    variant_sku: string;
    factory_barcode: string;
    box_barcode: string;
    apply_barcode_to_all: boolean;
    aroma_flavor: string;
    stock_units: string;
    boxes_count: string;
    units_per_box: string;
    is_mixed_box: boolean;
    box_numbers: string;
    packaging_info: string;
    warehouse_code: string;
    floor: string;
    aisle: string;
  } | null>(null);

  const [deletingProductTarget, setDeletingProductTarget] = useState<{
    product: Product & { variants: ProductVariant[] };
    variant?: ProductVariant;
  } | null>(null);

  const openEditProductModal = (
    prod: Product & { variants: ProductVariant[] },
    targetVariant?: ProductVariant
  ) => {
    const v = targetVariant || prod.variants[0];
    setEditingProductForm({
      product: prod,
      name_pt: prod.name_pt,
      supplier_code: prod.supplier_code,
      category: prod.category,
      variant_id: v?.id || '',
      variant_sku: v?.variant_sku || prod.supplier_code,
      factory_barcode: getVariantUnitBarcodes(v).join(', '),
      box_barcode: getVariantBoxBarcodes(v).join(', '),
      apply_barcode_to_all: prod.variants.length > 1,
      aroma_flavor: v?.aroma_flavor || '',
      stock_units: String(v?.stock_units ?? prod.total_stock_units ?? 0),
      boxes_count: String(v?.boxes_count ?? 0),
      units_per_box: v?.units_per_box ? String(v.units_per_box) : '',
      is_mixed_box: Boolean(v?.is_mixed_box),
      box_numbers: v?.box_numbers || '',
      packaging_info: v?.packaging_info || '',
      warehouse_code: v?.warehouse_code || 'DEP1',
      floor: v?.floor || 'P1',
      aisle: v?.aisle || 'A',
    });
  };

  const handleSaveEditedProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProductForm) return;
    const { product } = editingProductForm;

    const updatedStock = Math.max(0, parseInt(editingProductForm.stock_units, 10) || 0);
    const updatedBoxes = Math.max(0, parseInt(editingProductForm.boxes_count, 10) || 0);
    const updatedUnitsPerBox = parseInt(editingProductForm.units_per_box, 10);

    const parseBarcodeList = (raw: string): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      raw
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((code) => {
          const key = code.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            out.push(code);
          }
        });
      return out;
    };

    const unitBarcodes = parseBarcodeList(editingProductForm.factory_barcode);
    const boxBarcodes = parseBarcodeList(editingProductForm.box_barcode);
    const cleanFactoryBarcode = unitBarcodes[0] || undefined;
    const extraUnitBarcodes = unitBarcodes.length > 1 ? unitBarcodes.slice(1) : undefined;
    const cleanBoxBarcode = boxBarcodes[0] || undefined;
    const extraBoxBarcodes = boxBarcodes.length > 1 ? boxBarcodes.slice(1) : undefined;

    const updatedVariants = product.variants.map((v) => {
      if (v.id !== editingProductForm.variant_id) {
        if (editingProductForm.apply_barcode_to_all) {
          return {
            ...v,
            factory_barcode: cleanFactoryBarcode ?? v.factory_barcode,
            extra_unit_barcodes: extraUnitBarcodes ?? v.extra_unit_barcodes,
            box_barcode: cleanBoxBarcode ?? v.box_barcode,
            extra_box_barcodes: extraBoxBarcodes ?? v.extra_box_barcodes,
          };
        }
        return v;
      }
      return {
        ...v,
        variant_sku: editingProductForm.variant_sku.trim() || v.variant_sku,
        factory_barcode: cleanFactoryBarcode,
        extra_unit_barcodes: extraUnitBarcodes,
        box_barcode: cleanBoxBarcode,
        extra_box_barcodes: extraBoxBarcodes,
        aroma_flavor: editingProductForm.aroma_flavor.trim() || undefined,
        stock_units: updatedStock,
        boxes_count: updatedBoxes,
        units_per_box: Number.isFinite(updatedUnitsPerBox) && updatedUnitsPerBox > 0 ? updatedUnitsPerBox : undefined,
        is_mixed_box: editingProductForm.is_mixed_box,
        box_numbers: editingProductForm.box_numbers.trim() || undefined,
        packaging_info: editingProductForm.packaging_info.trim() || undefined,
        warehouse_code: editingProductForm.warehouse_code,
        floor: editingProductForm.floor.trim() || 'P1',
        aisle: editingProductForm.aisle.trim() || 'A',
      };
    });

    const updatedProd: Product & { variants: ProductVariant[] } = {
      ...product,
      name_pt: editingProductForm.name_pt.trim() || product.name_pt,
      supplier_code: editingProductForm.supplier_code.trim() || product.supplier_code,
      sku_helenbox: editingProductForm.supplier_code.trim() || product.sku_helenbox,
      category: editingProductForm.category.trim() || product.category,
      variants: updatedVariants,
    };

    appContext.updateProduct(updatedProd);
    if (selectedVariantModal && selectedVariantModal.product.id === updatedProd.id) {
      const updatedVar =
        updatedProd.variants.find((v) => v.id === selectedVariantModal.variant.id) || updatedProd.variants[0];
      if (updatedVar) {
        setSelectedVariantModal({ product: updatedProd, variant: updatedVar });
      }
    }
    setEditingProductForm(null);
  };

  const handleConfirmDeleteProduct = () => {
    if (!deletingProductTarget) return;
    if (deletingProductTarget.variant && deletingProductTarget.product.variants.length > 1) {
      appContext.deleteProductVariant(deletingProductTarget.product.id, deletingProductTarget.variant.id);
      if (selectedVariantModal?.variant.id === deletingProductTarget.variant.id) {
        setSelectedVariantModal(null);
      }
    } else {
      appContext.deleteProduct(deletingProductTarget.product.id);
      if (selectedVariantModal?.product.id === deletingProductTarget.product.id) {
        setSelectedVariantModal(null);
      }
    }
    setDeletingProductTarget(null);
  };

  const toggleExpand = (productId: string) => {
    setExpandedProductIds((prev) => {
      const next = { ...prev, [productId]: !(prev[productId] ?? false) };
      try {
        localStorage.setItem('helenbox_products_expanded', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Dynamic categories from products (alphabetical for quick navigation across 159 Kyte categories)
  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [products]
  );

  // Counts
  const inStockCount = useMemo(
    () => products.filter((p) => (p.total_stock_units || 0) > 0).length,
    [products]
  );
  const mixedBoxProductsCount = useMemo(
    () => products.filter((p) => p.variants.some((v) => v.is_mixed_box)).length,
    [products]
  );
  const outOfStockCount = useMemo(
    () => products.filter((p) => (p.total_stock_units || 0) === 0).length,
    [products]
  );

  const isSearching = Boolean(filterText.trim());

  // Pesquisa dinâmica de produtos e variações específicas (SKU individual, código, hashtag, etc.)
  const matchingVariants = useMemo(() => {
    const q = filterText.toLowerCase().trim();
    if (!q) return [];

    const results: { product: Product & { variants: ProductVariant[] }; variant: ProductVariant }[] = [];

    products.forEach((prod) => {
      const matchesCategory = selectedCategory === 'ALL' || prod.category === selectedCategory;
      if (!matchesCategory) return;

      prod.variants.forEach((v) => {
        const varStock = v.stock_units || 0;
        if (activeTab === 'MIXED_BOX' && !v.is_mixed_box) return;
        if (activeTab === 'OUT_OF_STOCK' && varStock > 0) return;
        if (activeTab === 'IN_STOCK' && varStock === 0) return;

        const match =
          v.variant_sku.toLowerCase().includes(q) ||
          prod.name_pt.toLowerCase().includes(q) ||
          prod.sku_helenbox.toLowerCase().includes(q) ||
          (prod.supplier_code && prod.supplier_code.toLowerCase().includes(q)) ||
          getVariantUnitBarcodes(v).some((c) => c.toLowerCase().includes(q)) ||
          getVariantBoxBarcodes(v).some((c) => c.toLowerCase().includes(q)) ||
          (v.aroma_flavor && v.aroma_flavor.toLowerCase().includes(q)) ||
          (v.color_tone && v.color_tone.toLowerCase().includes(q)) ||
          (v.box_numbers && v.box_numbers.toLowerCase().includes(q)) ||
          (v.packaging_info && v.packaging_info.toLowerCase().includes(q)) ||
          (v.color_code && v.color_code.toLowerCase().includes(q)) ||
          (v.collection_code && v.collection_code.toLowerCase().includes(q)) ||
          (v.volume && v.volume.toLowerCase().includes(q)) ||
          (v.aisle && `rua ${v.aisle}`.toLowerCase().includes(q));

        if (match) {
          results.push({ product: prod, variant: v });
        }
      });
    });

    return results;
  }, [products, filterText, selectedCategory, activeTab]);

  // Modo Catálogo (quando não está pesquisando por texto)
  const filteredProducts = useMemo(() => {
    return products.filter((prod) => {
      const matchesCategory = selectedCategory === 'ALL' || prod.category === selectedCategory;
      const units = prod.total_stock_units || 0;
      if (activeTab === 'MIXED_BOX' && !prod.variants.some((v) => v.is_mixed_box)) return false;
      if (activeTab === 'OUT_OF_STOCK' && units > 0) return false;
      if (activeTab === 'IN_STOCK' && units === 0) return false;

      return matchesCategory;
    });
  }, [products, selectedCategory, activeTab]);

  // Fast pagination for 3,000+ catalog items
  const totalListCount = isSearching ? matchingVariants.length : filteredProducts.length;
  const totalPages = Math.max(1, Math.ceil(totalListCount / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * PAGE_SIZE;

  const paginatedVariants = useMemo(
    () => matchingVariants.slice(pageStartIdx, pageStartIdx + PAGE_SIZE),
    [matchingVariants, pageStartIdx]
  );

  const paginatedProducts = useMemo(
    () => filteredProducts.slice(pageStartIdx, pageStartIdx + PAGE_SIZE),
    [filteredProducts, pageStartIdx]
  );

  const renderActionMenu = (
    menuKey: string,
    prod: Product & { variants: ProductVariant[] },
    variant?: ProductVariant
  ) => {
    const targetVar = variant || prod.variants[0];
    const isOpen = openMenuKey === menuKey;
    return (
      <div data-hb-menu="true" style={{ position: 'relative', display: 'inline-flex' }} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setOpenMenuKey((prev) => (prev === menuKey ? null : menuKey))}
          aria-label="Ações do produto"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: isOpen ? '1px solid var(--border-hover)' : '1px solid transparent',
            background: isOpen ? 'var(--bg-surface-hover)' : 'transparent',
            color: 'var(--text-secondary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <MoreHorizontal size={16} />
        </button>

        {isOpen && (
          <div
            data-hb-menu="true"
            style={{
              position: 'absolute',
              top: 'calc(100% + 4px)',
              right: 0,
              minWidth: '176px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: '12px',
              boxShadow: '0 12px 28px rgba(17, 24, 39, 0.12)',
              padding: '5px',
              zIndex: 60,
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
            }}
          >
            {targetVar && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenuKey(null);
                  setSelectedVariantModal({ product: prod, variant: targetVar });
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-primary)',
                  fontSize: '12.5px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
              >
                <Eye size={14} color="var(--text-secondary)" />
                <span>Ver detalhes</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpenMenuKey(null);
                openEditProductModal(prod, targetVar);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <Edit2 size={14} color="var(--text-secondary)" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenuKey(null);
                onOpenRelocateModal(prod, targetVar);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <ArrowRightLeft size={14} color="var(--text-secondary)" />
              <span>Realocar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenuKey(null);
                onOpenLabelModal(prod, targetVar);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <Barcode size={14} color="var(--text-secondary)" />
              <span>Gerar etiqueta</span>
            </button>
            <div style={{ height: '1px', background: 'var(--border-light)', margin: '3px 0' }} />
            <button
              type="button"
              onClick={() => {
                setOpenMenuKey(null);
                setDeletingProductTarget({ product: prod, variant });
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                background: 'transparent',
                color: 'var(--color-danger)',
                fontSize: '12.5px',
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <Trash2 size={14} />
              <span>Excluir</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const stockTabs = [
    { id: 'ALL' as const, label: 'Todos', count: products.length },
    { id: 'IN_STOCK' as const, label: 'Em Estoque', count: inStockCount },
    { id: 'OUT_OF_STOCK' as const, label: 'Esgotados', count: outOfStockCount },
    ...(mixedBoxProductsCount > 0
      ? [{ id: 'MIXED_BOX' as const, label: isMobile ? 'Mista' : 'Caixa Mista', count: mixedBoxProductsCount }]
      : []),
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px' }}>
      {/* Top Action Bar (Borderless & Clean) */}
      <div
        style={{
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          flexWrap: isTablet ? 'wrap' : 'nowrap',
          alignItems: isMobile ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        {/* Row 1 on Mobile / Left side on Desktop: Search + Mobile Quick Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: isMobile ? '1 1 auto' : '1 1 320px', minWidth: 0 }}>
          {onGoBack && !isMobile && <BackButton onClick={onGoBack} />}

          <div style={{ position: 'relative', flex: 1, maxWidth: isMobile ? '100%' : '420px', minWidth: 0 }}>
            <input
              type="text"
              placeholder="Buscar produto, código ou EAN..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              style={{
                width: '100%',
                height: '40px',
                padding: filterText ? '0 34px 0 36px' : '0 14px 0 36px',
                borderRadius: '10px',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-card)',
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
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="Limpar busca"
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '24px',
                  height: '24px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {isMobile && (
            <>
              <button
                type="button"
                onClick={handleOpenCatalogScanner}
                aria-label="Ler código de barras"
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Camera size={17} />
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onAddNewProduct}
                aria-label="Novo Produto"
                style={{
                  width: '40px',
                  height: '40px',
                  padding: 0,
                  borderRadius: '10px',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Plus size={18} />
              </button>
            </>
          )}
        </div>

        {/* Category Dropdown + Desktop Actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexShrink: 0,
            width: isMobile ? '100%' : 'auto',
          }}
        >
          <div style={{ position: 'relative', width: isMobile ? '100%' : '220px' }}>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                width: '100%',
                height: '40px',
                padding: '0 34px 0 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                fontSize: isMobile ? '14px' : '13px',
                fontWeight: 500,
                cursor: 'pointer',
                outline: 'none',
                appearance: 'none',
                WebkitAppearance: 'none',
              }}
            >
              <option value="ALL">Todas as categorias</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              color="var(--text-muted)"
              style={{ position: 'absolute', right: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
          </div>

          {!isMobile && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleOpenCatalogScanner}
                style={{
                  height: '40px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                <Camera size={14} />
                <span>Ler Código</span>
              </button>

              <button
                type="button"
                className="btn btn-primary"
                onClick={onAddNewProduct}
                style={{
                  height: '40px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                <Plus size={14} />
                <span>Novo Produto</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Monochrome Underline Status Tabs */}
      <div
        className="hb-hide-scrollbar"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: isMobile ? '18px' : '26px',
          borderBottom: '1px solid var(--border-light)',
          overflowX: 'auto',
          paddingTop: '2px',
        }}
      >
        {stockTabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '0 2px 11px',
                border: 'none',
                borderBottom: active ? '2px solid var(--helen-black)' : '2px solid transparent',
                marginBottom: '-1px',
                background: 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                fontSize: isMobile ? '13px' : '13.5px',
                fontWeight: active ? 700 : 500,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                cursor: 'pointer',
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  background: active ? 'var(--bg-surface-hover)' : 'transparent',
                  padding: active ? '1px 7px' : '0',
                  borderRadius: '9999px',
                }}
              >
                {tab.count.toLocaleString('pt-BR')}
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Executive Table (Desktop) / Clean Stacked Cards (Mobile) */}
      {totalListCount === 0 ? (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            borderRadius: '14px',
            padding: '48px 24px',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <Package size={26} style={{ margin: '0 auto 8px', opacity: 0.45 }} />
          <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
            {isSearching ? `Nenhum resultado para "${filterText}"` : 'Nenhum produto encontrado'}
          </div>
          <div style={{ fontSize: '12.5px', marginTop: '4px' }}>
            Tente outro código, EAN, nome ou categoria.
          </div>
        </div>
      ) : isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {isSearching
            ? paginatedVariants.map(({ product: prod, variant: v }) => {
                const varStock = v.stock_units || 0;
                const varImage = v.image_url || prod.image_url;
                const unitSuffix = v.unit_label === 'Pacote' ? 'pct' : v.unit_label === 'Dúzia' ? 'dz' : 'pç';
                return (
                  <div
                    key={v.id}
                    onClick={() => setSelectedVariantModal({ product: prod, variant: v })}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '14px',
                      padding: '12px 14px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <ProductThumb
                      src={varImage}
                      alt={v.variant_sku}
                      hexColor={v.hex_color}
                      size={44}
                      onClickImage={
                        varImage
                          ? () =>
                              setPreviewImage({
                                url: varImage,
                                code: v.variant_sku,
                                name: prod.name_pt,
                                subtitle: v.aroma_flavor || v.color_tone || prod.category,
                              })
                          : undefined
                      }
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
                        {prod.name_pt}
                      </div>
                      <div
                        style={{
                          fontSize: '11.5px',
                          color: 'var(--text-muted)',
                          marginTop: '3px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {v.variant_sku} · {formatUnifiedAddress(v)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                        {varStock.toLocaleString('pt-BR')} {unitSuffix}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {v.boxes_count || 0} cx
                      </div>
                    </div>
                    <ChevronRight size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                  </div>
                );
              })
            : paginatedProducts.map((prod) => {
                const totalUnits = prod.total_stock_units || 0;
                const totalOwnBoxes = prod.variants.reduce((acc, v) => acc + (v.boxes_count || 0), 0);
                const isExpanded = expandedProductIds[prod.id] ?? false;
                const firstVar = prod.variants[0];

                return (
                  <div
                    key={prod.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '14px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      onClick={() => {
                        if (prod.variants.length > 1) {
                          toggleExpand(prod.id);
                        } else if (firstVar) {
                          setSelectedVariantModal({ product: prod, variant: firstVar });
                        }
                      }}
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      <ProductThumb
                        src={prod.image_url}
                        alt={prod.name_pt}
                        size={44}
                        onClickImage={
                          prod.image_url
                            ? () =>
                                setPreviewImage({
                                  url: prod.image_url!,
                                  code: prod.supplier_code,
                                  name: prod.name_pt,
                                  subtitle: prod.category,
                                })
                            : undefined
                        }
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
                          {prod.name_pt}
                        </div>
                        <div
                          style={{
                            fontSize: '11.5px',
                            color: 'var(--text-muted)',
                            marginTop: '3px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {prod.sku_helenbox || prod.supplier_code}
                          {prod.variants.length > 1 ? ` · ${prod.variants.length} variações` : ''}
                          {' · '}
                          {formatUnifiedAddress(firstVar, prod.location_summary)}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {totalUnits.toLocaleString('pt-BR')} pç
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {totalOwnBoxes} cx
                        </div>
                      </div>
                      {prod.variants.length > 1 ? (
                        isExpanded ? (
                          <ChevronUp size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                        ) : (
                          <ChevronDown size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                        )
                      ) : (
                        <ChevronRight size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                      )}
                    </div>

                    {isExpanded && prod.variants.length > 1 && (() => {
                      const qv = (variantFilterByProduct[prod.id] || '').trim().toLowerCase().replace(/^#/, '');
                      const filteredVars = qv
                        ? prod.variants.filter(
                            (v) =>
                              v.variant_sku.toLowerCase().includes(qv) ||
                              (v.color_code && v.color_code.toLowerCase().includes(qv)) ||
                              (v.aroma_flavor && v.aroma_flavor.toLowerCase().includes(qv))
                          )
                        : prod.variants;
                      const showAll = Boolean(showAllVariantsByProduct[prod.id]) || Boolean(qv);
                      const visibleVars = showAll ? filteredVars : filteredVars.slice(0, 24);
                      return (
                      <div style={{ borderTop: '1px solid var(--border-light)', background: 'var(--bg-surface-hover)' }}>
                        {prod.variants.length > 15 && (
                          <div style={{ padding: '10px 14px 6px' }} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              placeholder={`Filtrar cor (1–${prod.variants.length})...`}
                              value={variantFilterByProduct[prod.id] || ''}
                              onChange={(e) =>
                                setVariantFilterByProduct((prev) => ({ ...prev, [prod.id]: e.target.value }))
                              }
                              style={{
                                width: '100%',
                                height: '36px',
                                padding: '0 12px',
                                borderRadius: '8px',
                                border: '1px solid var(--border-light)',
                                background: 'var(--bg-card)',
                                color: 'var(--text-primary)',
                                fontSize: '16px',
                                outline: 'none',
                              }}
                            />
                          </div>
                        )}
                        {visibleVars.map((v) => (
                          <div
                            key={v.id}
                            onClick={() => setSelectedVariantModal({ product: prod, variant: v })}
                            style={{
                              padding: '10px 14px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '10px',
                              borderBottom: '1px solid var(--border-light)',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                                {v.variant_sku}
                                {v.aroma_flavor || v.color_tone ? ` · ${v.aroma_flavor || v.color_tone}` : ''}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                {formatUnifiedAddress(v)}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                              <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                                {(v.stock_units || 0).toLocaleString('pt-BR')} pç
                              </span>
                              <ChevronRight size={14} color="var(--text-muted)" />
                            </div>
                          </div>
                        ))}
                        {!showAll && filteredVars.length > 24 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowAllVariantsByProduct((prev) => ({ ...prev, [prod.id]: true }));
                            }}
                            style={{
                              width: '100%',
                              padding: '10px',
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--text-primary)',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Mostrar todas as {filteredVars.length} cores
                          </button>
                        )}
                      </div>
                      );
                    })()}
                  </div>
                );
              })}

          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: '14px',
              overflow: 'hidden',
            }}
          >
            <PaginationBar
              currentPage={safePage}
              totalItems={totalListCount}
              itemsPerPage={PAGE_SIZE}
              itemLabel={isSearching ? 'variações' : 'produtos'}
              onPageChange={(page) => {
                setCurrentPage(page);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        </div>
      ) : (
        /* Desktop & Tablet Clean Executive Table Card */
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            borderRadius: '14px',
            overflow: 'visible',
          }}
        >
          {/* Table Header */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(240px, 2.2fr) minmax(120px, 1fr) minmax(140px, 1fr) minmax(100px, 0.75fr) 56px',
              alignItems: 'center',
              gap: '14px',
              padding: '12px 20px',
              borderBottom: '1px solid var(--border-light)',
              fontSize: '11px',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--text-muted)',
            }}
          >
            <span>Produto</span>
            <span>Categoria</span>
            <span>Endereço</span>
            <span style={{ textAlign: 'right' }}>Estoque</span>
            <span style={{ textAlign: 'right' }}>Ações</span>
          </div>

          {/* Table Rows */}
          {isSearching
            ? paginatedVariants.map(({ product: prod, variant: v }) => {
                const varStock = v.stock_units || 0;
                const varImage = v.image_url || prod.image_url;
                const unitSuffix = v.unit_label === 'Pacote' ? 'pct' : v.unit_label === 'Dúzia' ? 'dz' : 'pç';

                return (
                  <div
                    key={v.id}
                    onClick={() => setSelectedVariantModal({ product: prod, variant: v })}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(240px, 2.2fr) minmax(120px, 1fr) minmax(140px, 1fr) minmax(100px, 0.75fr) 56px',
                      alignItems: 'center',
                      gap: '14px',
                      padding: '13px 20px',
                      borderBottom: '1px solid var(--border-light)',
                      cursor: 'pointer',
                      transition: 'background var(--transition-fast)',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <ProductThumb
                        src={varImage}
                        alt={v.variant_sku}
                        hexColor={v.hex_color}
                        size={40}
                        onClickImage={
                          varImage
                            ? () =>
                                setPreviewImage({
                                  url: varImage,
                                  code: v.variant_sku,
                                  name: prod.name_pt,
                                  subtitle: v.aroma_flavor || v.color_tone || prod.category,
                                })
                            : undefined
                        }
                      />
                      <div style={{ minWidth: 0 }}>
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
                          {prod.name_pt}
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
                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 500 }}>{v.variant_sku}</span>
                          {v.aroma_flavor || v.color_tone ? ` · ${v.aroma_flavor || v.color_tone}` : ''}
                          {v.factory_barcode ? ` · EAN ${v.factory_barcode}` : ''}
                        </div>
                      </div>
                    </div>

                    <span
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--text-secondary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {prod.category}
                    </span>

                    <span
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--text-secondary)',
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {formatUnifiedAddress(v)}
                    </span>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                        {varStock === 0 ? 'Esgotado' : `${varStock.toLocaleString('pt-BR')} ${unitSuffix}`}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                        {v.boxes_count || 0} cx{v.is_mixed_box ? ' + mista' : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      {renderActionMenu(`var-${v.id}`, prod, v)}
                    </div>
                  </div>
                );
              })
            : paginatedProducts.map((prod) => {
                const totalUnits = prod.total_stock_units || 0;
                const totalOwnBoxes = prod.variants.reduce((acc, v) => acc + (v.boxes_count || 0), 0);
                const hasMixedBox = prod.variants.some((v) => v.is_mixed_box);
                const isExpanded = expandedProductIds[prod.id] ?? false;
                const firstVar = prod.variants[0];

                return (
                  <React.Fragment key={prod.id}>
                    <div
                      onClick={() => {
                        if (prod.variants.length > 1) {
                          toggleExpand(prod.id);
                        } else if (firstVar) {
                          setSelectedVariantModal({ product: prod, variant: firstVar });
                        }
                      }}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(240px, 2.2fr) minmax(120px, 1fr) minmax(140px, 1fr) minmax(100px, 0.75fr) 56px',
                        alignItems: 'center',
                        gap: '14px',
                        padding: '13px 20px',
                        borderBottom: '1px solid var(--border-light)',
                        cursor: 'pointer',
                        transition: 'background var(--transition-fast)',
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                        <ProductThumb
                          src={prod.image_url}
                          alt={prod.name_pt}
                          size={40}
                          onClickImage={
                            prod.image_url
                              ? () =>
                                  setPreviewImage({
                                    url: prod.image_url!,
                                    code: prod.supplier_code,
                                    name: prod.name_pt,
                                    subtitle: prod.category,
                                  })
                              : undefined
                          }
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                            <span
                              style={{
                                fontSize: '13.5px',
                                fontWeight: 600,
                                color: 'var(--text-primary)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {prod.name_pt}
                            </span>
                            {prod.variants.length > 1 && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  color: 'var(--text-muted)',
                                  flexShrink: 0,
                                }}
                                title={isExpanded ? 'Recolher variações' : 'Ver variações'}
                              >
                                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </span>
                            )}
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
                            <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 500 }}>
                              {prod.sku_helenbox || prod.supplier_code}
                            </span>
                            {prod.variants.length > 1 ? ` · ${prod.variants.length} variações` : ''}
                            {firstVar?.factory_barcode ? ` · EAN ${firstVar.factory_barcode}` : ''}
                          </div>
                        </div>
                      </div>

                      <span
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {prod.category}
                      </span>

                      <span
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--text-secondary)',
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {formatUnifiedAddress(firstVar, prod.location_summary)}
                      </span>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {totalUnits === 0 ? 'Esgotado' : `${totalUnits.toLocaleString('pt-BR')} pç`}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                          {totalOwnBoxes} cx{hasMixedBox ? ' + mista' : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        {renderActionMenu(`prod-${prod.id}`, prod)}
                      </div>
                    </div>

                    {/* Expanded Variants Sub-list */}
                    {isExpanded && prod.variants.length > 1 && (() => {
                      const qv = (variantFilterByProduct[prod.id] || '').trim().toLowerCase().replace(/^#/, '');
                      const filteredVars = qv
                        ? prod.variants.filter(
                            (v) =>
                              v.variant_sku.toLowerCase().includes(qv) ||
                              (v.color_code && v.color_code.toLowerCase().includes(qv)) ||
                              (v.aroma_flavor && v.aroma_flavor.toLowerCase().includes(qv))
                          )
                        : prod.variants;
                      const showAll = Boolean(showAllVariantsByProduct[prod.id]) || Boolean(qv);
                      const visibleVars = showAll ? filteredVars : filteredVars.slice(0, 24);
                      return (
                      <div
                        style={{
                          background: 'var(--bg-surface-hover)',
                          borderBottom: '1px solid var(--border-light)',
                          padding: '8px 20px 10px 72px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px',
                        }}
                      >
                        {prod.variants.length > 15 && (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '4px' }}>
                            <input
                              type="text"
                              placeholder={`Filtrar cor (ex: 221 de ${prod.variants.length} cores)...`}
                              value={variantFilterByProduct[prod.id] || ''}
                              onChange={(e) =>
                                setVariantFilterByProduct((prev) => ({ ...prev, [prod.id]: e.target.value }))
                              }
                              style={{
                                width: '280px',
                                height: '32px',
                                padding: '0 10px',
                                borderRadius: '8px',
                                border: '1px solid var(--border-light)',
                                background: 'var(--bg-card)',
                                color: 'var(--text-primary)',
                                fontSize: '12.5px',
                                outline: 'none',
                              }}
                            />
                            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                              {filteredVars.length} cores
                            </span>
                          </div>
                        )}
                        {visibleVars.map((v) => {
                          const varStock = v.stock_units || 0;
                          return (
                            <div
                              key={v.id}
                              onClick={() => setSelectedVariantModal({ product: prod, variant: v })}
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'minmax(200px, 2fr) minmax(140px, 1fr) minmax(90px, 0.7fr) 44px',
                                alignItems: 'center',
                                gap: '12px',
                                padding: '8px 12px',
                                borderRadius: '10px',
                                background: 'var(--bg-card)',
                                border: '1px solid var(--border-light)',
                                cursor: 'pointer',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                <span
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '11.5px',
                                    fontWeight: 600,
                                    color: 'var(--text-primary)',
                                    flexShrink: 0,
                                  }}
                                >
                                  {v.variant_sku}
                                </span>
                                {(v.aroma_flavor || v.color_tone) && (
                                  <span
                                    style={{
                                      fontSize: '12px',
                                      color: 'var(--text-secondary)',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {v.aroma_flavor || v.color_tone}
                                  </span>
                                )}
                              </div>

                              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                {formatUnifiedAddress(v)}
                              </span>

                              <span
                                style={{
                                  textAlign: 'right',
                                  fontSize: '12.5px',
                                  fontWeight: 700,
                                  color: 'var(--text-primary)',
                                  fontVariantNumeric: 'tabular-nums',
                                }}
                              >
                                {varStock === 0 ? 'Esgotado' : `${varStock.toLocaleString('pt-BR')} pç`}
                              </span>

                              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                {renderActionMenu(`sub-${v.id}`, prod, v)}
                              </div>
                            </div>
                          );
                        })}
                        {!showAll && filteredVars.length > 24 && (
                          <button
                            type="button"
                            onClick={() =>
                              setShowAllVariantsByProduct((prev) => ({ ...prev, [prod.id]: true }))
                            }
                            style={{
                              alignSelf: 'flex-start',
                              marginTop: '4px',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              background: 'var(--bg-card)',
                              color: 'var(--text-primary)',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Mostrar todas as {filteredVars.length} cores
                          </button>
                        )}
                      </div>
                      );
                    })()}
                  </React.Fragment>
                );
              })}

          {/* Standard 10-per-page Pagination Footer */}
          <PaginationBar
            currentPage={safePage}
            totalItems={totalListCount}
            itemsPerPage={PAGE_SIZE}
            itemLabel={isSearching ? 'variações' : 'produtos'}
            onPageChange={(page) => {
              setCurrentPage(page);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </div>
      )}

      {/* Modal de Detalhes de UM Produto / SKU Individual */}
      <ProductDetailModal
        isOpen={Boolean(selectedVariantModal)}
        onClose={() => setSelectedVariantModal(null)}
        product={selectedVariantModal?.product || null}
        variant={selectedVariantModal?.variant || null}
        onOpenLabelModal={onOpenLabelModal}
        onOpenRelocateModal={onOpenRelocateModal}
        onEditProduct={(p, v) => openEditProductModal(p as any, v)}
        onDeleteProduct={(p, v) => setDeletingProductTarget({ product: p as any, variant: v })}
      />

      {/* Modal de Imagem Expandida (Zoom do Produto) */}
      {previewImage && (
        <div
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
              maxWidth: '620px',
              width: '100%',
              padding: '20px',
              borderRadius: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      color: '#FFFFFF',
                      background: 'var(--helen-black)',
                      padding: '3px 9px',
                      borderRadius: '6px',
                    }}
                  >
                    {previewImage.code}
                  </span>
                  <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {previewImage.name}
                  </span>
                </div>
                {previewImage.subtitle && (
                  <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    {previewImage.subtitle}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPreviewImage(null)}
                style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0, flexShrink: 0 }}
              >
                <X size={18} />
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
                alt={previewImage.code}
                style={{
                  width: '100%',
                  maxHeight: '520px',
                  objectFit: 'contain',
                  borderRadius: '8px',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar Produto / Variação (portaled acima da barra inferior mobile) */}
      {editingProductForm &&
        createPortal(
        <div
          onClick={() => setEditingProductForm(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2350,
            padding: isMobile ? '0' : '16px',
          }}
        >
          <form
            className={isMobile ? 'hb-mobile-fullscreen' : 'card'}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEditedProduct}
            style={{
              width: '100%',
              maxWidth: isMobile ? '100%' : '600px',
              maxHeight: isMobile ? '100dvh' : '90vh',
              height: isMobile ? '100dvh' : 'auto',
              overflowY: 'auto',
              padding: isMobile ? '16px 14px calc(24px + env(safe-area-inset-bottom, 0px))' : '24px',
              borderRadius: isMobile ? '0' : '18px',
              background: 'var(--bg-card)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                {isMobile && (
                  <BackButton
                    variant="icon"
                    onClick={() => setEditingProductForm(null)}
                    ariaLabel="Voltar"
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--helen-red)', textTransform: 'uppercase' }}>
                    EDITAR PRODUTO CADASTRADO
                  </div>
                  <h3 style={{ fontSize: '16px', fontWeight: 800, margin: '2px 0 0', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {editingProductForm.name_pt} ({editingProductForm.variant_sku})
                  </h3>
                </div>
              </div>
              {!isMobile && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditingProductForm(null)}
                  style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0, flexShrink: 0 }}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {editingProductForm.product.variants.length > 1 && (
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Selecionar Variação (SKU) para Editar
                </label>
                <select
                  className="input"
                  value={editingProductForm.variant_id}
                  onChange={(e) => {
                    const targetVar = editingProductForm.product.variants.find((x) => x.id === e.target.value);
                    if (targetVar) {
                      openEditProductModal(editingProductForm.product, targetVar);
                    }
                  }}
                  style={{ width: '100%', fontWeight: 700 }}
                >
                  {editingProductForm.product.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.variant_sku} — {v.aroma_flavor || editingProductForm.product.name_pt}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Nome do Produto *
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingProductForm.name_pt}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, name_pt: e.target.value })}
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Categoria *
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingProductForm.category}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, category: e.target.value })}
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Descrição / Especificação
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingProductForm.aroma_flavor}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, aroma_flavor: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Código SKU *
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingProductForm.variant_sku}
                  onChange={(e) =>
                    setEditingProductForm({
                      ...editingProductForm,
                      variant_sku: e.target.value,
                      supplier_code:
                        editingProductForm.product.variants.length <= 1
                          ? e.target.value
                          : editingProductForm.supplier_code,
                    })
                  }
                  required
                  style={{ width: '100%', fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    EAN Unidade / Frasco (1 un)
                  </label>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="input"
                      placeholder="Ex: 6972760070118"
                      value={editingProductForm.factory_barcode}
                      onChange={(e) =>
                        setEditingProductForm({ ...editingProductForm, factory_barcode: e.target.value })
                      }
                      style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)' }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        audioFeedback.unlock();
                        setEditBarcodeCameraTarget('UNIT');
                      }}
                      title="Ler código do frasco com a câmera"
                      style={{
                        height: '38px',
                        padding: '0 12px',
                        borderRadius: '10px',
                        fontSize: '12px',
                        flexShrink: 0,
                      }}
                    >
                      <Camera size={14} />
                      <span>Ler</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    EAN Caixinha ({editingProductForm.units_per_box || '12'} un)
                  </label>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="input"
                      placeholder="Ex: 6972760070224"
                      value={editingProductForm.box_barcode}
                      onChange={(e) =>
                        setEditingProductForm({ ...editingProductForm, box_barcode: e.target.value })
                      }
                      style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)' }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        audioFeedback.unlock();
                        setEditBarcodeCameraTarget('BOX');
                      }}
                      title="Ler código da caixinha com a câmera"
                      style={{
                        height: '38px',
                        padding: '0 12px',
                        borderRadius: '10px',
                        fontSize: '12px',
                        flexShrink: 0,
                      }}
                    >
                      <Camera size={14} />
                      <span>Ler</span>
                    </button>
                  </div>
                </div>

                {editingProductForm.product.variants.length > 1 && (
                  <label
                    style={{
                      gridColumn: '1 / -1',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      fontSize: '12px',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={editingProductForm.apply_barcode_to_all}
                      onChange={(e) =>
                        setEditingProductForm({
                          ...editingProductForm,
                          apply_barcode_to_all: e.target.checked,
                        })
                      }
                    />
                    <span>Aplicar estes códigos de barras em todas as {editingProductForm.product.variants.length} variações deste produto</span>
                  </label>
                )}
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Embalagem
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingProductForm.packaging_info}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, packaging_info: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Estoque (Peças)
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingProductForm.stock_units}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, stock_units: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Caixas
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingProductForm.boxes_count}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, boxes_count: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Unid. / Caixa
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingProductForm.units_per_box}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, units_per_box: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Nº das Caixas
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingProductForm.box_numbers}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, box_numbers: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Galpão
                </label>
                <select
                  className="input"
                  value={editingProductForm.warehouse_code}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, warehouse_code: e.target.value })}
                  style={{ width: '100%' }}
                >
                  {appContext.warehouses.map((wh) => (
                    <option key={wh.id} value={wh.code}>
                      {wh.name} ({wh.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Piso / Andar
                </label>
                <select
                  className="input"
                  value={editingProductForm.floor}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, floor: e.target.value })}
                  style={{ width: '100%' }}
                >
                  {(appContext.storageFloors.filter((f) => f.warehouse_code === editingProductForm.warehouse_code).length > 0
                    ? appContext.storageFloors.filter((f) => f.warehouse_code === editingProductForm.warehouse_code)
                    : [{ id: 'p1', code: 'P1', name: 'Piso 1' }]
                  ).map((fl) => (
                    <option key={fl.id} value={fl.code}>
                      {fl.name} ({fl.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Rua
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder="Ex: A, B, C..."
                  value={editingProductForm.aisle}
                  onChange={(e) => setEditingProductForm({ ...editingProductForm, aisle: e.target.value.toUpperCase() })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12.5px',
                fontWeight: 600,
                color: 'var(--text-primary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={editingProductForm.is_mixed_box}
                onChange={(e) => setEditingProductForm({ ...editingProductForm, is_mixed_box: e.target.checked })}
              />
              <span>Possui caixa mista compartilhada (+1 mista)</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingProductForm(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Check size={15} />
                <span>Salvar Alterações</span>
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Modal: Confirmar Exclusão de Produto / Variação */}
      {deletingProductTarget && (
        <div
          onClick={() => setDeletingProductTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 115,
            padding: '16px',
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '430px',
              padding: '24px',
              borderRadius: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              textAlign: 'left',
            }}
          >
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
              {deletingProductTarget.variant && deletingProductTarget.product.variants.length > 1
                ? 'Excluir Variação / SKU?'
                : 'Excluir Produto?'}
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {deletingProductTarget.variant && deletingProductTarget.product.variants.length > 1 ? (
                <>
                  Deseja remover o SKU <strong>{deletingProductTarget.variant.variant_sku}</strong> do produto{' '}
                  <strong>{deletingProductTarget.product.name_pt}</strong>?
                </>
              ) : (
                <>
                  Tem certeza que deseja excluir o produto <strong>{deletingProductTarget.product.name_pt}</strong> (
                  {deletingProductTarget.product.supplier_code}) do sistema?
                </>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDeletingProductTarget(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmDeleteProduct}
                style={{ background: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Câmera Rápida de Consulta no Catálogo */}
      <CameraBarcodeScannerModal
        isOpen={isScanCameraOpen}
        onClose={() => setIsScanCameraOpen(false)}
        onDetected={(code, capture) => handleCatalogBarcodeDetected(code, capture)}
        mode="lookup"
        subtitle="Buscar Produto pela Câmera"
        feedback={scanCameraFeedback}
        paused={Boolean(catalogResolver)}
      />

      {/* Seletor Inteligente de EAN Compartilhado / Cores no Catálogo */}
      <SharedBarcodeResolverModal
        isOpen={Boolean(catalogResolver)}
        scannedCode={catalogResolver?.scannedCode || ''}
        matches={catalogResolver?.matches || []}
        capture={catalogResolver?.capture}
        mode="lookup"
        initialLinkMode={Boolean(catalogResolver?.initialLinkMode)}
        allProducts={products}
        onLinkAnotherProduct={(prodId, bc, targetType, boxQty) =>
          appContext.linkBarcodeToProduct(prodId, bc, {
            applyToAllVariants: true,
            targetType,
            boxMultiplier: boxQty,
          })
        }
        onEditProduct={(prod, variant) => {
          setCatalogResolver(null);
          openEditProductModal(prod, variant);
        }}
        onCreateNewWithBarcode={() => {
          setCatalogResolver(null);
          onAddNewProduct();
        }}
        onResolve={(sel) => {
          setCatalogResolver(null);
          setSelectedVariantModal({ product: sel.product, variant: sel.variant });
        }}
        onClose={() => setCatalogResolver(null)}
      />

      {/* Câmera para Vincular Código de Barras (Frasco ou Caixinha) ao Editar Produto */}
      <CameraBarcodeScannerModal
        isOpen={Boolean(editBarcodeCameraTarget)}
        onClose={() => setEditBarcodeCameraTarget(null)}
        onDetected={(code) => {
          audioFeedback.playScanSuccess();
          const clean = code.trim();
          const appendUnique = (current: string, nextCode: string) => {
            const parts = current
              .split(/[,;\n]+/)
              .map((s) => s.trim())
              .filter(Boolean);
            if (!parts.some((p) => p.toLowerCase() === nextCode.toLowerCase())) {
              parts.push(nextCode);
            }
            return parts.join(', ');
          };
          setEditingProductForm((prev) => {
            if (!prev) return prev;
            return editBarcodeCameraTarget === 'BOX'
              ? { ...prev, box_barcode: appendUnique(prev.box_barcode, clean) }
              : { ...prev, factory_barcode: appendUnique(prev.factory_barcode, clean) };
          });
          setEditBarcodeCameraTarget(null);
        }}
        mode="lookup"
        subtitle={
          editBarcodeCameraTarget === 'BOX'
            ? 'Ler Código da Caixinha'
            : 'Ler Código do Frasco (Unidade)'
        }
      />
    </div>
  );
};
