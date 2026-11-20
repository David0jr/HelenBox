import React, { useState } from 'react';
import { X, MapPin, Boxes, Edit2, Trash2, ArrowRightLeft, Barcode } from 'lucide-react';
import type { Product, ProductVariant, ProductUom } from '../types';
import { ProductThumb } from './ProductThumb';
import { HashtagSwatch } from './HashtagSwatch';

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
  const [zoomImage, setZoomImage] = useState<{ url: string; title: string } | null>(null);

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

  return (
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
          zIndex: 100,
          padding: '16px',
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '580px',
            maxHeight: '90vh',
            overflowY: 'auto',
            borderRadius: '16px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            boxShadow: 'var(--shadow-lg)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
            textAlign: 'left',
          }}
        >
          {/* Cabeçalho do Produto / SKU Individual */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '16px',
              paddingBottom: '16px',
              borderBottom: '1px solid var(--border-light)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0, flex: 1 }}>
              <ProductThumb
                src={varImage}
                alt={v.variant_sku}
                hexColor={v.hex_color}
                size={76}
                onClickImage={
                  varImage
                    ? () => setZoomImage({ url: varImage, title: `${prod.name_pt} (${v.variant_sku})` })
                    : undefined
                }
              />

              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '12.5px',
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
                      fontSize: '11.5px',
                      fontWeight: 600,
                      padding: '3px 9px',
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

                <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)', margin: '8px 0 0' }}>
                  {prod.name_pt}
                </h2>

                {(v.aroma_flavor || v.color_tone) && (
                  <div
                    style={{
                      fontSize: '13px',
                      color: 'var(--text-secondary)',
                      marginTop: '4px',
                      lineHeight: 1.45,
                      fontWeight: 500,
                    }}
                  >
                    {v.aroma_flavor || v.color_tone}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              style={{ width: '34px', height: '34px', padding: 0, borderRadius: '50%', flexShrink: 0 }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Grade de Informações Deste SKU */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '12px',
            }}
          >
            {/* Estoque */}
            <div
              style={{
                padding: '14px 16px',
                borderRadius: '10px',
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
                  fontSize: '20px',
                  fontWeight: 800,
                  color: isVarOut ? 'var(--color-danger)' : '#10B981',
                  marginTop: '4px',
                  lineHeight: 1.15,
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
                padding: '14px 16px',
                borderRadius: '10px',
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
                  fontSize: '15px',
                  fontWeight: 800,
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
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: '5px',
                      background: 'rgba(245, 158, 11, 0.14)',
                      color: '#D97706',
                    }}
                  >
                    + 1 Caixa Mista
                  </span>
                )}
              </div>
              {v.packaging_info && (
                <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                  {v.packaging_info}
                </div>
              )}
            </div>

            {/* Endereçamento */}
            <div
              style={{
                padding: '14px 16px',
                borderRadius: '10px',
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
                  fontSize: '14px',
                  fontWeight: 800,
                  color: 'var(--helen-red)',
                  marginTop: '5px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <MapPin size={14} />
                <span>
                  {v.warehouse_code || 'DEP1'} • Rua {v.aisle || 'A'}-{v.shelf || '01'} ({v.level || 'N1'})
                </span>
              </div>
            </div>

            {/* Numeração das Caixas */}
            <div
              style={{
                padding: '14px 16px',
                borderRadius: '10px',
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
                Nº das Caixas
              </div>
              <div
                style={{
                  fontSize: '14px',
                  fontWeight: 800,
                  color: 'var(--text-primary)',
                  marginTop: '5px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Boxes size={14} color="var(--text-secondary)" />
                <span>{v.box_numbers ? `Cx #${v.box_numbers}` : 'Não informado'}</span>
              </div>
              {v.container_date && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  Contêiner {v.container_date}
                </div>
              )}
            </div>
          </div>

          {/* Rodapé de Ações Exclusivas Deste SKU */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              paddingTop: '14px',
              borderTop: '1px solid var(--border-light)',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {onEditProduct && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => {
                    onClose();
                    onEditProduct(prod, v);
                  }}
                  style={{
                    borderRadius: '8px',
                    padding: '7px 12px',
                    fontSize: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Edit2 size={13} />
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
                    borderRadius: '8px',
                    padding: '7px 12px',
                    fontSize: '12px',
                    color: 'var(--color-danger)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Trash2 size={13} />
                  <span>Excluir</span>
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  onClose();
                  onOpenRelocateModal(prod, v);
                }}
                style={{
                  borderRadius: '8px',
                  padding: '7px 14px',
                  fontSize: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <ArrowRightLeft size={13} />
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
                  borderRadius: '8px',
                  padding: '7px 14px',
                  fontSize: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Barcode size={13} />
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
            zIndex: 110,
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
};
