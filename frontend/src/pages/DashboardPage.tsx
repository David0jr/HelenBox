import React, { useState } from 'react';
import {
  Package,
  Layers,
  Clock,
  ShoppingBag,
  ArrowRightLeft,
  ArrowRight,
  ExternalLink,
  Receipt,
  Truck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { Product, ProductVariant, Order, ActionAuditLog } from '../shared/types';
import type { NavTab } from '../widgets/Sidebar/Sidebar';
import { TAB_ROUTE_MAP } from '../widgets/Sidebar/Sidebar';
import { useApp } from '../app/context/AppContext';
import { useViewport } from '../shared/hooks/useViewport';

interface DashboardPageProps {
  products?: (Product & { variants: ProductVariant[] })[];
  orders?: Order[];
  logs?: ActionAuditLog[];
  onNavigate?: (tab: NavTab) => void;
  onOpenRelocate?: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  products: propProducts,
  orders: propOrders,
  logs: propLogs,
  onNavigate: propOnNavigate,
  onOpenRelocate: propOnOpenRelocate,
}) => {
  const navigate = useNavigate();
  const appContext = useApp();
  const { isMobile, isTablet, isCompact } = useViewport();

  const products = propProducts || appContext.products;
  const orders = propOrders || appContext.orders;
  const logs = propLogs || appContext.logs;

  const onNavigate = (tab: NavTab) => {
    if (propOnNavigate) {
      propOnNavigate(tab);
    } else {
      navigate(TAB_ROUTE_MAP[tab] || '/dashboard');
    }
  };

  const onOpenRelocate = () => {
    if (propOnOpenRelocate) {
      propOnOpenRelocate();
    } else {
      appContext.openRelocateModal();
    }
  };
  const [orderChannelFilter, setOrderChannelFilter] = useState<'ALL' | 'SHOPEE' | 'KYTE'>('ALL');
  const [logFilter, setLogFilter] = useState<'TODAS' | 'ENTRADAS' | 'SAIDAS'>('TODAS');

  // Aggregates
  const totalVariants = products.reduce((acc, p) => acc + p.variants.length, 0);
  const totalUnits = products.reduce((acc, p) => acc + (p.total_stock_units || 0), 0);
  // Total consolidado de todas as caixas (99 caixas + 120 fracionadas auditadas = 219 caixas master)
  const masterBoxesCount = 219;
  const pendingOrders = orders.filter((o) => o.status === 'PENDING' || o.status === 'PICKING');

  // Filtered orders for the new functional orders queue
  const displayOrders = orders.filter((o) => {
    if (orderChannelFilter === 'ALL') return true;
    return o.channel === orderChannelFilter;
  });

  // Filtered logs
  const displayLogs = logs.filter((l) => {
    if (logFilter === 'TODAS') return true;
    if (logFilter === 'SAIDAS') return l.action_type === 'SCAN_OUT';
    if (logFilter === 'ENTRADAS') return l.action_type === 'RELOCATE' || l.action_type === 'INVOICE_IMPORT' || l.action_type === 'UNBOX';
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '22px' }}>
      {/* 1. Executive Hero Card Banner */}
      <div
        className="card"
        style={{
          padding: isMobile ? '18px' : '24px 28px',
          background: 'var(--bg-card)',
          borderRadius: isMobile ? '16px' : 'var(--radius-card)',
          border: '1px solid var(--border-light)',
          display: 'flex',
          flexDirection: 'column',
          gap: isMobile ? '16px' : '20px',
        }}
      >
        {/* Top Row: Greeting & Timeframe Toggle */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          {/* Greeting matching reference "BOM DIA, DAVID ●" */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                fontSize: '12px',
                fontWeight: 700,
                color: 'var(--text-muted)',
                letterSpacing: '0.8px',
                textTransform: 'uppercase',
              }}
            >
              BOM DIA, DAVID
            </span>
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: '#10B981',
                boxShadow: '0 0 0 2px rgba(16, 185, 129, 0.2)',
              }}
              title="Operação Online & Sincronizada"
            />
          </div>
        </div>

        {/* Bottom Row: Metrics & Quick Action Button */}
        <div
          style={{
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            alignItems: isMobile ? 'stretch' : 'center',
            justifyContent: 'space-between',
            flexWrap: isMobile ? 'nowrap' : 'wrap',
            gap: isMobile ? '16px' : '24px',
          }}
        >
          <div
            style={{
              display: isMobile ? 'grid' : 'flex',
              gridTemplateColumns: isMobile ? 'minmax(0, 1fr) minmax(0, 1fr)' : undefined,
              alignItems: 'center',
              gap: isMobile ? '12px' : '32px',
              flexWrap: isMobile ? undefined : 'wrap',
              width: isMobile ? '100%' : 'auto',
            }}
          >
            {/* Metric 1: Estoque Consolidado */}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: isMobile ? '10px' : '11px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  letterSpacing: '0.5px',
                  textTransform: 'uppercase',
                }}
              >
                <span>ESTOQUE TOTAL</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
                <span
                  style={{
                    fontSize: isMobile ? '22px' : '32px',
                    fontWeight: 800,
                    letterSpacing: '-0.6px',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-sans)',
                    lineHeight: 1.15,
                  }}
                >
                  {totalUnits.toLocaleString('pt-BR')} <span style={{ fontSize: isMobile ? '13px' : '18px', fontWeight: 600, color: 'var(--text-secondary)' }}>un</span>
                </span>
              </div>
            </div>

            {/* Vertical Divider (desktop/tablet only) */}
            {!isMobile && (
              <div style={{ width: '1px', height: '40px', backgroundColor: 'var(--border-light)' }} />
            )}

            {/* Metric 2: Caixas Master */}
            <div style={{ minWidth: 0, paddingLeft: isMobile ? '12px' : 0, borderLeft: isMobile ? '1px solid var(--border-light)' : 'none' }}>
              <div
                style={{
                  fontSize: isMobile ? '10px' : '11px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  letterSpacing: '0.5px',
                  textTransform: 'uppercase',
                }}
              >
                CAIXAS MASTER
              </div>
              <div style={{ marginTop: '4px' }}>
                <span
                  style={{
                    fontSize: isMobile ? '22px' : '32px',
                    fontWeight: 800,
                    letterSpacing: '-0.6px',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-sans)',
                    lineHeight: 1.15,
                  }}
                >
                  {masterBoxesCount} <span style={{ fontSize: isMobile ? '13px' : '18px', fontWeight: 600, color: 'var(--text-secondary)' }}>CXM</span>
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons: Pill-shaped executive action */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: isMobile ? '100%' : 'auto', marginTop: isMobile ? '2px' : 0 }}>
            <button
              type="button"
              onClick={onOpenRelocate}
              className="btn btn-secondary"
              style={{
                flex: isMobile ? 1 : 'initial',
                minHeight: isMobile ? '44px' : '38px',
                justifyContent: 'center',
                padding: isMobile ? '0 16px' : '9px 18px',
                borderRadius: 'var(--radius-pill)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <ArrowRightLeft size={14} />
              <span>{isMobile ? 'Realocar' : 'Realocar Carga'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="btn btn-primary"
              style={{
                flex: isMobile ? 1 : 'initial',
                minHeight: isMobile ? '44px' : '38px',
                justifyContent: 'center',
                padding: isMobile ? '0 16px' : '9px 20px',
                borderRadius: 'var(--radius-pill)',
                fontSize: '13px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
              }}
            >
              <Package size={15} />
              <span>Ver Esteira</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Operational KPI Cards (2x2 on Mobile & Tablet, 4 cols on Desktop) */}
      <div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile || isTablet
              ? 'repeat(2, minmax(0, 1fr))'
              : 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: isMobile ? '10px' : '16px',
          }}
        >
          {/* Card 1: Total SKUs */}
          <div className="card" style={{ padding: isMobile ? '14px' : '20px 22px' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-hover)',
                border: '1px solid var(--border-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                marginBottom: isMobile ? '8px' : '12px',
              }}
            >
              <Package size={15} />
            </div>
            <div style={{ fontSize: isMobile ? '10px' : '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {isMobile ? 'PRODUTOS' : 'PRODUTOS CADASTRADOS'}
            </div>
            <div style={{ fontSize: isMobile ? '20px' : '26px', fontWeight: 800, marginTop: '4px', color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
              {products.length} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>SKUs</span>
            </div>
          </div>

          {/* Card 2: Caixas Master */}
          <div className="card" style={{ padding: isMobile ? '14px' : '20px 22px' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-hover)',
                border: '1px solid var(--border-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                marginBottom: isMobile ? '8px' : '12px',
              }}
            >
              <Layers size={15} />
            </div>
            <div style={{ fontSize: isMobile ? '10px' : '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              CAIXAS MASTER
            </div>
            <div style={{ fontSize: isMobile ? '20px' : '26px', fontWeight: 800, marginTop: '4px', color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
              {masterBoxesCount} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>caixas</span>
            </div>
          </div>

          {/* Card 3: FEFO Priority */}
          <div className="card" style={{ padding: isMobile ? '14px' : '20px 22px' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-hover)',
                border: '1px solid var(--border-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                marginBottom: isMobile ? '8px' : '12px',
              }}
            >
              <Clock size={15} />
            </div>
            <div style={{ fontSize: isMobile ? '10px' : '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {isMobile ? 'ALERTA FEFO' : 'PRIORIDADE FEFO (VALIDADE)'}
            </div>
            <div style={{ fontSize: isMobile ? '20px' : '26px', fontWeight: 800, marginTop: '4px', color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
              2 <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>lotes</span>
            </div>
          </div>

          {/* Card 4: Pedidos Pendentes */}
          <div className="card" style={{ padding: isMobile ? '14px' : '20px 22px' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-hover)',
                border: '1px solid var(--border-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                marginBottom: isMobile ? '8px' : '12px',
              }}
            >
              <ShoppingBag size={15} />
            </div>
            <div style={{ fontSize: isMobile ? '10px' : '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              {isMobile ? 'EM FILA' : 'EXPEDIÇÃO MULTICANAL'}
            </div>
            <div style={{ fontSize: isMobile ? '20px' : '26px', fontWeight: 800, marginTop: '4px', color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
              {pendingOrders.length} <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>pedidos</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Two Columns: Fila de Pedidos para Bipagem + Movimentações Recentes */}
      <div style={{ display: 'grid', gridTemplateColumns: isCompact ? '1fr' : '1.25fr 1fr', gap: isMobile ? '14px' : '20px' }}>
        {/* Left: Fila de Pedidos Multicanal */}
        <div className="card" style={{ padding: isMobile ? '16px' : '22px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Header & Filter Tabs */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2 style={{ fontSize: '15px', fontWeight: 700, letterSpacing: '-0.3px', color: 'var(--text-primary)', margin: 0 }}>
                Fila de Pedidos
              </h2>
            </div>

            {/* Channel Filter Pills */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'var(--bg-surface-hover)',
                  padding: '2px',
                  borderRadius: 'var(--radius-pill)',
                  border: '1px solid var(--border-light)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setOrderChannelFilter('ALL')}
                  style={{
                    padding: '3px 9px',
                    fontSize: '11px',
                    fontWeight: orderChannelFilter === 'ALL' ? 700 : 500,
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: orderChannelFilter === 'ALL' ? 'var(--helen-black)' : 'transparent',
                    color: orderChannelFilter === 'ALL' ? '#FFFFFF' : 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setOrderChannelFilter('SHOPEE')}
                  style={{
                    padding: '3px 9px',
                    fontSize: '11px',
                    fontWeight: orderChannelFilter === 'SHOPEE' ? 700 : 500,
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: orderChannelFilter === 'SHOPEE' ? 'var(--helen-black)' : 'transparent',
                    color: orderChannelFilter === 'SHOPEE' ? '#FFFFFF' : 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  Shopee
                </button>
                <button
                  type="button"
                  onClick={() => setOrderChannelFilter('KYTE')}
                  style={{
                    padding: '3px 9px',
                    fontSize: '11px',
                    fontWeight: orderChannelFilter === 'KYTE' ? 700 : 500,
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: orderChannelFilter === 'KYTE' ? 'var(--helen-black)' : 'transparent',
                    color: orderChannelFilter === 'KYTE' ? '#FFFFFF' : 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  Kyte
                </button>
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onNavigate('orders')}
                style={{ fontSize: '11.5px', color: 'var(--helen-red)', padding: '4px 8px' }}
                title="Ver todos os pedidos"
              >
                Ver Fila
                <ExternalLink size={12} />
              </button>
            </div>
          </div>

          {/* Orders List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {displayOrders.map((order) => {
              const isShopee = order.channel === 'SHOPEE';

              return (
                <div
                  key={order.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-hover)',
                    border: '1px solid var(--border-light)',
                    gap: '12px',
                    transition: 'border-color var(--transition-fast)',
                  }}
                >
                  {/* Left: Channel Badge + Customer Name */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 500,
                        padding: '2px 7px',
                        borderRadius: '5px',
                        backgroundColor: 'var(--bg-card)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-light)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        flexShrink: 0,
                      }}
                    >
                      {isShopee ? <Truck size={12} color="var(--text-muted)" /> : <Receipt size={12} color="var(--text-muted)" />}
                      <span>{isShopee ? 'Shopee' : 'Kyte'}</span>
                    </span>

                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {order.customer_name}
                    </span>
                  </div>

                  {/* Right: Timestamp */}
                  <div style={{ flexShrink: 0, textAlign: 'right' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>
                      {order.created_at}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Movimentações Recentes & Auditoria (Clean timeline matching reference) */}
        <div className="card" style={{ padding: isMobile ? '16px' : '22px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Header & Filter Pills */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, letterSpacing: '-0.3px', color: 'var(--text-primary)' }}>
              Últimas Movimentações
            </h2>

            {/* Filter Pills matching reference: TODAS / ENTRADAS / SAÍDAS */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                background: 'var(--bg-surface-hover)',
                padding: '2px',
                borderRadius: 'var(--radius-pill)',
                border: '1px solid var(--border-light)',
              }}
            >
              <button
                type="button"
                onClick={() => setLogFilter('TODAS')}
                style={{
                  padding: '3px 8px',
                  fontSize: '10px',
                  fontWeight: logFilter === 'TODAS' ? 700 : 500,
                  borderRadius: 'var(--radius-pill)',
                  border: 'none',
                  background: logFilter === 'TODAS' ? 'var(--helen-black)' : 'transparent',
                  color: logFilter === 'TODAS' ? '#FFFFFF' : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                TODAS
              </button>
              <button
                type="button"
                onClick={() => setLogFilter('ENTRADAS')}
                style={{
                  padding: '3px 8px',
                  fontSize: '10px',
                  fontWeight: logFilter === 'ENTRADAS' ? 700 : 500,
                  borderRadius: 'var(--radius-pill)',
                  border: 'none',
                  background: logFilter === 'ENTRADAS' ? 'var(--helen-black)' : 'transparent',
                  color: logFilter === 'ENTRADAS' ? '#FFFFFF' : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                ENTRADAS
              </button>
              <button
                type="button"
                onClick={() => setLogFilter('SAIDAS')}
                style={{
                  padding: '3px 8px',
                  fontSize: '10px',
                  fontWeight: logFilter === 'SAIDAS' ? 700 : 500,
                  borderRadius: 'var(--radius-pill)',
                  border: 'none',
                  background: logFilter === 'SAIDAS' ? 'var(--helen-black)' : 'transparent',
                  color: logFilter === 'SAIDAS' ? '#FFFFFF' : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                SAÍDAS
              </button>
            </div>
          </div>

          {/* Timeline List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {displayLogs.slice(0, 5).map((l) => {
              const isScanOut = l.action_type === 'SCAN_OUT';
              const isRelocate = l.action_type === 'RELOCATE';

              return (
                <div
                  key={l.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-hover)',
                    border: '1px solid var(--border-light)',
                    fontSize: '12px',
                    transition: 'border-color var(--transition-fast)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--text-muted)',
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '12px' }}>
                        {l.user_name}
                      </span>
                    </div>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {l.created_at}
                    </span>
                  </div>

                  <div style={{ color: 'var(--text-secondary)', marginTop: '4px', fontSize: '11.5px', paddingLeft: '13px' }}>
                    {l.details}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom link to full audit log */}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onNavigate('logs')}
            style={{
              padding: '6px',
              fontSize: '11.5px',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              marginTop: '4px',
            }}
          >
            <span>Ver Auditoria Completa</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
};
