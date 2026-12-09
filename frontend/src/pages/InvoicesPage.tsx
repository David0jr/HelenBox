import React, { useState, useRef, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FileSpreadsheet,
  Upload,
  Boxes,
  Search,
  PlusCircle,
  AlertCircle,
  ArrowRight,
  Package,
  ChevronRight,
  Edit2,
  Trash2,
  CheckSquare,
  Square,
  Plus,
  Check,
  X,
} from 'lucide-react';
import type { InvoiceItem, SupplierInvoice } from '../shared/types';
import {
  useApp,
  type InvoiceImportProcessResult,
  type InvoiceConfirmFeedResult,
} from '../app/context/AppContext';
import { parseInvoiceSpreadsheet } from '../shared/lib/xlsxInvoiceParser';
import { BackButton } from '../shared/ui/BackButton';
import { useViewport } from '../shared/hooks/useViewport';

interface InvoicesPageProps {
  onGoBack?: () => void;
}

interface InvoiceHeaderFormState {
  id: string;
  invoice_number: string;
  upload_date: string;
  container_type: string;
  origin_agent: string;
  own_boxes: string;
  mixed_boxes: string;
}

interface InvoiceItemFormState {
  id?: string;
  supplier_code: string;
  translated_name_pt: string;
  description_pt: string;
  packaging_info: string;
  qty_original: string;
  unit_label: string;
  master_boxes: string;
  units_per_box: string;
  is_mixed_box: boolean;
  box_numbers: string;
  physical_checked_qty: string;
}

/**
 * Tag de status sóbria e corporativa (sem aspecto arredondado/infantil)
 */
const StatusTag: React.FC<{
  variant: 'Reconciled' | 'Pending' | 'Neutral' | 'Alert';
  label: string;
}> = ({ variant, label }) => {
  const stylesByVariant = {
    Reconciled: {
      dot: '#10B981',
      text: 'var(--text-primary)',
      bg: 'var(--bg-surface)',
      border: 'var(--border-light)',
    },
    Pending: {
      dot: '#F59E0B',
      text: 'var(--text-secondary)',
      bg: 'var(--bg-surface)',
      border: 'var(--border-light)',
    },
    Alert: {
      dot: 'var(--helen-red)',
      text: 'var(--text-primary)',
      bg: 'var(--bg-surface)',
      border: 'var(--border-light)',
    },
    Neutral: {
      dot: '#9CA3AF',
      text: 'var(--text-secondary)',
      bg: 'var(--bg-surface)',
      border: 'var(--border-light)',
    },
  }[variant];

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '3px 9px',
        borderRadius: '6px',
        fontSize: '11px',
        fontWeight: 600,
        color: stylesByVariant.text,
        backgroundColor: stylesByVariant.bg,
        border: `1px solid ${stylesByVariant.border}`,
        lineHeight: 1.2,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: stylesByVariant.dot,
          flexShrink: 0,
        }}
      />
      <span>{label}</span>
    </span>
  );
};

