import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowRightLeft, Check } from 'lucide-react';
import type { ProductVariant } from '../../shared/types';
import { BackButton } from '../../shared/ui/BackButton';
import { useViewport } from '../../shared/hooks/useViewport';
import { useApp } from '../../app/context/AppContext';

interface QuickRelocateModalProps {
  isOpen: boolean;
  onClose: () => void;
  variant?: ProductVariant;
  productName: string;
  onRelocateSuccess: (newLocation: string, qty: number) => void;
}

export const QuickRelocateModal: React.FC<QuickRelocateModalProps> = ({
  isOpen,
  onClose,
  variant,
  productName,
  onRelocateSuccess,
}) => {
  const { isMobile } = useViewport();
  const { warehouses, storageFloors, storageAisles, relocateProductVariant } = useApp();

  const [destWarehouse, setDestWarehouse] = useState<string>(variant?.warehouse_code || warehouses[0]?.code || 'DEP1');
  const [destFloor, setDestFloor] = useState<string>(variant?.floor || 'P1');
  const [destAisle, setDestAisle] = useState<string>(variant?.aisle || 'A');
  const [qty, setQty] = useState<number>(variant?.stock_units || 12);
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDestWarehouse(variant?.warehouse_code || warehouses[0]?.code || 'DEP1');
    setDestFloor(variant?.floor || 'P1');
    setDestAisle(variant?.aisle || 'A');
    setQty(variant?.stock_units || 12);
    setIsSuccess(false);
  }, [isOpen, variant, warehouses]);

  const availableFloors = useMemo(() => {
    const list = storageFloors.filter((f) => f.warehouse_code === destWarehouse);
    return list.length > 0
      ? list
      : [{ id: 'fallback-p1', warehouse_code: destWarehouse, code: 'P1', name: 'Piso 1' }];
  }, [storageFloors, destWarehouse]);

  const activeFloorCode = useMemo(() => {
    return availableFloors.some((f) => f.code === destFloor) ? destFloor : availableFloors[0].code;
  }, [availableFloors, destFloor]);

  const availableAisles = useMemo(() => {
    const list = storageAisles.filter(
      (a) => a.warehouse_code === destWarehouse && (a.floor_code || 'P1') === activeFloorCode
    );
    return list.length > 0
      ? list
      : [{ id: 'fallback-a', warehouse_code: destWarehouse, floor_code: activeFloorCode, code: 'A', name: 'Rua A' }];
  }, [storageAisles, destWarehouse, activeFloorCode]);

  const activeAisleCode = useMemo(() => {
    return availableAisles.some((a) => a.code === destAisle) ? destAisle : availableAisles[0].code;
  }, [availableAisles, destAisle]);

  if (!isOpen) return null;

  const currentLoc = `${variant?.warehouse_code || 'DEP1'} · ${variant?.floor || 'P1'} · Rua ${variant?.aisle || 'A'}`;
  const newLocStr = `${destWarehouse} · ${activeFloorCode} · Rua ${activeAisleCode}`;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (variant?.id) {
      relocateProductVariant(variant.id, {
        warehouse_code: destWarehouse,
        floor: activeFloorCode,
        aisle: activeAisleCode,
      });
    }
    setIsSuccess(true);
    setTimeout(() => {
      onRelocateSuccess(newLocStr, qty);
      setIsSuccess(false);
      onClose();
    }, 600);
  };

  return createPortal(
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        zIndex: 10000,
        padding: isMobile ? '0' : '16px',
      }}
    >
      <div
        className={isMobile ? 'card hb-mobile-sheet' : 'card'}
        style={{
          width: '100%',
          maxWidth: isMobile ? '100%' : '460px',
          borderRadius: isMobile ? '20px 20px 0 0' : '16px',
          background: 'var(--bg-card)',
          padding: 0,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: isMobile ? '14px 18px' : '18px 20px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            {isMobile && <BackButton variant="icon" onClick={onClose} ariaLabel="Voltar" />}
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              Realocar Carga
            </h3>
          </div>
          {!isMobile && (
            <button type="button" className="hb-icon-btn" onClick={onClose} style={{ width: '32px', height: '32px' }}>
              <X size={16} />
            </button>
          )}
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleConfirm}
          style={{
            padding: isMobile ? '16px 18px calc(24px + env(safe-area-inset-bottom, 0px))' : '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          {/* Produto Atual */}
          <div
            style={{
              background: 'var(--bg-surface-hover)',
              border: '1px solid var(--border-light)',
              borderRadius: '12px',
              padding: '12px 14px',
            }}
          >
            <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
              {productName}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
              {variant?.variant_sku || 'SKU'} · Local atual: <strong style={{ color: 'var(--text-primary)' }}>{currentLoc}</strong>
            </div>
          </div>

          {/* Galpão de Destino */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Galpão
            </label>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {warehouses.map((wh) => {
                const active = wh.code === destWarehouse;
                return (
                  <button
                    key={wh.id}
                    type="button"
                    onClick={() => setDestWarehouse(wh.code)}
                    style={{
                      flex: 1,
                      minWidth: '100px',
                      minHeight: '38px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: active ? '1.5px solid var(--helen-black)' : '1px solid var(--border-light)',
                      background: active ? 'var(--helen-black)' : 'var(--bg-card)',
                      color: active ? '#FFFFFF' : 'var(--text-secondary)',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {wh.name.split('-')[0].split('(')[0].trim()}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Piso e Rua */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Piso / Andar
              </label>
              <select
                value={activeFloorCode}
                onChange={(e) => setDestFloor(e.target.value)}
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: isMobile ? '16px' : '13px',
                  fontWeight: 600,
                  outline: 'none',
                }}
              >
                {availableFloors.map((f) => (
                  <option key={f.id} value={f.code}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Rua
              </label>
              <select
                value={activeAisleCode}
                onChange={(e) => setDestAisle(e.target.value)}
                style={{
                  width: '100%',
                  height: '42px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  fontSize: isMobile ? '16px' : '13px',
                  fontWeight: 600,
                  outline: 'none',
                }}
              >
                {availableAisles.map((a) => (
                  <option key={a.id} value={a.code}>
                    {a.name}{a.description ? ` · ${a.description}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quantidade */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
              Quantidade (peças)
            </label>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value)))}
              style={{
                width: '100%',
                height: '42px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: isMobile ? '16px' : '13.5px',
                fontWeight: 600,
                outline: 'none',
              }}
            />
          </div>

          {/* Ações */}
          <div style={{ display: 'flex', gap: '10px', paddingTop: '6px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isSuccess}
              style={{ flex: 1, minHeight: '44px', borderRadius: '12px', fontSize: '13px' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSuccess}
              style={{ flex: 1.4, minHeight: '44px', borderRadius: '12px', fontSize: '13px' }}
            >
              {isSuccess ? <Check size={15} /> : <ArrowRightLeft size={15} />}
              <span>{isSuccess ? 'Realocado' : 'Confirmar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
