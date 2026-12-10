import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, MapPin, Boxes, Edit2, Trash2, ArrowRightLeft, Barcode } from 'lucide-react';
import type { Product, ProductVariant, ProductUom } from '../types';
import { ProductThumb } from './ProductThumb';
import { HashtagSwatch } from './HashtagSwatch';
import { BackButton } from './BackButton';
import { getVariantBoxBarcodes, getVariantUnitBarcodes } from '../lib/barcodeLookup';
import { useViewport } from '../hooks/useViewport';

export interface ProductDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: (Product & { variants?: ProductVariant[] }) | null;
  variant?: ProductVariant | null;
  onOpenLabelModal: (product: Product, variant?: ProductVariant, uom?: ProductUom) => void;
  onOpenRelocateModal: (product: Product, variant?: ProductVariant) => void;
  onEditProduct?: (product: Product & { variants?: ProductVariant[] }, variant?: ProductVariant) => void;
  onDeleteProduct?: (product: Product & { variants?: ProductVariant[] }, variant?: ProductVariant) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  isOpen,
  onClose,
  product: prod,
  variant: propVariant,
  onOpenLabelModal,
  onOpenRelocateModal,
  onEditProduct,
  onDeleteProduct,
}) => {
  const { isMobile } = useViewport();
  const [zoomImage, setZoomImage] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomImage) setZoomImage(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, zoomImage, onClose]);

  if (!isOpen || !prod) return null;

  const v: ProductVariant = propVariant || prod.variants?.[0] || {
    id: `v-${prod.id}`,
    product_id: prod.id,
    variant_sku: prod.sku_helenbox || prod.supplier_code,
    volume: 'Unidade',
    stock_units: prod.total_stock_units || 0,
    boxes_count: 0,
    aisle: 'A',
    shelf: '01',
    level: 'N1',
    warehouse_code: 'DEP1',
    unit_label: 'Peça',
  };

  const varStock = v.stock_units || 0;
  const isVarOut = varStock === 0;
  const varImage = v.image_url || prod.image_url;
  const unitSuffix = v.unit_label === 'Pacote' ? 'pct' : v.unit_label === 'Dúzia' ? 'dz' : 'pç';
  const allUnitBarcodes = getVariantUnitBarcodes(v);
  const allBoxBarcodes = getVariantBoxBarcodes(v);

  const modalBody = (
    <>
      <div
        className="modal-overlay"
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.52)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 2300,
          padding: isMobile ? '0' : '16px',
        }}
      >
        <div
          className={isMobile ? 'hb-mobile-fullscreen' : 'card'}
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: isMobile ? '100%' : '540px',
            maxHeight: isMobile ? '100dvh' : '88vh',
            height: isMobile ? '100dvh' : 'auto',
            overflowY: isMobile ? 'hidden' : 'auto',
            borderRadius: isMobile ? '0' : '14px',
            background: 'var(--bg-card)',
            border: isMobile ? 'none' : '1px solid var(--border-light)',
            boxShadow: isMobile ? 'none' : '0 20px 50px rgba(0,0,0,0.16)',
            padding: isMobile ? '0' : '22px',
            display: 'flex',
            flexDirection: 'column',
            gap: isMobile ? '0' : '16px',
            textAlign: 'left',
          }}
        >
          {/* Mobile Fixed Top Bar with modern circular BackButton + 1-tap Editar button */}
          {isMobile && (
            <div className="hb-mobile-header" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <BackButton variant="icon" onClick={onClose} ariaLabel="Voltar" />
                <span style={{ fontSize: '16.5px', fontWeight: 700, letterSpacing: '-0.015em', color: 'var(--text-primary)' }}>
                  Detalhes do Produto
                </span>
              </div>
              {onEditProduct && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditProduct(prod, v);
                  }}
                  style={{
                    height: '34px',
                    padding: '0 12px',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'var(--helen-black)',
                    color: '#FFFFFF',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <Edit2 size={13} />
                  <span>Editar</span>
                </button>
              )}
            </div>
          )}

          <div
            style={{
              flex: 1,
              overflowY: isMobile ? 'auto' : 'visible',
              padding: isMobile ? '20px 18px' : '0',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px',
            }}
          >
          {/* Cabeçalho do Produto / SKU Individual */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '14px',
              paddingBottom: '14px',
              borderBottom: '1px solid var(--border-light)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '12px' : '16px', minWidth: 0, flex: 1 }}>
              <ProductThumb
                src={varImage}
                alt={v.variant_sku}
                hexColor={v.hex_color}
                size={isMobile ? 64 : 76}
                onClickImage={
                  varImage
                    ? () => setZoomImage({ url: varImage, title: `${prod.name_pt} (${v.variant_sku})` })
                    : undefined
                }
              />

              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '12px',
                      fontWeight: 800,
                      color: '#FFFFFF',
                      background: 'var(--helen-black)',
                      padding: '3px 9px',
                      borderRadius: '6px',
                    }}
                  >
                    {v.variant_sku}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-light)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {prod.category}
                  </span>
                  {v.collection_code && (
                    <HashtagSwatch
                      collectionCode={v.collection_code}
                      colorCode={v.color_code}
                      hexColor={v.hex_color}
                      size="sm"
                    />
                  )}
                </div>

                <h2 style={{ fontSize: isMobile ? '15.5px' : '16.5px', fontWeight: 600, color: 'var(--text-primary)', margin: '8px 0 0', lineHeight: 1.3 }}>
                  {prod.name_pt}
                </h2>

                {(v.aroma_flavor || v.color_tone) &&
                  (v.aroma_flavor || v.color_tone) !== prod.name_pt && (
                    <div
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--text-secondary)',
                        marginTop: '3px',
                        lineHeight: 1.35,
                        fontWeight: 400,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {v.aroma_flavor || v.color_tone}
                    </div>
                  )}
              </div>
            </div>

            {!isMobile && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onClose}
                style={{ width: '34px', height: '34px', padding: 0, borderRadius: '50%', flexShrink: 0 }}
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Grade de Informações Deste SKU (minmax(0, 1fr) evita estouro horizontal no mobile) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: isMobile ? '10px' : '12px',
            }}
          >
            {/* Estoque */}
            <div
              style={{
                minWidth: 0,
                padding: isMobile ? '14px' : '14px 16px',
                borderRadius: '12px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-light)',
              }}
            >
              <div
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                }}
              >
                Estoque Disponível
              </div>
              <div
                style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  color: isVarOut ? 'var(--color-danger)' : 'var(--text-primary)',
                  marginTop: '4px',
                  lineHeight: 1.2,
                }}
              >
                {isVarOut
                  ? 'Esgotado'
                  : v.unit_label === 'Dúzia' && v.qty_original
                  ? `${v.qty_original} dz (${varStock.toLocaleString('pt-BR')} pç)`
                  : `${varStock.toLocaleString('pt-BR')} ${unitSuffix}`}
              </div>
            </div>

            {/* Caixas & Embalagem */}
            <div
              style={{
                minWidth: 0,
                padding: isMobile ? '14px' : '14px 16px',
                borderRadius: '12px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-light)',
              }}
            >
              <div
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                }}
              >
                Embalagem & Caixas
              </div>
              <div
                style={{
                  fontSize: '14.5px',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  marginTop: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  flexWrap: 'wrap',
                }}
              >
                <span>
                  {v.boxes_count || 0} cx {v.units_per_box ? `(${v.units_per_box} un/cx)` : ''}
                </span>
                {v.is_mixed_box && (
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: '5px',
                      background: 'var(--bg-surface-hover)',
                      border: '1px solid var(--border-light)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    + Caixa Mista
                  </span>
                )}
              </div>
              {v.packaging_info && (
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
                  {v.packaging_info}
                </div>
              )}
            </div>

            {/* Endereçamento */}
            <div
              style={{
                minWidth: 0,
                padding: isMobile ? '14px' : '14px 16px',
                borderRadius: '12px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-light)',
              }}
            >
              <div
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                }}
              >
                Localização no Galpão
              </div>
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  marginTop: '6px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '5px',
                  lineHeight: 1.35,
                }}
              >
                <MapPin size={13} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: '2px' }} />
                <span style={{ wordBreak: 'break-word' }}>
                  {v.warehouse_code || 'DEP1'} · {v.floor || 'P1'} · Rua {v.aisle || 'A'}
                </span>
              </div>
            </div>

            {/* Código de Barras / Numeração das Caixas */}
            <div
              style={{
                minWidth: 0,
                padding: isMobile ? '14px' : '14px 16px',
                borderRadius: '12px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-light)',
              }}
            >
              <div
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                }}
              >
                {(allUnitBarcodes.length > 0 || allBoxBarcodes.length > 0) && !v.box_numbers ? 'Códigos de Barras' : 'Nº das Caixas'}
              </div>
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  marginTop: '6px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '5px',
                  lineHeight: 1.35,
                }}
              >
                {(allUnitBarcodes.length > 0 || allBoxBarcodes.length > 0) && !v.box_numbers ? (
                  <Barcode size={13} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: '2px' }} />
                ) : (
                  <Boxes size={13} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: '2px' }} />
                )}
                <span style={{ wordBreak: 'break-word' }}>
                  {v.box_numbers
                    ? `Cx #${v.box_numbers}`
                    : allUnitBarcodes.length > 0
                    ? `Un: ${allUnitBarcodes.join(', ')}`
                    : allBoxBarcodes.length > 0
                    ? `Cx: ${allBoxBarcodes.join(', ')}`
                    : 'Não informado'}
                </span>
              </div>
              {v.box_numbers && allUnitBarcodes.length > 0 && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px', wordBreak: 'break-word' }}>
                  Un: {allUnitBarcodes.join(', ')}
                </div>
              )}
              {allBoxBarcodes.length > 0 && (allUnitBarcodes.length > 0 || v.box_numbers) && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', wordBreak: 'break-word' }}>
                  Cx ({v.units_per_box || 12} un): {allBoxBarcodes.join(', ')}
                </div>
              )}
              {v.container_date && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  Contêiner {v.container_date}
                </div>
              )}
            </div>
          </div>
          </div>

          {/* Rodapé de Ações Exclusivas Deste SKU */}
          <div
            className={isMobile ? 'hb-mobile-footer-actions' : undefined}
            style={
              isMobile
                ? undefined
                : {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '14px 0 0',
                    borderTop: '1px solid var(--border-light)',
                    background: 'transparent',
                    flexWrap: 'wrap',
                    flexShrink: 0,
                  }
            }
          >
            {(onEditProduct || onDeleteProduct) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: isMobile ? '100%' : 'auto' }}>
                {onEditProduct && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => {
                      onClose();
                      onEditProduct(prod, v);
                    }}
                    style={{
                      flex: isMobile ? 1 : 'initial',
                      minHeight: isMobile ? '44px' : '34px',
                      justifyContent: 'center',
                      borderRadius: isMobile ? '12px' : '10px',
                      padding: isMobile ? '0 14px' : '7px 14px',
                      fontSize: isMobile ? '13px' : '12px',
                    }}
                  >
                    <Edit2 size={14} />
                    <span>Editar</span>
                  </button>
                )}

                {onDeleteProduct && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => {
                      onClose();
                      onDeleteProduct(prod, v);
                    }}
                    style={{
                      flex: isMobile ? 1 : 'initial',
                      minHeight: isMobile ? '44px' : '34px',
                      justifyContent: 'center',
                      borderRadius: isMobile ? '12px' : '10px',
                      padding: isMobile ? '0 14px' : '7px 14px',
                      fontSize: isMobile ? '13px' : '12px',
                      color: 'var(--color-danger)',
                      borderColor: isMobile ? 'rgba(220, 38, 38, 0.22)' : 'var(--border-light)',
                      background: isMobile ? 'rgba(220, 38, 38, 0.04)' : 'var(--bg-card)',
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Excluir</span>
                  </button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: isMobile ? '100%' : 'auto' }}>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  onClose();
                  onOpenRelocateModal(prod, v);
                }}
                style={{
                  flex: isMobile ? 1 : 'initial',
                  minHeight: isMobile ? '46px' : '34px',
                  justifyContent: 'center',
                  borderRadius: isMobile ? '12px' : '10px',
                  padding: isMobile ? '0 16px' : '7px 14px',
                  fontSize: isMobile ? '13.5px' : '12px',
                }}
              >
                <ArrowRightLeft size={14} />
                <span>Realocar</span>
              </button>

              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  onClose();
                  onOpenLabelModal(prod, v);
                }}
                style={{
                  flex: isMobile ? 1.25 : 'initial',
                  minHeight: isMobile ? '46px' : '34px',
                  justifyContent: 'center',
                  borderRadius: isMobile ? '12px' : '10px',
                  padding: isMobile ? '0 16px' : '7px 14px',
                  fontSize: isMobile ? '13.5px' : '12px',
                }}
              >
                <Barcode size={14} />
                <span>Gerar Etiqueta</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Zoom Modal de Imagem */}
      {zoomImage && (
        <div
          className="modal-overlay"
          onClick={() => setZoomImage(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            zIndex: 2450,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              maxWidth: '90vw',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <img
              src={zoomImage.url}
              alt={zoomImage.title}
              style={{
                maxWidth: '100%',
                maxHeight: '80vh',
                objectFit: 'contain',
                borderRadius: '12px',
              }}
            />
            <div style={{ marginTop: '12px', color: '#FFFFFF', fontSize: '14px', fontWeight: 600 }}>
              {zoomImage.title}
            </div>
            <button
              type="button"
              onClick={() => setZoomImage(null)}
              style={{
                position: 'absolute',
                top: '-14px',
                right: '-14px',
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: '#FFFFFF',
                color: '#000000',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}
    </>
  );

  return typeof document !== 'undefined' ? createPortal(modalBody, document.body) : modalBody;
};
