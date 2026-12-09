import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Receipt,
  Upload,
  Webhook,
  Check,
  Copy,
  Trash2,
  Link2,
  AlertCircle,
  FileText,
  Play,
  Plus,
} from 'lucide-react';
import { BackButton } from '../../shared/ui/BackButton';
import { useViewport } from '../../shared/hooks/useViewport';
import type { Order, Product, ProductVariant, UomType } from '../../shared/types';
import {
  parseKyteReceiptText,
  parseKyteCsv,
  extractTextFromKytePdf,
  buildHelenBoxOrderFromKyte,
  formatBrCurrency,
  KYTE_SAMPLE_RECEIPT,
  type ParsedKyteOrder,
  type ParsedKyteLine,
} from '../../shared/lib/kyteReceiptParser';

interface KyteImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: (Product & { variants: ProductVariant[] })[];
  onImportOrders: (
    orders: Order[],
    sourceLabel: string
  ) => void;
}

type ModalTab = 'TEXT' | 'FILE' | 'WEBHOOK';

const WEBHOOK_URL_KEY = 'helenbox_kyte_webhook_url';
const WEBHOOK_SECRET_KEY = 'helenbox_kyte_webhook_secret';

export const KyteImportModal: React.FC<KyteImportModalProps> = ({
  isOpen,
  onClose,
  products,
  onImportOrders,
}) => {
  const { isMobile } = useViewport();
  const [activeTab, setActiveTab] = useState<ModalTab>('TEXT');
  const [rawText, setRawText] = useState('');
  const [parsedOrder, setParsedOrder] = useState<ParsedKyteOrder | null>(null);
  const [csvOrders, setCsvOrders] = useState<ParsedKyteOrder[]>([]);
  const [fileStatus, setFileStatus] = useState<{ type: 'idle' | 'loading' | 'error' | 'ok'; message?: string }>({
    type: 'idle',
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [webhookUrl, setWebhookUrl] = useState<string>(
    () =>
      localStorage.getItem(WEBHOOK_URL_KEY) ||
      'https://SEU-PROJETO.supabase.co/functions/v1/kyte-webhook'
  );
  const [webhookSecret, setWebhookSecret] = useState<string>(
    () => localStorage.getItem(WEBHOOK_SECRET_KEY) || 'hb_kyte_live_9f4a2e8c1b7d'
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Flatten variants for quick manual catalog linking
  const catalogOptions = useMemo(() => {
    const list: {
      variantId: string;
      productId: string;
      sku: string;
      label: string;
      productName: string;
      locationCode: string;
      warehouseCode: string;
      hexColor?: string;
      collectionCode?: string;
      colorCode?: string;
    }[] = [];

    for (const p of products) {
      for (const v of p.variants) {
        const wh = v.warehouse_code || 'DEP1';
        const loc = v.aisle
          ? `${wh}-${v.aisle.startsWith('R') ? v.aisle : `R${v.aisle}`}${v.shelf ? `-P${v.shelf}` : ''}${v.level ? `-${v.level}` : ''}`
          : p.location_summary || `${wh}-GERAL`;
        list.push({
          variantId: v.id,
          productId: p.id,
          sku: v.variant_sku,
          productName: p.name_pt,
          label: `${p.supplier_code || v.variant_sku} — ${p.name_pt}${v.collection_code ? ` ${v.collection_code}` : ''}${v.color_code ? ` ${v.color_code}` : ''}`,
          locationCode: loc,
          warehouseCode: wh,
          hexColor: v.hex_color,
          collectionCode: v.collection_code,
          colorCode: v.color_code,
        });
      }
    }
    return list;
  }, [products]);

  if (!isOpen) return null;

  const handleTextChange = (value: string) => {
    setRawText(value);
    if (!value.trim()) {
      setParsedOrder(null);
      return;
    }
    const parsed = parseKyteReceiptText(value, products);
    setParsedOrder(parsed);
  };

  const handleLoadSample = () => {
    handleTextChange(KYTE_SAMPLE_RECEIPT);
  };

  const handleUpdateLine = (tempId: string, patch: Partial<ParsedKyteLine>) => {
    setParsedOrder((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((it) => (it.tempId === tempId ? { ...it, ...patch } : it)),
      };
    });
  };

  const handleLinkVariant = (tempId: string, variantId: string) => {
    const opt = catalogOptions.find((o) => o.variantId === variantId);
    if (!opt) {
      handleUpdateLine(tempId, {
        matchedProductId: undefined,
        matchedVariantId: undefined,
        matchedSku: undefined,
        matchedProductName: undefined,
        matchedLocationCode: undefined,
        matchConfidence: 'UNMATCHED',
      });
      return;
    }
    handleUpdateLine(tempId, {
      matchedProductId: opt.productId,
      matchedVariantId: opt.variantId,
      matchedSku: opt.sku,
      matchedProductName: opt.productName,
      matchedLocationCode: opt.locationCode,
      matchedWarehouseCode: opt.warehouseCode,
      matchedHexColor: opt.hexColor,
      collectionCode: opt.collectionCode,
      colorCode: opt.colorCode,
      matchConfidence: 'EXACT_CODE',
    });
  };

  const handleRemoveLine = (tempId: string) => {
    setParsedOrder((prev) => {
      if (!prev) return prev;
      return { ...prev, items: prev.items.filter((it) => it.tempId !== tempId) };
    });
  };

  const handleAddEmptyLine = () => {
    setParsedOrder((prev) => {
      const base: ParsedKyteOrder = prev || {
        orderNumber: `KYTE-#${Math.floor(5400 + Math.random() * 500)}`,
        customerName: 'Cliente Kyte',
        dateLabel: 'Hoje',
        rawText: '',
        items: [],
      };
      return {
        ...base,
        items: [
          ...base.items,
          {
            tempId: `kyte-manual-${Date.now()}`,
            rawLine: '',
            quantity: 1,
            uom: 'UN',
            productName: 'Novo item Kyte',
            matchConfidence: 'UNMATCHED',
          },
        ],
      };
    });
  };

  const handleConfirmSingleOrder = () => {
    if (!parsedOrder || parsedOrder.items.length === 0) return;
    const order = buildHelenBoxOrderFromKyte(parsedOrder, 'KYTE_RECEIPT');
    onImportOrders([order], `Recibo ${order.order_number} (${order.customer_name})`);
    setRawText('');
    setParsedOrder(null);
    onClose();
  };

  const handleFileUpload = async (file: File) => {
    setFileStatus({ type: 'loading', message: `Lendo ${file.name}...` });
    setCsvOrders([]);

    try {
      const ext = file.name.toLowerCase().split('.').pop();

      if (ext === 'csv') {
        const text = await file.text();
        const orders = parseKyteCsv(text, products);
        if (orders.length === 0) {
          setFileStatus({
            type: 'error',
            message: 'Nenhum pedido encontrado neste CSV. Verifique se contém colunas de produto e quantidade.',
          });
          return;
        }
        setCsvOrders(orders);
        setFileStatus({
          type: 'ok',
          message: `${orders.length} ${orders.length === 1 ? 'pedido identificado' : 'pedidos identificados'} no CSV do Kyte.`,
        });
      } else if (ext === 'txt') {
        const text = await file.text();
        handleTextChange(text);
        setActiveTab('TEXT');
        setFileStatus({ type: 'idle' });
      } else if (ext === 'pdf') {
        const extracted = await extractTextFromKytePdf(file);
        if (!extracted || extracted.length < 15) {
          setFileStatus({
            type: 'error',
            message:
              'Este PDF parece ser uma imagem escaneada sem camada de texto. Copie o texto do recibo no Kyte Web ou use o Webhook do Flowseller.',
          });
          return;
        }
        handleTextChange(extracted);
        setActiveTab('TEXT');
        setFileStatus({ type: 'idle' });
      } else {
        setFileStatus({
          type: 'error',
          message: 'Formato não suportado. Envie um arquivo .pdf, .csv ou .txt exportado do Kyte.',
        });
      }
    } catch {
      setFileStatus({
        type: 'error',
        message: 'Não foi possível ler o arquivo selecionado. Tente colar o texto do recibo na aba anterior.',
      });
    }
  };

  const handleConfirmCsvOrders = () => {
    if (csvOrders.length === 0) return;
    const orders = csvOrders.map((o) => buildHelenBoxOrderFromKyte(o, 'KYTE_CSV'));
    onImportOrders(orders, `${orders.length} pedido(s) via CSV Kyte`);
    setCsvOrders([]);
    setFileStatus({ type: 'idle' });
    onClose();
  };

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSaveWebhookConfig = (url: string, secret: string) => {
    setWebhookUrl(url);
    setWebhookSecret(secret);
    localStorage.setItem(WEBHOOK_URL_KEY, url);
    localStorage.setItem(WEBHOOK_SECRET_KEY, secret);
  };

  const webhookSamplePayload = JSON.stringify(
    {
      source: 'FLOWSELLER',
      sender_name: 'Andreza Witzoreki',
      sender_phone: '(11) 99124-5508',
      seller_name: 'Gabriela',
      message: KYTE_SAMPLE_RECEIPT,
    },
    null,
    2
  );

  const handleSimulateWebhook = () => {
    const parsed = parseKyteReceiptText(KYTE_SAMPLE_RECEIPT, products);
    parsed.orderNumber = `KYTE-#${Math.floor(5350 + Math.random() * 140)}`;
    const order = buildHelenBoxOrderFromKyte(parsed, 'FLOWSELLER_WEBHOOK');
    onImportOrders([order], `Webhook Flowseller/Kyte (${order.order_number})`);
    onClose();
  };

  const matchedCount = parsedOrder
    ? parsedOrder.items.filter((i) => i.matchConfidence !== 'UNMATCHED').length
    : 0;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(17, 24, 39, 0.45)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1050,
        padding: isMobile ? '0' : '20px',
      }}
    >
      <div
        className={isMobile ? 'hb-mobile-fullscreen' : undefined}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: isMobile ? '100%' : '780px',
          maxHeight: isMobile ? '100dvh' : '88vh',
          height: isMobile ? '100dvh' : 'auto',
          background: 'var(--bg-card)',
          border: isMobile ? 'none' : '1px solid var(--border-light)',
          borderRadius: isMobile ? '0' : '16px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: isMobile ? 'none' : '0 20px 50px rgba(0,0,0,0.16)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: isMobile ? '12px 16px' : '18px 22px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            {isMobile ? (
              <BackButton variant="icon" onClick={onClose} ariaLabel="Voltar" />
            ) : (
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '8px',
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-primary)',
                  flexShrink: 0,
                }}
              >
                <Receipt size={17} />
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                Importar Kyte
              </h2>
              {!isMobile && (
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Importe recibos do Kyte ou conecte o webhook do Flowseller direto na esteira
                </span>
              )}
            </div>
          </div>

          {!isMobile && (
            <button
              type="button"
              onClick={onClose}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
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
              <X size={16} />
            </button>
          )}
        </div>

        {/* Navigation Tabs */}
        <div
          className="hb-hide-scrollbar"
          style={{
            padding: isMobile ? '10px 14px' : '10px 22px',
            borderBottom: '1px solid var(--border-light)',
            background: 'var(--bg-surface)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            overflowX: 'auto',
            flexShrink: 0,
          }}
        >
          {[
            { id: 'TEXT' as ModalTab, label: isMobile ? 'Recibo' : 'Colar Recibo / Texto', icon: <FileText size={13} /> },
            { id: 'FILE' as ModalTab, label: 'PDF / CSV', icon: <Upload size={13} /> },
            { id: 'WEBHOOK' as ModalTab, label: 'Webhook', icon: <Webhook size={13} /> },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 14px',
                  borderRadius: 'var(--radius-pill)',
                  border: active ? '1px solid var(--helen-black)' : '1px solid transparent',
                  background: active ? 'var(--helen-black)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--text-secondary)',
                  fontSize: '12px',
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'all var(--transition-fast)',
                }}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div style={{ padding: isMobile ? '14px' : '20px 22px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* TAB 1: PASTE RECEIPT TEXT */}
          {activeTab === 'TEXT' && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Texto da notinha do Kyte ou resumo recebido no Flowseller
                  </label>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      textDecoration: 'underline',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Carregar exemplo de recibo
                  </button>
                </div>

                <textarea
                  value={rawText}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder={`Cole aqui o recibo do Kyte, ex:\n#5348\nAndreza Witzoreki\n1 x Ca0201 pincel ponta fina 00 R$ 21,60\n2 x HCMJ-01 Lenços de algodão R$ 36,00\nTotal: R$ 57,60`}
                  rows={5}
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-input)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                    fontFamily: 'var(--font-mono)',
                    lineHeight: 1.5,
                    resize: 'vertical',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {parsedOrder && (
                <div
                  style={{
                    border: '1px solid var(--border-light)',
                    borderRadius: '12px',
                    background: 'var(--bg-surface)',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  {/* Order Header Fields */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: '10px',
                    }}
                  >
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Nº Pedido Kyte
                      </label>
                      <input
                        type="text"
                        value={parsedOrder.orderNumber}
                        onChange={(e) => setParsedOrder({ ...parsedOrder, orderNumber: e.target.value })}
                        style={{
                          width: '100%',
                          height: '34px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-light)',
                          background: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          fontSize: '12.5px',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 600,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Cliente
                      </label>
                      <input
                        type="text"
                        value={parsedOrder.customerName}
                        onChange={(e) => setParsedOrder({ ...parsedOrder, customerName: e.target.value })}
                        style={{
                          width: '100%',
                          height: '34px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-light)',
                          background: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Vendedora (Opcional)
                      </label>
                      <input
                        type="text"
                        value={parsedOrder.sellerName || ''}
                        placeholder="Ex: Gabriela"
                        onChange={(e) => setParsedOrder({ ...parsedOrder, sellerName: e.target.value })}
                        style={{
                          width: '100%',
                          height: '34px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-light)',
                          background: 'var(--bg-card)',
                          color: 'var(--text-primary)',
                          fontSize: '12.5px',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                        Total do Recibo
                      </label>
                      <div
                        style={{
                          height: '34px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-light)',
                          background: 'var(--bg-surface-hover)',
                          color: 'var(--text-primary)',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        {formatBrCurrency(parsedOrder.totalAmount)}
                      </div>
                    </div>
                  </div>

                  {/* Items List */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Itens Extraídos ({parsedOrder.items.length}) • {matchedCount} vinculados ao estoque
                      </span>
                      <button
                        type="button"
                        onClick={handleAddEmptyLine}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          color: 'var(--text-secondary)',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border-light)',
                          borderRadius: '6px',
                          padding: '4px 8px',
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={12} />
                        <span>Adicionar item</span>
                      </button>
                    </div>

                    {parsedOrder.items.length === 0 ? (
                      <div
                        style={{
                          padding: '18px',
                          textAlign: 'center',
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                          border: '1px dashed var(--border-light)',
                          borderRadius: '8px',
                        }}
                      >
                        Nenhum item no padrão "QTD x Produto" foi detectado. Verifique o texto colado ou adicione manualmente.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {parsedOrder.items.map((item) => {
                          const isMatched = item.matchConfidence !== 'UNMATCHED';
                          return (
                            <div
                              key={item.tempId}
                              style={{
                                padding: '10px 12px',
                                borderRadius: '8px',
                                border: '1px solid var(--border-light)',
                                background: 'var(--bg-card)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '6px',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <input
                                  type="number"
                                  min={1}
                                  value={item.quantity}
                                  onChange={(e) =>
                                    handleUpdateLine(item.tempId, {
                                      quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                                    })
                                  }
                                  style={{
                                    width: '54px',
                                    height: '28px',
                                    padding: '0 6px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-light)',
                                    background: 'var(--bg-input)',
                                    color: 'var(--text-primary)',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    textAlign: 'center',
                                  }}
                                />

                                <select
                                  value={item.uom}
                                  onChange={(e) => handleUpdateLine(item.tempId, { uom: e.target.value as UomType })}
                                  style={{
                                    height: '28px',
                                    padding: '0 6px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-light)',
                                    background: 'var(--bg-input)',
                                    color: 'var(--text-primary)',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                  }}
                                >
                                  <option value="UN">UN</option>
                                  <option value="DZ">DZ</option>
                                  <option value="PCT">PCT</option>
                                  <option value="CX">CX</option>
                                  <option value="CXM">CXM</option>
                                </select>

                                <input
                                  type="text"
                                  value={item.productName}
                                  onChange={(e) => handleUpdateLine(item.tempId, { productName: e.target.value })}
                                  style={{
                                    flex: 1,
                                    height: '28px',
                                    padding: '0 8px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-light)',
                                    background: 'var(--bg-input)',
                                    color: 'var(--text-primary)',
                                    fontSize: '12px',
                                    fontWeight: 500,
                                  }}
                                />

                                <span
                                  style={{
                                    fontSize: '11.5px',
                                    fontFamily: 'var(--font-mono)',
                                    color: 'var(--text-secondary)',
                                    minWidth: '72px',
                                    textAlign: 'right',
                                  }}
                                >
                                  {formatBrCurrency(item.lineTotal)}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveLine(item.tempId)}
                                  title="Remover item"
                                  style={{
                                    width: '26px',
                                    height: '26px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    background: 'transparent',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>

                              {/* Catalog Linking Row */}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                                  <Link2 size={11} color={isMatched ? 'var(--text-primary)' : 'var(--text-muted)'} />
                                  {isMatched ? (
                                    <span>
                                      Vinculado: <strong>{item.matchedSku}</strong> • {item.matchedLocationCode}
                                    </span>
                                  ) : (
                                    <span style={{ color: 'var(--text-muted)' }}>
                                      SKU não encontrado no catálogo — vincule abaixo ou importe assim mesmo:
                                    </span>
                                  )}
                                </div>

                                <select
                                  value={item.matchedVariantId || ''}
                                  onChange={(e) => handleLinkVariant(item.tempId, e.target.value)}
                                  style={{
                                    height: '26px',
                                    maxWidth: '280px',
                                    padding: '0 8px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-light)',
                                    background: 'var(--bg-surface)',
                                    color: 'var(--text-primary)',
                                    fontSize: '11px',
                                    outline: 'none',
                                  }}
                                >
                                  <option value="">Sem vínculo (conferência manual)</option>
                                  {catalogOptions.slice(0, 120).map((opt) => (
                                    <option key={opt.variantId} value={opt.variantId}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: FILE UPLOAD (PDF / CSV) */}
          {activeTab === 'FILE' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,.txt"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = '';
                }}
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileUpload(file);
                }}
                style={{
                  border: '1.5px dashed var(--border-hover)',
                  borderRadius: '12px',
                  padding: '32px 20px',
                  textAlign: 'center',
                  background: 'var(--bg-surface)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <Upload size={24} color="var(--text-secondary)" />
                <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Clique para selecionar ou arraste o arquivo do Kyte
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Suporta recibo em <strong>PDF</strong>, relatório de vendas em <strong>CSV</strong> ou resumo <strong>TXT</strong>
                </div>
              </div>

              {fileStatus.type !== 'idle' && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-light)',
                    background:
                      fileStatus.type === 'error'
                        ? 'rgba(239, 68, 68, 0.06)'
                        : 'var(--bg-surface-hover)',
                    color: fileStatus.type === 'error' ? '#B91C1C' : 'var(--text-primary)',
                    fontSize: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  {fileStatus.type === 'error' ? <AlertCircle size={14} /> : <Check size={14} />}
                  <span>{fileStatus.message}</span>
                </div>
              )}

              {csvOrders.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Prévia dos pedidos encontrados no CSV:
                  </div>
                  {csvOrders.map((ord) => (
                    <div
                      key={ord.orderNumber}
                      style={{
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12px',
                      }}
                    >
                      <div>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>{ord.orderNumber}</strong>
                        <span style={{ margin: '0 8px', color: 'var(--border-hover)' }}>•</span>
                        <span>{ord.customerName}</span>
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                        {ord.items.length} {ord.items.length === 1 ? 'item' : 'itens'} • {formatBrCurrency(ord.totalAmount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: WEBHOOK AUTOMATION (FLOWSELLER / E-MAIL) */}
          {activeTab === 'WEBHOOK' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-surface)',
                  fontSize: '12.5px',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.55,
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Como automatizar Kyte + Flowseller → HelenBox (sem papel na parede)
                </div>
                <ol style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li>
                    No <strong>Kyte</strong>, ative <em>Catálogo Online → Pedidos → Resumo por WhatsApp</em> (ou encaminhamento de e-mail de novos pedidos).
                  </li>
                  <li>
                    No <strong>Flowseller</strong> (ou Make/n8n), configure um Webhook apontando para a URL abaixo sempre que receber uma mensagem de resumo de pedido do Kyte.
                  </li>
                  <li>
                    A Edge Function <code>kyte-webhook</code> interpreta a notinha automaticamente, cruza os SKUs no estoque e insere o pedido direto em <strong>Pendentes</strong>.
                  </li>
                </ol>
              </div>

              {/* Endpoint URL & Token */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Endpoint Webhook (POST)
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      value={webhookUrl}
                      onChange={(e) => handleSaveWebhookConfig(e.target.value, webhookSecret)}
                      style={{
                        flex: 1,
                        height: '36px',
                        padding: '0 10px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                        fontFamily: 'var(--font-mono)',
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleCopy('url', webhookUrl)}
                      style={{ height: '36px', padding: '0 12px', fontSize: '12px', borderRadius: '8px' }}
                    >
                      {copiedKey === 'url' ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedKey === 'url' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Header de Segurança (<code>x-helenbox-webhook-secret</code>)
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      value={webhookSecret}
                      onChange={(e) => handleSaveWebhookConfig(webhookUrl, e.target.value)}
                      style={{
                        flex: 1,
                        height: '36px',
                        padding: '0 10px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-input)',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                        fontFamily: 'var(--font-mono)',
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleCopy('secret', webhookSecret)}
                      style={{ height: '36px', padding: '0 12px', fontSize: '12px', borderRadius: '8px' }}
                    >
                      {copiedKey === 'secret' ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedKey === 'secret' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Sample JSON Payload */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Payload JSON aceito (Flowseller / Make / n8n)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('payload', webhookSamplePayload)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      fontSize: '11.5px',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    {copiedKey === 'payload' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'payload' ? 'Copiado' : 'Copiar JSON'}</span>
                  </button>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-surface-hover)',
                    color: 'var(--text-primary)',
                    fontSize: '11px',
                    fontFamily: 'var(--font-mono)',
                    overflowX: 'auto',
                    maxHeight: '165px',
                  }}
                >
                  {webhookSamplePayload}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 22px',
            borderTop: '1px solid var(--border-light)',
            background: 'var(--bg-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
            {activeTab === 'TEXT' && parsedOrder
              ? `${parsedOrder.items.length} item(ns) prontos para a coluna Pendentes`
              : activeTab === 'FILE' && csvOrders.length > 0
                ? `${csvOrders.length} pedido(s) prontos para importação`
                : 'Canal de destino: Kyte'}
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              style={{ height: '36px', padding: '0 16px', borderRadius: 'var(--radius-pill)', fontSize: '12.5px' }}
            >
              Cancelar
            </button>

            {activeTab === 'TEXT' && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!parsedOrder || parsedOrder.items.length === 0}
                onClick={handleConfirmSingleOrder}
                style={{
                  height: '36px',
                  padding: '0 18px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12.5px',
                  opacity: !parsedOrder || parsedOrder.items.length === 0 ? 0.5 : 1,
                }}
              >
                <Check size={14} />
                <span>Enviar para a Esteira</span>
              </button>
            )}

            {activeTab === 'FILE' && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={csvOrders.length === 0}
                onClick={handleConfirmCsvOrders}
                style={{
                  height: '36px',
                  padding: '0 18px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12.5px',
                  opacity: csvOrders.length === 0 ? 0.5 : 1,
                }}
              >
                <Check size={14} />
                <span>Importar {csvOrders.length > 0 ? `(${csvOrders.length})` : ''} Pedidos</span>
              </button>
            )}

            {activeTab === 'WEBHOOK' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSimulateWebhook}
                style={{
                  height: '36px',
                  padding: '0 18px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12.5px',
                }}
              >
                <Play size={13} />
                <span>Simular Recebimento Kyte</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