export const InvoicesPage: React.FC<InvoicesPageProps> = ({ onGoBack }) => {
  const navigate = useNavigate();
  const { isMobile } = useViewport();
  const { invoiceId } = useParams<{ invoiceId?: string }>();
  const {
    invoices,
    findProductBySku,
    processImportedInvoices,
    toggleCheckInvoiceItem,
    checkAllInvoiceItems,
    feedProductStockFromInvoiceItem,
    confirmAndFeedInvoiceToSystem,
    updateInvoiceHeader,
    deleteInvoice,
    addInvoiceItem,
    updateInvoiceItem,
    deleteInvoiceItem,
    setPendingInvoiceItems,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Estado da Lista de Invoices (Nível 1)
  const [listFilterTab, setListFilterTab] = useState<'ALL' | 'PENDING' | 'RECONCILED'>('ALL');
  const [listSearchQuery, setListSearchQuery] = useState('');

  // Estado da Planilha do Invoice Selecionado (Nível 2)
  const [sheetSearchQuery, setSheetSearchQuery] = useState('');
  const [skuStatusFilter, setSkuStatusFilter] = useState<'ALL' | 'PENDING_FEED' | 'FED' | 'NEW_SKU'>('ALL');

  // Upload, Avisos e Modais
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [lastImportSummary, setLastImportSummary] = useState<InvoiceImportProcessResult | null>(null);
  const [confirmFeedBanner, setConfirmFeedBanner] = useState<InvoiceConfirmFeedResult | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; code: string; name: string } | null>(null);

  // Modais de CRUD do Invoice e dos Itens
  const [editingInvoiceHeader, setEditingInvoiceHeader] = useState<InvoiceHeaderFormState | null>(null);
  const [deletingInvoiceTarget, setDeletingInvoiceTarget] = useState<SupplierInvoice | null>(null);
  const [editingItemModal, setEditingItemModal] = useState<{
    mode: 'create' | 'edit';
    invoiceId: string;
    form: InvoiceItemFormState;
  } | null>(null);
  const [deletingItemTarget, setDeletingItemTarget] = useState<{
    invoiceId: string;
    item: InvoiceItem;
  } | null>(null);

  // Enriquecer todos os invoices com estatísticas de conferência e catálogo
  const enrichedInvoices = useMemo(() => {
    return invoices.map((inv) => {
      const itemsStatus = inv.items.map((item) => {
        const match = findProductBySku(item.supplier_code);
        return {
          item,
          existsInSystem: Boolean(match),
        };
      });
      const existingCount = itemsStatus.filter((x) => x.existsInSystem).length;
      const newItems = itemsStatus.filter((x) => !x.existsInSystem).map((x) => x.item);
      const fedCount = inv.items.filter((it) => it.stock_fed).length;
      const unfedExistingCount = itemsStatus.filter((x) => x.existsInSystem && !x.item.stock_fed).length;
      const checkedCount = inv.items.filter((it) => it.physical_checked_qty > 0 || it.stock_fed).length;
      const isFullyFed = inv.items.length > 0 && fedCount === inv.items.length;

      return {
        invoice: inv,
        itemsStatus,
        existingCount,
        newItems,
        fedCount,
        unfedExistingCount,
        checkedCount,
        isFullyFed,
      };
    });
  }, [invoices, findProductBySku]);

  // Invoice aberto atualmente (quando na rota /invoices-cn/:invoiceId)
  const activeEnrichedInvoice = useMemo(() => {
    if (!invoiceId) return null;
    return enrichedInvoices.find((entry) => entry.invoice.id === invoiceId) || null;
  }, [enrichedInvoices, invoiceId]);

  // Contadores para as pílulas da Lista de Invoices
  const pendingInvoicesCount = useMemo(
    () => enrichedInvoices.filter((e) => !e.isFullyFed).length,
    [enrichedInvoices]
  );
  const reconciledInvoicesCount = useMemo(
    () => enrichedInvoices.filter((e) => e.isFullyFed).length,
    [enrichedInvoices]
  );

  // Filtro da Lista de Invoices
  const filteredInvoicesList = useMemo(() => {
    const q = listSearchQuery.toLowerCase().trim();
    return enrichedInvoices.filter(({ invoice, isFullyFed }) => {
      if (listFilterTab === 'PENDING' && isFullyFed) return false;
      if (listFilterTab === 'RECONCILED' && !isFullyFed) return false;

      if (!q) return true;
      const matchesHeader =
        invoice.invoice_number.toLowerCase().includes(q) ||
        invoice.upload_date.toLowerCase().includes(q) ||
        (invoice.container_type && invoice.container_type.toLowerCase().includes(q)) ||
        (invoice.origin_agent && invoice.origin_agent.toLowerCase().includes(q));

      const matchesAnyItem = invoice.items.some(
        (it) =>
          it.supplier_code.toLowerCase().includes(q) ||
          it.translated_name_pt.toLowerCase().includes(q) ||
          (it.box_numbers && it.box_numbers.toLowerCase().includes(q))
      );

      return matchesHeader || matchesAnyItem;
    });
  }, [enrichedInvoices, listFilterTab, listSearchQuery]);

  // Filtro dos Itens dentro da Planilha Aberta
  const filteredSheetItems = useMemo(() => {
    if (!activeEnrichedInvoice) return [];
    const q = sheetSearchQuery.toLowerCase().trim();
    return activeEnrichedInvoice.itemsStatus.filter(({ item, existsInSystem }) => {
      if (skuStatusFilter === 'PENDING_FEED' && (!existsInSystem || item.stock_fed)) return false;
      if (skuStatusFilter === 'FED' && !item.stock_fed) return false;
      if (skuStatusFilter === 'NEW_SKU' && existsInSystem) return false;

      if (!q) return true;
      return (
        item.supplier_code.toLowerCase().includes(q) ||
        item.translated_name_pt.toLowerCase().includes(q) ||
        (item.description_pt && item.description_pt.toLowerCase().includes(q)) ||
        (item.packaging_info && item.packaging_info.toLowerCase().includes(q)) ||
        (item.box_numbers && item.box_numbers.toLowerCase().includes(q))
      );
    });
  }, [activeEnrichedInvoice, sheetSearchQuery, skuStatusFilter]);

  // Enviar SKUs novos para a tela de cadastro pré-preenchida
  const handleSendToRegisterNewProducts = (itemsToRegister: InvoiceItem[]) => {
    if (itemsToRegister.length === 0) return;
    setPendingInvoiceItems(itemsToRegister);
    navigate('/produtos/novo');
  };

  // Upload da planilha .xlsx / .csv
  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setImportError(null);
    setConfirmFeedBanner(null);

    try {
      const parsedInvoices = await parseInvoiceSpreadsheet(file);
      const summary = processImportedInvoices(parsedInvoices);
      setLastImportSummary(summary);
      if (summary.firstInvoiceId) {
        navigate(`/invoices-cn/${summary.firstInvoiceId}`);
      }
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Erro ao ler a planilha. Verifique se o arquivo está no formato .xlsx ou .csv padrão.'
      );
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Abrir modal de edição do cabeçalho do Invoice
  const openEditInvoiceModal = (inv: SupplierInvoice) => {
    const own = inv.own_boxes ?? inv.total_boxes - (inv.mixed_boxes || 0);
    setEditingInvoiceHeader({
      id: inv.id,
      invoice_number: inv.invoice_number.replace(/·/g, '•'),
      upload_date: inv.upload_date,
      container_type: inv.container_type || '',
      origin_agent: (inv.origin_agent || 'Daqing • Consolidado Zeyun').replace(/·/g, '•'),
      own_boxes: String(own),
      mixed_boxes: String(inv.mixed_boxes ?? 0),
    });
  };

  const handleSaveInvoiceHeader = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoiceHeader) return;
    const ownBoxes = Math.max(0, parseInt(editingInvoiceHeader.own_boxes, 10) || 0);
    const mixedBoxes = Math.max(0, parseInt(editingInvoiceHeader.mixed_boxes, 10) || 0);

    updateInvoiceHeader(editingInvoiceHeader.id, {
      invoice_number: editingInvoiceHeader.invoice_number.trim() || `Container ${editingInvoiceHeader.upload_date}`,
      upload_date: editingInvoiceHeader.upload_date.trim(),
      container_type: editingInvoiceHeader.container_type.trim() || undefined,
      origin_agent: editingInvoiceHeader.origin_agent.trim() || undefined,
      own_boxes: ownBoxes,
      mixed_boxes: mixedBoxes,
      total_boxes: ownBoxes + mixedBoxes,
    });
    setEditingInvoiceHeader(null);
  };

  const handleConfirmDeleteInvoice = () => {
    if (!deletingInvoiceTarget) return;
    const deletedId = deletingInvoiceTarget.id;
    deleteInvoice(deletedId);
    setDeletingInvoiceTarget(null);
    if (invoiceId === deletedId) {
      navigate('/invoices-cn');
    }
  };

  // Abrir modal para criar ou editar um item do Invoice
  const openCreateItemModal = (targetInvoiceId: string) => {
    setEditingItemModal({
      mode: 'create',
      invoiceId: targetInvoiceId,
      form: {
        supplier_code: '',
        translated_name_pt: '',
        description_pt: '',
        packaging_info: '',
        qty_original: '',
        unit_label: 'Peça',
        master_boxes: '1',
        units_per_box: '',
        is_mixed_box: false,
        box_numbers: '',
        physical_checked_qty: '0',
      },
    });
  };

  const openEditItemModal = (targetInvoiceId: string, item: InvoiceItem) => {
    setEditingItemModal({
      mode: 'edit',
      invoiceId: targetInvoiceId,
      form: {
        id: item.id,
        supplier_code: item.supplier_code,
        translated_name_pt: item.translated_name_pt,
        description_pt: item.description_pt || '',
        packaging_info: item.packaging_info || '',
        qty_original: String(item.qty_original ?? item.quantity_pcs),
        unit_label: item.unit_label || 'Peça',
        master_boxes: String(item.master_boxes ?? 0),
        units_per_box: item.units_per_box ? String(item.units_per_box) : '',
        is_mixed_box: Boolean(item.is_mixed_box),
        box_numbers: item.box_numbers || '',
        physical_checked_qty: String(item.physical_checked_qty ?? 0),
      },
    });
  };

  const handleSaveInvoiceItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItemModal) return;
    const { mode, invoiceId: targetInvId, form } = editingItemModal;

    const sku = form.supplier_code.trim();
    if (!sku) return;

    const qtyOrig = Math.max(0, parseInt(form.qty_original, 10) || 0);
    const isDozen =
      form.unit_label.toLowerCase().includes('dúzia') || form.unit_label.toLowerCase().includes('duzia');
    const qtyPcs = isDozen ? qtyOrig * 12 : qtyOrig;
    const boxes = Math.max(0, parseInt(form.master_boxes, 10) || 0);
    const unPerBox = parseInt(form.units_per_box, 10);
    const checkedQty = Math.max(0, parseInt(form.physical_checked_qty, 10) || 0);

    const payload = {
      supplier_code: sku,
      translated_name_pt: form.translated_name_pt.trim() || sku,
      description_pt: form.description_pt.trim() || undefined,
      packaging_info: form.packaging_info.trim() || undefined,
      unit_label: form.unit_label.trim() || 'Peça',
      qty_original: qtyOrig,
      quantity_pcs: qtyPcs,
      master_boxes: boxes,
      units_per_box: Number.isFinite(unPerBox) && unPerBox > 0 ? unPerBox : undefined,
      is_mixed_box: form.is_mixed_box,
      box_numbers: form.box_numbers.trim() || undefined,
      physical_checked_qty: checkedQty,
      image_url: `/products/${sku.replace(/\s+/g, '_')}.jpg`,
    };

    if (mode === 'create') {
      addInvoiceItem(targetInvId, payload);
    } else if (form.id) {
      updateInvoiceItem(targetInvId, form.id, payload);
    }

    setEditingItemModal(null);
  };

  const formatOriginText = (inv: SupplierInvoice) => {
    return (inv.origin_agent || 'Daqing • Consolidado Zeyun')
      .replace(/\s*[·•-]?\s*Valores em\s*¥?\s*(\(yuan\))?/gi, '')
      .replace(/·/g, '•')
      .trim();
  };

  const formatTitle = (inv: SupplierInvoice) => {
    return inv.invoice_number.replace(/·/g, '•');
  };

  // ============================================================================
  // MODAIS COMPARTILHADOS (Editar Invoice, Excluir Invoice, Editar/Criar Item, Excluir Item)
  // ============================================================================
  const renderModals = () => (
    <>
      {/* Modal: Editar Cabeçalho do Invoice */}
      {editingInvoiceHeader && (
        <div
          onClick={() => setEditingInvoiceHeader(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 110,
            padding: '16px',
          }}
        >
          <form
            className="card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveInvoiceHeader}
            style={{
              width: '100%',
              maxWidth: '520px',
              padding: '24px',
              borderRadius: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--helen-red)', textTransform: 'uppercase' }}>
                  EDITAR INVOICE
                </div>
                <h3 style={{ fontSize: '17px', fontWeight: 800, margin: '2px 0 0', color: 'var(--text-primary)' }}>
                  Dados do Container / Invoice
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingInvoiceHeader(null)}
                style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Identificação do Container / Invoice
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingInvoiceHeader.invoice_number}
                  onChange={(e) => setEditingInvoiceHeader({ ...editingInvoiceHeader, invoice_number: e.target.value })}
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Data do Container
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingInvoiceHeader.upload_date}
                  onChange={(e) => setEditingInvoiceHeader({ ...editingInvoiceHeader, upload_date: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Tipo de Carga
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingInvoiceHeader.container_type}
                  onChange={(e) => setEditingInvoiceHeader({ ...editingInvoiceHeader, container_type: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Origem / Consolidador
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingInvoiceHeader.origin_agent}
                  onChange={(e) => setEditingInvoiceHeader({ ...editingInvoiceHeader, origin_agent: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Caixas Próprias
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingInvoiceHeader.own_boxes}
                  onChange={(e) => setEditingInvoiceHeader({ ...editingInvoiceHeader, own_boxes: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Caixas Mistas
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingInvoiceHeader.mixed_boxes}
                  onChange={(e) => setEditingInvoiceHeader({ ...editingInvoiceHeader, mixed_boxes: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingInvoiceHeader(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Check size={15} />
                <span>Salvar Alterações</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Confirmar Exclusão de Invoice */}
      {deletingInvoiceTarget && (
        <div
          onClick={() => setDeletingInvoiceTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 110,
            padding: '16px',
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '440px',
              padding: '24px',
              borderRadius: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              textAlign: 'left',
            }}
          >
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
              Excluir Invoice?
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Tem certeza que deseja excluir <strong>{formatTitle(deletingInvoiceTarget)}</strong> com{' '}
              <strong>{deletingInvoiceTarget.items.length} itens</strong> da lista de invoices?
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDeletingInvoiceTarget(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmDeleteInvoice}
                style={{ background: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
              >
                Excluir Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Criar / Editar Item do Invoice */}
      {editingItemModal && (
        <div
          onClick={() => setEditingItemModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 110,
            padding: '16px',
          }}
        >
          <form
            className="card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveInvoiceItem}
            style={{
              width: '100%',
              maxWidth: '580px',
              padding: '24px',
              borderRadius: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--helen-red)', textTransform: 'uppercase' }}>
                  {editingItemModal.mode === 'create' ? 'NOVO ITEM NA PLANILHA' : 'EDITAR ITEM DA PLANILHA'}
                </div>
                <h3 style={{ fontSize: '17px', fontWeight: 800, margin: '2px 0 0', color: 'var(--text-primary)' }}>
                  {editingItemModal.mode === 'create'
                    ? 'Adicionar Item ao Invoice'
                    : `Item ${editingItemModal.form.supplier_code}`}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingItemModal(null)}
                style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 2fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Código (SKU) *
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingItemModal.form.supplier_code}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, supplier_code: e.target.value },
                    })
                  }
                  required
                  style={{ width: '100%', fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Produto *
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingItemModal.form.translated_name_pt}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, translated_name_pt: e.target.value },
                    })
                  }
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Descrição
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingItemModal.form.description_pt}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, description_pt: e.target.value },
                    })
                  }
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Embalagem
                </label>
                <input
                  type="text"
                  className="input"
                  value={editingItemModal.form.packaging_info}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, packaging_info: e.target.value },
                    })
                  }
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Quantidade *
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingItemModal.form.qty_original}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, qty_original: e.target.value },
                    })
                  }
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Unidade
                </label>
                <select
                  className="input"
                  value={editingItemModal.form.unit_label}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, unit_label: e.target.value },
                    })
                  }
                  style={{ width: '100%' }}
                >
                  <option value="Peça">Peça</option>
                  <option value="Pacote">Pacote</option>
                  <option value="Dúzia">Dúzia (12 pç)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Qtd Conferida (pç)
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingItemModal.form.physical_checked_qty}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, physical_checked_qty: e.target.value },
                    })
                  }
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Caixas Próprias
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingItemModal.form.master_boxes}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, master_boxes: e.target.value },
                    })
                  }
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  Unid. por Caixa
                </label>
                <input
                  type="number"
                  className="input"
                  value={editingItemModal.form.units_per_box}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, units_per_box: e.target.value },
                    })
                  }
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
                  placeholder="Ex: 343-346, 353"
                  value={editingItemModal.form.box_numbers}
                  onChange={(e) =>
                    setEditingItemModal({
                      ...editingItemModal,
                      form: { ...editingItemModal.form, box_numbers: e.target.value },
                    })
                  }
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
                checked={editingItemModal.form.is_mixed_box}
                onChange={(e) =>
                  setEditingItemModal({
                    ...editingItemModal,
                    form: { ...editingItemModal.form, is_mixed_box: e.target.checked },
                  })
                }
              />
              <span>Possui caixa mista compartilhada (+1 mista)</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingItemModal(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Check size={15} />
                <span>{editingItemModal.mode === 'create' ? 'Adicionar Item' : 'Salvar Alterações'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Confirmar Exclusão de Item do Invoice */}
      {deletingItemTarget && (
        <div
          onClick={() => setDeletingItemTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 110,
            padding: '16px',
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '420px',
              padding: '24px',
              borderRadius: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              textAlign: 'left',
            }}
          >
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
              Remover item da planilha?
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Deseja remover o SKU <strong>{deletingItemTarget.item.supplier_code}</strong> (
              {deletingItemTarget.item.translated_name_pt}) deste invoice?
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setDeletingItemTarget(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  deleteInvoiceItem(deletingItemTarget.invoiceId, deletingItemTarget.item.id);
                  setDeletingItemTarget(null);
                }}
                style={{ background: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
              >
                Excluir Item
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ============================================================================
  // VISÃO 2: PÁGINA DEDICADA DA PLANILHA DO INVOICE SELECIONADO (/invoices-cn/:invoiceId)
  // ============================================================================
  if (invoiceId && activeEnrichedInvoice) {
    const {
      invoice: currentInvoice,
      newItems,
      fedCount,
      unfedExistingCount,
      checkedCount,
      isFullyFed,
    } = activeEnrichedInvoice;

    const allChecked = currentInvoice.items.length > 0 && checkedCount === currentInvoice.items.length;

    const handleConfirmInvoiceStock = () => {
      const result = confirmAndFeedInvoiceToSystem(currentInvoice.id);
      setConfirmFeedBanner(result);
      setLastImportSummary(null);
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
        {renderModals()}

        {/* 1. Barra Superior Limpa: Voltar + Pílulas de Filtro + Busca + Ações */}
        <div
          className="card"
          style={{
            padding: '14px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            borderRadius: '16px',
          }}
        >
          {/* Esquerda: Botão Voltar + Pílulas de Status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', maxWidth: '100%' }}>
            {!isMobile && (
              <BackButton
                onClick={() => {
                  setSheetSearchQuery('');
                  setSkuStatusFilter('ALL');
                  setConfirmFeedBanner(null);
                  navigate('/invoices-cn');
                }}
                label="Invoices"
              />
            )}

            <div
              className="hb-hide-scrollbar"
              style={{
                display: 'flex',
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
              <button
                type="button"
                onClick={() => setSkuStatusFilter('ALL')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 14px',
                  fontSize: '12.5px',
                  fontWeight: skuStatusFilter === 'ALL' ? 700 : 500,
                  borderRadius: 'var(--radius-pill)',
                  border: 'none',
                  background: skuStatusFilter === 'ALL' ? 'var(--helen-black)' : 'transparent',
                  color: skuStatusFilter === 'ALL' ? '#FFFFFF' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <span>Todos</span>
                <span style={{ opacity: 0.7, fontSize: '11.5px' }}>{currentInvoice.items.length}</span>
              </button>

              {unfedExistingCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSkuStatusFilter('PENDING_FEED')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 14px',
                    fontSize: '12.5px',
                    fontWeight: skuStatusFilter === 'PENDING_FEED' ? 700 : 500,
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: skuStatusFilter === 'PENDING_FEED' ? 'var(--helen-black)' : 'transparent',
                    color: skuStatusFilter === 'PENDING_FEED' ? '#FFFFFF' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#F59E0B' }} />
                  <span>Pendentes</span>
                  <span style={{ opacity: 0.7, fontSize: '11.5px' }}>{unfedExistingCount}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSkuStatusFilter('FED')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 14px',
                  fontSize: '12.5px',
                  fontWeight: skuStatusFilter === 'FED' ? 700 : 500,
                  borderRadius: 'var(--radius-pill)',
                  border: 'none',
                  background: skuStatusFilter === 'FED' ? 'var(--helen-black)' : 'transparent',
                  color: skuStatusFilter === 'FED' ? '#FFFFFF' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10B981' }} />
                <span>Conferidos</span>
                <span style={{ opacity: 0.7, fontSize: '11.5px' }}>{fedCount}</span>
              </button>

              {newItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSkuStatusFilter('NEW_SKU')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 14px',
                    fontSize: '12.5px',
                    fontWeight: skuStatusFilter === 'NEW_SKU' ? 700 : 500,
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: skuStatusFilter === 'NEW_SKU' ? 'var(--helen-black)' : 'transparent',
                    color: skuStatusFilter === 'NEW_SKU' ? '#FFFFFF' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--helen-red)' }} />
                  <span>SKUs Novos</span>
                  <span style={{ opacity: 0.7, fontSize: '11.5px' }}>{newItems.length}</span>
                </button>
              )}
            </div>
          </div>

          {/* Direita: Busca + Novo Item + Cadastrar Novos + Confirmar Entrada */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flex: '1 1 auto',
              justifyContent: 'flex-end',
              minWidth: 0,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: '270px', minWidth: '170px' }}>
              <input
                type="text"
                placeholder="Buscar SKU, produto ou caixa..."
                value={sheetSearchQuery}
                onChange={(e) => setSheetSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  height: '36px',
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
                size={13.5}
                color="var(--text-muted)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => openCreateItemModal(currentInvoice.id)}
              style={{
                height: '36px',
                padding: '0 14px',
                borderRadius: 'var(--radius-pill)',
                fontSize: '12px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                whiteSpace: 'nowrap',
              }}
              title="Adicionar novo item manualmente a este invoice"
            >
              <Plus size={13.5} />
              <span>Novo Item</span>
            </button>

            {newItems.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleSendToRegisterNewProducts(newItems)}
                style={{
                  height: '36px',
                  padding: '0 14px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  whiteSpace: 'nowrap',
                }}
              >
                <PlusCircle size={13.5} color="var(--helen-red)" />
                <span>Cadastrar Novos ({newItems.length})</span>
              </button>
            )}

            {unfedExistingCount > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmInvoiceStock}
                style={{
                  height: '36px',
                  padding: '0 16px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '12px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <Check size={14} />
                <span>Confirmar Entrada ({unfedExistingCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Barra de Status Sóbria após Importação ou Confirmação */}
        {(lastImportSummary || confirmFeedBanner) && (
          <div
            className="card"
            style={{
              padding: '12px 18px',
              borderRadius: '12px',
              borderLeft: confirmFeedBanner ? '3px solid #10B981' : '3px solid #F59E0B',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              fontSize: '12.5px',
            }}
          >
            {confirmFeedBanner ? (
              <div style={{ color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Entrada confirmada:</strong>{' '}
                {confirmFeedBanner.fedCount} SKUs integrados ao estoque (+
                {confirmFeedBanner.fedPiecesTotal.toLocaleString('pt-BR')} pç / {confirmFeedBanner.fedBoxesTotal} cx).
                {confirmFeedBanner.pendingNewSkusCount > 0 && (
                  <span style={{ marginLeft: '8px', color: 'var(--text-muted)' }}>
                    • {confirmFeedBanner.pendingNewSkusCount} SKUs novos aguardam cadastro.
                  </span>
                )}
              </div>
            ) : (
              <div style={{ color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Planilha carregada para conferência:</strong>{' '}
                revise os itens abaixo e clique em <strong>Confirmar Entrada</strong> para atualizar o estoque.
              </div>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setLastImportSummary(null);
                setConfirmFeedBanner(null);
              }}
              style={{ padding: '4px', width: '26px', height: '26px', borderRadius: '50%' }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* 2. Card de Resumo do Container (Alinhamento Limpo em 2 Linhas à Esquerda + Métricas à Direita) */}
        <div
          className="card"
          style={{
            padding: '18px 22px',
            borderRadius: '14px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '20px',
          }}
        >
          {/* Esquerda: Ícone + 2 Linhas Organizadas */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: '260px', flex: 1 }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '11px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--helen-red)',
                flexShrink: 0,
              }}
            >
              <FileSpreadsheet size={20} />
            </div>

            <div style={{ minWidth: 0 }}>
              {/* Linha 1: Título + Tag Sóbria */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {formatTitle(currentInvoice)}
                </span>
                <StatusTag
                  variant={isFullyFed ? 'Reconciled' : 'Pending'}
                  label={isFullyFed ? 'Conferido' : `Conferência ${checkedCount}/${currentInvoice.items.length}`}
                />
                {newItems.length > 0 && (
                  <StatusTag
                    variant="Alert"
                    label={`${newItems.length} SKU${newItems.length > 1 ? 's' : ''} novo${newItems.length > 1 ? 's' : ''}`}
                  />
                )}
              </div>

              {/* Linha 2: Metadados Limpos */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                  marginTop: '4px',
                  flexWrap: 'wrap',
                }}
              >
                <span>{formatOriginText(currentInvoice)}</span>
                <span>•</span>
                <span>{currentInvoice.items.length} itens na planilha</span>
                {unfedExistingCount > 0 && (
                  <>
                    <span>•</span>
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {unfedExistingCount} aguardando confirmação
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Direita: Caixas + Peças + Ações (Sem Peso/Cubagem) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Total de Caixas
              </div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px', lineHeight: 1.1 }}>
                {currentInvoice.total_boxes}{' '}
                <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>cx</span>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '2px' }}>
                {currentInvoice.mixed_boxes
                  ? `${currentInvoice.own_boxes ?? currentInvoice.total_boxes - currentInvoice.mixed_boxes} fechadas + ${currentInvoice.mixed_boxes} ${
                      currentInvoice.mixed_boxes > 1 ? 'mistas' : 'mista'
                    }`
                  : 'Caixas fechadas'}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Total em Peças
              </div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px', lineHeight: 1.1 }}>
                {currentInvoice.total_pieces.toLocaleString('pt-BR')}{' '}
                <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>pç</span>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '2px' }}>
                {fedCount}/{currentInvoice.items.length} SKUs integrados
              </div>
            </div>

            {/* Ações de Conferência e CRUD do Invoice */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                paddingLeft: '14px',
                borderLeft: '1px solid var(--border-light)',
              }}
            >
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => checkAllInvoiceItems(currentInvoice.id, !allChecked)}
                style={{
                  borderRadius: 'var(--radius-pill)',
                  padding: '6px 12px',
                  fontSize: '11.5px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
                title={allChecked ? 'Desmarcar conferência' : 'Marcar todos os itens como conferidos'}
              >
                {allChecked ? <CheckSquare size={13} color="#10B981" /> : <Square size={13} />}
                <span>{allChecked ? 'Conferido' : 'Marcar Todos'}</span>
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => openEditInvoiceModal(currentInvoice)}
                style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%' }}
                title="Editar informações deste Invoice"
              >
                <Edit2 size={14} />
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDeletingInvoiceTarget(currentInvoice)}
                style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%', color: 'var(--color-danger)' }}
                title="Excluir este Invoice"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* 3. Tabela da Planilha (Com Conferência por Linha + CRUD de Itens + Sem Preços) */}
        <div className="table-container" style={{ overflowX: 'auto' }}>
          <table className="hb-table" style={{ width: '100%', minWidth: '940px' }}>
            <thead>
              <tr>
                <th style={{ width: '44px', textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={() => checkAllInvoiceItems(currentInvoice.id, !allChecked)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      padding: '2px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      color: allChecked ? '#10B981' : 'var(--text-muted)',
                    }}
                    title={allChecked ? 'Desmarcar todos' : 'Marcar todos como conferidos'}
                  >
                    {allChecked ? <CheckSquare size={15} /> : <Square size={15} />}
                  </button>
                </th>
                <th style={{ width: '56px', textAlign: 'center' }}>Foto</th>
                <th style={{ width: '125px' }}>Código</th>
                <th style={{ width: '260px' }}>Produto & Descrição</th>
                <th style={{ width: '220px' }}>Embalagem & Caixas</th>
                <th style={{ width: '120px', textAlign: 'right' }}>Quantidade</th>
                <th style={{ width: '135px' }}>Nº das Caixas</th>
                <th style={{ width: '200px', textAlign: 'right' }}>Status & Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredSheetItems.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '44px 20px', color: 'var(--text-muted)' }}>
                    <Package size={26} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                      Nenhum item encontrado para este filtro
                    </div>
                  </td>
                </tr>
              ) : (
                filteredSheetItems.map(({ item, existsInSystem }) => {
                  const isDozen =
                    item.unit_label?.toLowerCase().includes('dúzia') ||
                    item.unit_label?.toLowerCase().includes('duzia');
                  const isChecked = item.physical_checked_qty > 0 || Boolean(item.stock_fed);

                  return (
                    <tr key={item.id}>
                      {/* Checkbox de Conferência Física */}
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => toggleCheckInvoiceItem(currentInvoice.id, item.id)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            color: isChecked ? '#10B981' : 'var(--text-muted)',
                          }}
                          title={isChecked ? 'Item conferido (clique para desmarcar)' : 'Marcar item como conferido'}
                        >
                          {isChecked ? <CheckSquare size={16} /> : <Square size={16} />}
                        </button>
                      </td>

                      {/* Foto */}
                      <td style={{ textAlign: 'center' }}>
                        <div
                          onClick={() =>
                            item.image_url &&
                            setPreviewImage({
                              url: item.image_url,
                              code: item.supplier_code,
                              name: item.translated_name_pt,
                            })
                          }
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-light)',
                            background: 'var(--bg-surface-hover)',
                            overflow: 'hidden',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: item.image_url ? 'zoom-in' : 'default',
                          }}
                        >
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.supplier_code}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <Package size={15} color="var(--text-muted)" />
                          )}
                        </div>
                      </td>

                      {/* Código SKU */}
                      <td>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            fontSize: '11.5px',
                            color: 'var(--text-primary)',
                            background: 'var(--bg-surface)',
                            padding: '3px 7px',
                            borderRadius: '5px',
                            border: '1px solid var(--border-light)',
                            display: 'inline-block',
                          }}
                        >
                          {item.supplier_code}
                        </span>
                      </td>

                      {/* Produto & Descrição */}
                      <td>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {item.translated_name_pt}
                        </div>
                        {item.description_pt && (
                          <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.35 }}>
                            {item.description_pt}
                          </div>
                        )}
                      </td>

                      {/* Embalagem & Caixas */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                            {item.master_boxes ?? 0} cx
                          </span>
                          {item.units_per_box && (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>
                              • {item.units_per_box.toLocaleString('pt-BR')} un/cx
                            </span>
                          )}
                          {item.is_mixed_box && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 600,
                                padding: '1px 6px',
                                borderRadius: '4px',
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-light)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              + 1 mista
                            </span>
                          )}
                        </div>
                        {item.packaging_info && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.3 }}>
                            {item.packaging_info}
                          </div>
                        )}
                      </td>

                      {/* Quantidade */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>
                          {item.quantity_pcs.toLocaleString('pt-BR')}{' '}
                          <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>pç</span>
                        </div>
                        {isDozen && item.qty_original && (
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontWeight: 500 }}>
                            ({item.qty_original.toLocaleString('pt-BR')} dz)
                          </div>
                        )}
                        {isChecked && (
                          <div style={{ fontSize: '10.5px', color: '#10B981', fontWeight: 600, marginTop: '1px' }}>
                            Conf: {(item.physical_checked_qty || item.quantity_pcs).toLocaleString('pt-BR')}
                          </div>
                        )}
                      </td>

                      {/* Nº das Caixas */}
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                          }}
                        >
                          <Boxes size={12.5} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                          <span>{item.box_numbers || '–'}</span>
                        </span>
                      </td>

                      {/* Conferência / Status SKU + Botões Editar / Excluir Linha */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                          {existsInSystem ? (
                            item.stock_fed ? (
                              <StatusTag variant="Reconciled" label="Conferido" />
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm btn-secondary"
                                onClick={() => feedProductStockFromInvoiceItem(currentInvoice.id, item.id)}
                                style={{
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  padding: '4px 10px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                                title="Confirmar entrada deste item no estoque"
                              >
                                <Check size={11.5} />
                                <span>Confirmar</span>
                              </button>
                            )
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleSendToRegisterNewProducts([item])}
                              style={{
                                borderRadius: '6px',
                                fontSize: '11px',
                                padding: '4px 10px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="SKU novo: enviar para cadastro"
                            >
                              <Plus size={11.5} />
                              <span>Cadastrar SKU</span>
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => openEditItemModal(currentInvoice.id, item)}
                            style={{ width: '26px', height: '26px', padding: 0, borderRadius: '50%' }}
                            title="Editar item"
                          >
                            <Edit2 size={12.5} />
                          </button>

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setDeletingItemTarget({ invoiceId: currentInvoice.id, item })}
                            style={{
                              width: '26px',
                              height: '26px',
                              padding: 0,
                              borderRadius: '50%',
                              color: 'var(--color-danger)',
                            }}
                            title="Excluir item da planilha"
                          >
                            <Trash2 size={12.5} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Rodapé Limpo com Totais Físicos */}
            <tfoot>
              <tr
                style={{
                  background: 'var(--bg-surface-hover)',
                  borderTop: '2px solid var(--border-hover)',
                  fontWeight: 800,
                }}
              >
                <td colSpan={3} />
                <td style={{ fontSize: '12.5px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  TOTAL ({currentInvoice.items.length} SKUs)
                </td>
                <td style={{ fontSize: '12.5px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {currentInvoice.total_boxes} caixas{' '}
                  {currentInvoice.mixed_boxes ? (
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>
                      ({currentInvoice.own_boxes ?? currentInvoice.total_boxes - currentInvoice.mixed_boxes} fechadas +{' '}
                      {currentInvoice.mixed_boxes} {currentInvoice.mixed_boxes > 1 ? 'mistas' : 'mista'})
                    </span>
                  ) : null}
                </td>
                <td style={{ textAlign: 'right', fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {currentInvoice.total_pieces.toLocaleString('pt-BR')} pç
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Modal de Zoom na Foto do Produto */}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '13.5px' }}>
                    {previewImage.code}
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {previewImage.name}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setPreviewImage(null)}
                  style={{ borderRadius: '50%', width: '32px', height: '32px', padding: 0 }}
                >
                  <X size={18} />
                </button>
              </div>
              <img
                src={previewImage.url}
                alt={previewImage.code}
                style={{
                  width: '100%',
                  maxHeight: '520px',
                  objectFit: 'contain',
                  borderRadius: '10px',
                  background: 'var(--bg-surface)',
                }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // VISÃO 1: LISTA DE INVOICES RECOLHIDOS (/invoices-cn)
  // ============================================================================
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
      {renderModals()}

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        style={{ display: 'none' }}
        onChange={handleFileSelected}
      />

      {/* 1. Barra Superior no Padrão HelenBox: Pílulas de Filtro + Busca + Importar Planilha */}
      <div
        className="card"
        style={{
          padding: '14px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          borderRadius: '16px',
        }}
      >
        {/* Esquerda: Filtros de Status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          {onGoBack && <BackButton onClick={onGoBack} />}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: 'var(--bg-surface-hover)',
              padding: '4px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              gap: '2px',
            }}
          >
            <button
              type="button"
              onClick={() => setListFilterTab('ALL')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 15px',
                fontSize: '12.5px',
                fontWeight: listFilterTab === 'ALL' ? 700 : 500,
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: listFilterTab === 'ALL' ? 'var(--helen-black)' : 'transparent',
                color: listFilterTab === 'ALL' ? '#FFFFFF' : 'var(--text-secondary)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <span>Todos</span>
              <span style={{ opacity: 0.7, fontSize: '11.5px' }}>{enrichedInvoices.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setListFilterTab('PENDING')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 15px',
                fontSize: '12.5px',
                fontWeight: listFilterTab === 'PENDING' ? 700 : 500,
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: listFilterTab === 'PENDING' ? 'var(--helen-black)' : 'transparent',
                color: listFilterTab === 'PENDING' ? '#FFFFFF' : 'var(--text-secondary)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#F59E0B' }} />
              <span>Pendentes</span>
              <span style={{ opacity: 0.7, fontSize: '11.5px' }}>{pendingInvoicesCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setListFilterTab('RECONCILED')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 15px',
                fontSize: '12.5px',
                fontWeight: listFilterTab === 'RECONCILED' ? 700 : 500,
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: listFilterTab === 'RECONCILED' ? 'var(--helen-black)' : 'transparent',
                color: listFilterTab === 'RECONCILED' ? '#FFFFFF' : 'var(--text-secondary)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10B981' }} />
              <span>Conferidos</span>
              <span style={{ opacity: 0.7, fontSize: '11.5px' }}>{reconciledInvoicesCount}</span>
            </button>
          </div>
        </div>

        {/* Direita: Busca + Botão Importar Planilha */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            flex: '1 1 auto',
            justifyContent: 'flex-end',
            minWidth: 0,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '310px', minWidth: '180px' }}>
            <input
              type="text"
              placeholder="Buscar container, código ou nº da caixa..."
              value={listSearchQuery}
              onChange={(e) => setListSearchQuery(e.target.value)}
              style={{
                width: '100%',
                height: '36px',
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
              size={13.5}
              color="var(--text-muted)"
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
            style={{
              height: '36px',
              padding: '0 16px',
              borderRadius: 'var(--radius-pill)',
              fontSize: '12.5px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <Upload size={13.5} />
            <span>{isImporting ? 'Importando...' : 'Importar Planilha'}</span>
          </button>
        </div>
      </div>

      {/* Alerta de erro na importação */}
      {importError && (
        <div
          className="card"
          style={{
            padding: '12px 18px',
            borderRadius: '12px',
            borderLeft: '3px solid var(--color-danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            fontSize: '12.5px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-danger)', fontWeight: 600 }}>
            <AlertCircle size={15} />
            <span>{importError}</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setImportError(null)}
            style={{ padding: '4px' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Aviso Sóbrio após Importar Planilha */}
      {lastImportSummary && (
        <div
          className="card"
          style={{
            padding: '12px 18px',
            borderRadius: '12px',
            borderLeft: '3px solid #F59E0B',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            fontSize: '12.5px',
          }}
        >
          <div style={{ color: 'var(--text-secondary)' }}>
            <strong style={{ color: 'var(--text-primary)' }}>Planilha importada:</strong>{' '}
            {lastImportSummary.matchedCount} SKUs vinculados ao catálogo e {lastImportSummary.newItems.length} novos.
            Abra o invoice para conferir os itens antes de confirmar a entrada.
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {lastImportSummary.firstInvoiceId && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => navigate(`/invoices-cn/${lastImportSummary.firstInvoiceId}`)}
                style={{
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  padding: '5px 12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <span>Abrir Invoice</span>
                <ArrowRight size={12.5} />
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setLastImportSummary(null)}
              style={{ padding: '4px', width: '26px', height: '26px', borderRadius: '50%' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* 2. Lista de Invoices Recolhidos (Padrão Estruturado e Sóbrio) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {filteredInvoicesList.length === 0 ? (
          <div
            className="card"
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              color: 'var(--text-muted)',
              borderRadius: '14px',
            }}
          >
            <FileSpreadsheet size={26} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Nenhum invoice encontrado
            </div>
            <div style={{ fontSize: '12px', marginTop: '4px' }}>
              Tente buscar por outro termo ou importe uma nova planilha.
            </div>
          </div>
        ) : (
          filteredInvoicesList.map(({ invoice: inv, newItems, fedCount, isFullyFed, unfedExistingCount }) => (
            <div
              key={inv.id}
              className="card"
              onClick={() => navigate(`/invoices-cn/${inv.id}`)}
              style={{
                padding: '16px 20px',
                borderRadius: '14px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '18px',
                cursor: 'pointer',
                transition: 'border-color var(--transition-fast)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--border-hover)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--border-light)';
              }}
            >
              {/* Esquerda: Ícone + 2 Linhas Alinhadas (Título + Tag na Linha 1, Metadados na Linha 2) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: '260px', flex: 1 }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '11px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-light)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--helen-red)',
                    flexShrink: 0,
                  }}
                >
                  <FileSpreadsheet size={20} />
                </div>

                <div style={{ minWidth: 0 }}>
                  {/* Linha 1: Nome do Container + Tag Sóbria */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '14.5px', fontWeight: 800, color: 'var(--text-primary)' }}>
                      {formatTitle(inv)}
                    </span>
                    <StatusTag
                      variant={isFullyFed ? 'Reconciled' : 'Pending'}
                      label={isFullyFed ? 'Conferido' : 'Pendente'}
                    />
                    {newItems.length > 0 && (
                      <StatusTag
                        variant="Alert"
                        label={`${newItems.length} SKU${newItems.length > 1 ? 's' : ''} novo${newItems.length > 1 ? 's' : ''}`}
                      />
                    )}
                  </div>

                  {/* Linha 2: Origem • Total de SKUs • Resumo de Pendências */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '11.5px',
                      color: 'var(--text-muted)',
                      marginTop: '4px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span>{formatOriginText(inv)}</span>
                    <span>•</span>
                    <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                      {inv.items.length} SKUs
                    </span>
                    {!isFullyFed && unfedExistingCount > 0 && (
                      <>
                        <span>•</span>
                        <span>{unfedExistingCount} aguardando confirmação</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Direita: Caixas + Peças + Ações (Sem Peso/Cubagem) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
                <div style={{ textAlign: 'right' }}>
                  <div
                    style={{
                      fontSize: '16.5px',
                      fontWeight: 800,
                      color: 'var(--text-primary)',
                      lineHeight: 1.1,
                    }}
                  >
                    {inv.total_boxes}{' '}
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>cx</span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, marginTop: '2px' }}>
                    {inv.mixed_boxes
                      ? `${inv.own_boxes ?? inv.total_boxes - inv.mixed_boxes} fechadas + ${inv.mixed_boxes} ${
                          inv.mixed_boxes > 1 ? 'mistas' : 'mista'
                        }`
                      : 'Caixas fechadas'}
                  </div>
                </div>

                <div style={{ textAlign: 'right', minWidth: '88px' }}>
                  <div
                    style={{
                      fontSize: '16.5px',
                      fontWeight: 800,
                      color: 'var(--text-primary)',
                      lineHeight: 1.1,
                    }}
                  >
                    {inv.total_pieces.toLocaleString('pt-BR')}{' '}
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>pç</span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, marginTop: '2px' }}>
                    {fedCount}/{inv.items.length} integrados
                  </div>
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    paddingLeft: '14px',
                    borderLeft: '1px solid var(--border-light)',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openEditInvoiceModal(inv)}
                    style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%' }}
                    title="Editar informações do Invoice"
                  >
                    <Edit2 size={14} />
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setDeletingInvoiceTarget(inv)}
                    style={{
                      width: '30px',
                      height: '30px',
                      padding: 0,
                      borderRadius: '50%',
                      color: 'var(--color-danger)',
                    }}
                    title="Excluir Invoice"
                  >
                    <Trash2 size={14} />
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => navigate(`/invoices-cn/${inv.id}`)}
                    style={{
                      width: '30px',
                      height: '30px',
                      padding: 0,
                      borderRadius: '50%',
                      color: 'var(--text-muted)',
                    }}
                    title="Abrir planilha deste invoice"
                  >
                    <ChevronRight size={17} />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
