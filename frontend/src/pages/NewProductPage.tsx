import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  Check,
  ChevronDown,
  FileSpreadsheet,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../app/context/AppContext';
import { BackButton } from '../shared/ui/BackButton';
import { CameraBarcodeScannerModal } from '../shared/ui/CameraBarcodeScannerModal';
import type { Product, ProductVariant, ProductUom, InvoiceItem } from '../shared/types';
import { useViewport } from '../shared/hooks/useViewport';

type PackMode = 'CAIXA' | 'PACOTE';

const UNIT_LABEL_OPTIONS = ['Peça', 'Frasco', 'Pote', 'Pacote', 'Dúzia', 'Kit', 'Cartela'];

function inferCategoryFromProductName(namePt: string): string {
  const n = namePt.toLowerCase();
  if (n.includes('esmalte') && !n.includes('expositor') && !n.includes('lenço') && !n.includes('algodão')) {
    return 'Esmaltes em Gel';
  }
  if (n.includes('lixa') || n.includes('broca')) return 'Lixas e Brocas';
  if (n.includes('molde') || n.includes('tip') || n.includes('unha') || n.includes('cartela')) {
    return 'Tips e Moldes';
  }
  if (n.includes('lâmpada') || n.includes('lampada') || n.includes('cabine') || n.includes('ventilador')) {
    return 'Cabines e Equipamentos';
  }
  if (n.includes('cílio') || n.includes('cilio') || n.includes('lash')) return 'Cílios';
  if (n.includes('gel')) return 'Géis';
  return 'Acessórios';
}

function parseBarcodeList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((c) => c.trim())
        .filter(Boolean)
    )
  );
}

interface MonochromeToggleProps {
  checked: boolean;
  onToggle: (next: boolean) => void;
  label: string;
}

const MonochromeToggle: React.FC<MonochromeToggleProps> = ({ checked, onToggle, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onToggle(!checked)}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '10px',
      border: 'none',
      background: 'transparent',
      padding: '4px 0',
      cursor: 'pointer',
      textAlign: 'left',
    }}
  >
    <span
      style={{
        width: '38px',
        height: '22px',
        borderRadius: '9999px',
        background: checked ? 'var(--helen-black)' : '#D1D5DB',
        padding: '2px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        transition: 'background 0.16s ease',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: '18px',
          height: '18px',
          borderRadius: '9999px',
          background: '#FFFFFF',
          boxShadow: '0 1px 2px rgba(0,0,0,0.18)',
        }}
      />
    </span>
    <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)', lineHeight: 1.35 }}>
      {label}
    </span>
  </button>
);

