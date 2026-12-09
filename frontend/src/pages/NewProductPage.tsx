import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package,
  Barcode,
  MapPin,
  Box,
  Check,
  Upload,
  Image as ImageIcon,
  Trash2,
  Hash,
  Calendar,
  FileSpreadsheet,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../app/context/AppContext';
import { BackButton } from '../shared/ui/BackButton';
import type { Product, ProductVariant, ProductUom, InvoiceItem } from '../shared/types';
import { useViewport } from '../shared/hooks/useViewport';

function inferCategoryFromProductName(namePt: string): string {
  const n = namePt.toLowerCase();
  if (n.includes('esmalte') && !n.includes('expositor') && !n.includes('lenço') && !n.includes('algodão')) {
    return 'Esmalte';
  }
  if (n.includes('lixa') || n.includes('broca')) return 'Lixas & Brocas';
  if (n.includes('molde') || n.includes('tip') || n.includes('unha') || n.includes('cartela')) {
    return 'Moldes & Tips';
  }
  if (n.includes('lâmpada') || n.includes('lampada') || n.includes('cabine') || n.includes('ventilador')) {
    return 'Cabines & Equipamentos';
  }
  if (n.includes('perfume') || n.includes('óleo') || n.includes('oleo') || n.includes('gel')) {
    return 'Líquidos & Cuidados';
  }
  return 'Acessórios & Preparadores';
}

