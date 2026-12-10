import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Barcode,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Lock,
  ShieldAlert,
  MapPin,
  Eye,
  X,
  Search,
  Layers,
  Camera,
  Minus,
  Trash2,
  Link2,
} from 'lucide-react';
import type { Order, OrderDivergence, OrderItem, Product, ProductVariant } from '../shared/types';
import { HashtagSwatch } from '../shared/ui/HashtagSwatch';
import { UomBadge } from '../shared/ui/Badge';
import { audioFeedback } from '../shared/lib/audioFeedback';
import { BackButton } from '../shared/ui/BackButton';
import { CameraBarcodeScannerModal } from '../shared/ui/CameraBarcodeScannerModal';
import {
  SharedBarcodeResolverModal,
  type ResolvedBarcodeSelection,
} from '../shared/ui/SharedBarcodeResolverModal';
import {
  findAllCatalogMatchesByBarcode,
  getVariantBoxBarcodes,
  getVariantUnitBarcodes,
  type ProductBarcodeMatch,
} from '../shared/lib/barcodeLookup';
import type { BarcodeScanCapture } from '../shared/lib/labelOcr';
import { useViewport } from '../shared/hooks/useViewport';

import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../app/context/AppContext';
import { useAuth } from '../features/auth';
import { helenboxApi, isBackendApiEnabled } from '../shared/api/helenboxApi';

const isUuidLike = (val?: string | null) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

interface PickingTerminalPageProps {
  orders?: Order[];
  onOrderCompleted?: (orderId: string) => void;
  onGoBack?: () => void;
}

interface ActiveDivergenceAlert {
  divergenceType: 'NOT_IN_ORDER' | 'QUANTITY_EXCEEDED';
  scannedCode: string;
  productName: string;
  productDescription?: string;
  productImage?: string;
  isCatalogMatch: boolean;
  scannedUnitKind?: 'UNIT' | 'BOX';
  scannedMultiplier?: number;
  customWarning?: string;
  matchingItem: OrderItem | null;
}

interface SharedBarcodeOption {
  product: Product & { variants: ProductVariant[] };
  variant: ProductVariant;
  orderItemIndex: number;
  orderItem: OrderItem | null;
}

interface SharedBarcodePrompt {
  scannedCode: string;
  familyTitle: string;
  unitKind: 'UNIT' | 'BOX';
  multiplier: number;
  options: SharedBarcodeOption[];
}

const PRESET_JUSTIFICATIONS = [
  'Item adicional autorizado pelo cliente',
  'Brinde / Amostra autorizada Helen Color',
  'Troca de variação combinada com suporte',
  'Divergência mantida por decisão operacional',
];

