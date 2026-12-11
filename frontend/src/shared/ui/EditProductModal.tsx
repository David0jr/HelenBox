import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, ChevronDown, X } from 'lucide-react';
import type { Product, ProductVariant, StorageAisle, StorageFloor, Warehouse } from '../types';
import { BackButton } from './BackButton';
import { ProductThumb } from './ProductThumb';
import { useViewport } from '../hooks/useViewport';

export interface EditProductFormState {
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
}

interface EditProductModalProps {
  form: EditProductFormState | null;
  warehouses: Warehouse[];
  storageFloors: StorageFloor[];
  storageAisles: StorageAisle[];
  onChange: (next: EditProductFormState) => void;
  onSelectVariant: (product: Product & { variants: ProductVariant[] }, variant: ProductVariant) => void;
  onScanBarcode: (target: 'UNIT' | 'BOX') => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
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
      padding: '2px 0',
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
    <span style={{ fontSize: '12.5px', fontWeight: 500, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
      {label}
    </span>
  </button>
);

export const EditProductModal: React.FC<EditProductModalProps> = ({
  form,
  warehouses,
  storageFloors,
  storageAisles,
  onChange,
  onSelectVariant,
  onScanBarcode,
  onSubmit,
  onClose,
}) => {
  const { isMobile } = useViewport();

  useEffect(() => {
    if (!form) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [form, onClose]);

  const availableFloors = useMemo(() => {
    if (!form) return [];
    const list = storageFloors.filter((f) => f.warehouse_code === form.warehouse_code);
    return list.length > 0
      ? list
      : [{ id: 'fallback-p1', warehouse_code: form.warehouse_code, code: 'P1', name: 'Piso 1' }];
  }, [storageFloors, form]);

  const availableAisles = useMemo(() => {
    if (!form) return [];
    const list = storageAisles.filter(
      (a) => a.warehouse_code === form.warehouse_code && (a.floor_code || 'P1') === form.floor
    );
    const hasCurrent = list.some((a) => a.code.toUpperCase() === (form.aisle || 'A').toUpperCase());
    if (!hasCurrent && form.aisle) {
      return [
        {
          id: `custom-aisle-${form.aisle}`,
          warehouse_code: form.warehouse_code,
          floor_code: form.floor,
          code: form.aisle.toUpperCase(),
          name: `Rua ${form.aisle.toUpperCase()}`,
          description: '',
        },
        ...list,
      ];
    }
    return list.length > 0
      ? list
      : [
          {
            id: 'fallback-a',
            warehouse_code: form.warehouse_code,
            floor_code: form.floor,
            code: 'A',
            name: 'Rua A',
            description: '',
          },
        ];
  }, [storageAisles, form]);

  if (!form) return null;

  const activeVariant =
    form.product.variants.find((v) => v.id === form.variant_id) || form.product.variants[0];
  const thumbUrl = activeVariant?.image_url || form.product.image_url;
  const isPacoteMode = form.packaging_info.toLowerCase().includes('pacote');
  const packSingular = isPacoteMode ? 'Pacote' : 'Caixa';
  const packPlural = isPacoteMode ? 'Pacotes' : 'Caixas';

  const handleSwitchPackMode = (mode: 'CAIXA' | 'PACOTE') => {
    const qty = form.units_per_box || '12';
    const currentInfo = form.packaging_info.trim();
    let nextInfo = currentInfo;
    if (mode === 'PACOTE') {
      nextInfo = /caixa/i.test(currentInfo)
        ? currentInfo.replace(/caixas?/gi, 'Pacote')
        : currentInfo.toLowerCase().includes('pacote')
        ? currentInfo
        : `Pacote c/ ${qty}`;
    } else {
      nextInfo = /pacotes?/i.test(currentInfo)
        ? currentInfo.replace(/pacotes?/gi, 'Caixa')
        : currentInfo.toLowerCase().includes('caixa')
        ? currentInfo
        : `Caixa c/ ${qty}`;
    }
    onChange({ ...form, packaging_info: nextInfo });
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    height: isMobile ? '44px' : '40px',
    padding: '0 12px',
    borderRadius: '10px',
    border: '1px solid #E5E7EB',
    background: '#F9FAFB',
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
    background: '#FFFFFF',
    cursor: 'pointer',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--text-secondary)',
    marginBottom: '6px',
  };

  const sectionCardStyle: React.CSSProperties = {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-light)',
    borderRadius: '14px',
    padding: isMobile ? '14px' : '16px 18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  };

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: '13px',
    fontWeight: 700,
    color: 'var(--text-primary)',
    margin: 0,
    letterSpacing: '-0.01em',
  };

  const handleSelectWarehouse = (whCode: string) => {
    const nextFloors = storageFloors.filter((f) => f.warehouse_code === whCode);
    const nextFloor = nextFloors[0]?.code || 'P1';
    const nextAisles = storageAisles.filter(
      (a) => a.warehouse_code === whCode && (a.floor_code || 'P1') === nextFloor
    );
    onChange({
      ...form,
      warehouse_code: whCode,
      floor: nextFloor,
      aisle: nextAisles[0]?.code || form.aisle || 'A',
    });
  };

  const handleSelectFloor = (flCode: string) => {
    const nextAisles = storageAisles.filter(
      (a) => a.warehouse_code === form.warehouse_code && (a.floor_code || 'P1') === flCode
    );
    onChange({
      ...form,
      floor: flCode,
      aisle: nextAisles[0]?.code || form.aisle || 'A',
    });
  };

  const shortWhLabel = (wh: Warehouse) => {
    if (isMobile) return wh.code;
    const base = wh.name.split('(')[0].replace(/Galpão\s*\d+\s*-\s*/i, '').trim();
    return base ? `${wh.code} · ${base}` : wh.code;
  };

  const modalContent = (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(17, 24, 39, 0.52)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2350,
        padding: isMobile ? '0' : '20px',
      }}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={onSubmit}
        style={{
          width: '100%',
          maxWidth: isMobile ? '100%' : '720px',
          maxHeight: isMobile ? '100dvh' : '90vh',
          height: isMobile ? '100dvh' : 'auto',
          borderRadius: isMobile ? '0' : '16px',
          background: '#F8FAFC',
          border: isMobile ? 'none' : '1px solid var(--border-light)',
          boxShadow: isMobile ? 'none' : '0 24px 60px rgba(17, 24, 39, 0.2)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          textAlign: 'left',
        }}
      >
        {/* Sticky Top Header */}
        <div
          style={{
            background: 'var(--bg-card)',
            borderBottom: '1px solid var(--border-light)',
            padding: isMobile
              ? 'calc(12px + env(safe-area-inset-top, 0px)) 16px 12px'
              : '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
            {isMobile ? (
              <BackButton variant="icon" onClick={onClose} ariaLabel="Voltar" />
            ) : (
              <ProductThumb src={thumbUrl} alt={form.name_pt} size={44} />
            )}

            <div style={{ minWidth: 0, flex: 1 }}>
              <h2
                style={{
                  fontSize: isMobile ? '16.5px' : '17px',
                  fontWeight: 700,
                  margin: 0,
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.02em',
                }}
              >
                Editar Produto
              </h2>
              {!isMobile && (
                <div
                  style={{
                    fontSize: '12px',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                    marginTop: '2px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {form.variant_sku} · {form.category}
                </div>
              )}
            </div>
          </div>

          {!isMobile && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9999px',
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
          )}
        </div>

        {/* Scrollable Content */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '14px 14px 18px' : '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          {/* Mobile Compact Product Preview Card */}
          {isMobile && (
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-light)',
                borderRadius: '14px',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <ProductThumb src={thumbUrl} alt={form.name_pt} size={44} />
              <div style={{ minWidth: 0, flex: 1 }}>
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
                  {form.name_pt}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                  {form.variant_sku}
                  {form.product.variants.length > 1 ? ` · ${form.product.variants.length} cores` : ''}
                </div>
              </div>
            </div>
          )}

          {/* Section 1: Identificação */}
          <div style={sectionCardStyle}>
            <h3 style={sectionTitleStyle}>Identificação</h3>

            {form.product.variants.length > 1 && (
              <div>
                <label style={labelStyle}>Variação / Cor</label>
                <div style={{ position: 'relative' }}>
                  <select
                    value={form.variant_id}
                    onChange={(e) => {
                      const targetVar = form.product.variants.find((x) => x.id === e.target.value);
                      if (targetVar) onSelectVariant(form.product, targetVar);
                    }}
                    style={selectStyle}
                  >
                    {form.product.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.variant_sku} — {v.color_name || v.aroma_flavor || form.product.name_pt}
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
            )}

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>Nome do Produto</label>
                <input
                  type="text"
                  value={form.name_pt}
                  onChange={(e) => onChange({ ...form, name_pt: e.target.value })}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={labelStyle}>Categoria</label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => onChange({ ...form, category: e.target.value })}
                  required
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={labelStyle}>Código SKU</label>
                <input
                  type="text"
                  value={form.variant_sku}
                  onChange={(e) =>
                    onChange({
                      ...form,
                      variant_sku: e.target.value,
                      supplier_code: form.product.variants.length <= 1 ? e.target.value : form.supplier_code,
                    })
                  }
                  required
                  style={{ ...inputStyle, fontFamily: 'var(--font-mono)', fontWeight: 600 }}
                />
              </div>

              <div>
                <label style={labelStyle}>Embalagem / Especificação</label>
                <input
                  type="text"
                  placeholder="Ex: Caixa c/ 12"
                  value={form.packaging_info}
                  onChange={(e) => onChange({ ...form, packaging_info: e.target.value })}
                  style={inputStyle}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Códigos de Barras (EAN) */}
          <div style={sectionCardStyle}>
            <h3 style={sectionTitleStyle}>Códigos de Barras (EAN)</h3>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>EAN Unidade / Frasco (1 un)</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    placeholder="Ex: 6972760070118"
                    value={form.factory_barcode}
                    onChange={(e) => onChange({ ...form, factory_barcode: e.target.value })}
                    style={{ ...inputStyle, flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)' }}
                  />
                  <button
                    type="button"
                    onClick={() => onScanBarcode('UNIT')}
                    title="Ler EAN do frasco com a câmera"
                    aria-label="Ler EAN do frasco"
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
                  EAN {packSingular} ({form.units_per_box || '12'} un)
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    placeholder="Ex: 6972760070224"
                    value={form.box_barcode}
                    onChange={(e) => onChange({ ...form, box_barcode: e.target.value })}
                    style={{ ...inputStyle, flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)' }}
                  />
                  <button
                    type="button"
                    onClick={() => onScanBarcode('BOX')}
                    title="Ler EAN da caixinha com a câmera"
                    aria-label="Ler EAN da caixinha"
                    style={{
                      height: isMobile ? '44px' : '40px',
                      width: isMobile ? '44px' : 'auto',
                      padding: isMobile ? '0' : '0 13px',
                      borderRadius: '10px',
                      border: '1px solid #E5E7EB',
                      background: '#FFFFFF',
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

            {form.product.variants.length > 1 && (
              <MonochromeToggle
                checked={form.apply_barcode_to_all}
                onToggle={(next) => onChange({ ...form, apply_barcode_to_all: next })}
                label={`Aplicar códigos em todas as ${form.product.variants.length} variações`}
              />
            )}
          </div>

          {/* Section 3: Estoque (separate card on mobile, unified with Endereçamento on desktop) */}
          <div style={sectionCardStyle}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <h3 style={sectionTitleStyle}>{isMobile ? 'Estoque' : 'Estoque e Endereçamento'}</h3>

              <div
                style={{
                  display: 'inline-flex',
                  padding: '2px',
                  borderRadius: '9px',
                  background: '#F3F4F6',
                  border: '1px solid #E5E7EB',
                  gap: '2px',
                }}
              >
                {(['CAIXA', 'PACOTE'] as const).map((mode) => {
                  const active = mode === 'PACOTE' ? isPacoteMode : !isPacoteMode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleSwitchPackMode(mode)}
                      style={{
                        height: '26px',
                        padding: '0 10px',
                        borderRadius: '7px',
                        border: 'none',
                        background: active ? 'var(--helen-black)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--text-secondary)',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {mode === 'CAIXA' ? 'Caixa' : 'Pacote'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: '10px' }}>
              <div>
                <label style={labelStyle}>Estoque (pç)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={form.stock_units}
                  onChange={(e) => onChange({ ...form, stock_units: e.target.value })}
                  style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }}
                />
              </div>

              <div>
                <label style={labelStyle}>{packPlural}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={form.boxes_count}
                  onChange={(e) => onChange({ ...form, boxes_count: e.target.value })}
                  style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }}
                />
              </div>

              <div>
                <label style={labelStyle}>Unid. / {packSingular}</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={form.units_per_box}
                  onChange={(e) => onChange({ ...form, units_per_box: e.target.value })}
                  style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }}
                />
              </div>

              <div>
                <label style={labelStyle}>Nº {isPacoteMode ? 'dos Pacotes' : 'das Caixas'}</label>
                <input
                  type="text"
                  placeholder="—"
                  value={form.box_numbers}
                  onChange={(e) => onChange({ ...form, box_numbers: e.target.value })}
                  style={inputStyle}
                />
              </div>
            </div>

            {!isMobile && (
              <>
                {/* Segmented Galpão Control */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${Math.max(1, warehouses.length)}, minmax(0, 1fr))`,
                    gap: '4px',
                    background: '#F3F4F6',
                    padding: '4px',
                    borderRadius: '11px',
                    marginTop: '4px',
                  }}
                >
                  {warehouses.map((wh) => {
                    const active = form.warehouse_code === wh.code;
                    return (
                      <button
                        key={wh.id}
                        type="button"
                        onClick={() => handleSelectWarehouse(wh.code)}
                        style={{
                          height: '34px',
                          borderRadius: '8px',
                          border: 'none',
                          background: active ? 'var(--helen-black)' : 'transparent',
                          color: active ? '#FFFFFF' : 'var(--text-secondary)',
                          fontSize: '12.5px',
                          fontWeight: active ? 600 : 500,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          padding: '0 10px',
                        }}
                      >
                        {shortWhLabel(wh)}
                      </button>
                    );
                  })}
                </div>

                {/* Piso / Andar + Rua */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={labelStyle}>Piso / Andar</label>
                    <div style={{ position: 'relative' }}>
                      <select
                        value={form.floor}
                        onChange={(e) => handleSelectFloor(e.target.value)}
                        style={selectStyle}
                      >
                        {availableFloors.map((fl) => (
                          <option key={fl.id} value={fl.code}>
                            {fl.name} ({fl.code})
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
                    <label style={labelStyle}>Rua</label>
                    <div style={{ position: 'relative' }}>
                      <select
                        value={form.aisle}
                        onChange={(e) => onChange({ ...form, aisle: e.target.value })}
                        style={selectStyle}
                      >
                        {availableAisles.map((a) => (
                          <option key={a.id} value={a.code}>
                            {a.name || `Rua ${a.code}`}
                            {a.description ? ` · ${a.description}` : ''}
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

                <MonochromeToggle
                  checked={form.is_mixed_box}
                  onToggle={(next) => onChange({ ...form, is_mixed_box: next })}
                  label="Possui caixa mista compartilhada (+1 mista)"
                />
              </>
            )}
          </div>

          {/* Mobile Separate Location Card (matches approved mobile mockup) */}
          {isMobile && (
            <div style={sectionCardStyle}>
              <h3 style={sectionTitleStyle}>Localização</h3>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.max(1, warehouses.length)}, minmax(0, 1fr))`,
                  gap: '4px',
                  background: '#F3F4F6',
                  padding: '4px',
                  borderRadius: '11px',
                }}
              >
                {warehouses.map((wh) => {
                  const active = form.warehouse_code === wh.code;
                  return (
                    <button
                      key={wh.id}
                      type="button"
                      onClick={() => handleSelectWarehouse(wh.code)}
                      style={{
                        height: '36px',
                        borderRadius: '8px',
                        border: 'none',
                        background: active ? 'var(--helen-black)' : 'transparent',
                        color: active ? '#FFFFFF' : 'var(--text-secondary)',
                        fontSize: '13px',
                        fontWeight: active ? 600 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      {wh.code}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div style={{ position: 'relative' }}>
                  <select
                    value={form.floor}
                    onChange={(e) => handleSelectFloor(e.target.value)}
                    style={selectStyle}
                  >
                    {availableFloors.map((fl) => (
                      <option key={fl.id} value={fl.code}>
                        {fl.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', right: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                </div>

                <div style={{ position: 'relative' }}>
                  <select
                    value={form.aisle}
                    onChange={(e) => onChange({ ...form, aisle: e.target.value })}
                    style={selectStyle}
                  >
                    {availableAisles.map((a) => (
                      <option key={a.id} value={a.code}>
                        {a.name || `Rua ${a.code}`}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    color="var(--text-muted)"
                    style={{ position: 'absolute', right: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                </div>
              </div>

              <MonochromeToggle
                checked={form.is_mixed_box}
                onToggle={(next) => onChange({ ...form, is_mixed_box: next })}
                label="Caixa mista compartilhada"
              />
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar (zero bottom-nav overlap) */}
        <div
          style={{
            background: 'var(--bg-card)',
            borderTop: '1px solid var(--border-light)',
            padding: isMobile
              ? '12px 16px calc(14px + env(safe-area-inset-bottom, 0px))'
              : '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isMobile ? 'stretch' : 'flex-end',
            gap: '10px',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: isMobile ? 1 : 'initial',
              height: isMobile ? '46px' : '40px',
              padding: '0 18px',
              borderRadius: isMobile ? '12px' : '10px',
              border: '1px solid #E5E7EB',
              background: '#FFFFFF',
              color: 'var(--text-primary)',
              fontSize: '13.5px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Cancelar
          </button>

          <button
            type="submit"
            style={{
              flex: isMobile ? 1.35 : 'initial',
              height: isMobile ? '46px' : '40px',
              padding: '0 20px',
              borderRadius: isMobile ? '12px' : '10px',
              border: 'none',
              background: 'var(--helen-black)',
              color: '#FFFFFF',
              fontSize: '13.5px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
              cursor: 'pointer',
            }}
          >
            <Check size={15} />
            <span>Salvar Alterações</span>
          </button>
        </div>
      </form>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