export const NewProductPage: React.FC = () => {
  const navigate = useNavigate();
  const { isMobile } = useViewport();
  const { addProduct, pendingInvoiceItems, setPendingInvoiceItems } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedQueueIdx, setSelectedQueueIdx] = useState(0);
  const cameFromInvoiceRef = useRef(pendingInvoiceItems.length > 0);
  const sourceInvoiceIdRef = useRef(pendingInvoiceItems[0]?.invoice_id || '');
  const getReturnInvoicePath = () =>
    sourceInvoiceIdRef.current ? `/invoices-cn/${sourceInvoiceIdRef.current}` : '/invoices-cn';

  const activeInvoiceItem: InvoiceItem | undefined =
    pendingInvoiceItems[Math.min(selectedQueueIdx, Math.max(0, pendingInvoiceItems.length - 1))];

  // 1. Dados do Produto
  const [category, setCategory] = useState('');
  const [namePt, setNamePt] = useState('');
  const [description, setDescription] = useState('');
  const [colorCode, setColorCode] = useState('');
  const [pieceType, setPieceType] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  // Verifica se categoria é esmalte (para exibir campo de cor)
  const isEsmalte = category.trim().toLowerCase().includes('esmalte');

  // 2. Caixa Master & Embalagens
  const [masterBoxQty, setMasterBoxQty] = useState<string>(''); // Peças por Cx Master
  const [masterBoxesCount, setMasterBoxesCount] = useState<string>(''); // Qtd de Caixas Master
  const [boxQty, setBoxQty] = useState<string>('');
  const [packageQty, setPackageQty] = useState<string>('');
  const [sellByUnit, setSellByUnit] = useState<boolean>(true);
  const [boxNumbers, setBoxNumbers] = useState<string>('');
  const [isMixedBox, setIsMixedBox] = useState<boolean>(false);
  const [invoiceExactPieces, setInvoiceExactPieces] = useState<number | null>(null);

  // 3. Validade & Lote
  const [hasExpiry, setHasExpiry] = useState<boolean>(false);
  const [expiryDate, setExpiryDate] = useState<string>('');
  const [lotNumber, setLotNumber] = useState<string>('');

  // 4. SKUs
  const [chineseSku, setChineseSku] = useState('');
  const [newSku, setNewSku] = useState('');

  // 5. Local onde vai ficar
  const [warehouse, setWarehouse] = useState('DEP1');
  const [aisle, setAisle] = useState('A');
  const [shelf, setShelf] = useState('01');
  const [level, setLevel] = useState('N1');

  // UI state
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Preencher automaticamente o formulário quando vier um produto novo da planilha de Invoice
  useEffect(() => {
    if (!activeInvoiceItem) return;
    cameFromInvoiceRef.current = true;
    if (activeInvoiceItem.invoice_id) {
      sourceInvoiceIdRef.current = activeInvoiceItem.invoice_id;
    }

    const inferredCat = inferCategoryFromProductName(activeInvoiceItem.translated_name_pt);
    setCategory(inferredCat);
    setNamePt(activeInvoiceItem.translated_name_pt);
    setDescription(
      [activeInvoiceItem.description_pt, activeInvoiceItem.packaging_info].filter(Boolean).join(' • ')
    );
    setPieceType(activeInvoiceItem.unit_label || 'Peça');
    setImagePreview(activeInvoiceItem.image_url || null);

    const perBox =
      activeInvoiceItem.units_per_box ||
      (activeInvoiceItem.master_boxes && activeInvoiceItem.master_boxes > 0
        ? Math.round(activeInvoiceItem.quantity_pcs / activeInvoiceItem.master_boxes)
        : activeInvoiceItem.quantity_pcs);

    setMasterBoxQty(perBox ? String(perBox) : '');
    setMasterBoxesCount(
      activeInvoiceItem.master_boxes !== undefined ? String(activeInvoiceItem.master_boxes) : '1'
    );
    setBoxQty(
      activeInvoiceItem.unit_label?.toLowerCase().includes('dúzia') ||
        activeInvoiceItem.unit_label?.toLowerCase().includes('duzia')
        ? '12'
        : ''
    );
    setPackageQty('');
    setChineseSku(activeInvoiceItem.supplier_code);
    setNewSku(activeInvoiceItem.supplier_code);
    setBoxNumbers(activeInvoiceItem.box_numbers || '');
    setIsMixedBox(Boolean(activeInvoiceItem.is_mixed_box));
    setInvoiceExactPieces(activeInvoiceItem.quantity_pcs);
  }, [activeInvoiceItem?.id, activeInvoiceItem?.supplier_code]);

  // Upload de Imagem real do computador
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setImagePreview(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveImage = () => {
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Cálculo visual amigável de caixinhas se ambos forem preenchidos
  const boxCalculationHint = () => {
    const total = parseFloat(masterBoxQty);
    const perBox = parseFloat(boxQty);
    if (total > 0 && perBox > 0) {
      const boxes = Math.floor(total / perBox);
      const rest = total % perBox;
      return `${boxes} boxes por caixa master${rest > 0 ? ` (+ ${rest} un avulsas)` : ''}`;
    }
    return null;
  };

  // Cálculo automático do total de peças
  const totalCalculationSummary = () => {
    const piecesPerBox = parseFloat(masterBoxQty) || 0;
    const countBoxes = parseFloat(masterBoxesCount) || 0;

    if (invoiceExactPieces && invoiceExactPieces > 0) {
      return `${invoiceExactPieces.toLocaleString('pt-BR')} peças da planilha (${countBoxes} cx próprias${
        isMixedBox ? ' + 1 mista' : ''
      })`;
    }

    if (piecesPerBox > 0 && countBoxes > 0) {
      const totalPieces = piecesPerBox * countBoxes;
      let text = `${countBoxes} cx master × ${piecesPerBox.toLocaleString('pt-BR')} un = ${totalPieces.toLocaleString('pt-BR')} peças no total`;

      const bQty = parseFloat(boxQty) || 0;
      if (bQty > 0) {
        const totalBoxes = Math.floor(totalPieces / bQty);
        text += ` • (${totalBoxes.toLocaleString('pt-BR')} boxes no total)`;
      }

      return text;
    }
    return null;
  };

  const buildProductObjectFromFields = (): Product & { variants: ProductVariant[] } => {
    const productId = `prod-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const finalSku = newSku.trim() || chineseSku.trim() || `HB-PRD-${Date.now().toString().slice(-5)}`;
    const finalName = namePt.trim() || 'Produto sem nome';
    const finalCategory = category.trim() || 'Diversos';

    const piecesPerBox = parseFloat(masterBoxQty) || 0;
    const countBoxes = parseFloat(masterBoxesCount) || 0;
    const calculatedUnits = piecesPerBox > 0 && countBoxes > 0 ? piecesPerBox * countBoxes : piecesPerBox;
    const totalUnits =
      invoiceExactPieces && invoiceExactPieces > 0 ? invoiceExactPieces : calculatedUnits;

    const uoms: ProductUom[] = [];

    if (sellByUnit) {
      uoms.push({
        id: `uom-${productId}-un`,
        variant_id: `var-${finalSku}`,
        uom_type: 'UN',
        description: pieceType.trim() ? `${pieceType.trim()} Individual` : 'Unidade Avulsa',
        multiplier: 1,
        barcode: `UN-${finalSku}`,
        is_default_sale: true,
      });
    }

    if (boxQty.trim() && parseFloat(boxQty) > 0) {
      const bQty = parseFloat(boxQty);
      uoms.push({
        id: `uom-${productId}-box`,
        variant_id: `var-${finalSku}`,
        uom_type: bQty === 12 ? 'DZ' : 'CX',
        description: `Box / Caixinha (${bQty} un)`,
        multiplier: bQty,
        barcode: `BOX-${finalSku}`,
        is_default_sale: false,
      });
    }

    if (packageQty.trim() && parseFloat(packageQty) > 0) {
      const pQty = parseFloat(packageQty);
      uoms.push({
        id: `uom-${productId}-pct`,
        variant_id: `var-${finalSku}`,
        uom_type: 'PCT',
        description: `Pacote (${pQty} un)`,
        multiplier: pQty,
        barcode: `PCT-${finalSku}`,
        is_default_sale: false,
      });
    }

    if (piecesPerBox > 0) {
      uoms.push({
        id: `uom-${productId}-cxm`,
        variant_id: `var-${finalSku}`,
        uom_type: 'CXM',
        description: `Caixa Fechada (${piecesPerBox} un)`,
        multiplier: piecesPerBox,
        barcode: `CXM-${finalSku}`,
        is_default_sale: false,
      });
    }

    const variants: ProductVariant[] = [
      {
        id: `var-${finalSku}`,
        product_id: productId,
        variant_sku: finalSku,
        aroma_flavor: description.trim() || finalName,
        color_code: isEsmalte && colorCode.trim() ? colorCode.trim() : undefined,
        color_name: isEsmalte && colorCode.trim() ? `Cor ${colorCode.trim()}` : undefined,
        volume: pieceType.trim() || 'Peça',
        packaging_info:
          activeInvoiceItem?.packaging_info ||
          `Cx Master: ${piecesPerBox || '0'} un (${countBoxes} cx) • Box: ${boxQty || '-'} • Pct: ${packageQty || '-'}`,
        unit_label: pieceType.trim() || 'Peça',
        qty_original: activeInvoiceItem?.qty_original ?? totalUnits,
        units_per_box: piecesPerBox || undefined,
        boxes_count: countBoxes,
        is_mixed_box: isMixedBox,
        box_numbers: boxNumbers.trim() || undefined,
        stock_units: totalUnits,
        warehouse_code: warehouse,
        aisle,
        shelf,
        level,
        image_url: imagePreview || '/products/CMJD-001PK.jpg',
        uoms,
      },
    ];

    return {
      id: productId,
      sku_helenbox: finalSku,
      supplier_code: chineseSku.trim() || finalSku,
      name_pt: finalName,
      brand: 'Helen Color',
      category: finalCategory,
      has_expiry: hasExpiry,
      image_url: imagePreview || '/products/CMJD-001PK.jpg',
      variants_count: 1,
      total_stock_units: totalUnits,
      location_summary: `${warehouse === 'DEP1' ? 'Galpão 1' : 'Galpão 2'} • Rua ${aisle}-${shelf}`,
      created_at: new Date().toLocaleDateString('pt-BR'),
      variants,
    };
  };

  // Salvar Produto Atual (e avançar para o próximo da fila da Invoice, se houver)
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const remainingBeforeSave = pendingInvoiceItems.length;
    const newProduct = buildProductObjectFromFields();

    setIsSubmitting(true);
    addProduct(newProduct, { fromPendingInvoice: cameFromInvoiceRef.current });

    if (remainingBeforeSave > 1) {
      setSelectedQueueIdx(0);
      setSuccessMsg(
        `SKU "${newProduct.sku_helenbox}" cadastrado no catálogo! Carregando próximo produto novo (${
          remainingBeforeSave - 1
        } restante${remainingBeforeSave - 1 > 1 ? 's' : ''})...`
      );
      setTimeout(() => {
        setIsSubmitting(false);
        setSuccessMsg('');
      }, 650);
    } else {
      setSuccessMsg(
        cameFromInvoiceRef.current
          ? `Produtos novos cadastrados no catálogo! Voltando ao Invoice para você conferir e confirmar a alimentação do estoque...`
          : `Produto "${newProduct.name_pt}" (${newProduct.sku_helenbox}) cadastrado com sucesso!`
      );
      setTimeout(() => {
        navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos');
      }, 900);
    }
  };

  // Cadastrar todos os produtos restantes da fila da Invoice de uma só vez
  const handleRegisterAllRemainingFromQueue = () => {
    if (pendingInvoiceItems.length === 0) return;
    setIsSubmitting(true);

    pendingInvoiceItems.forEach((item, idx) => {
      const productId = `prod-custom-${Date.now()}-${idx}`;
      const finalSku = item.supplier_code.trim();
      const finalName = item.translated_name_pt.trim() || finalSku;
      const finalCategory = inferCategoryFromProductName(finalName);
      const totalUnits = item.quantity_pcs || 0;
      const piecesPerBox = item.units_per_box || totalUnits;

      const uoms: ProductUom[] = [
        {
          id: `uom-${productId}-un`,
          variant_id: `var-${finalSku}`,
          uom_type: item.unit_label?.toLowerCase().includes('dúzia') ? 'DZ' : 'UN',
          description: `${item.unit_label || 'Peça'} Padrão`,
          multiplier: item.unit_label?.toLowerCase().includes('dúzia') ? 12 : 1,
          barcode: `UN-${finalSku}`,
          is_default_sale: true,
        },
      ];

      if (piecesPerBox > 0) {
        uoms.push({
          id: `uom-${productId}-cxm`,
          variant_id: `var-${finalSku}`,
          uom_type: 'CXM',
          description: `Caixa Fechada (${piecesPerBox} un)`,
          multiplier: piecesPerBox,
          barcode: `CXM-${finalSku}`,
          is_default_sale: false,
        });
      }

      const prod: Product & { variants: ProductVariant[] } = {
        id: productId,
        sku_helenbox: finalSku,
        supplier_code: finalSku,
        name_pt: finalName,
        brand: 'Helen Color',
        category: finalCategory,
        has_expiry: false,
        image_url: item.image_url || `/products/${finalSku.replace(/\s+/g, '_')}.jpg`,
        variants_count: 1,
        total_stock_units: totalUnits,
        location_summary: `${warehouse === 'DEP1' ? 'Galpão 1' : 'Galpão 2'} • Rua ${aisle}-${shelf}`,
        created_at: new Date().toLocaleDateString('pt-BR'),
        variants: [
          {
            id: `var-${finalSku}`,
            product_id: productId,
            variant_sku: finalSku,
            aroma_flavor: item.description_pt || finalName,
            volume: item.unit_label || 'Peça',
            packaging_info: item.packaging_info,
            unit_label: item.unit_label || 'Peça',
            qty_original: item.qty_original ?? totalUnits,
            units_per_box: item.units_per_box,
            boxes_count: item.master_boxes ?? 0,
            is_mixed_box: item.is_mixed_box,
            box_numbers: item.box_numbers,
            stock_units: totalUnits,
            warehouse_code: warehouse,
            aisle,
            shelf,
            level,
            image_url: item.image_url || `/products/${finalSku.replace(/\s+/g, '_')}.jpg`,
            uoms,
          },
        ],
      };

      addProduct(prod, { fromPendingInvoice: true });
    });

    setPendingInvoiceItems([]);
    setSuccessMsg(
      `${pendingInvoiceItems.length} novos SKUs cadastrados no catálogo! Voltando ao Invoice para você conferir e confirmar a alimentação do estoque...`
    );
    setTimeout(() => {
      navigate(getReturnInvoicePath());
    }, 900);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '880px', margin: '0 auto', width: '100%', textAlign: 'left' }}>
      
      {/* 1. Header do Topo */}
      <div
        className="card"
        style={{
          padding: isMobile ? '14px' : '18px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          borderRadius: isMobile ? '12px' : '16px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-hover)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'left' }}>
          {!isMobile && <BackButton onClick={() => navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos')} />}
          <div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', textAlign: 'left' }}>
              {pendingInvoiceItems.length > 0
                ? `INVOICE / CADASTRO AUTOMÁTICO DE SKU NOVO (${pendingInvoiceItems.length} PENDENTE${
                    pendingInvoiceItems.length > 1 ? 'S' : ''
                  })`
                : 'PRODUTOS / NOVO CADASTRO'}
            </div>
            <h1 style={{ fontSize: isMobile ? '18px' : '22px', fontWeight: 800, margin: '2px 0 0', color: 'var(--text-primary)', textAlign: 'left' }}>
              {pendingInvoiceItems.length > 0 ? 'Cadastrar Produto Novo do Invoice' : 'Cadastrar Produto'}
            </h1>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos')}
            disabled={isSubmitting}
            style={{ flex: isMobile ? 1 : 'initial', justifyContent: 'center' }}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={isSubmitting}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', flex: isMobile ? 1.5 : 'initial' }}
          >
            <Check size={16} />
            <span>
              {isSubmitting
                ? 'Salvando...'
                : pendingInvoiceItems.length > 1
                ? 'Salvar e Ir para o Próximo'
                : 'Salvar Produto'}
            </span>
          </button>
        </div>
      </div>

      {/* Painel da Fila de Produtos Novos vindos da Planilha de Invoice */}
      {pendingInvoiceItems.length > 0 && (
        <div
          className="card"
          style={{
            padding: '18px 22px',
            borderRadius: '16px',
            background: 'var(--bg-card)',
            border: '1.5px solid var(--helen-red)',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'var(--helen-red-subtle)',
                  color: 'var(--helen-red)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <FileSpreadsheet size={18} />
              </div>
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  SKUs Novos Importados da Planilha ({pendingInvoiceItems.length} pendente
                  {pendingInvoiceItems.length > 1 ? 's' : ''})
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                  Os dados da planilha já foram preenchidos abaixo automaticamente para evitar retrabalho manual.
                </div>
              </div>
            </div>

            {pendingInvoiceItems.length > 1 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRegisterAllRemainingFromQueue}
                disabled={isSubmitting}
                style={{
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '7px 14px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Sparkles size={14} color="var(--helen-red)" />
                <span>Cadastrar Todos os {pendingInvoiceItems.length} SKUs de Uma Vez</span>
              </button>
            )}
          </div>

          {/* Pílulas dos SKUs na fila */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {pendingInvoiceItems.map((item, idx) => {
              const isCurrent = idx === Math.min(selectedQueueIdx, pendingInvoiceItems.length - 1);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedQueueIdx(idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '6px 12px 6px 8px',
                    borderRadius: '10px',
                    border: isCurrent ? '1.5px solid var(--helen-red)' : '1px solid var(--border-light)',
                    background: isCurrent ? 'var(--bg-surface-hover)' : 'var(--bg-surface)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {item.image_url && (
                    <img
                      src={item.image_url}
                      alt={item.supplier_code}
                      style={{ width: '28px', height: '28px', borderRadius: '6px', objectFit: 'cover' }}
                    />
                  )}
                  <div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '11.5px',
                        fontWeight: 800,
                        color: isCurrent ? 'var(--helen-red)' : 'var(--text-primary)',
                      }}
                    >
                      {item.supplier_code}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      {item.translated_name_pt} • {item.quantity_pcs.toLocaleString('pt-BR')} pç
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Notificação de Sucesso */}
      {successMsg && (
        <div
          style={{
            background: 'var(--color-success-bg)',
            color: 'var(--color-success)',
            border: '1px solid var(--color-success-border)',
            borderRadius: 'var(--radius-md)',
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontWeight: 700,
            fontSize: '13.5px',
            textAlign: 'left',
          }}
        >
          <Check size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Formulário Principal */}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', textAlign: 'left' }}>
        
        {/* Bloco 1: Dados do Produto */}
        <div className="card" style={{ padding: '24px 28px', borderRadius: '16px', background: 'var(--bg-card)', border: '1px solid var(--border-hover)' }}>
          
          {/* Cabeçalho do Card */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', borderBottom: '1px solid var(--border-light)', paddingBottom: '14px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--helen-red-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--helen-red)', flexShrink: 0 }}>
              <Package size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-primary)', textAlign: 'left' }}>
                Dados do Produto
              </h2>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textAlign: 'left', marginTop: '1px' }}>
                Identificação básica do item no catálogo Helen Color
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
            
            {/* Categoria */}
            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Categoria:
              </label>
              <input
                type="text"
                list="category-suggestions"
                placeholder="Ex: Esmalte, Gel Construtor, Lixas & Brocas, Cabines & Equipamentos..."
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  textAlign: 'left',
                }}
              />
              <datalist id="category-suggestions">
                <option value="Esmalte" />
                <option value="Gel Construtor" />
                <option value="Lixas & Brocas" />
                <option value="Moldes & Tips" />
                <option value="Cabines & Equipamentos" />
                <option value="Acessórios & Preparadores" />
                <option value="Líquidos & Cuidados" />
                <option value="Kits & Coleções" />
              </datalist>
            </div>

            {/* Produto (Nome) */}
            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Produto:
              </label>
              <input
                type="text"
                placeholder="Ex: Esmalte em Gel Helen Color Coleção Nude"
                value={namePt}
                onChange={(e) => setNamePt(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  textAlign: 'left',
                }}
              />
            </div>

            {/* Descrição */}
            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Descrição & Embalagem:
              </label>
              <textarea
                placeholder="Ex: Secagem em cabine LED/UV, alta cobertura, durabilidade prolongada..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontFamily: 'var(--font-sans)',
                  resize: 'vertical',
                  textAlign: 'left',
                }}
              />
            </div>

            {/* Cor (# da Cor) - exibido após a Descrição quando for Esmalte */}
            {isEsmalte && (
              <div
                style={{
                  textAlign: 'left',
                  background: 'var(--bg-surface-hover)',
                  padding: '14px 16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-hover)',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  <Hash size={14} color="var(--helen-red)" />
                  <span>Cor (# da Cor do Esmalte):</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: #01, #50, #861..."
                  value={colorCode}
                  onChange={(e) => setColorCode(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    textAlign: 'left',
                  }}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', textAlign: 'left' }}>
                  Digite a hashtag do tom do esmalte para identificação visual e pedidos
                </span>
              </div>
            )}

            {/* Tipo de Peça */}
            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Tipo de Peça (Unid.):
              </label>
              <input
                type="text"
                list="piecetype-suggestions"
                placeholder="Ex: Peça, Dúzia, Pacote, Frasco..."
                value={pieceType}
                onChange={(e) => setPieceType(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  textAlign: 'left',
                }}
              />
              <datalist id="piecetype-suggestions">
                <option value="Peça" />
                <option value="Dúzia" />
                <option value="Pacote" />
                <option value="Frasco" />
                <option value="Pote" />
                <option value="Unidade" />
              </datalist>
            </div>

            {/* Imagem do Produto */}
            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Imagem do Produto:
              </label>

              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />

              {imagePreview ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px',
                    padding: '14px 16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-hover)',
                    border: '1px solid var(--border-hover)',
                    textAlign: 'left',
                  }}
                >
                  <img
                    src={imagePreview}
                    alt="Prévia do Produto"
                    style={{
                      width: '76px',
                      height: '76px',
                      objectFit: 'cover',
                      borderRadius: '10px',
                      border: '1px solid var(--border-hover)',
                    }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', textAlign: 'left' }}>
                    <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--color-success)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Check size={14} />
                      <span>Imagem carregada pronta para salvar</span>
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="btn btn-secondary btn-sm"
                        style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
                      >
                        <Upload size={13} />
                        <span>Trocar Imagem</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveImage}
                        className="btn btn-danger btn-sm"
                        style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
                      >
                        <Trash2 size={13} />
                        <span>Remover</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    width: '100%',
                    padding: '22px',
                    borderRadius: 'var(--radius-md)',
                    border: '2px dashed var(--border-hover)',
                    background: 'var(--bg-surface-hover)',
                    cursor: 'pointer',
                    color: 'var(--text-secondary)',
                    fontWeight: 700,
                    fontSize: '13px',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'var(--helen-red)';
                    e.currentTarget.style.color = 'var(--helen-red)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'var(--border-hover)';
                    e.currentTarget.style.color = 'var(--text-secondary)';
                  }}
                >
                  <ImageIcon size={18} />
                  <span>Carregar Imagem do Produto</span>
                </button>
              )}
            </div>

          </div>
        </div>

        {/* Bloco 2: Caixa Master & Embalagens */}
        <div className="card" style={{ padding: '24px 28px', borderRadius: '16px', background: 'var(--bg-card)', border: '1px solid var(--border-hover)' }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', borderBottom: '1px solid var(--border-light)', paddingBottom: '14px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--helen-red-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--helen-red)', flexShrink: 0 }}>
              <Box size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-primary)', textAlign: 'left' }}>
                Caixa Master & Embalagens
              </h2>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textAlign: 'left', marginTop: '1px' }}>
                Defina a quantidade de peças da caixa, numeração das caixas e embalagens fracionadas
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
            
            {/* Linha 1: Peças por Caixa Master + Qtd de Caixas Master */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '16px', alignItems: 'flex-start' }}>
              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Un. por Caixa Master:
                </label>
                <input
                  type="number"
                  placeholder="Ex: 120, 240, 500..."
                  value={masterBoxQty}
                  onChange={(e) => {
                    setMasterBoxQty(e.target.value);
                    setInvoiceExactPieces(null);
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '14px',
                    fontWeight: 700,
                    textAlign: 'left',
                  }}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', textAlign: 'left' }}>
                  Total de peças dentro de 1 caixa fechada
                </span>
              </div>

              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Quantidade de Caixas (Caixas próprias):
                </label>
                <input
                  type="number"
                  placeholder="Ex: 5, 10, 20 caixas..."
                  value={masterBoxesCount}
                  onChange={(e) => {
                    setMasterBoxesCount(e.target.value);
                    setInvoiceExactPieces(null);
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '14px',
                    fontWeight: 700,
                    textAlign: 'left',
                  }}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', textAlign: 'left' }}>
                  Quantas caixas próprias chegaram no container
                </span>
              </div>
            </div>

            {/* Linha 2: Box e Pacote editáveis lado a lado */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '16px' }}>
              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Box / Dúzia (Quantidade editável):
                </label>
                <input
                  type="number"
                  placeholder="Ex: 12 un por caixinha"
                  value={boxQty}
                  onChange={(e) => setBoxQty(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13.5px',
                    textAlign: 'left',
                  }}
                />
                {boxCalculationHint() && (
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '4px', display: 'block', textAlign: 'left' }}>
                    ↳ {boxCalculationHint()}
                  </span>
                )}
              </div>

              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Nº das Caixas no Container:
                </label>
                <input
                  type="text"
                  placeholder="Ex: 292-296 ou 17, 18, 19"
                  value={boxNumbers}
                  onChange={(e) => setBoxNumbers(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13.5px',
                    fontFamily: 'var(--font-mono)',
                    textAlign: 'left',
                  }}
                />
              </div>
            </div>

            {/* Linha 3: Opções Por Unidade e Caixa Mista */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', textAlign: 'left', paddingTop: '4px', borderTop: '1px dashed var(--border-light)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={sellByUnit}
                  onChange={(e) => setSellByUnit(e.target.checked)}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <span>Por Unidade (Permitir movimentação e venda avulsa por peça)</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={isMixedBox}
                  onChange={(e) => setIsMixedBox(e.target.checked)}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <span>Possui Caixa Mista (+ 1 mista compartilhada)</span>
              </label>
            </div>

            {/* Linha 4: Cálculo Automático do Total de Peças */}
            {totalCalculationSummary() && (
              <div
                style={{
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-hover)',
                  borderRadius: 'var(--radius-md)',
                  padding: '12px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  textAlign: 'left',
                  marginTop: '4px',
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Total a Alimentar no Sistema:
                </span>
                <span style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {totalCalculationSummary()}
                </span>
              </div>
            )}

          </div>
        </div>

        {/* Bloco 3: Validade & Lote */}
        <div className="card" style={{ padding: '24px 28px', borderRadius: '16px', background: 'var(--bg-card)', border: '1px solid var(--border-hover)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: hasExpiry ? '18px' : '0', borderBottom: hasExpiry ? '1px solid var(--border-light)' : 'none', paddingBottom: hasExpiry ? '14px' : '0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--bg-surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-primary)', flexShrink: 0 }}>
                <Calendar size={18} />
              </div>
              <div>
                <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-primary)', textAlign: 'left' }}>
                  Validade & Lote
                </h2>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textAlign: 'left', marginTop: '1px' }}>
                  Controle de data de validade e lote do produto
                </span>
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={hasExpiry}
                onChange={(e) => setHasExpiry(e.target.checked)}
                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
              />
              <span>Produto possui validade</span>
            </label>
          </div>

          {hasExpiry && (
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '16px', textAlign: 'left', marginTop: '14px' }}>
              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Data de Validade (Mês/Ano ou DD/MM/AAAA):
                </label>
                <input
                  type="text"
                  placeholder="Ex: 10/2028 ou 31/10/2028"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13.5px',
                    fontFamily: 'var(--font-mono)',
                    textAlign: 'left',
                  }}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', textAlign: 'left' }}>
                  Data de validade registrada na embalagem
                </span>
              </div>

              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Lote do Fabricante:
                </label>
                <input
                  type="text"
                  placeholder="Ex: LOTE-202610-01"
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-hover)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '13.5px',
                    fontFamily: 'var(--font-mono)',
                    textAlign: 'left',
                  }}
                />
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', textAlign: 'left' }}>
                  Código do lote impresso na embalagem ou fatura
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Bloco 4: SKUs (Código da Planilha ao lado do SKU HelenBox) */}
        <div className="card" style={{ padding: '24px 28px', borderRadius: '16px', background: 'var(--bg-card)', border: '1px solid var(--border-hover)' }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', borderBottom: '1px solid var(--border-light)', paddingBottom: '14px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--helen-red-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--helen-red)', flexShrink: 0 }}>
              <Barcode size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-primary)', textAlign: 'left' }}>
                Código da Planilha (SKU) & SKU HelenBox
              </h2>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textAlign: 'left', marginTop: '1px' }}>
                O sistema reconhece este código automaticamente ao importar próximas planilhas de Invoice
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '18px', textAlign: 'left' }}>
            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Código na Planilha (Fornecedor / Invoice):
              </label>
              <input
                type="text"
                placeholder="Ex: HCMJ-01, CGJ-1503..."
                value={chineseSku}
                onChange={(e) => setChineseSku(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 700,
                  textAlign: 'left',
                }}
              />
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', textAlign: 'left' }}>
                Usado para identificar e alimentar o produto automaticamente nas invoices
              </span>
            </div>

            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                SKU no Sistema (HelenBox):
              </label>
              <input
                type="text"
                placeholder="Ex: HB-ESM-001 ou igual ao código..."
                value={newSku}
                onChange={(e) => setNewSku(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13.5px',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 700,
                  textAlign: 'left',
                }}
              />
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block', textAlign: 'left' }}>
                Código interno do sistema HelenBox para estocagem e bipagem
              </span>
            </div>
          </div>
        </div>

        {/* Bloco 5: Local onde vai ficar (Alocação) */}
        <div className="card" style={{ padding: '24px 28px', borderRadius: '16px', background: 'var(--bg-card)', border: '1px solid var(--border-hover)' }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px', borderBottom: '1px solid var(--border-light)', paddingBottom: '14px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--helen-red-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--helen-red)', flexShrink: 0 }}>
              <MapPin size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-primary)', textAlign: 'left' }}>
                Local onde vai ficar
              </h2>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'block', textAlign: 'left', marginTop: '1px' }}>
                Endereçamento físico de armazenamento no galpão
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: '14px', textAlign: 'left' }}>
            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Galpão:
              </label>
              <input
                type="text"
                list="warehouse-suggestions"
                placeholder="DEP1"
                value={warehouse}
                onChange={(e) => setWarehouse(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontWeight: 700,
                  textAlign: 'left',
                }}
              />
              <datalist id="warehouse-suggestions">
                <option value="DEP1" />
                <option value="DEP2" />
              </datalist>
            </div>

            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Rua:
              </label>
              <input
                type="text"
                placeholder="Ex: A, B, R01..."
                value={aisle}
                onChange={(e) => setAisle(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontWeight: 700,
                  textAlign: 'left',
                }}
              />
            </div>

            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Prateleira:
              </label>
              <input
                type="text"
                placeholder="Ex: 01, 02..."
                value={shelf}
                onChange={(e) => setShelf(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontWeight: 700,
                  textAlign: 'left',
                }}
              />
            </div>

            <div style={{ textAlign: 'left' }}>
              <label style={{ display: 'block', textAlign: 'left', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Nível:
              </label>
              <input
                type="text"
                placeholder="Ex: N1, N2..."
                value={level}
                onChange={(e) => setLevel(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hover)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  fontWeight: 700,
                  textAlign: 'left',
                }}
              />
            </div>
          </div>
        </div>

        {/* Botões Finais de Ação */}
        <div
          className="card"
          style={{
            padding: isMobile ? '14px' : '18px 24px',
            display: 'flex',
            flexDirection: isMobile ? 'column-reverse' : 'row',
            alignItems: isMobile ? 'stretch' : 'center',
            justifyContent: 'space-between',
            gap: '10px',
            borderRadius: isMobile ? '12px' : '16px',
            marginBottom: isMobile ? '12px' : '40px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-hover)',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(cameFromInvoiceRef.current ? getReturnInvoicePath() : '/produtos')}
            disabled={isSubmitting}
          >
            Cancelar e Voltar
          </button>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={isSubmitting}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px', fontSize: '13.5px' }}
          >
            <Check size={18} />
            <span>
              {isSubmitting
                ? 'Salvando...'
                : pendingInvoiceItems.length > 1
                ? `Salvar e Próximo (${pendingInvoiceItems.length - 1} restante${
                    pendingInvoiceItems.length - 1 > 1 ? 's' : ''
                  })`
                : 'Salvar Produto no HelenBox'}
            </span>
            {pendingInvoiceItems.length > 1 && <ArrowRight size={16} />}
          </button>
        </div>
      </form>
    </div>
  );
};
