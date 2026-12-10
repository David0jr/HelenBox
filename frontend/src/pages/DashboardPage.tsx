import React, { useState, useMemo } from 'react';
import {
  Package,
  Boxes,
  AlertTriangle,
  SlidersHorizontal,
  ChevronRight,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { Product, ProductVariant, Order, ActionAuditLog } from '../shared/types';
import type { NavTab } from '../widgets/Sidebar/Sidebar';
import { TAB_ROUTE_MAP } from '../widgets/Sidebar/Sidebar';
import { useApp } from '../app/context/AppContext';
import { useAuth } from '../features/auth';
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
  const { user: currentUser } = useAuth();
  const { isMobile, isCompact } = useViewport();

  const products = propProducts || appContext.products;
  const orders = propOrders || appContext.orders;
  const logs = propLogs || appContext.logs;
  const currentWarehouse = appContext.currentWarehouse;

  const [orderChannelFilter, setOrderChannelFilter] = useState<'ALL' | 'SHOPEE' | 'KYTE'>('ALL');

  const onNavigate = (tab: NavTab) => {
    if (propOnNavigate) {
      propOnNavigate(tab);
    } else {
      navigate(TAB_ROUTE_MAP[tab] || '/dashboard');
    }
  };

  const handleOpenRelocate = () => {
    if (propOnOpenRelocate) {
      propOnOpenRelocate();
    } else {
      onNavigate('relocate');
    }
  };

  const firstName = useMemo(() => {
    const full = currentUser?.name || 'David';
    return full.split(' ')[0];
  }, [currentUser?.name]);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  }, []);

  const shortWarehouseName = useMemo(() => {
    return currentWarehouse.name.split('(')[0].replace(/\s*-\s*/g, ' · ').trim();
  }, [currentWarehouse.name]);

  // Aggregates (100% consistent with ProductsPage)
  const totalProducts = products.length;
  const totalVariants = useMemo(() => products.reduce((acc, p) => acc + p.variants.length, 0), [products]);
  const totalBoxesCount = useMemo(
    () => products.reduce((acc, p) => acc + p.variants.reduce((vAcc, v) => vAcc + (v.boxes_count || 0), 0), 0),
    [products]
  );
  const fefoAlertCount = 2;
  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'PENDING' || o.status === 'PICKING'),
    [orders]
  );

  // Active locked order for current user
  const currentUserId = currentUser?.id || 'user-admin';
  const userActivePickingOrder = useMemo(() => {
    if (appContext.activePickingOrderId) {
      const match = orders.find(
        (o) =>
          o.id === appContext.activePickingOrderId &&
          o.status === 'PICKING' &&
          (!o.assigned_to_id || o.assigned_to_id === currentUserId)
      );
      if (match) return match;
    }
    return orders.find((o) => o.status === 'PICKING' && o.assigned_to_id === currentUserId) || null;
  }, [orders, appContext.activePickingOrderId, currentUserId]);

  const queueOrders = useMemo(() => {
    return pendingOrders
      .filter((o) => orderChannelFilter === 'ALL' || o.channel === orderChannelFilter)
      .slice(0, 5);
  }, [pendingOrders, orderChannelFilter]);

  const recentLogs = useMemo(() => logs.slice(0, 6), [logs]);

  const handleQuickStartOrder = (ord: Order) => {
    if (ord.status === 'PICKING') {
      appContext.setActivePickingOrderId(ord.id);
      navigate(`/bipagem-picking?orderId=${ord.id}`);
      return;
    }
    if (userActivePickingOrder && userActivePickingOrder.id !== ord.id) {
      navigate(`/bipagem-picking?orderId=${userActivePickingOrder.id}`);
      return;
    }
    appContext.setOrders((prev) =>
      prev.map((o) =>
        o.id === ord.id
          ? {
              ...o,
              status: 'PICKING',
              assigned_to_id: currentUserId,
              assigned_to_name: currentUser?.name || 'Operador',
            }
          : o
      )
    );
    appContext.setActivePickingOrderId(ord.id);
    navigate(`/bipagem-picking?orderId=${ord.id}`);
  };

  const kpis = [
    {
      label: 'Produtos',
      value: totalProducts.toLocaleString('pt-BR'),
      sub: `${totalVariants.toLocaleString('pt-BR')} variações`,
      icon: Package,
      onClick: () => onNavigate('products'),
    },
    {
      label: isMobile ? 'Caixas' : 'Caixas em Estoque',
      value: totalBoxesCount.toLocaleString('pt-BR'),
      sub: 'caixas fechadas',
      icon: Boxes,
      onClick: () => onNavigate('warehouse'),
    },
    {
      label: isMobile ? 'FEFO' : 'Alerta FEFO',
      value: String(fefoAlertCount),
      sub: 'lotes vencendo',
      icon: AlertTriangle,
      onClick: () => onNavigate('products'),
    },
    {
      label: 'Em Fila',
      value: String(pendingOrders.length),
      sub: 'pedidos pendentes',
      icon: SlidersHorizontal,
      onClick: () => onNavigate('orders'),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px' }}>
      {/* 1. Welcome Bar */}
      <div
        className="card"
        style={{
          padding: isMobile ? '16px' : '20px 24px',
          borderRadius: isMobile ? '14px' : '16px',
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          alignItems: isMobile ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: isMobile ? '14px' : '16px',
        }}
      >
        <div>
          <h1
            style={{
              fontSize: isMobile ? '18px' : '21px',
              fontWeight: 700,
              color: 'var(--text-primary)',
              margin: 0,
              letterSpacing: '-0.025em',
            }}
          >
            {greeting}, {firstName}
          </h1>
          <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
            {shortWarehouseName}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: isMobile ? '100%' : 'auto' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleOpenRelocate}
            style={{
              flex: isMobile ? 1 : 'initial',
              minHeight: isMobile ? '42px' : '38px',
              borderRadius: '10px',
              padding: '0 16px',
              fontSize: '13px',
              justifyContent: 'center',
            }}
          >
            {isMobile ? 'Realocar' : 'Realocar Carga'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate('orders')}
            style={{
              flex: isMobile ? 1 : 'initial',
              minHeight: isMobile ? '42px' : '38px',
              borderRadius: '10px',
              padding: '0 18px',
              fontSize: '13px',
              justifyContent: 'center',
            }}
          >
            {isMobile ? 'Ver Esteira' : 'Abrir Esteira'}
          </button>
        </div>
      </div>

      {/* 2. 4 Minimalist Monochrome KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
          gap: isMobile ? '10px' : '14px',
        }}
      >
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.onClick}
              className="card"
              style={{
                padding: isMobile ? '14px' : '18px 20px',
                borderRadius: isMobile ? '14px' : '16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: isMobile ? '10px' : '12px',
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon size={16} />
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)' }}>
                  {kpi.label}
                </div>
                <div
                  style={{
                    fontSize: isMobile ? '22px' : '26px',
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    letterSpacing: '-0.025em',
                    lineHeight: 1.15,
                    marginTop: '3px',
                  }}
                >
                  {kpi.value}
                </div>
                {!isMobile && (
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
                    {kpi.sub}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Main 2-Column Workspace: Fila de Pedidos + Atividade Recente */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isCompact ? '1fr' : '1.4fr 1fr',
          gap: isMobile ? '14px' : '16px',
          alignItems: 'start',
        }}
      >
        {/* Left: Fila de Pedidos */}
        <div
          className="card"
          style={{
            padding: 0,
            borderRadius: isMobile ? '14px' : '16px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: isMobile ? '14px 16px' : '18px 20px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                Fila de Pedidos
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '2px',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <span>Ver todos</span>
                <ChevronRight size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'SHOPEE', label: 'Shopee' },
                  { id: 'KYTE', label: 'Kyte' },
                ] as const
              ).map((tab) => {
                const active = orderChannelFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderChannelFilter(tab.id)}
                    style={{
                      height: '30px',
                      padding: '0 12px',
                      borderRadius: '9999px',
                      border: active ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                      background: active ? 'var(--helen-black)' : 'var(--bg-card)',
                      color: active ? '#FFFFFF' : 'var(--text-secondary)',
                      fontSize: '12px',
                      fontWeight: active ? 600 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {queueOrders.length === 0 ? (
              <div style={{ padding: '28px 20px', textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)' }}>
                Nenhum pedido pendente nesta fila.
              </div>
            ) : (
              queueOrders.map((ord, idx) => {
                const isOwnActive = userActivePickingOrder?.id === ord.id;
                const blockedByAnother = Boolean(userActivePickingOrder && userActivePickingOrder.id !== ord.id);
                return (
                  <div
                    key={ord.id}
                    onClick={() => onNavigate('orders')}
                    style={{
                      padding: isMobile ? '12px 16px' : '13px 20px',
                      borderBottom: idx < queueOrders.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      cursor: 'pointer',
                    }}
                  >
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
                        {ord.order_number} · {ord.customer_name}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {ord.total_items} un · {ord.created_at}
                      </div>
                    </div>

                    <button
                      type="button"
                      className={isOwnActive || !blockedByAnother ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary'}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleQuickStartOrder(ord);
                      }}
                      style={{
                        minHeight: '32px',
                        padding: '0 14px',
                        borderRadius: '9px',
                        fontSize: '12px',
                        fontWeight: 600,
                        flexShrink: 0,
                        opacity: blockedByAnother ? 0.55 : 1,
                      }}
                    >
                      {isOwnActive ? 'Continuar' : 'Separar'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Atividade Recente */}
        <div
          className="card"
          style={{
            padding: 0,
            borderRadius: isMobile ? '14px' : '16px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: isMobile ? '14px 16px' : '18px 20px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              Atividade Recente
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--text-secondary)',
                fontSize: '12.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <span>Auditoria</span>
              <ChevronRight size={14} />
            </button>
          </div>

          <div style={{ padding: isMobile ? '12px 16px' : '14px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {recentLogs.length === 0 ? (
              <div style={{ padding: '16px 0', textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)' }}>
                Nenhuma atividade registrada.
              </div>
            ) : (
              recentLogs.map((log, idx) => (
                <div
                  key={log.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '5px' }}>
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        border: '1.5px solid var(--text-muted)',
                        background: 'var(--bg-card)',
                        flexShrink: 0,
                      }}
                    />
                    {idx < recentLogs.length - 1 && (
                      <span
                        style={{
                          width: '1px',
                          height: '28px',
                          background: 'var(--border-light)',
                          marginTop: '4px',
                        }}
                      />
                    )}
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '12.5px',
                        color: 'var(--text-primary)',
                        lineHeight: 1.4,
                      }}
                    >
                      <strong>{log.user_name.split(' ')[0]}</strong> · {log.details || log.action_type}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {log.location ? `${log.location} · ` : ''}
                      {log.created_at}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