export const NewProductPage: React.FC = () => {
  const navigate = useNavigate();
  const { isMobile, isTablet } = useViewport();
  const isCompact = isMobile || isTablet;
  const {
    products,
    addProduct,
    pendingInvoiceItems,
    setPendingInvoiceItems,
    warehouses,
    storageFloors,
    storageAisles,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const categoryBoxRef = useRef<HTMLDivElement>(null);

  const [selectedQueueIdx, setSelectedQueueIdx] = useState(0);
  const cameFromInvoiceRef = useRef(pendingInvoiceItems.length > 0);
  const sourceInvoiceIdRef = useRef(pendingInvoiceItems[0]?.invoice_id || '');
  const getReturnInvoicePath = () =>
    sourceInvoiceIdRef.current ? `/invoices-cn/${sourceInvoiceIdRef.current}` : '/invoices-cn';

  const activeInvoiceItem: InvoiceItem | undefined =
    pendingInvoiceItems[Math.min(selectedQueueIdx, Math.max(0, pendingInvoiceItems.length - 1))];

  // Todas as categorias reais já cadastradas no catálogo (ordenadas + contagem)
  const registeredCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      const cat = (p.category || '').trim();
      if (!cat) continue;
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [products]);

  // 1. Identificação
  const [category, setCategory] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const [namePt, setNamePt] = useState('');
  const [supplierCode, setSupplierCode] = useState('');
  const [skuHelenbox, setSkuHelenbox] = useState('');
  const [shortDesc, setShortDesc] = useState('');
  const [colorCode, setColorCode] = useState('');
  const [unitLabel, setUnitLabel] = useState('Peça');
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  // 2. Códigos de Barras N:M
  const [unitBarcodeInput, setUnitBarcodeInput] = useState('');
  const [packBarcodeInput, setPackBarcodeInput] = useState('');
  const [activeScanTarget, setActiveScanTarget] = useState<'UNIT' | 'PACK' | null>(null);

  // 3. Embalagem & Estoque (Caixa OU Pacote)
  const [packMode, setPackMode] = useState<PackMode>('CAIXA');
  const [packCount, setPackCount] = useState('0');
  const [unitsPerPack, setUnitsPerPack] = useState('12');
  const [stockUnits, setStockUnits] = useState('0');
  const [stockManuallyEdited, setStockManuallyEdited] = useState(false);
  const [boxNumbers, setBoxNumbers] = useState('');
  const [isMixedBox, setIsMixedBox] = useState(false);
  const [invoiceExactPieces, setInvoiceExactPieces] = useState<number | null>(null);

  // 4. Validade & Lote (opcional)
  const [hasExpiry, setHasExpiry] = useState(false);
  const [expiryDate, setExpiryDate] = useState('');
  const [lotNumber, setLotNumber] = useState('');

  // 5. Localização Física (Galpão -> Piso -> Rua)
  const [warehouseCode, setWarehouseCode] = useState(() => warehouses[0]?.code || 'DEP1');
  const [floorCode, setFloorCode] = useState('P1');
  const [aisleCode, setAisleCode] = useState('A');

  // UI feedback
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEsmalte = category.trim().toLowerCase().includes('esmalte');
  const packSingular = packMode === 'PACOTE' ? 'Pacote' : 'Caixa';
  const packPlural = packMode === 'PACOTE' ? 'Pacotes' : 'Caixas';

  // Fechar dropdown de categorias ao clicar fora ou apertar Escape
  useEffect(() => {
    if (!isCategoryMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (categoryBoxRef.current && !categoryBoxRef.current.contains(e.target as Node)) {
        setIsCategoryMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCategoryMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCategoryMenuOpen]);

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return registeredCategories;
    return registeredCategories.filter((c) => c.name.toLowerCase().includes(q));
  }, [registeredCategories, categorySearch]);

  const hasExactCategoryMatch = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return true;
    return registeredCategories.some((c) => c.name.toLowerCase() === q);
  }, [registeredCategories, categorySearch]);

  // Pisos e ruas disponíveis conforme galpão/piso
  const availableFloors = useMemo(() => {
    const list = storageFloors.filter((f) => f.warehouse_code === warehouseCode);
    return list.length > 0
      ? list
      : [{ id: 'fallback-p1', warehouse_code: warehouseCode, code: 'P1', name: 'Piso 1' }];
  }, [storageFloors, warehouseCode]);

  const availableAisles = useMemo(() => {
    const list = storageAisles.filter(
      (a) => a.warehouse_code === warehouseCode && (a.floor_code || 'P1') === floorCode
    );
    return list.length > 0
      ? list
      : [
          {
            id: 'fallback-a',
            warehouse_code: warehouseCode,
            floor_code: floorCode,
            code: 'A',
            name: 'Rua A',
            description: '',
          },
        ];
  }, [storageAisles, warehouseCode, floorCode]);

  const handleSelectWarehouse = (whCode: string) => {
    setWarehouseCode(whCode);
    const nextFloors = storageFloors.filter((f) => f.warehouse_code === whCode);
    const nextFloor = nextFloors[0]?.code || 'P1';
    setFloorCode(nextFloor);
    const nextAisles = storageAisles.filter(
      (a) => a.warehouse_code === whCode && (a.floor_code || 'P1') === nextFloor
    );
    setAisleCode(nextAisles[0]?.code || 'A');
  };

  const handleSelectFloor = (flCode: string) => {
    setFloorCode(flCode);
    const nextAisles = storageAisles.filter(
      (a) => a.warehouse_code === warehouseCode && (a.floor_code || 'P1') === flCode
    );
    setAisleCode(nextAisles[0]?.code || 'A');
  };

  // Auto-calcula estoque em peças quando operador edita Qtd Caixas/Pacotes ou Unid./Caixa/Pacote
  const handlePackCountChange = (val: string) => {
    setPackCount(val);
    setInvoiceExactPieces(null);
    if (!stockManuallyEdited) {
      const count = Math.max(0, parseInt(val, 10) || 0);
      const perPack = Math.max(1, parseInt(unitsPerPack, 10) || 1);
      setStockUnits(String(count * perPack));
    }
  };

  const handleUnitsPerPackChange = (val: string) => {
    setUnitsPerPack(val);
    setInvoiceExactPieces(null);
    if (!stockManuallyEdited) {
      const count = Math.max(0, parseInt(packCount, 10) || 0);
      const perPack = Math.max(1, parseInt(val, 10) || 1);
      if (count > 0) setStockUnits(String(count * perPack));
    }
  };

  const handleStockUnitsChange = (val: string) => {
    setStockUnits(val);
    setStockManuallyEdited(true);
    setInvoiceExactPieces(null);
  };

  // Preencher automaticamente quando vier da fila de Invoice
  useEffect(() => {
    if (!activeInvoiceItem) return;
    cameFromInvoiceRef.current = true;
    if (activeInvoiceItem.invoice_id) {
      sourceInvoiceIdRef.current = activeInvoiceItem.invoice_id;
    }

    const inferredCat = inferCategoryFromProductName(activeInvoiceItem.translated_name_pt);
    setCategory(inferredCat);
    setNamePt(activeInvoiceItem.translated_name_pt);
    setShortDesc(activeInvoiceItem.description_pt || '');
    setUnitLabel(activeInvoiceItem.unit_label || 'Peça');
    setImagePreview(activeInvoiceItem.image_url || null);

    const isPct =
      (activeInvoiceItem.packaging_info || '').toLowerCase().includes('pacote') ||
      (activeInvoiceItem.unit_label || '').toLowerCase().includes('pacote');
    setPackMode(isPct ? 'PACOTE' : 'CAIXA');

    const perBox =
      activeInvoiceItem.units_per_box ||
      (activeInvoiceItem.master_boxes && activeInvoiceItem.master_boxes > 0
        ? Math.round(activeInvoiceItem.quantity_pcs / activeInvoiceItem.master_boxes)
        : 12);

    setUnitsPerPack(String(Math.max(1, perBox || 12)));
    setPackCount(
      activeInvoiceItem.master_boxes !== undefined ? String(activeInvoiceItem.master_boxes) : '1'
    );
    setStockUnits(String(activeInvoiceItem.quantity_pcs || 0));
    setStockManuallyEdited(true);
    setSupplierCode(activeInvoiceItem.supplier_code);
    setSkuHelenbox(activeInvoiceItem.supplier_code);
    setBoxNumbers(activeInvoiceItem.box_numbers || '');
    setIsMixedBox(Boolean(activeInvoiceItem.is_mixed_box));
    setInvoiceExactPieces(activeInvoiceItem.quantity_pcs);
  }, [activeInvoiceItem?.id, activeInvoiceItem?.supplier_code]);

  // Upload e compressão leve de foto do produto (galeria ou câmera)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
      e.target.value = '';
      return;
    }
    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxSide = 512;
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setImagePreview(canvas.toDataURL('image/jpeg', 0.85));
        } catch {
          if (typeof reader.result === 'string') setImagePreview(reader.result);
        }
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveImage = () => {
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCameraDetected = (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    if (activeScanTarget === 'UNIT') {
      const list = parseBarcodeList(unitBarcodeInput);
      if (!list.some((c) => c.toLowerCase() === clean.toLowerCase())) {
        setUnitBarcodeInput([...list, clean].join(', '));
      }
    } else if (activeScanTarget === 'PACK') {
      const list = parseBarcodeList(packBarcodeInput);
      if (!list.some((c) => c.toLowerCase() === clean.toLowerCase())) {
        setPackBarcodeInput([...list, clean].join(', '));
      }
    }
    setActiveScanTarget(null);
  };

  const buildProductObjectFromFields = (): Product & { variants: ProductVariant[] } => {
    const productId = `prod-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanSupplier = supplierCode.trim().toUpperCase();
    const cleanSku = skuHelenbox.trim().toUpperCase() || cleanSupplier || `HB-${Date.now().toString().slice(-5)}`;
    const finalName = namePt.trim();
    const finalCategory = category.trim() || 'Diversos';

    const countPacks = Math.max(0, parseInt(packCount, 10) || 0);
    const perPack = Math.max(1, parseInt(unitsPerPack, 10) || 12);
    const totalUnits =
      invoiceExactPieces && invoiceExactPieces > 0
        ? invoiceExactPieces
        : Math.max(0, parseInt(stockUnits, 10) || 0);

    const unitBarcodes = parseBarcodeList(unitBarcodeInput);
    const packBarcodes = parseBarcodeList(packBarcodeInput);

    const packInfoText = `${packSingular} c/ ${perPack}${shortDesc.trim() ? ` · ${shortDesc.trim()}` : ''}`;

    const uoms: ProductUom[] = [
      {
        id: `uom-${productId}-un`,
        variant_id: `var-${cleanSku}`,
        uom_type: 'UN',
        description: `${unitLabel} Individual`,
        multiplier: 1,
        barcode: unitBarcodes[0] || `UN-${cleanSku}`,
        is_default_sale: true,
      },
      {
        id: `uom-${productId}-pack`,
        variant_id: `var-${cleanSku}`,
        uom_type: packMode === 'PACOTE' ? 'PCT' : perPack === 12 ? 'DZ' : 'CX',
        description: `${packSingular} (${perPack} un)`,
        multiplier: perPack,
        barcode: packBarcodes[0] || `${packMode === 'PACOTE' ? 'PCT' : 'CX'}-${cleanSku}`,
        is_default_sale: false,
      },
    ];

    const variants: ProductVariant[] = [
      {
        id: `var-${cleanSku}`,
        product_id: productId,
        variant_sku: cleanSku,
        aroma_flavor: shortDesc.trim() || undefined,
        color_code: isEsmalte && colorCode.trim() ? colorCode.trim() : undefined,
        color_name: isEsmalte && colorCode.trim() ? `Cor ${colorCode.trim()}` : undefined,
        volume: unitLabel || 'Peça',
        packaging_info: packInfoText,
        unit_label: unitLabel || 'Peça',
        qty_original: activeInvoiceItem?.qty_original ?? totalUnits,
        units_per_box: perPack,
        boxes_count: countPacks,
        is_mixed_box: packMode === 'CAIXA' ? isMixedBox : false,
        box_numbers: boxNumbers.trim() || undefined,
        stock_units: totalUnits,
        warehouse_code: warehouseCode,
        floor: floorCode,
        aisle: aisleCode,
        image_url: imagePreview || undefined,
        factory_barcode: unitBarcodes[0],
        extra_unit_barcodes: unitBarcodes.length > 1 ? unitBarcodes.slice(1) : undefined,
        box_barcode: packBarcodes[0],
        extra_box_barcodes: packBarcodes.length > 1 ? packBarcodes.slice(1) : undefined,
        uoms,
      },
    ];

    return {
      id: productId,
      sku_helenbox: cleanSku,
      supplier_code: cleanSupplier || cleanSku,
      name_pt: finalName,
      brand: 'Helen Color',
      category: finalCategory,
      has_expiry: hasExpiry,
      image_url: imagePreview || undefined,
      variants_count: 1,
      total_stock_units: totalUnits,
      location_summary: `${warehouseCode} · ${floorCode} · Rua ${aisleCode}`,
      created_at: new Date().toLocaleDateString('pt-BR'),
      variants,
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!namePt.trim()) {
      setErrorMsg('Informe o nome do produto.');
      return;
    }
    if (!category.trim()) {
      setErrorMsg('Selecione ou informe uma categoria.');
      return;
    }
    if (!supplierCode.trim() && !skuHelenbox.trim()) {
      setErrorMsg('Informe o código / SKU do produto.');
      return;
    }

    const remainingBeforeSave = pendingInvoiceItems.length;
    const newProduct = buildProductObjectFromFields();

    setIsSubmitting(true);
    addProduct(newProduct, { fromPendingInvoice: cameFromInvoiceRef.current });

    if (remainingBeforeSave > 1) {
      setSelectedQueueIdx(0);
      setSuccessMsg(
        `SKU "${newProduct.sku_helenbox}" cadastrado! Carregando próximo item (${remainingBeforeSave - 1} restante${
          remainingBeforeSave - 1 > 1 ? 's' : ''
        }).`
      );
      setTimeout(() => {
        setIsSubmitting(false);
        setSuccessMsg('');
      }, 650);
    } else {
      setSuccessMsg(
        cameFromInvoiceRef.current
          ? 'Produtos novos cadastrados! Voltando ao Invoice...'
          : `Produto "${newProduct.name_pt}" cadastrado com sucesso.`
      );
      setTimeout(() => {
        navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos');
      }, 800);
    }
  };

  const handleRegisterAllRemainingFromQueue = () => {
    if (pendingInvoiceItems.length === 0) return;
    setIsSubmitting(true);

    pendingInvoiceItems.forEach((item, idx) => {
      const productId = `prod-custom-${Date.now()}-${idx}`;
      const finalSku = item.supplier_code.trim();
      const finalName = item.translated_name_pt.trim() || finalSku;
      const finalCategory = inferCategoryFromProductName(finalName);
      const totalUnits = item.quantity_pcs || 0;
      const piecesPerBox = item.units_per_box || 12;

      const prod: Product & { variants: ProductVariant[] } = {
        id: productId,
        sku_helenbox: finalSku,
        supplier_code: finalSku,
        name_pt: finalName,
        brand: 'Helen Color',
        category: finalCategory,
        has_expiry: false,
        image_url: item.image_url || undefined,
        variants_count: 1,
        total_stock_units: totalUnits,
        location_summary: `${warehouseCode} · ${floorCode} · Rua ${aisleCode}`,
        created_at: new Date().toLocaleDateString('pt-BR'),
        variants: [
          {
            id: `var-${finalSku}`,
            product_id: productId,
            variant_sku: finalSku,
            aroma_flavor: item.description_pt || undefined,
            volume: item.unit_label || 'Peça',
            packaging_info: item.packaging_info,
            unit_label: item.unit_label || 'Peça',
            qty_original: item.qty_original ?? totalUnits,
            units_per_box: piecesPerBox,
            boxes_count: item.master_boxes ?? 0,
            is_mixed_box: item.is_mixed_box,
            box_numbers: item.box_numbers,
            stock_units: totalUnits,
            warehouse_code: warehouseCode,
            floor: floorCode,
            aisle: aisleCode,
            image_url: item.image_url || undefined,
          },
        ],
      };

      addProduct(prod, { fromPendingInvoice: true });
    });

    setPendingInvoiceItems([]);
    setSuccessMsg(`${pendingInvoiceItems.length} novos SKUs cadastrados! Voltando ao Invoice...`);
    setTimeout(() => {
      navigate(getReturnInvoicePath());
    }, 850);
  };

  // Shared Executive Minimalist Styles (identidade visual idêntica ao EditProductModal)
  const inputStyle: React.CSSProperties = {
    width: '100%',
    height: isMobile ? '44px' : '40px',
    padding: '0 12px',
    borderRadius: '10px',
    border: '1px solid var(--border-light)',
    background: 'var(--bg-input)',
    color: 'var(--text-primary)',
    fontSize: isMobile ? '16px' : '13px',
    fontWeight: 500,
    outline: 'none',
    WebkitAppearance: 'none',
    appearance: 'none',
  };

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    padding: '0 34px 0 12px',
    background: 'var(--bg-card)',
    cursor: 'pointer',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--text-secondary)',
    marginBottom: '6px',
  };

  const cardStyle: React.CSSProperties = {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-light)',
    borderRadius: '14px',
    padding: isMobile ? '16px' : '20px 22px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
  };

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: '14px',
    fontWeight: 700,
    color: 'var(--text-primary)',
    margin: 0,
    letterSpacing: '-0.01em',
  };

  const shortWhLabel = (code: string, name: string) => {
    if (isMobile) return code;
    const base = name.split('(')[0].replace(/Galpão\s*\d+\s*-\s*/i, '').trim();
    return base ? `${code} · ${base}` : code;
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: isMobile ? '14px' : '18px',
        width: '100%',
        maxWidth: '1080px',
        margin: '0 auto',
        paddingBottom: isMobile ? '96px' : '32px',
        textAlign: 'left',
      }}
    >
      {/* Header Desktop (no mobile a App Bar já mostra o título e botão voltar) */}
      {!isMobile && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <BackButton
              onClick={() => navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos')}
            />
            <h1
              style={{
                fontSize: '20px',
                fontWeight: 700,
                color: 'var(--text-primary)',
                letterSpacing: '-0.02em',
                margin: 0,
              }}
            >
              {pendingInvoiceItems.length > 0 ? 'Cadastrar Produto do Invoice' : 'Cadastrar Produto'}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={() => navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos')}
              disabled={isSubmitting}
              style={{
                height: '40px',
                padding: '0 18px',
                borderRadius: '9999px',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-card)',
                color: 'var(--text-secondary)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              style={{
                height: '40px',
                padding: '0 20px',
                borderRadius: '9999px',
                border: 'none',
                background: 'var(--helen-black)',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 600,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
              }}
            >
              <Check size={15} />
              <span>
                {isSubmitting
                  ? 'Salvando...'
                  : pendingInvoiceItems.length > 1
                  ? 'Salvar e Próximo'
                  : 'Salvar Produto'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Fila de SKUs Novos vindos de Invoice (quando aplicável) */}
      {pendingInvoiceItems.length > 0 && (
        <div
          style={{
            ...cardStyle,
            borderColor: 'var(--helen-black)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <FileSpreadsheet size={16} color="var(--text-primary)" />
              <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                SKUs pendentes do Invoice ({pendingInvoiceItems.length})
              </span>
            </div>

            {pendingInvoiceItems.length > 1 && (
              <button
                type="button"
                onClick={handleRegisterAllRemainingFromQueue}
                disabled={isSubmitting}
                style={{
                  height: '34px',
                  padding: '0 14px',
                  borderRadius: '9999px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Sparkles size={13} />
                <span>Cadastrar todos ({pendingInvoiceItems.length})</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {pendingInvoiceItems.map((item, idx) => {
              const isCurrent = idx === Math.min(selectedQueueIdx, pendingInvoiceItems.length - 1);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedQueueIdx(idx)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '10px',
                    border: isCurrent ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                    background: isCurrent ? 'var(--helen-black)' : 'var(--bg-surface)',
                    color: isCurrent ? '#FFFFFF' : 'var(--text-primary)',
                    fontSize: '12px',
                    fontWeight: 600,
                    fontFamily: 'var(--font-mono)',
                    cursor: 'pointer',
                  }}
                >
                  {item.supplier_code}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Alertas limpos (monocromáticos) */}
      {errorMsg && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            border: '1px solid #FCA5A5',
            background: '#FEF2F2',
            color: '#991B1B',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#991B1B' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            border: '1px solid var(--border-hover)',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Check size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Formulário Principal — 2 colunas limpas no Desktop, 1 coluna fluida no Mobile */}
      <form
        onSubmit={handleSubmit}
        style={{
          display: 'grid',
          gridTemplateColumns: isCompact ? '1fr' : 'minmax(0, 1.15fr) minmax(0, 1fr)',
          gap: isMobile ? '14px' : '18px',
          alignItems: 'start',
          width: '100%',
        }}
      >
        {/* COLUNA ESQUERDA: Identificação + Códigos de Barras */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px', minWidth: 0 }}>
          {/* Card 1: Identificação */}
          <div style={cardStyle}>
            <h2 style={sectionTitleStyle}>Identificação</h2>

            {/* Categoria com busca em TODAS as categorias cadastradas */}
            <div ref={categoryBoxRef} style={{ position: 'relative' }}>
              <label style={labelStyle}>Categoria</label>
              <button
                type="button"
                onClick={() => {
                  setIsCategoryMenuOpen((prev) => !prev);
                  setCategorySearch('');
                }}
                style={{
                  ...inputStyle,
                  background: 'var(--bg-card)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  textAlign: 'left',
                  color: category ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    paddingRight: '8px',
                  }}
                >
                  {category || `Selecionar entre ${registeredCategories.length} categorias...`}
                </span>
                <ChevronDown size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              </button>

              {isCategoryMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: 0,
                    right: 0,
                    zIndex: 60,
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-hover)',
                    borderRadius: '12px',
                    boxShadow: '0 14px 32px rgba(15, 23, 42, 0.14)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div
                    style={{
                      padding: '8px',
                      borderBottom: '1px solid var(--border-light)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <Search size={14} color="var(--text-muted)" style={{ marginLeft: '4px', flexShrink: 0 }} />
                    <input
                      type="text"
                      autoFocus
                      placeholder="Buscar categoria ou criar nova..."
                      value={categorySearch}
                      onChange={(e) => setCategorySearch(e.target.value)}
                      style={{
                        flex: 1,
                        border: 'none',
                        outline: 'none',
                        background: 'transparent',
                        color: 'var(--text-primary)',
                        fontSize: isMobile ? '16px' : '13px',
                        height: '30px',
                      }}
                    />
                    {categorySearch && (
                      <button
                        type="button"
                        onClick={() => setCategorySearch('')}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          padding: '2px',
                          display: 'flex',
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <div style={{ maxHeight: '240px', overflowY: 'auto', padding: '4px' }}>
                    {categorySearch.trim() && !hasExactCategoryMatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setCategory(categorySearch.trim());
                          setIsCategoryMenuOpen(false);
                        }}
                        style={{
                          width: '100%',
                          padding: '9px 10px',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '13px',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          cursor: 'pointer',
                          textAlign: 'left',
                          marginBottom: '4px',
                        }}
                      >
                        <Plus size={14} />
                        <span>Criar categoria "{categorySearch.trim()}"</span>
                      </button>
                    )}

                    {filteredCategories.length === 0 ? (
                      <div
                        style={{
                          padding: '14px 10px',
                          fontSize: '12.5px',
                          color: 'var(--text-muted)',
                          textAlign: 'center',
                        }}
                      >
                        Nenhuma categoria encontrada.
                      </div>
                    ) : (
                      filteredCategories.map((cat) => {
                        const selected = cat.name === category;
                        return (
                          <button
                            key={cat.name}
                            type="button"
                            onClick={() => {
                              setCategory(cat.name);
                              setIsCategoryMenuOpen(false);
                            }}
                            style={{
                              width: '100%',
                              padding: '9px 10px',
                              borderRadius: '8px',
                              border: 'none',
                              background: selected ? 'var(--helen-black)' : 'transparent',
                              color: selected ? '#FFFFFF' : 'var(--text-primary)',
                              fontSize: '13px',
                              fontWeight: selected ? 600 : 500,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {cat.name}
                            </span>
                            <span
                              style={{
                                fontSize: '11px',
                                opacity: selected ? 0.8 : 0.6,
                                flexShrink: 0,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {cat.count}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Nome do Produto */}
            <div>
              <label style={labelStyle}>Nome do Produto</label>
              <input
                type="text"
                placeholder="Ex: Esmalte em Gel Coleção Encanto Magnético"
                value={namePt}
                onChange={(e) => setNamePt(e.target.value)}
                required
                style={inputStyle}
              />
            </div>

            {/* Código Fornecedor & SKU Interno */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>Código / SKU</label>
                <input
                  type="text"
                  placeholder="Ex: RZJY-161"
                  value={supplierCode}
                  onChange={(e) => setSupplierCode(e.target.value)}
                  required
                  style={{ ...inputStyle, fontFamily: 'var(--font-mono)', fontWeight: 600 }}
                />
              </div>

              <div>
                <label style={labelStyle}>SKU Interno (opcional)</label>
                <input
                  type="text"
                  placeholder="Mesmo do código se vazio"
                  value={skuHelenbox}
                  onChange={(e) => setSkuHelenbox(e.target.value)}
                  style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
                />
              </div>
            </div>

            {/* Descrição curta (1 linha) + Tipo de Unidade */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>Descrição curta</label>
                <input
                  type="text"
                  placeholder="Ex: 15ml · Frasco individual"
                  value={shortDesc}
                  onChange={(e) => setShortDesc(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={labelStyle}>Unidade de Venda</label>
                <div style={{ position: 'relative' }}>
                  <select
                    value={unitLabel}
                    onChange={(e) => setUnitLabel(e.target.value)}
                    style={selectStyle}
                  >
                    {UNIT_LABEL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    color="var(--text-muted)"
                    style={{
                      position: 'absolute',
                      right: '11px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Cor (#) quando categoria for Esmalte */}
            {isEsmalte && (
              <div>
                <label style={labelStyle}>Cor / Numeração (#)</label>
                <input
                  type="text"
                  placeholder="Ex: #01, #33, A"
                  value={colorCode}
                  onChange={(e) => setColorCode(e.target.value)}
                  style={{ ...inputStyle, fontFamily: 'var(--font-mono)', fontWeight: 600 }}
                />
              </div>
            )}

            {/* Foto do Produto (galeria / câmera / arquivo) */}
            <div style={{ paddingTop: '4px' }}>
              <label style={labelStyle}>Foto do Produto</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '60px',
                    height: '60px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-surface)',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {imagePreview ? (
                    <img
                      src={imagePreview}
                      alt="Prévia do produto"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <ImageIcon size={22} color="var(--text-muted)" />
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      height: '38px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Camera size={14} />
                    <span>{imagePreview ? 'Trocar foto' : 'Adicionar foto'}</span>
                  </button>

                  {imagePreview && (
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      style={{
                        height: '38px',
                        padding: '0 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Códigos de Barras (EAN) */}
          <div style={cardStyle}>
            <h2 style={sectionTitleStyle}>Códigos de Barras (EAN)</h2>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>EAN Unidade / {unitLabel} (1 un)</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    placeholder="Ex: 6972760070118"
                    value={unitBarcodeInput}
                    onChange={(e) => setUnitBarcodeInput(e.target.value)}
                    style={{ ...inputStyle, flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setActiveScanTarget('UNIT')}
                    aria-label="Ler EAN unidade"
                    style={{
                      height: isMobile ? '44px' : '40px',
                      width: isMobile ? '44px' : 'auto',
                      padding: isMobile ? '0' : '0 13px',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'var(--helen-black)',
                      color: '#FFFFFF',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <Camera size={15} />
                    {!isMobile && <span>Ler</span>}
                  </button>
                </div>
              </div>

              <div>
                <label style={labelStyle}>
                  EAN {packSingular} ({unitsPerPack || '12'} un)
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    placeholder="Ex: 6972760800012"
                    value={packBarcodeInput}
                    onChange={(e) => setPackBarcodeInput(e.target.value)}
                    style={{ ...inputStyle, flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)' }}
                  />
                  <button
                    type="button"
                    onClick={() => setActiveScanTarget('PACK')}
                    aria-label={`Ler EAN ${packSingular.toLowerCase()}`}
                    style={{
                      height: isMobile ? '44px' : '40px',
                      width: isMobile ? '44px' : 'auto',
                      padding: isMobile ? '0' : '0 13px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <Camera size={15} />
                    {!isMobile && <span>Ler</span>}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* COLUNA DIREITA: Embalagem (Caixa/Pacote) & Estoque + Localização */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px', minWidth: 0 }}>
          {/* Card 3: Embalagem & Estoque (Caixa OU Pacote) */}
          <div style={cardStyle}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <h2 style={sectionTitleStyle}>Embalagem e Estoque</h2>

              {/* Seletor Caixa | Pacote */}
              <div
                style={{
                  display: 'inline-flex',
                  padding: '3px',
                  borderRadius: '10px',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-light)',
                  gap: '3px',
                }}
              >
                {(['CAIXA', 'PACOTE'] as PackMode[]).map((mode) => {
                  const active = packMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPackMode(mode)}
                      style={{
                        height: '30px',
                        padding: '0 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: active ? 'var(--helen-black)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--text-secondary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {mode === 'CAIXA' ? 'Caixa' : 'Pacote'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
              <div>
                <label style={labelStyle}>Qtd. {packPlural}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={packCount}
                  onChange={(e) => handlePackCountChange(e.target.value)}
                  style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }}
                />
              </div>

              <div>
                <label style={labelStyle}>Unid. / {packSingular}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={unitsPerPack}
                  onChange={(e) => handleUnitsPerPackChange(e.target.value)}
                  style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }}
                />
              </div>

              <div>
                <label style={labelStyle}>Estoque Total (Peças)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={stockUnits}
                  onChange={(e) => handleStockUnitsChange(e.target.value)}
                  style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}
                />
              </div>

              <div>
                <label style={labelStyle}>Nº {packMode === 'PACOTE' ? 'dos Pacotes' : 'das Caixas'}</label>
                <input
                  type="text"
                  placeholder="Opcional"
                  value={boxNumbers}
                  onChange={(e) => setBoxNumbers(e.target.value)}
                  style={inputStyle}
                />
              </div>
            </div>

            {packMode === 'CAIXA' && (
              <MonochromeToggle
                checked={isMixedBox}
                onToggle={setIsMixedBox}
                label="Possui caixa mista compartilhada"
              />
            )}

            <div style={{ height: '1px', background: 'var(--border-subtle)' }} />

            <MonochromeToggle
              checked={hasExpiry}
              onToggle={setHasExpiry}
              label="Controlar validade e lote"
            />

            {hasExpiry && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Validade</label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Lote</label>
                  <input
                    type="text"
                    placeholder="Ex: L2026-01"
                    value={lotNumber}
                    onChange={(e) => setLotNumber(e.target.value)}
                    style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Card 4: Localização no Galpão (Galpão -> Piso -> Rua) */}
          <div style={cardStyle}>
            <h2 style={sectionTitleStyle}>Localização no Galpão</h2>

            {/* Galpão */}
            <div>
              <label style={labelStyle}>Galpão</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {warehouses.map((wh) => {
                  const active = warehouseCode === wh.code;
                  return (
                    <button
                      key={wh.id}
                      type="button"
                      onClick={() => handleSelectWarehouse(wh.code)}
                      style={{
                        height: '36px',
                        padding: '0 13px',
                        borderRadius: '10px',
                        border: active ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: active ? 'var(--helen-black)' : 'var(--bg-card)',
                        color: active ? '#FFFFFF' : 'var(--text-primary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {shortWhLabel(wh.code, wh.name)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Piso / Andar */}
            <div>
              <label style={labelStyle}>Piso / Andar</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {availableFloors.map((fl) => {
                  const active = floorCode === fl.code;
                  return (
                    <button
                      key={fl.id}
                      type="button"
                      onClick={() => handleSelectFloor(fl.code)}
                      style={{
                        height: '36px',
                        padding: '0 13px',
                        borderRadius: '10px',
                        border: active ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                        background: active ? 'var(--helen-black)' : 'var(--bg-card)',
                        color: active ? '#FFFFFF' : 'var(--text-primary)',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {fl.name} ({fl.code})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rua */}
            <div>
              <label style={labelStyle}>Rua</label>
              <div style={{ position: 'relative' }}>
                <select
                  value={aisleCode}
                  onChange={(e) => setAisleCode(e.target.value)}
                  style={selectStyle}
                >
                  {availableAisles.map((a) => (
                    <option key={a.id} value={a.code}>
                      {a.name || `Rua ${a.code}`}
                      {a.description ? ` — ${a.description}` : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={15}
                  color="var(--text-muted)"
                  style={{
                    position: 'absolute',
                    right: '11px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    pointerEvents: 'none',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Barra inferior fixa no Mobile */}
      {isMobile && (
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))',
            zIndex: 45,
            background: 'var(--bg-card)',
            borderTop: '1px solid var(--border-light)',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            boxShadow: '0 -4px 16px rgba(15, 23, 42, 0.06)',
          }}
        >
          <button
            type="button"
            onClick={() => navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos')}
            disabled={isSubmitting}
            style={{
              flex: 1,
              height: '44px',
              borderRadius: '9999px',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-card)',
              color: 'var(--text-secondary)',
              fontSize: '14px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            style={{
              flex: 1.5,
              height: '44px',
              borderRadius: '9999px',
              border: 'none',
              background: 'var(--helen-black)',
              color: '#FFFFFF',
              fontSize: '14px',
              fontWeight: 600,
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
            }}
          >
            <Check size={16} />
            <span>{isSubmitting ? 'Salvando...' : 'Salvar Produto'}</span>
          </button>
        </div>
      )}

      {/* Leitor de câmera para EAN Unidade ou Caixa/Pacote */}
      <CameraBarcodeScannerModal
        isOpen={activeScanTarget !== null}
        mode="lookup"
        subtitle={
          activeScanTarget === 'PACK'
            ? `Ler EAN ${packSingular}`
            : `Ler EAN ${unitLabel}`
        }
        onDetected={handleCameraDetected}
        onClose={() => setActiveScanTarget(null)}
      />
    </div>
  );
};