export const PickingTerminalPage: React.FC<PickingTerminalPageProps> = ({
  orders: propOrders,
  onOrderCompleted,
  onGoBack,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const appContext = useApp();
  const { user: currentUser } = useAuth();
  const { isMobile, isCompact } = useViewport();
  const orders = propOrders || appContext.orders;
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const isAdmin = currentUser?.role === 'ADMIN';
  const queryOrderId = searchParams.get('orderId');

  // Helper to determine the best initial active order (only if already in PICKING and assigned to current user/admin)
  const getInitialOrderId = () => {
    if (queryOrderId) {
      const match = orders.find((o) => o.id === queryOrderId);
      if (match && match.status === 'PICKING' && (match.assigned_to_id === currentUser?.id || isAdmin)) {
        return match.id;
      }
    }
    if (appContext.activePickingOrderId) {
      const match = orders.find((o) => o.id === appContext.activePickingOrderId);
      if (match && match.status === 'PICKING' && (match.assigned_to_id === currentUser?.id || isAdmin)) {
        return match.id;
      }
    }
    const pickingOrder = orders.find(
      (o) => o.status === 'PICKING' && (o.assigned_to_id === currentUser?.id || isAdmin)
    );
    if (pickingOrder) return pickingOrder.id;

    return '';
  };

  const [selectedOrderId, setSelectedOrderId] = useState<string>(getInitialOrderId);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [isBarcodeInputFocused, setIsBarcodeInputFocused] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // Divergence Security Modal state
  const [divergenceAlert, setDivergenceAlert] = useState<ActiveDivergenceAlert | null>(null);
  const [showJustificationForm, setShowJustificationForm] = useState(false);
  const [showLinkProductForm, setShowLinkProductForm] = useState(false);
  const [linkProductSearch, setLinkProductSearch] = useState('');
  const [linkBarcodeType, setLinkBarcodeType] = useState<'UNIT' | 'BOX'>('UNIT');
  const [linkBoxQty, setLinkBoxQty] = useState('12');
  const [justificationReason, setJustificationReason] = useState(PRESET_JUSTIFICATIONS[0]);
  const [customJustificationText, setCustomJustificationText] = useState('');
  const [showDivergenceDrawer, setShowDivergenceDrawer] = useState(false);

  // Shared Chinese EAN Color/Variant Quick-Selector Modal state
  const [sharedBarcodePrompt, setSharedBarcodePrompt] = useState<SharedBarcodePrompt | null>(null);
  const [sharedColorSearch, setSharedColorSearch] = useState('');

  // High-Speed Camera Barcode Scanner Modal state
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isLookupCameraOpen, setIsLookupCameraOpen] = useState(false);
  const [lookupFeedback, setLookupFeedback] = useState<{ text: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [resolverPrompt, setResolverPrompt] = useState<{
    mode: 'picking' | 'lookup';
    scannedCode: string;
    matches: ProductBarcodeMatch[];
    capture?: BarcodeScanCapture | null;
  } | null>(null);

  const handleOpenPickingCamera = () => {
    audioFeedback.unlock();
    setIsCameraOpen(true);
  };

  const handleOpenLookupCamera = () => {
    audioFeedback.unlock();
    setLookupFeedback(null);
    setIsLookupCameraOpen(true);
  };

  // Instant product lookup (with shared EAN + OCR + 2-step model/color support)
  const handleLookupCameraDetected = (rawCode: string, capture?: BarcodeScanCapture | null) => {
    const clean = rawCode.trim();
    if (!clean) return;

    const matches = findAllCatalogMatchesByBarcode(appContext.products, clean);
    if (matches.length === 0) {
      audioFeedback.playScanError();
      setLookupFeedback({
        text: `Código "${clean}" não encontrado no catálogo HelenBox.`,
        type: 'error',
      });
      setTimeout(() => setLookupFeedback(null), 3200);
      return;
    }

    audioFeedback.playScanSuccess();
    setIsLookupCameraOpen(false);
    setLookupFeedback(null);

    if (matches.length === 1 && (matches[0].isExactVariantMatch || matches[0].matchedVariants.length === 1)) {
      appContext.openDetailModal(matches[0].product, matches[0].matchedVariants[0]);
      return;
    }

    // Shared EAN (2+ products like CGJ-3644/CGJ-4002PK or HTJM-1001/1002/1003) OR multi-color polish (RZJY-17 261 cores)
    setResolverPrompt({
      mode: 'lookup',
      scannedCode: clean,
      matches,
      capture: capture ?? null,
    });
  };

  useEffect(() => {
    const currentUserId = currentUser?.id || 'user-admin';
    // Enforce strict "1 pedido por vez": if current user already has an active order locked in PICKING, always keep them on it
    const ownLockedOrder =
      (appContext.activePickingOrderId
        ? orders.find(
            (o) =>
              o.id === appContext.activePickingOrderId &&
              o.status === 'PICKING' &&
              (!o.assigned_to_id || o.assigned_to_id === currentUserId)
          )
        : null) ||
      orders.find((o) => o.status === 'PICKING' && o.assigned_to_id === currentUserId) ||
      null;

    if (ownLockedOrder) {
      setSelectedOrderId(ownLockedOrder.id);
      if (appContext.setActivePickingOrderId && appContext.activePickingOrderId !== ownLockedOrder.id) {
        appContext.setActivePickingOrderId(ownLockedOrder.id);
      }
      return;
    }

    if (queryOrderId) {
      const match = orders.find((o) => o.id === queryOrderId);
      if (match && match.status === 'PICKING' && (match.assigned_to_id === currentUserId || isAdmin)) {
        setSelectedOrderId(match.id);
        if (appContext.setActivePickingOrderId) {
          appContext.setActivePickingOrderId(match.id);
        }
      } else if (match && !isAdmin && match.assigned_to_id && match.assigned_to_id !== currentUserId) {
        setSelectedOrderId(match.id);
      } else {
        setSelectedOrderId('');
      }
    } else if (appContext.activePickingOrderId) {
      const match = orders.find((o) => o.id === appContext.activePickingOrderId);
      if (match && match.status === 'PICKING' && (match.assigned_to_id === currentUserId || isAdmin)) {
        setSelectedOrderId(match.id);
      } else {
        if (appContext.setActivePickingOrderId) {
          appContext.setActivePickingOrderId(null);
        }
        setSelectedOrderId('');
      }
    } else {
      const pickingOrder = orders.find(
        (o) => o.status === 'PICKING' && (o.assigned_to_id === currentUserId || isAdmin)
      );
      setSelectedOrderId(pickingOrder?.id || '');
    }
  }, [queryOrderId, appContext.activePickingOrderId, orders, currentUser?.id, isAdmin]);

  const currentOrder = orders.find((o) => o.id === selectedOrderId) || null;
  const isOrderAlreadyCompleted = Boolean(
    currentOrder && (currentOrder.status === 'CHECKED' || currentOrder.status === 'DISPATCHED')
  );

  // Operator is associated with conveyor order ONLY if:
  // 1. Order status is 'PICKING' (never CHECKED or DISPATCHED)
  // 2. It is assigned to the current user (or user is ADMIN)
  const isAssociatedWithOrder = Boolean(
    currentOrder &&
      currentOrder.status === 'PICKING' &&
      (currentOrder.assigned_to_id === currentUser?.id || isAdmin)
  );

  // Order is locked for current user if claimed by someone else
  const isClaimedByOtherUser = Boolean(
    currentOrder &&
      !isAdmin &&
      currentOrder.assigned_to_id &&
      currentOrder.assigned_to_id !== currentUser?.id
  );

  const totalOrderedUnits = currentOrder
    ? currentOrder.items.reduce((acc, it) => acc + it.quantity_ordered, 0)
    : 0;
  const totalScannedUnits = currentOrder
    ? currentOrder.items.reduce((acc, it) => acc + it.quantity_scanned, 0)
    : 0;
  const allItemsChecked = currentOrder
    ? currentOrder.items.length > 0 &&
      currentOrder.items.every((it) => it.status === 'CHECKED' || it.quantity_scanned >= it.quantity_ordered)
    : false;

  // Auto-focus input on desktop when association becomes true and no modal is open
  useEffect(() => {
    if (!isMobile && isAssociatedWithOrder && !divergenceAlert && !sharedBarcodePrompt) {
      barcodeInputRef.current?.focus();
    }
  }, [isMobile, isAssociatedWithOrder, divergenceAlert, sharedBarcodePrompt]);

  // Close shared-color selector on Escape
  useEffect(() => {
    if (!sharedBarcodePrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSharedBarcodePrompt(null);
        setSharedColorSearch('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sharedBarcodePrompt]);

  const updateOrderInStore = (updatedOrder: Order) => {
    if (appContext.setOrders) {
      appContext.setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    }
  };

  // Build concise 1-line description + thumbnail for any catalog product/variant
  const buildProductPreview = (
    product?: (Product & { variants: ProductVariant[] }) | null,
    variant?: ProductVariant | null
  ): { name: string; description?: string; image?: string } => {
    if (!product) return { name: '' };
    const variantLabel = variant?.aroma_flavor || variant?.color_name || variant?.color_code || '';
    const descParts: string[] = [];
    if (product.category) descParts.push(product.category);
    if (variantLabel && !product.name_pt.toLowerCase().includes(variantLabel.toLowerCase())) {
      descParts.push(variantLabel);
    }
    if (variant?.volume && variant.volume !== 'Peça' && !product.name_pt.toLowerCase().includes(variant.volume.toLowerCase())) {
      descParts.push(variant.volume);
    }
    return {
      name: product.name_pt,
      description: descParts.length > 0 ? descParts.join(' · ') : undefined,
      image: variant?.image_url || product.image_url,
    };
  };

  // Core confirmation for a matched item (supports +1 unit bottle scans AND +N closed box scans)
  const commitScannedOrderItem = (
    matchingItemIndex: number,
    cleanCode: string,
    customLabel?: string,
    incrementBy: number = 1
  ) => {
    if (!currentOrder) return;
    const targetItem = currentOrder.items[matchingItemIndex];
    const remaining = Math.max(0, targetItem.quantity_ordered - targetItem.quantity_scanned);

    // DIVERGÊNCIA REGRA 2: PRODUTO A MAIS (ou caixinha fechada excedendo o restante do pedido)
    if (targetItem.quantity_scanned >= targetItem.quantity_ordered || targetItem.quantity_scanned + incrementBy > targetItem.quantity_ordered) {
      audioFeedback.playScanError();

      const matchedProd = appContext.products.find((p) =>
        p.variants?.some(
          (v) => v.id === targetItem.variant_id || v.variant_sku.toLowerCase() === targetItem.variant_sku.toLowerCase()
        )
      );
      const matchedVar = matchedProd?.variants?.find(
        (v) => v.id === targetItem.variant_id || v.variant_sku.toLowerCase() === targetItem.variant_sku.toLowerCase()
      );
      const preview = buildProductPreview(matchedProd, matchedVar);
      const fallbackDescParts = [
        targetItem.collection_code && targetItem.color_code
          ? `${targetItem.collection_code} ${targetItem.color_code}`
          : targetItem.color_code || '',
        targetItem.uom_type || '',
      ].filter(Boolean);

      const boxOverflowWarning =
        incrementBy > 1 && remaining > 0
          ? `Caixinha (${incrementBy} un) excede o restante do pedido (${remaining} un). Abra a caixa e bipe os frascos avulsos.`
          : undefined;

      setDivergenceAlert({
        divergenceType: 'QUANTITY_EXCEEDED',
        scannedCode: cleanCode,
        productName: customLabel || preview.name || targetItem.product_name,
        productDescription: preview.description || (fallbackDescParts.length > 0 ? fallbackDescParts.join(' · ') : undefined),
        productImage: preview.image,
        isCatalogMatch: true,
        scannedUnitKind: incrementBy > 1 ? 'BOX' : 'UNIT',
        scannedMultiplier: incrementBy,
        customWarning: boxOverflowWarning,
        matchingItem: targetItem,
      });
      setShowJustificationForm(false);
      setShowLinkProductForm(false);
      setCustomJustificationText('');
      setBarcodeInput('');
      return;
    }

    // BIPAGEM NORMAL VÁLIDA (+1 frasco ou +N caixinha)
    audioFeedback.playScanSuccess();
    const updatedItems = currentOrder.items.map((it, idx) => {
      if (idx !== matchingItemIndex) return it;
      const nextQty = it.quantity_scanned + incrementBy;
      return {
        ...it,
        quantity_scanned: nextQty,
        status: nextQty >= it.quantity_ordered ? ('CHECKED' as const) : ('PENDING' as const),
      };
    });

    const target = updatedItems[matchingItemIndex];
    const totalScanned = updatedItems.reduce((acc, it) => acc + it.quantity_scanned, 0);

    const updatedOrder: Order = {
      ...currentOrder,
      scanned_items: totalScanned,
      items: updatedItems,
    };

    updateOrderInStore(updatedOrder);
    if (
      isBackendApiEnabled() &&
      appContext.backendStatus === 'CONNECTED' &&
      isUuidLike(currentOrder.id) &&
      isUuidLike(targetItem.id)
    ) {
      helenboxApi
        .scanOrderItem(currentOrder.id, {
          itemId: targetItem.id,
          incrementBy,
          scannedCode: cleanCode,
        })
        .catch(() => {});
    }
    setFeedbackMessage({
      text:
        incrementBy > 1
          ? `✓ Caixinha (+${incrementBy} un): ${customLabel || target.product_name} (${target.quantity_scanned}/${target.quantity_ordered})`
          : `✓ Bipado: ${customLabel || target.product_name} (${target.quantity_scanned}/${target.quantity_ordered})`,
      type: 'success',
    });

    setBarcodeInput('');
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  const findOrderItemIndexForVariant = (
    order: Order,
    variant: ProductVariant
  ): number => {
    const vSku = variant.variant_sku.toLowerCase();
    return order.items.findIndex((it) => {
      if (it.variant_id === variant.id) return true;
      if (it.variant_sku.toLowerCase() === vSku) return true;
      if (
        variant.collection_code &&
        variant.color_code &&
        it.collection_code?.toLowerCase() === variant.collection_code.toLowerCase() &&
        it.color_code?.toLowerCase() === variant.color_code.toLowerCase()
      ) {
        return true;
      }
      return false;
    });
  };

  const handleSelectSharedVariant = (opt: SharedBarcodeOption) => {
    if (!sharedBarcodePrompt) return;
    const scannedCode = sharedBarcodePrompt.scannedCode;
    const scannedUnitKind = sharedBarcodePrompt.unitKind;
    const scannedMultiplier = sharedBarcodePrompt.multiplier;
    const variantLabel = opt.variant.aroma_flavor || opt.variant.color_name || opt.variant.color_code || opt.variant.variant_sku;
    const displayName = `${opt.product.name_pt} — ${variantLabel}`;

    setSharedBarcodePrompt(null);
    setSharedColorSearch('');

    if (opt.orderItemIndex === -1) {
      // Operadora clicou numa cor da mesma família que NÃO está neste pedido -> alerta de divergência!
      audioFeedback.playScanError();
      const preview = buildProductPreview(opt.product, opt.variant);
      setDivergenceAlert({
        divergenceType: 'NOT_IN_ORDER',
        scannedCode,
        productName: preview.name || displayName,
        productDescription: preview.description || variantLabel,
        productImage: preview.image,
        isCatalogMatch: true,
        scannedUnitKind,
        scannedMultiplier,
        matchingItem: null,
      });
      setShowJustificationForm(false);
      setShowLinkProductForm(false);
      setCustomJustificationText('');
      setBarcodeInput('');
      return;
    }

    commitScannedOrderItem(opt.orderItemIndex, scannedCode, displayName, scannedMultiplier);
  };

  // Handle resolved product/color coming back from SharedBarcodeResolverModal (via OCR or manual 2-step tap)
  const handleResolverSelection = (sel: ResolvedBarcodeSelection) => {
    const prompt = resolverPrompt;
    setResolverPrompt(null);
    if (!prompt) return;

    if (prompt.mode === 'lookup') {
      appContext.openDetailModal(sel.product, sel.variant);
      return;
    }

    if (!currentOrder) return;
    const colorSuffix = sel.variant.color_code
      ? ` ${sel.variant.color_code}`
      : sel.variant.aroma_flavor
      ? ` (${sel.variant.aroma_flavor})`
      : '';
    const displayName = `${sel.product.name_pt}${colorSuffix}`;
    const orderIdx = findOrderItemIndexForVariant(currentOrder, sel.variant);

    if (orderIdx === -1) {
      audioFeedback.playScanError();
      const preview = buildProductPreview(sel.product, sel.variant);
      setDivergenceAlert({
        divergenceType: 'NOT_IN_ORDER',
        scannedCode: prompt.scannedCode,
        productName: displayName,
        productDescription: preview.description,
        productImage: preview.image,
        isCatalogMatch: true,
        scannedUnitKind: sel.unitKind,
        scannedMultiplier: sel.multiplier,
        matchingItem: null,
      });
      setShowJustificationForm(false);
      setShowLinkProductForm(false);
      setCustomJustificationText('');
      setBarcodeInput('');
      return;
    }

    commitScannedOrderItem(orderIdx, prompt.scannedCode, displayName, sel.multiplier);
  };

  // Barcode Scanning with Hybrid EAN + Label OCR, 2-Step Model/Color Resolver & Divergence Validation
  const handleScan = (codeToScan: string, capture?: BarcodeScanCapture | null) => {
    if (!currentOrder || !isAssociatedWithOrder || isClaimedByOtherUser) return;
    const cleanCode = codeToScan.trim();
    if (!cleanCode) return;
    const lowerCode = cleanCode.toLowerCase();

    // 1. Check ALL catalog matches (supports shared EAN across different SKUs AND multi-color nail polish collections)
    const catalogMatches = findAllCatalogMatchesByBarcode(appContext.products, cleanCode);
    const needsDisambiguation =
      catalogMatches.length >= 2 ||
      (catalogMatches.length === 1 &&
        !catalogMatches[0].isExactVariantMatch &&
        catalogMatches[0].matchedVariants.length >= 2);

    if (needsDisambiguation) {
      setResolverPrompt({
        mode: 'picking',
        scannedCode: cleanCode,
        matches: catalogMatches,
        capture: capture ?? null,
      });
      setBarcodeInput('');
      return;
    }

    // 2. Direct unique scan (unique unit EAN, box EAN, SKU, or HelenBox UN-/DZ-/CX- label)
    let resolvedMultiplier = 1;
    const matchingItemIndex = currentOrder.items.findIndex((it) => {
      const vSku = it.variant_sku.toLowerCase();
      if (vSku === lowerCode || lowerCode.includes(vSku) || cleanCode === it.id) {
        resolvedMultiplier = 1;
        return true;
      }
      const prod = appContext.products.find((p) =>
        p.variants?.some((v) => v.id === it.variant_id || v.variant_sku.toLowerCase() === vSku)
      );
      if (prod) {
        const variant = prod.variants?.find((v) => v.id === it.variant_id || v.variant_sku.toLowerCase() === vSku);
        if (getVariantUnitBarcodes(variant).some((c) => c.toLowerCase() === lowerCode)) {
          resolvedMultiplier = 1;
          return true;
        }
        if (getVariantBoxBarcodes(variant).some((c) => c.toLowerCase() === lowerCode)) {
          resolvedMultiplier = Math.max(2, variant?.units_per_box || 12);
          return true;
        }
        const matchedUom = variant?.uoms?.find((u) => u.barcode.toLowerCase() === lowerCode);
        if (matchedUom) {
          resolvedMultiplier = Math.max(1, matchedUom.multiplier || 1);
          return true;
        }
      }
      return false;
    });

    // DIVERGÊNCIA REGRA 1: PRODUTO NÃO RELACIONADO AO PEDIDO
    if (matchingItemIndex === -1) {
      audioFeedback.playScanError();

      // Find real product (name, 1-line description & thumbnail) in catalog if registered
      let foundProduct: (Product & { variants: ProductVariant[] }) | null = null;
      let foundVariant: ProductVariant | null = null;
      let detectedUnitKind: 'UNIT' | 'BOX' = 'UNIT';
      let detectedMultiplier = 1;

      for (const p of appContext.products) {
        for (const v of p.variants || []) {
          if (getVariantUnitBarcodes(v).some((c) => c.toLowerCase() === lowerCode)) {
            foundProduct = p;
            foundVariant = v;
            detectedUnitKind = 'UNIT';
            detectedMultiplier = 1;
            break;
          }
          if (getVariantBoxBarcodes(v).some((c) => c.toLowerCase() === lowerCode)) {
            foundProduct = p;
            foundVariant = v;
            detectedUnitKind = 'BOX';
            detectedMultiplier = Math.max(2, v.units_per_box || 12);
            break;
          }
          const uomHit = v.uoms?.find((u) => u.barcode.toLowerCase() === lowerCode);
          if (uomHit || (v.variant_sku && v.variant_sku.toLowerCase() === lowerCode)) {
            foundProduct = p;
            foundVariant = v;
            detectedUnitKind = uomHit && uomHit.multiplier > 1 ? 'BOX' : 'UNIT';
            detectedMultiplier = uomHit ? Math.max(1, uomHit.multiplier) : 1;
            break;
          }
        }
        if (foundProduct) break;
      }

      if (!foundProduct) {
        for (const p of appContext.products) {
          if (
            (p.sku_helenbox && (p.sku_helenbox.toLowerCase() === lowerCode || lowerCode.includes(p.sku_helenbox.toLowerCase()))) ||
            (p.supplier_code && p.supplier_code.toLowerCase() === lowerCode)
          ) {
            foundProduct = p;
            foundVariant = p.variants?.[0] || null;
            break;
          }
          for (const v of p.variants || []) {
            if (v.variant_sku && lowerCode.includes(v.variant_sku.toLowerCase())) {
              foundProduct = p;
              foundVariant = v;
              break;
            }
          }
          if (foundProduct) break;
        }
      }

      const preview = buildProductPreview(foundProduct, foundVariant);
      const isCatalogMatch = Boolean(foundProduct);

      setDivergenceAlert({
        divergenceType: 'NOT_IN_ORDER',
        scannedCode: cleanCode,
        productName: isCatalogMatch ? preview.name : 'Código não cadastrado no catálogo',
        productDescription: isCatalogMatch ? preview.description : undefined,
        productImage: isCatalogMatch ? preview.image : undefined,
        isCatalogMatch,
        scannedUnitKind: isCatalogMatch ? detectedUnitKind : undefined,
        scannedMultiplier: isCatalogMatch ? detectedMultiplier : undefined,
        matchingItem: null,
      });
      setShowJustificationForm(false);
      setShowLinkProductForm(false);
      setCustomJustificationText('');
      setBarcodeInput('');
      return;
    }

    commitScannedOrderItem(matchingItemIndex, cleanCode, undefined, resolvedMultiplier);
  };

  // Decrement 1 scanned unit from an order item
  const handleDecrementOrderItem = (itemId: string) => {
    if (!currentOrder || !isAssociatedWithOrder || isClaimedByOtherUser) return;
    const targetItem = currentOrder.items.find((it) => it.id === itemId);
    if (!targetItem || targetItem.quantity_scanned <= 0) return;

    const nextQty = Math.max(0, targetItem.quantity_scanned - 1);
    const updatedItems = currentOrder.items.map((it) =>
      it.id === itemId
        ? {
            ...it,
            quantity_scanned: nextQty,
            status: nextQty >= it.quantity_ordered ? ('CHECKED' as const) : ('PENDING' as const),
          }
        : it
    );

    const updatedOrder: Order = {
      ...currentOrder,
      items: updatedItems,
      scanned_items: updatedItems.reduce((acc, it) => acc + it.quantity_scanned, 0),
    };

    updateOrderInStore(updatedOrder);
    if (
      isBackendApiEnabled() &&
      appContext.backendStatus === 'CONNECTED' &&
      isUuidLike(currentOrder.id) &&
      isUuidLike(itemId)
    ) {
      helenboxApi.decrementOrderItem(currentOrder.id, itemId).catch(() => {});
    }
    setFeedbackMessage({
      text: `1 unidade removida de ${targetItem.product_name} (${nextQty}/${targetItem.quantity_ordered}).`,
      type: 'warning',
    });
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  // Remove item line from active order checklist
  const handleRemoveOrderItem = (itemId: string) => {
    if (!currentOrder || !isAssociatedWithOrder || isClaimedByOtherUser) return;
    const targetItem = currentOrder.items.find((it) => it.id === itemId);
    if (!targetItem) return;

    const updatedItems = currentOrder.items.filter((it) => it.id !== itemId);
    const updatedOrder: Order = {
      ...currentOrder,
      items: updatedItems,
      total_items: updatedItems.reduce((acc, it) => acc + it.quantity_ordered, 0),
      scanned_items: updatedItems.reduce((acc, it) => acc + it.quantity_scanned, 0),
    };

    updateOrderInStore(updatedOrder);
    if (
      isBackendApiEnabled() &&
      appContext.backendStatus === 'CONNECTED' &&
      isUuidLike(currentOrder.id) &&
      isUuidLike(itemId)
    ) {
      helenboxApi.removeOrderItem(currentOrder.id, itemId).catch(() => {});
    }
    setFeedbackMessage({
      text: `Item removido do pedido: ${targetItem.product_name}.`,
      type: 'warning',
    });
    setTimeout(() => setFeedbackMessage(null), 3500);
  };

  // Filtered catalog candidates when linking an unregistered barcode during picking
  const linkProductResults = useMemo(() => {
    if (!showLinkProductForm) return [];
    const q = linkProductSearch.trim().toLowerCase();
    if (!q) return appContext.products.slice(0, 12);
    const matches: (Product & { variants: ProductVariant[] })[] = [];
    for (const p of appContext.products) {
      const codeHit =
        (p.supplier_code && p.supplier_code.toLowerCase().includes(q)) ||
        (p.sku_helenbox && p.sku_helenbox.toLowerCase().includes(q));
      const nameHit = p.name_pt.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      const varHit = p.variants?.some(
        (v) =>
          v.variant_sku.toLowerCase().includes(q) ||
          (v.aroma_flavor && v.aroma_flavor.toLowerCase().includes(q)) ||
          (v.color_code && v.color_code.toLowerCase().includes(q))
      );
      if (codeHit || nameHit || varHit) {
        matches.push(p);
        if (matches.length >= 20) break;
      }
    }
    // Prioritize exact/prefix supplier_code matches first
    matches.sort((a, b) => {
      const aCode = (a.supplier_code || '').toLowerCase();
      const bCode = (b.supplier_code || '').toLowerCase();
      const aExact = aCode === q ? 0 : aCode.startsWith(q) ? 1 : 2;
      const bExact = bCode === q ? 0 : bCode.startsWith(q) ? 1 : 2;
      return aExact - bExact;
    });
    return matches;
  }, [showLinkProductForm, linkProductSearch, appContext.products]);

  const handleLinkScannedBarcodeToProduct = (targetProduct: Product & { variants: ProductVariant[] }) => {
    if (!divergenceAlert) return;
    const code = divergenceAlert.scannedCode;
    const boxQty = Math.max(2, parseInt(linkBoxQty, 10) || 12);
    const incrementBy = linkBarcodeType === 'BOX' ? boxQty : 1;

    const updatedProd = appContext.linkBarcodeToProduct(targetProduct.id, code, {
      applyToAllVariants: true,
      targetType: linkBarcodeType,
      boxMultiplier: boxQty,
    });

    setShowLinkProductForm(false);
    setLinkProductSearch('');
    setShowJustificationForm(false);
    setDivergenceAlert(null);
    audioFeedback.playScanSuccess();

    if (updatedProd && currentOrder) {
      // If any variant of the newly linked product is part of the current order, continue picking seamlessly
      if (updatedProd.variants.length >= 2) {
        const sharedOpts: SharedBarcodeOption[] = updatedProd.variants.map((variant) => {
          const idx = findOrderItemIndexForVariant(currentOrder, variant);
          return {
            product: updatedProd,
            variant,
            orderItemIndex: idx,
            orderItem: idx >= 0 ? currentOrder.items[idx] : null,
          };
        });
        const hasOrderItem = sharedOpts.some((opt) => opt.orderItem !== null);
        if (hasOrderItem) {
          sharedOpts.sort((a, b) => {
            const score = (opt: SharedBarcodeOption) => {
              if (opt.orderItem && opt.orderItem.quantity_scanned < opt.orderItem.quantity_ordered) return 0;
              if (opt.orderItem) return 1;
              return 2;
            };
            return score(a) - score(b);
          });
          setSharedBarcodePrompt({
            scannedCode: code,
            familyTitle: updatedProd.name_pt,
            unitKind: linkBarcodeType,
            multiplier: incrementBy,
            options: sharedOpts,
          });
          setSharedColorSearch('');
          return;
        }
      } else if (updatedProd.variants.length === 1) {
        const idx = findOrderItemIndexForVariant(currentOrder, updatedProd.variants[0]);
        if (idx >= 0) {
          commitScannedOrderItem(idx, code, undefined, incrementBy);
          return;
        }
      }
    }

    setFeedbackMessage({
      text:
        linkBarcodeType === 'BOX'
          ? `EAN Caixinha (${boxQty} un) ${code} vinculado a ${targetProduct.name_pt}.`
          : `EAN Frasco (1 un) ${code} vinculado a ${targetProduct.name_pt}.`,
      type: 'success',
    });
    setTimeout(() => setFeedbackMessage(null), 4000);
  };

  // Action 1: Discard / Remove Divergent Item (No divergence registered)
  const handleRemoveDivergentItem = () => {
    setDivergenceAlert(null);
    setShowJustificationForm(false);
    setShowLinkProductForm(false);
    setLinkProductSearch('');
    setBarcodeInput('');
    setFeedbackMessage({
      text: 'Leitura descartada. Conferência mantida sem divergência.',
      type: 'success',
    });
    setTimeout(() => setFeedbackMessage(null), 3500);
  };

  // Action 2: Proceed with Divergence (Register for Admin Audit)
  const handleConfirmDivergenceContinuance = () => {
    if (!divergenceAlert || !currentOrder) return;

    const finalReason = customJustificationText.trim() || justificationReason;

    const newDivergence: OrderDivergence = {
      id: `div-${Date.now()}`,
      order_id: currentOrder.id,
      order_number: currentOrder.order_number,
      operator_id: currentUser?.id || 'user-op',
      operator_name: currentUser?.name || 'Operador',
      scanned_code: divergenceAlert.scannedCode,
      product_name: divergenceAlert.productName,
      divergence_type: divergenceAlert.divergenceType,
      reason: finalReason,
      status: 'PENDING_REVIEW',
      created_at: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };

    let updatedItems = currentOrder.items;
    if (divergenceAlert.divergenceType === 'QUANTITY_EXCEEDED' && divergenceAlert.matchingItem) {
      updatedItems = currentOrder.items.map((it) =>
        it.id === divergenceAlert.matchingItem?.id
          ? { ...it, quantity_scanned: it.quantity_scanned + 1, status: 'CHECKED' as const }
          : it
      );
    }

    const updatedOrder: Order = {
      ...currentOrder,
      has_divergence: true,
      divergences: [...(currentOrder.divergences || []), newDivergence],
      items: updatedItems,
      scanned_items: updatedItems.reduce((acc, it) => acc + it.quantity_scanned, 0),
    };

    updateOrderInStore(updatedOrder);

    if (isBackendApiEnabled() && appContext.backendStatus === 'CONNECTED' && isUuidLike(currentOrder.id)) {
      helenboxApi
        .registerDivergence(currentOrder.id, {
          scannedCode: divergenceAlert.scannedCode,
          divergenceType: divergenceAlert.divergenceType,
          reason: finalReason,
        })
        .catch(() => {});
    }

    if (appContext.setLogs) {
      appContext.setLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          user_name: currentUser?.name || 'Operador',
          action_type: 'SCAN_DIVERGENCE',
          location: currentOrder.items[0]?.location_code || 'Esteira HelenBox',
          details: `Divergência na bipagem do pedido ${currentOrder.order_number}: ${
            divergenceAlert.divergenceType === 'NOT_IN_ORDER' ? 'Produto não relacionado' : 'Quantidade excedida'
          } (${divergenceAlert.productName}). Operador manteve com justificativa: "${finalReason}"`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }

    setDivergenceAlert(null);
    setShowJustificationForm(false);
    setFeedbackMessage({
      text: 'Divergência registrada para auditoria do administrador.',
      type: 'warning',
    });
    setTimeout(() => setFeedbackMessage(null), 4000);
  };

  // Finalize Picking -> Moves order to CHECKED ("Conferidos")
  const handleFinalizeOrderPicking = () => {
    if (!currentOrder || !isAssociatedWithOrder || isClaimedByOtherUser) return;

    const checkedItems = currentOrder.items.map((it) => ({
      ...it,
      quantity_scanned: Math.max(it.quantity_ordered, it.quantity_scanned),
      status: 'CHECKED' as const,
    }));

    const finalizedOrder: Order = {
      ...currentOrder,
      status: 'CHECKED',
      scanned_items: totalOrderedUnits,
      items: checkedItems,
    };

    updateOrderInStore(finalizedOrder);
    audioFeedback.playScanSuccess();

    if (isBackendApiEnabled() && appContext.backendStatus === 'CONNECTED' && isUuidLike(currentOrder.id)) {
      helenboxApi.finalizeOrder(currentOrder.id).catch(() => {});
    }

    // 1. Clear active picking order in global AppContext
    if (appContext.setActivePickingOrderId) {
      appContext.setActivePickingOrderId(null);
    }

    // 2. Clear all local terminal state immediately
    setBarcodeInput('');
    setFeedbackMessage(null);
    setDivergenceAlert(null);
    setShowJustificationForm(false);
    setShowDivergenceDrawer(false);

    // 3. Clear URL search query
    setSearchParams({}, { replace: true });

    // 4. Reset selected order
    setSelectedOrderId('');

    if (appContext.setLogs) {
      appContext.setLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          user_name: currentUser?.name || 'Operador',
          action_type: 'SCAN_OUT',
          location: currentOrder.items[0]?.location_code || 'Expedição',
          details: `Pedido ${currentOrder.order_number} conferido com sucesso e enviado para Conferidos.`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }

    if (onOrderCompleted) {
      onOrderCompleted(currentOrder.id);
    }

    navigate('/pedidos', {
      replace: true,
      state: {
        successMessage: `Pedido ${currentOrder.order_number} conferido e enviado com sucesso para a esteira (Conferidos).`,
      },
    });
  };

  // Cancel Picking -> Releases lock and returns order back to PENDING ("Pendentes")
  const handleCancelOrderPicking = () => {
    if (!currentOrder || !isAssociatedWithOrder || isClaimedByOtherUser) return;

    const releasedOrder: Order = {
      ...currentOrder,
      status: 'PENDING',
      assigned_to_id: undefined,
      assigned_to_name: undefined,
      scanned_items: 0,
      items: currentOrder.items.map((it) => ({
        ...it,
        quantity_scanned: 0,
        status: 'PENDING' as const,
      })),
    };

    updateOrderInStore(releasedOrder);

    if (isBackendApiEnabled() && appContext.backendStatus === 'CONNECTED' && isUuidLike(currentOrder.id)) {
      helenboxApi.cancelPicking(currentOrder.id).catch(() => {});
    }

    if (appContext.setActivePickingOrderId) {
      appContext.setActivePickingOrderId(null);
    }

    setIsCameraOpen(false);
    setShowCancelConfirm(false);
    setBarcodeInput('');
    setFeedbackMessage(null);
    setDivergenceAlert(null);
    setShowJustificationForm(false);
    setShowLinkProductForm(false);
    setShowDivergenceDrawer(false);
    setSelectedOrderId('');
    setSearchParams({}, { replace: true });

    if (appContext.setLogs) {
      appContext.setLogs((prev) => [
        {
          id: `log-cancel-pick-${Date.now()}`,
          user_name: currentUser?.name || 'Operador',
          action_type: 'SCAN_OUT',
          location: 'Esteira de Pedidos',
          details: `Cancelou a separação do pedido ${currentOrder.order_number} e devolveu para Pendentes.`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }

    if (onGoBack) {
      onGoBack();
    } else {
      navigate('/pedidos', { replace: true });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (barcodeInput) {
      handleScan(barcodeInput);
    }
  };

  // 1. Order claimed by someone else
  if (isClaimedByOtherUser && currentOrder) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div
          className="card"
          style={{
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          <BackButton onClick={onGoBack || (() => navigate('/pedidos'))} />
          <div>
            <h1 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              Terminal de Bipagem / Picking
            </h1>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Separação e validação de pedidos da esteira
            </span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '64px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '16px',
            width: '100%',
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Lock size={22} color="var(--text-muted)" />
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              width: '100%',
              maxWidth: '460px',
            }}
          >
            <h2
              style={{
                fontSize: '17px',
                fontWeight: 800,
                margin: '0 0 6px',
                color: 'var(--text-primary)',
                textAlign: 'center',
                width: '100%',
              }}
            >
              Pedido em Separação por {currentOrder.assigned_to_name}
            </h2>
            <p
              style={{
                fontSize: '13px',
                color: 'var(--text-muted)',
                margin: 0,
                lineHeight: 1.5,
                textAlign: 'center',
                width: '100%',
              }}
            >
              Apenas o operador responsável (ou um Administrador) pode bipar os produtos desta comanda.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/pedidos')}
            style={{
              borderRadius: 'var(--radius-pill)',
              padding: '9px 22px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              marginTop: '4px',
            }}
          >
            <span>Voltar para Pedidos</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    );
  }

  // 2. Order already completed (CHECKED / DISPATCHED)
  if (isOrderAlreadyCompleted && currentOrder) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div
          className="card"
          style={{
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          <BackButton onClick={onGoBack || (() => navigate('/pedidos'))} />
          <div>
            <h1 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              Terminal de Bipagem / Picking
            </h1>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Separação e validação de pedidos da esteira
            </span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '64px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '16px',
            width: '100%',
          }}
        >
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '50%',
              background: '#ECFDF5',
              border: '1px solid #A7F3D0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckCircle2 size={26} color="#059669" />
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              width: '100%',
              maxWidth: '520px',
            }}
          >
            <h2
              style={{
                fontSize: '18px',
                fontWeight: 800,
                margin: '0 0 6px',
                color: 'var(--text-primary)',
                textAlign: 'center',
                width: '100%',
              }}
            >
              Pedido {currentOrder.order_number} Já Conferido e Enviado para a Esteira
            </h2>
            <p
              style={{
                fontSize: '13px',
                color: 'var(--text-muted)',
                margin: 0,
                lineHeight: 1.5,
                textAlign: 'center',
                width: '100%',
              }}
            >
              Todas as informações da bipagem foram salvas e transferidas com sucesso para a esteira ({currentOrder.status === 'DISPATCHED' ? 'Despachado' : 'Conferidos'}).
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/pedidos')}
            style={{
              borderRadius: 'var(--radius-pill)',
              padding: '9px 22px',
              fontSize: '13px',
              fontWeight: 700,
              marginTop: '4px',
            }}
          >
            Ir para a Esteira de Pedidos
          </button>
        </div>
      </div>
    );
  }

  // 3. Not associated with any active conveyor order in PICKING
  if (!currentOrder || !isAssociatedWithOrder) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div
          className="card"
          style={{
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          <BackButton onClick={onGoBack || (() => navigate('/pedidos'))} />
          <div>
            <h1 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              Terminal de Bipagem / Picking
            </h1>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              Separação e validação de pedidos da esteira
            </span>
          </div>
        </div>

        <div
          className="card"
          style={{
            padding: '64px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '16px',
            width: '100%',
          }}
        >
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Lock size={22} color="var(--text-muted)" />
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              width: '100%',
              maxWidth: '460px',
            }}
          >
            <h2
              style={{
                fontSize: '18px',
                fontWeight: 800,
                margin: '0 0 6px',
                color: 'var(--text-primary)',
                textAlign: 'center',
                width: '100%',
              }}
            >
              Bipagem Bloqueada
            </h2>
            <p
              style={{
                fontSize: '13.5px',
                color: 'var(--text-muted)',
                margin: 0,
                lineHeight: 1.5,
                textAlign: 'center',
                width: '100%',
              }}
            >
              Para bipar, você deve estar associado a um pedido da esteira.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '10px', width: isMobile ? '100%' : 'auto', marginTop: '6px' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleOpenLookupCamera}
              style={{
                borderRadius: 'var(--radius-pill)',
                minHeight: '44px',
                padding: '10px 24px',
                fontSize: '13.5px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <Camera size={16} />
              <span>Consultar Produto pela Câmera</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigate('/pedidos')}
              style={{
                borderRadius: 'var(--radius-pill)',
                minHeight: '44px',
                padding: '10px 24px',
                fontSize: '13.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              <span>Ir para a Esteira de Pedidos</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        <CameraBarcodeScannerModal
          isOpen={isLookupCameraOpen}
          onClose={() => setIsLookupCameraOpen(false)}
          onDetected={(code, capture) => handleLookupCameraDetected(code, capture)}
          mode="lookup"
          subtitle="Consulta Rápida de Estoque"
          feedback={lookupFeedback}
          onSwitchToManual={() => navigate('/produtos')}
          paused={Boolean(resolverPrompt)}
        />

        <SharedBarcodeResolverModal
          isOpen={Boolean(resolverPrompt && resolverPrompt.mode === 'lookup')}
          scannedCode={resolverPrompt?.scannedCode || ''}
          matches={resolverPrompt?.matches || []}
          capture={resolverPrompt?.capture}
          mode="lookup"
          allProducts={appContext.products}
          onLinkAnotherProduct={(prodId, bc, targetType, boxQty) =>
            appContext.linkBarcodeToProduct(prodId, bc, {
              applyToAllVariants: true,
              targetType,
              boxMultiplier: boxQty,
            })
          }
          onResolve={handleResolverSelection}
          onClose={() => setResolverPrompt(null)}
        />
      </div>
    );
  }

  const progressPercent =
    totalOrderedUnits > 0 ? Math.min(100, Math.round((totalScannedUnits / totalOrderedUnits) * 100)) : 0;
  const cleanOperatorName = currentOrder?.assigned_to_name
    ? currentOrder.assigned_to_name.replace(/\s*\(.*?\)\s*/g, '').trim()
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '16px' }}>
      {/* Top Order Bar (Limpa, sem badges redundantes) */}
      <div
        className="card"
        style={{
          padding: isMobile ? '16px' : '18px 22px',
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          alignItems: isMobile ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: isMobile ? '12px' : '20px',
          borderRadius: isMobile ? '14px' : '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: 1 }}>
          {!isMobile && <BackButton onClick={onGoBack || (() => navigate('/pedidos'))} />}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h1
                style={{
                  fontSize: isMobile ? '17px' : '18px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.02em',
                  margin: 0,
                }}
              >
                {currentOrder?.order_number || 'Sem Pedido'}
              </h1>

              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 600,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                  color: 'var(--text-secondary)',
                }}
              >
                {currentOrder?.channel === 'SHOPEE' ? 'Shopee' : currentOrder?.channel === 'KYTE' ? 'Kyte' : currentOrder?.channel || 'Pedido'}
              </span>

              {currentOrder?.has_divergence && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11px',
                    fontWeight: 600,
                    background: 'var(--bg-surface-hover)',
                    border: '1px solid var(--border-light)',
                    color: 'var(--text-secondary)',
                    padding: '2px 8px',
                    borderRadius: '6px',
                  }}
                >
                  <ShieldAlert size={11} color="var(--text-muted)" />
                  {currentOrder.divergences?.length || 1} divergência(s)
                </span>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12.5px',
                color: 'var(--text-muted)',
                flexWrap: 'wrap',
              }}
            >
              <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                {currentOrder?.customer_name || '—'}
              </strong>
              {cleanOperatorName && (
                <>
                  <span>•</span>
                  <span>{cleanOperatorName}</span>
                </>
              )}
              {currentOrder?.created_at && (
                <>
                  <span>•</span>
                  <span>{currentOrder.created_at}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Progresso único e limpo */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            minWidth: isMobile ? '100%' : '180px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Conferência
            </span>
            <span style={{ fontSize: '13.5px', fontWeight: 700, color: allItemsChecked ? 'var(--color-success)' : 'var(--text-primary)' }}>
              {totalScannedUnits} / {totalOrderedUnits}
              <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)', marginLeft: '4px' }}>
                ({progressPercent}%)
              </span>
            </span>
          </div>
          <div
            style={{
              width: '100%',
              height: '6px',
              borderRadius: '9999px',
              background: 'var(--border-light)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progressPercent}%`,
                height: '100%',
                borderRadius: '9999px',
                background: allItemsChecked ? '#10B981' : 'var(--helen-black)',
                transition: 'width 0.25s ease',
              }}
            />
          </div>
        </div>
      </div>

      {/* Persistent Divergence Warning Banner on Order (Clean & Professional, only in PICKING) */}
      {currentOrder?.has_divergence && currentOrder.status === 'PICKING' && currentOrder.divergences && currentOrder.divergences.length > 0 && (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-light)',
            borderRadius: '10px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ShieldAlert size={17} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                Este pedido possui {currentOrder.divergences.length} divergência(s) registrada(s) na bipagem
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>
                Registrado para consulta no histórico da comanda.
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowDivergenceDrawer(!showDivergenceDrawer)}
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              color: 'var(--text-primary)',
              fontWeight: 600,
              fontSize: '11.5px',
              borderRadius: 'var(--radius-pill)',
              padding: '4px 12px',
              cursor: 'pointer',
            }}
          >
            <Eye size={12} />
            <span>{showDivergenceDrawer ? 'Ocultar' : 'Ver Detalhes'}</span>
          </button>
        </div>
      )}

      {/* Divergence Drawer Details */}
      {showDivergenceDrawer && currentOrder?.divergences && (
        <div
          className="card"
          style={{
            padding: '14px 18px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-light)',
            borderRadius: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
            Divergências Registradas na Bipagem:
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {currentOrder.divergences.map((div, idx) => (
              <div
                key={div.id || idx}
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-light)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  fontSize: '12px',
                }}
              >
                <div style={{ color: 'var(--text-primary)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Item: </span>
                  <strong>{div.product_name}</strong>
                  {div.scanned_code && (
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)', marginLeft: '6px' }}>
                      ({div.scanned_code})
                    </span>
                  )}
                </div>

                <div style={{ color: 'var(--text-secondary)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Bipado por: </span>
                  <strong style={{ color: 'var(--text-primary)' }}>{div.operator_name}</strong>
                  {div.created_at && (
                    <span style={{ color: 'var(--text-muted)' }}> às {div.created_at}</span>
                  )}
                </div>

                <div style={{ color: 'var(--text-primary)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Motivo da divergência: </span>
                  <span style={{ fontWeight: 500 }}>"{div.reason}"</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Grid: Scanner Console + Clean Order Items Checklist */}
      <div style={{ display: 'grid', gridTemplateColumns: isCompact ? '1fr' : '1fr 1.15fr', gap: isMobile ? '14px' : '16px', alignItems: 'start' }}>
        {/* Left Console: Scanner Controls */}
        <div
          className="card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            padding: isMobile ? '16px' : '22px',
            borderRadius: isMobile ? '14px' : '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Barcode size={17} color="var(--text-secondary)" />
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              Leitura de Código
            </h2>
          </div>

          {/* Primary Camera Scanner Trigger */}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOpenPickingCamera}
            style={{
              width: '100%',
              minHeight: '48px',
              borderRadius: '12px',
              fontSize: '14px',
              fontWeight: 600,
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            <Camera size={18} />
            <span>Escanear com Câmera</span>
          </button>

          {/* Clean Barcode / Physical Scanner Input */}
          <form onSubmit={handleSubmit} style={{ margin: 0 }}>
            <div
              onClick={() => barcodeInputRef.current?.focus()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                height: '46px',
                padding: '0 14px',
                borderRadius: '12px',
                border: isBarcodeInputFocused
                  ? '1.5px solid var(--border-focus)'
                  : '1px solid var(--border-light)',
                background: 'var(--bg-input)',
                boxShadow: isBarcodeInputFocused ? '0 0 0 3px rgba(17, 24, 39, 0.06)' : 'none',
                transition: 'border-color var(--transition-fast), box-shadow var(--transition-fast)',
                cursor: 'text',
              }}
            >
              <Barcode
                size={16}
                color={isBarcodeInputFocused ? 'var(--text-primary)' : 'var(--text-muted)'}
                style={{ flexShrink: 0, pointerEvents: 'none' }}
              />
              <input
                ref={barcodeInputRef}
                type="text"
                placeholder="Bipar com leitor ou digitar código..."
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                autoFocus={!isMobile}
                onFocus={() => setIsBarcodeInputFocused(true)}
                onBlur={() => setIsBarcodeInputFocused(false)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: '100%',
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--text-primary)',
                  fontSize: isMobile ? '16px' : '13.5px',
                  padding: 0,
                  margin: 0,
                  appearance: 'none',
                  WebkitAppearance: 'none',
                }}
              />
            </div>
          </form>

          {/* Live Feedback Banner */}
          {feedbackMessage && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '10px',
                background:
                  feedbackMessage.type === 'success'
                    ? 'var(--color-success-bg)'
                    : feedbackMessage.type === 'warning'
                    ? '#FEF3C7'
                    : 'var(--color-danger-bg)',
                border: `1px solid ${
                  feedbackMessage.type === 'success'
                    ? 'var(--color-success-border)'
                    : feedbackMessage.type === 'warning'
                    ? '#F59E0B'
                    : 'var(--color-danger-border)'
                }`,
                color:
                  feedbackMessage.type === 'success'
                    ? 'var(--color-success)'
                    : feedbackMessage.type === 'warning'
                    ? '#B45309'
                    : 'var(--color-danger)',
                fontWeight: 600,
                fontSize: '12.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              {feedbackMessage.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>{feedbackMessage.text}</span>
            </div>
          )}

          {/* Finalize & Cancel Picking Actions */}
          <div style={{ paddingTop: '10px', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button
              type="button"
              disabled={!isAssociatedWithOrder || !allItemsChecked}
              onClick={handleFinalizeOrderPicking}
              className="btn btn-primary"
              style={{
                width: '100%',
                minHeight: '46px',
                justifyContent: 'center',
                borderRadius: '12px',
                fontSize: '13.5px',
                fontWeight: 600,
                background: allItemsChecked ? '#10B981' : 'var(--helen-black)',
                borderColor: allItemsChecked ? '#10B981' : 'var(--helen-black)',
                opacity: isAssociatedWithOrder && allItemsChecked ? 1 : 0.4,
                cursor: isAssociatedWithOrder && allItemsChecked ? 'pointer' : 'not-allowed',
              }}
            >
              <CheckCircle2 size={16} />
              <span>Finalizar Bipagem</span>
              <ArrowRight size={15} />
            </button>

            {isAssociatedWithOrder && !showCancelConfirm && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCancelConfirm(true)}
                style={{
                  width: '100%',
                  minHeight: '40px',
                  justifyContent: 'center',
                  borderRadius: '12px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Cancelar separação
              </button>
            )}

            {isAssociatedWithOrder && showCancelConfirm && (
              <div
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-surface-hover)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Devolver {currentOrder?.order_number} para Pendentes?
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowCancelConfirm(false)}
                    style={{ flex: 1, minHeight: '38px', borderRadius: '10px', fontSize: '12.5px' }}
                  >
                    Manter
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleCancelOrderPicking}
                    style={{ flex: 1.2, minHeight: '38px', borderRadius: '10px', fontSize: '12.5px' }}
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Console: Clean Structured Order Checklist (sem SKU, sem poluição visual) */}
        <div
          className="card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            padding: 0,
            borderRadius: isMobile ? '14px' : '16px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: isMobile ? '14px 16px' : '16px 20px',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-surface)',
            }}
          >
            <h2 style={{ fontSize: '14.5px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              Itens do Pedido
            </h2>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              {currentOrder?.items.length || 0} {currentOrder?.items.length === 1 ? 'produto' : 'produtos'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {currentOrder && currentOrder.items.length === 0 ? (
              <div
                style={{
                  padding: '28px 20px',
                  textAlign: 'center',
                  fontSize: '13px',
                  color: 'var(--text-muted)',
                }}
              >
                Nenhum item restante neste pedido.
              </div>
            ) : (
              currentOrder?.items.map((item, idx) => {
                const isItemChecked = item.status === 'CHECKED' || item.quantity_scanned >= item.quantity_ordered;
                const isOverScanned = item.quantity_scanned > item.quantity_ordered;

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (isAssociatedWithOrder) {
                        handleScan(item.variant_sku);
                      }
                    }}
                    style={{
                      padding: isMobile ? '14px 16px' : '14px 20px',
                      borderBottom:
                        idx < (currentOrder?.items.length || 0) - 1
                          ? '1px solid var(--border-subtle)'
                          : 'none',
                      background: isItemChecked ? 'var(--bg-surface)' : 'var(--bg-card)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      cursor: isAssociatedWithOrder ? 'pointer' : 'default',
                      transition: 'background var(--transition-fast)',
                    }}
                    title={isAssociatedWithOrder ? 'Toque para conferir 1 unidade' : ''}
                  >
                    {/* Left: Status Circle + Name + Color/Unit/Location */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          width: '20px',
                          height: '20px',
                          marginTop: '2px',
                          borderRadius: '50%',
                          border: isOverScanned
                            ? '1.5px solid #D97706'
                            : isItemChecked
                            ? '1.5px solid #10B981'
                            : '1.5px solid var(--border-hover)',
                          background: isItemChecked && !isOverScanned ? '#10B981' : 'transparent',
                          color: isOverScanned ? '#D97706' : '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {isOverScanned ? (
                          <AlertTriangle size={11} />
                        ) : isItemChecked ? (
                          <CheckCircle2 size={13} strokeWidth={2.5} />
                        ) : null}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '13.5px',
                            fontWeight: 600,
                            color: isItemChecked ? 'var(--text-secondary)' : 'var(--text-primary)',
                            textDecoration: isItemChecked && !isOverScanned ? 'line-through' : 'none',
                            lineHeight: 1.3,
                          }}
                        >
                          {item.product_name}
                        </div>

                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                          {item.collection_code && (
                            <HashtagSwatch
                              collectionCode={item.collection_code}
                              colorCode={item.color_code}
                              hexColor={item.hex_color}
                              size="sm"
                            />
                          )}
                          <UomBadge uom={item.uom_type} />
                          {item.location_code && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11.5px',
                                fontWeight: 500,
                                color: 'var(--text-secondary)',
                              }}
                            >
                              <MapPin size={11} color="var(--text-muted)" />
                              {item.location_code}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Unit Decrement + Quantity Counter + Remove Item */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: isMobile ? '8px' : '10px',
                        flexShrink: 0,
                      }}
                    >
                      {isAssociatedWithOrder && (
                        <button
                          type="button"
                          disabled={item.quantity_scanned <= 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDecrementOrderItem(item.id);
                          }}
                          title="Remover 1 unidade"
                          aria-label="Remover 1 unidade"
                          style={{
                            width: '30px',
                            height: '30px',
                            borderRadius: '9999px',
                            border: '1px solid var(--border-light)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-primary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: item.quantity_scanned > 0 ? 'pointer' : 'not-allowed',
                            opacity: item.quantity_scanned > 0 ? 1 : 0.35,
                            transition: 'background var(--transition-fast), border-color var(--transition-fast)',
                            padding: 0,
                          }}
                        >
                          <Minus size={14} strokeWidth={2.2} />
                        </button>
                      )}

                      <div style={{ textAlign: 'right', minWidth: '52px' }}>
                        <div
                          style={{
                            fontSize: '14.5px',
                            fontWeight: 700,
                            color: isOverScanned
                              ? '#B45309'
                              : isItemChecked
                              ? '#059669'
                              : 'var(--text-primary)',
                          }}
                        >
                          {item.quantity_scanned} / {item.quantity_ordered}
                        </div>
                        <div
                          style={{
                            fontSize: '11px',
                            fontWeight: 500,
                            color: isOverScanned
                              ? '#B45309'
                              : isItemChecked
                              ? '#059669'
                              : 'var(--text-muted)',
                            marginTop: '1px',
                          }}
                        >
                          {isOverScanned ? 'Excesso' : isItemChecked ? 'Conferido' : 'Pendente'}
                        </div>
                      </div>

                      {isAssociatedWithOrder && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveOrderItem(item.id);
                          }}
                          title="Remover item do pedido"
                          aria-label="Remover item do pedido"
                          style={{
                            width: '30px',
                            height: '30px',
                            borderRadius: '9999px',
                            border: '1px solid var(--border-light)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            transition: 'background var(--transition-fast), color var(--transition-fast), border-color var(--transition-fast)',
                            padding: 0,
                          }}
                        >
                          <Trash2 size={13.5} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Modal de Alerta de Divergência na Bipagem (Portal + Monocromático) */}
      {divergenceAlert &&
        createPortal(
          <div
            className="modal-overlay"
            onClick={handleRemoveDivergentItem}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.55)',
              backdropFilter: 'blur(4px)',
              WebkitBackdropFilter: 'blur(4px)',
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
                maxWidth: isMobile ? '100%' : '440px',
                maxHeight: isMobile ? 'calc(100% - 28px)' : '90vh',
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
                borderRadius: isMobile ? '20px 20px 0 0' : '16px',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-light)',
                boxShadow: '0 20px 48px rgba(15, 23, 42, 0.18)',
                padding: isMobile ? '12px 18px calc(24px + env(safe-area-inset-bottom, 0px))' : '22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              {isMobile && (
                <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: '2px' }}>
                  <div style={{ width: '36px', height: '4px', borderRadius: '9999px', background: 'var(--border-hover)' }} />
                </div>
              )}

              {/* Clean Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      background: 'var(--bg-surface-hover)',
                      border: '1px solid var(--border-light)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      color: 'var(--text-primary)',
                    }}
                  >
                    <AlertTriangle size={17} />
                  </div>
                  <h2
                    style={{
                      fontSize: '16px',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      margin: 0,
                    }}
                  >
                    {divergenceAlert.divergenceType === 'NOT_IN_ORDER'
                      ? 'Produto fora do pedido'
                      : 'Quantidade excedida'}
                  </h2>
                </div>

                <button
                  type="button"
                  className="hb-icon-btn"
                  onClick={handleRemoveDivergentItem}
                  aria-label="Fechar alerta"
                  style={{ width: '34px', height: '34px', flexShrink: 0 }}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Neutral Summary Card with Product Thumbnail & Description */}
              <div
                style={{
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                  borderRadius: '12px',
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  {divergenceAlert.productImage ? (
                    <img
                      src={divergenceAlert.productImage}
                      alt={divergenceAlert.productName}
                      style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '10px',
                        objectFit: 'cover',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-card)',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-card)',
                        color: 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Barcode size={20} />
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '14px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        lineHeight: 1.35,
                      }}
                    >
                      {divergenceAlert.productName}
                    </div>

                    {divergenceAlert.productDescription && (
                      <div
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--text-secondary)',
                          lineHeight: 1.35,
                        }}
                      >
                        {divergenceAlert.productDescription}
                      </div>
                    )}

                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.4, marginTop: '2px' }}>
                      {divergenceAlert.customWarning ? (
                        <>{divergenceAlert.customWarning}</>
                      ) : divergenceAlert.divergenceType === 'NOT_IN_ORDER' ? (
                        divergenceAlert.isCatalogMatch ? (
                          <>
                            {divergenceAlert.scannedUnitKind === 'BOX'
                              ? `Caixinha (${divergenceAlert.scannedMultiplier || 12} un) · `
                              : 'Frasco (1 un) · '}
                            Não pertence a este pedido · Cód. {divergenceAlert.scannedCode}
                          </>
                        ) : (
                          <>Cód. {divergenceAlert.scannedCode} não localizado no catálogo nem no pedido.</>
                        )
                      ) : (
                        <>
                          Quantidade solicitada já atingida ({divergenceAlert.matchingItem?.quantity_ordered}{' '}
                          {divergenceAlert.matchingItem?.quantity_ordered === 1 ? 'unidade' : 'unidades'}).
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {currentOrder && (
                  <div
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-muted)',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--border-light)',
                    }}
                  >
                    {currentOrder.order_number} · {currentOrder.customer_name}
                  </div>
                )}
              </div>

              {/* Link Barcode to Product Picker OR Justification Form OR Primary/Secondary Actions */}
              {showLinkProductForm ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      Vincular EAN {divergenceAlert.scannedCode}
                    </span>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      Tipo de embalagem
                    </span>
                  </div>

                  {/* Selector: Frasco (1 un) vs Caixinha (N un) */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setLinkBarcodeType('UNIT')}
                      style={{
                        flex: 1,
                        minHeight: '38px',
                        padding: '0 12px',
                        borderRadius: '10px',
                        border: linkBarcodeType === 'UNIT' ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: linkBarcodeType === 'UNIT' ? 'var(--helen-black)' : 'var(--bg-card)',
                        color: linkBarcodeType === 'UNIT' ? '#FFFFFF' : 'var(--text-secondary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Frasco (1 un)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkBarcodeType('BOX')}
                      style={{
                        flex: 1,
                        minHeight: '38px',
                        padding: '0 12px',
                        borderRadius: '10px',
                        border: linkBarcodeType === 'BOX' ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: linkBarcodeType === 'BOX' ? 'var(--helen-black)' : 'var(--bg-card)',
                        color: linkBarcodeType === 'BOX' ? '#FFFFFF' : 'var(--text-secondary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Caixinha ({Math.max(2, parseInt(linkBoxQty, 10) || 12)} un)
                    </button>
                    {linkBarcodeType === 'BOX' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <input
                          type="number"
                          min={2}
                          max={500}
                          value={linkBoxQty}
                          onChange={(e) => setLinkBoxQty(e.target.value)}
                          aria-label="Unidades na caixinha"
                          style={{
                            width: '62px',
                            height: '38px',
                            padding: '0 8px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-hover)',
                            background: 'var(--bg-input)',
                            color: 'var(--text-primary)',
                            fontSize: isMobile ? '16px' : '13px',
                            fontWeight: 600,
                            textAlign: 'center',
                            outline: 'none',
                          }}
                        />
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>un</span>
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      height: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-hover)',
                      background: 'var(--bg-input)',
                    }}
                  >
                    <Search size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    <input
                      type="text"
                      autoFocus
                      placeholder="Buscar por código ou nome (ex: RZJY-17)..."
                      value={linkProductSearch}
                      onChange={(e) => setLinkProductSearch(e.target.value)}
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
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                      maxHeight: isMobile ? '240px' : '260px',
                      overflowY: 'auto',
                      WebkitOverflowScrolling: 'touch',
                    }}
                  >
                    {linkProductResults.length === 0 ? (
                      <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                        Nenhum produto encontrado para "{linkProductSearch}".
                      </div>
                    ) : (
                      linkProductResults.map((prod) => (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => handleLinkScannedBarcodeToProduct(prod)}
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
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                            {prod.image_url ? (
                              <img
                                src={prod.image_url}
                                alt={prod.name_pt}
                                style={{
                                  width: '38px',
                                  height: '38px',
                                  borderRadius: '8px',
                                  objectFit: 'cover',
                                  border: '1px solid var(--border-light)',
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '38px',
                                  height: '38px',
                                  borderRadius: '8px',
                                  background: 'var(--bg-surface-hover)',
                                  border: '1px solid var(--border-light)',
                                  color: 'var(--text-muted)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <Barcode size={15} />
                              </div>
                            )}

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
                                {prod.name_pt}
                              </div>
                              <div
                                style={{
                                  fontSize: '11.5px',
                                  color: 'var(--text-muted)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {prod.supplier_code} · {prod.category}
                              </div>
                            </div>
                          </div>

                          <span
                            style={{
                              fontSize: '11.5px',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                              padding: '4px 10px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              background: 'var(--bg-surface-hover)',
                              flexShrink: 0,
                            }}
                          >
                            Vincular
                          </span>
                        </button>
                      ))
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setShowLinkProductForm(false);
                      setLinkProductSearch('');
                    }}
                    style={{ width: '100%', minHeight: '42px', borderRadius: '12px', fontSize: '13px' }}
                  >
                    Voltar
                  </button>
                </div>
              ) : showJustificationForm ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Motivo da divergência
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {PRESET_JUSTIFICATIONS.map((preset) => {
                      const active = justificationReason === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setJustificationReason(preset);
                            setCustomJustificationText(preset);
                          }}
                          style={{
                            fontSize: '12px',
                            padding: '6px 12px',
                            borderRadius: 'var(--radius-pill)',
                            border: active ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                            background: active ? 'var(--helen-black)' : 'var(--bg-card)',
                            color: active ? '#FFFFFF' : 'var(--text-secondary)',
                            fontWeight: 500,
                            cursor: 'pointer',
                            transition: 'all var(--transition-fast)',
                          }}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    placeholder="Descreva o motivo (opcional)..."
                    value={customJustificationText}
                    onChange={(e) => setCustomJustificationText(e.target.value)}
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

                  <div style={{ display: 'flex', gap: '10px', marginTop: '2px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setShowJustificationForm(false)}
                      style={{ flex: 1, minHeight: '42px', borderRadius: '12px', fontSize: '13px' }}
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleConfirmDivergenceContinuance}
                      style={{
                        flex: 1.4,
                        minHeight: '42px',
                        borderRadius: '12px',
                        fontSize: '13px',
                        fontWeight: 600,
                      }}
                    >
                      Confirmar registro
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleRemoveDivergentItem}
                    style={{
                      width: '100%',
                      minHeight: '46px',
                      borderRadius: '12px',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      justifyContent: 'center',
                    }}
                  >
                    Descartar leitura
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setShowLinkProductForm(true);
                      setLinkProductSearch('');
                    }}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      borderRadius: '12px',
                      fontSize: '13px',
                      fontWeight: 600,
                      justifyContent: 'center',
                      gap: '8px',
                    }}
                  >
                    <Link2 size={15} />
                    <span>
                      {divergenceAlert.isCatalogMatch
                        ? 'Vincular também a outro produto'
                        : 'Vincular a um produto'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowJustificationForm(true)}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      borderRadius: '12px',
                      fontSize: '13px',
                      fontWeight: 600,
                      justifyContent: 'center',
                    }}
                  >
                    Registrar divergência
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* MODAL SELETOR RÁPIDO DE COR / VARIAÇÃO (EAN COMPARTILHADO DA CHINA - Portal) */}
      {sharedBarcodePrompt &&
        createPortal(
          <div
            onClick={() => {
              setSharedBarcodePrompt(null);
              setSharedColorSearch('');
            }}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(17, 24, 39, 0.5)',
              backdropFilter: 'blur(3px)',
              display: 'flex',
              alignItems: isMobile ? 'flex-end' : 'center',
              justifyContent: 'center',
              zIndex: 10000,
              padding: isMobile ? '0' : '20px',
            }}
          >
          <div
            className={isMobile ? 'hb-mobile-sheet' : undefined}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: isMobile ? '100%' : '560px',
              maxHeight: isMobile ? 'calc(100% - 28px)' : '85vh',
              borderRadius: isMobile ? '20px 20px 0 0' : '14px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-hover)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.22)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {isMobile && (
              <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '10px', paddingBottom: '2px', flexShrink: 0 }}>
                <div style={{ width: '40px', height: '4px', borderRadius: '999px', background: 'var(--border-hover)' }} />
              </div>
            )}
            {/* Cabeçalho Limpo */}
            <div
              style={{
                padding: isMobile ? '12px 16px' : '16px 20px',
                borderBottom: '1px dashed var(--border-hover)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <Layers size={12} />
                  <span>
                    {sharedBarcodePrompt.unitKind === 'BOX'
                      ? `CAIXINHA (+${sharedBarcodePrompt.multiplier} UN)`
                      : 'FRASCO (+1 UN)'}{' '}
                    • {sharedBarcodePrompt.scannedCode}
                  </span>
                </div>
                <h2
                  style={{
                    fontSize: '16px',
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    margin: '4px 0 2px',
                  }}
                >
                  Selecione a cor / modelo que está na mão
                </h2>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {sharedBarcodePrompt.familyTitle} ({sharedBarcodePrompt.options.length} opções neste código de barras)
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSharedBarcodePrompt(null);
                  setSharedColorSearch('');
                }}
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Busca rápida quando há muitas opções (ex: adesivos / brocas) */}
            {sharedBarcodePrompt.options.length > 6 && (
              <div style={{ padding: '12px 20px 0' }}>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    autoFocus
                    value={sharedColorSearch}
                    onChange={(e) => setSharedColorSearch(e.target.value)}
                    placeholder="Filtrar por cor, número (ex: 3#, branco, nude)..."
                    style={{
                      width: '100%',
                      height: '36px',
                      padding: '0 12px 0 34px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      fontSize: '12.5px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                  <Search
                    size={14}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                </div>
              </div>
            )}

            {/* Lista de Cores / Variações */}
            <div
              style={{
                padding: '14px 20px',
                overflowY: 'auto',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              {sharedBarcodePrompt.options
                .filter((opt) => {
                  const q = sharedColorSearch.toLowerCase().trim();
                  if (!q) return true;
                  const hay = `${opt.variant.aroma_flavor || ''} ${opt.variant.color_code || ''} ${opt.variant.variant_sku} ${opt.product.name_pt}`.toLowerCase();
                  return hay.includes(q);
                })
                .map((opt) => {
                  const isInOrder = opt.orderItem !== null;
                  const isDone = Boolean(
                    opt.orderItem && opt.orderItem.quantity_scanned >= opt.orderItem.quantity_ordered
                  );
                  const displayLabel =
                    opt.variant.aroma_flavor || opt.variant.color_name || opt.variant.color_code || opt.variant.variant_sku;
                  const thumb = opt.variant.image_url || opt.product.image_url;

                  return (
                    <button
                      key={opt.variant.id}
                      type="button"
                      onClick={() => handleSelectSharedVariant(opt)}
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: '10px',
                        border: isInOrder && !isDone ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: isInOrder && !isDone ? 'var(--bg-surface-hover)' : 'var(--bg-card)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'border-color var(--transition-fast)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={displayLabel}
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '6px',
                              objectFit: 'cover',
                              border: '1px solid var(--border-light)',
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '6px',
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--border-light)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '11px',
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 700,
                              color: 'var(--text-muted)',
                              flexShrink: 0,
                            }}
                          >
                            {opt.variant.color_code || 'SKU'}
                          </div>
                        )}

                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: '13px',
                              fontWeight: 700,
                              color: 'var(--text-primary)',
                              lineHeight: 1.3,
                            }}
                          >
                            {displayLabel}
                          </div>
                          <div
                            style={{
                              fontSize: '11px',
                              fontFamily: 'var(--font-mono)',
                              color: 'var(--text-muted)',
                              marginTop: '2px',
                            }}
                          >
                            {opt.variant.variant_sku}
                            {opt.variant.aisle ? ` • Rua ${opt.variant.aisle}-${opt.variant.shelf || '01'}` : ''}
                          </div>
                        </div>
                      </div>

                      <div style={{ flexShrink: 0, textAlign: 'right' }}>
                        {isInOrder && opt.orderItem ? (
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: '11px',
                              fontWeight: 700,
                              fontFamily: 'var(--font-mono)',
                              padding: '4px 9px',
                              borderRadius: '6px',
                              background: isDone ? 'var(--bg-surface)' : 'var(--helen-black)',
                              color: isDone ? 'var(--text-muted)' : '#FFFFFF',
                              border: '1px solid var(--border-light)',
                            }}
                          >
                            {isDone
                              ? `✓ ${opt.orderItem.quantity_scanned}/${opt.orderItem.quantity_ordered}`
                              : `No pedido • ${opt.orderItem.quantity_scanned}/${opt.orderItem.quantity_ordered}`}
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: '10.5px',
                              fontWeight: 500,
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: 'var(--bg-surface)',
                              color: 'var(--text-muted)',
                              border: '1px solid var(--border-light)',
                            }}
                          >
                            Fora do pedido
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>

            {/* Rodapé */}
            <div
              style={{
                padding: '12px 20px',
                borderTop: '1px solid var(--border-light)',
                background: 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '11.5px',
                color: 'var(--text-muted)',
              }}
            >
              <span>Clique na cor exata do produto na sua mão para dar baixa</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSharedBarcodePrompt(null);
                  setSharedColorSearch('');
                }}
                style={{ height: '30px', padding: '0 14px', borderRadius: 'var(--radius-pill)', fontSize: '12px' }}
              >
                Cancelar (Esc)
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* HIGH-SPEED SHOPEE-STYLE CAMERA BARCODE & QR SCANNER */}
      <CameraBarcodeScannerModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onDetected={(code, capture) => handleScan(code, capture)}
        mode="picking"
        subtitle={
          currentOrder
            ? `${currentOrder.order_number} · ${currentOrder.customer_name}`
            : 'Leitor de Bipagem'
        }
        progressCurrent={totalScannedUnits}
        progressTotal={totalOrderedUnits}
        feedback={feedbackMessage}
        paused={Boolean(sharedBarcodePrompt || resolverPrompt || divergenceAlert)}
      />

      <SharedBarcodeResolverModal
        isOpen={Boolean(resolverPrompt && resolverPrompt.mode === 'picking')}
        scannedCode={resolverPrompt?.scannedCode || ''}
        matches={resolverPrompt?.matches || []}
        capture={resolverPrompt?.capture}
        activeOrder={currentOrder}
        mode="picking"
        allProducts={appContext.products}
        onLinkAnotherProduct={(prodId, bc, targetType, boxQty) =>
          appContext.linkBarcodeToProduct(prodId, bc, {
            applyToAllVariants: true,
            targetType,
            boxMultiplier: boxQty,
          })
        }
        onResolve={handleResolverSelection}
        onClose={() => setResolverPrompt(null)}
      />
    </div>
  );
};
