import React, { useState, useMemo, useEffect } from 'react';
import {
  Barcode,
  Search,
  CheckCircle2,
  Truck,
  ChevronRight,
  ChevronLeft,
  Lock,
  PackageCheck,
  User as UserIcon,
  X,
  ShieldAlert,
  Receipt,
} from 'lucide-react';
import type { Order, OrderStatus } from '../shared/types';
import { UomBadge } from '../shared/ui/Badge';
import { BackButton } from '../shared/ui/BackButton';
import { KyteImportModal } from '../features/kyte-import/KyteImportModal';
import { useViewport } from '../shared/hooks/useViewport';

import { useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../app/context/AppContext';
import { useAuth } from '../features/auth';
import { helenboxApi, isBackendApiEnabled, ApiClientError } from '../shared/api/helenboxApi';

const isUuidLike = (val?: string | null) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

interface OrdersPageProps {
  orders?: Order[];
  onNavigateToPicking?: (orderId: string) => void;
  onGoBack?: () => void;
}

// FIFO sorting helper (quem pediu primeiro fica no topo)
const parseOrderTimeScore = (timeStr: string): number => {
  const match = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  }
  return 9999;
};

// Extract clean time like "08:30" from "Hoje, 08:30"
const formatShortTime = (timeStr: string): string => {
  const match = timeStr.match(/(\d{1,2}:\d{2})/);
  return match ? match[1] : timeStr;
};

// Short display name ("Carlos Oliveira" -> "Carlos")
const formatShortUserName = (name?: string): string => {
  if (!name) return '';
  return name.replace(/\s*\(.*?\)\s*/g, '').split(' ').slice(0, 2).join(' ');
};

interface StatusTabConfig {
  status: OrderStatus;
  title: string;
  shortTitle: string;
}

const STATUS_TABS: StatusTabConfig[] = [
  { status: 'PENDING', title: 'Pendentes', shortTitle: 'Pendentes' },
  { status: 'PICKING', title: 'Em Separação', shortTitle: 'Separação' },
  { status: 'CHECKED', title: 'Conferidos', shortTitle: 'Conferidos' },
  { status: 'DISPATCHED', title: 'Expedidos', shortTitle: 'Expedidos' },
];

const STATUS_FLOW: OrderStatus[] = ['PENDING', 'PICKING', 'CHECKED', 'DISPATCHED'];

export const OrdersPage: React.FC<OrdersPageProps> = ({
  orders: propOrders,
  onNavigateToPicking: propOnNavigateToPicking,
  onGoBack,
}) => {
  const navigate = useNavigate();
  const appContext = useApp();
  const { user: currentUser } = useAuth();
  const { isMobile, isTablet } = useViewport();
  const orders = propOrders || appContext.orders;

  const isAdmin = currentUser?.role === 'ADMIN';

  const [selectedChannel, setSelectedChannel] = useState<'SHOPEE' | 'KYTE' | 'ALL'>('ALL');
  const [activeStatus, setActiveStatus] = useState<OrderStatus>('PENDING');
  const [searchQuery, setSearchQuery] = useState('');
  const [isKyteModalOpen, setIsKyteModalOpen] = useState(false);
  const [selectedOrderModalId, setSelectedOrderModalId] = useState<string | null>(null);
  const [selectedOperator, setSelectedOperator] = useState<string>('ALL');
  const location = useLocation();
  const [successToast, setSuccessToast] = useState<string | null>(location.state?.successMessage || null);

  useEffect(() => {
    if (!selectedOrderModalId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedOrderModalId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrderModalId]);

  useEffect(() => {
    if (location.state?.successMessage) {
      setSuccessToast(location.state.successMessage);
      window.history.replaceState({}, document.title);
      const timer = setTimeout(() => setSuccessToast(null), 4500);
      return () => clearTimeout(timer);
    }
  }, [location.state]);

  const selectedOrderModal = useMemo(
    () => orders.find((o) => o.id === selectedOrderModalId) || null,
    [orders, selectedOrderModalId]
  );

  // Admin handler to assign or reassign an order to an operator
  const handleReassignOrderOperator = (orderId: string, newOperatorId: string, newOperatorName: string) => {
    if (!appContext.setOrders) return;
    const isUnassigning = !newOperatorId;

    appContext.setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        return {
          ...o,
          assigned_to_id: isUnassigning ? undefined : newOperatorId,
          assigned_to_name: isUnassigning ? undefined : newOperatorName,
        };
      })
    );

    if (appContext.setLogs) {
      appContext.setLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          user_name: currentUser?.name || 'Administrador',
          action_type: 'RELOCATE',
          location: 'Esteira de Pedidos',
          details: isUnassigning
            ? `Administrador desvinculou o operador da comanda.`
            : `Administrador atribuiu a comanda ao operador ${newOperatorName}.`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }
  };

  // List of available operators from team and active orders
  const availableOperators = useMemo(() => {
    const list: { id: string; name: string }[] = [];
    const seen = new Set<string>();

    (appContext.teamMembers || []).forEach((tm) => {
      const cleanName = tm.name.replace(/\s*\(.*?\)\s*/g, '').trim();
      if (!seen.has(cleanName)) {
        seen.add(cleanName);
        list.push({ id: tm.id, name: cleanName });
      }
    });

    orders.forEach((o) => {
      if (o.assigned_to_name) {
        const cleanName = o.assigned_to_name.replace(/\s*\(.*?\)\s*/g, '').trim();
        if (!seen.has(cleanName)) {
          seen.add(cleanName);
          list.push({ id: o.assigned_to_id || cleanName, name: cleanName });
        }
      }
    });

    return list;
  }, [appContext.teamMembers, orders]);

  // Check if an order is locked for the current logged-in operator
  const isOrderLockedForUser = (ord: Order): boolean => {
    if (isAdmin) return false; // Admin is never blocked from viewing/managing
    if (!ord.assigned_to_id) return false;
    return ord.assigned_to_id !== currentUser?.id;
  };

  // Current user's single active order locked in PICKING ("1 pedido por vez")
  const currentUserId = currentUser?.id || 'user-admin';
  const userActivePickingOrder = useMemo(() => {
    if (appContext.activePickingOrderId) {
      const exact = orders.find(
        (o) =>
          o.id === appContext.activePickingOrderId &&
          o.status === 'PICKING' &&
          (!o.assigned_to_id || o.assigned_to_id === currentUserId)
      );
      if (exact) return exact;
    }
    return (
      orders.find((o) => o.status === 'PICKING' && o.assigned_to_id === currentUserId) || null
    );
  }, [orders, appContext.activePickingOrderId, currentUserId]);

  const [singleOrderNotice, setSingleOrderNotice] = useState<string | null>(null);

  // Step 1: Operator clicks "Separar Pedido" -> locks order to current user, saves & redirects straight to Bipagem
  const handleClaimAndStartPicking = async (ord: Order) => {
    if (!appContext.setOrders) return;

    // Enforce strict "1 pedido por vez" rule
    if (userActivePickingOrder && userActivePickingOrder.id !== ord.id) {
      setSingleOrderNotice(
        `Você já está separando ${userActivePickingOrder.order_number}. Finalize ou cancele na Bipagem antes de iniciar outro pedido.`
      );
      setTimeout(() => setSingleOrderNotice(null), 5000);
      return;
    }

    const userId = currentUserId;
    const userName = currentUser?.name || 'Operador';

    // Trava atômica no backend quando conectado (impede 2 celulares pegarem o mesmo pedido)
    if (isBackendApiEnabled() && appContext.backendStatus === 'CONNECTED' && isUuidLike(ord.id)) {
      try {
        const claimed = await helenboxApi.claimOrder(ord.id);
        appContext.setOrders((prev) => prev.map((o) => (o.id === ord.id ? claimed : o)));
      } catch (err) {
        const message =
          err instanceof ApiClientError
            ? err.message
            : 'Este pedido já foi assumido por outro operador.';
        setSingleOrderNotice(message);
        setTimeout(() => setSingleOrderNotice(null), 5500);
        void appContext.refreshFromBackend();
        return;
      }
    } else {
      appContext.setOrders((prev) =>
        prev.map((o) =>
          o.id === ord.id
            ? {
                ...o,
                status: 'PICKING',
                assigned_to_id: userId,
                assigned_to_name: userName,
              }
            : o
        )
      );
    }

    if (appContext.setActivePickingOrderId) {
      appContext.setActivePickingOrderId(ord.id);
    }

    if (appContext.setLogs) {
      appContext.setLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          user_name: userName,
          action_type: 'SCAN_OUT',
          target_id: ord.id,
          details: `Iniciou a separação do pedido ${ord.order_number} (${ord.channel})`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }

    setSingleOrderNotice(null);
    setSelectedOrderModalId(null);

    if (propOnNavigateToPicking) {
      propOnNavigateToPicking(ord.id);
    } else {
      navigate(`/bipagem-picking?orderId=${ord.id}`);
    }
  };

  // Step 2: Operator clicks "Bipar Pedido" -> goes to Picking Terminal with this order selected
  const handleOpenPickingTerminal = (ord: Order) => {
    if (isOrderLockedForUser(ord)) return;
    if (userActivePickingOrder && userActivePickingOrder.id !== ord.id) {
      setSingleOrderNotice(
        `Você já está separando ${userActivePickingOrder.order_number}. Finalize ou cancele antes de abrir outro.`
      );
      setTimeout(() => setSingleOrderNotice(null), 5000);
      return;
    }
    setSelectedOrderModalId(null);
    if (appContext.setActivePickingOrderId) {
      appContext.setActivePickingOrderId(ord.id);
    }
    if (propOnNavigateToPicking) {
      propOnNavigateToPicking(ord.id);
    } else {
      navigate(`/bipagem-picking?orderId=${ord.id}`);
    }
  };

  const handleMoveOrderStatus = (orderId: string, newStatus: OrderStatus) => {
    if (!appContext.setOrders) return;
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder || isOrderLockedForUser(targetOrder)) return;

    if (newStatus === 'PICKING' && userActivePickingOrder && userActivePickingOrder.id !== orderId) {
      setSingleOrderNotice(
        `Você já está separando ${userActivePickingOrder.order_number}. Finalize ou cancele antes de iniciar outro.`
      );
      setTimeout(() => setSingleOrderNotice(null), 5000);
      return;
    }

    const userId = currentUserId;
    const userName = currentUser?.name || 'Operador';

    appContext.setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const updatedScanned =
          newStatus === 'CHECKED' || newStatus === 'DISPATCHED'
            ? o.total_items
            : newStatus === 'PENDING'
            ? 0
            : o.scanned_items;
        const updatedItems =
          newStatus === 'PENDING'
            ? o.items.map((it) => ({ ...it, quantity_scanned: 0, status: 'PENDING' as const }))
            : o.items;
        return {
          ...o,
          status: newStatus,
          scanned_items: updatedScanned,
          items: updatedItems,
          assigned_to_id: newStatus === 'PENDING' ? undefined : o.assigned_to_id || userId,
          assigned_to_name: newStatus === 'PENDING' ? undefined : o.assigned_to_name || userName,
        };
      })
    );

    if (appContext.setActivePickingOrderId) {
      if (newStatus === 'PICKING') {
        appContext.setActivePickingOrderId(orderId);
      } else if (appContext.activePickingOrderId === orderId) {
        appContext.setActivePickingOrderId(null);
      }
    }

    if (isBackendApiEnabled() && appContext.backendStatus === 'CONNECTED' && isUuidLike(orderId)) {
      helenboxApi
        .changeOrderStatus(orderId, newStatus)
        .then((updated) => {
          appContext.setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
        })
        .catch(() => {});
    }
  };

  const shopeeCount = useMemo(() => orders.filter((o) => o.channel === 'SHOPEE').length, [orders]);
  const kyteCount = useMemo(() => orders.filter((o) => o.channel === 'KYTE').length, [orders]);

  const handleImportKyteOrders = (newOrders: Order[], sourceLabel: string) => {
    if (!appContext.setOrders || newOrders.length === 0) return;

    appContext.setOrders((prev) => [...newOrders, ...prev]);

    if (isBackendApiEnabled() && appContext.backendStatus === 'CONNECTED') {
      newOrders.forEach((ord) => {
        helenboxApi
          .createOrder({
            order_number: ord.order_number,
            channel: ord.channel === 'SHOPEE' || ord.channel === 'KYTE' ? ord.channel : 'MANUAL',
            customer_name: ord.customer_name,
            seller_name: ord.seller_name,
            raw_receipt_text: ord.notes,
            items: ord.items.map((it) => ({
              variant_sku: it.variant_sku,
              product_name: it.product_name,
              collection_code: it.collection_code,
              color_code: it.color_code,
              uom_type: it.uom_type,
              quantity_ordered: it.quantity_ordered,
            })),
          })
          .then((persisted) => {
            appContext.setOrders((prev) => prev.map((o) => (o.id === ord.id ? persisted : o)));
          })
          .catch(() => {});
      });
    }

    if (appContext.setLogs) {
      appContext.setLogs((prev) => [
        {
          id: `log-kyte-${Date.now()}`,
          user_name: currentUser?.name || 'Operador',
          action_type: 'KYTE_IMPORT',
          target_id: newOrders[0].order_number,
          location: 'Esteira Kyte',
          details: `Importou ${sourceLabel} (${newOrders.reduce((acc, o) => acc + o.items.length, 0)} linhas de produto)`,
          created_at: 'Agora mesmo',
        },
        ...prev,
      ]);
    }

    setSelectedChannel('KYTE');
    setSuccessToast(
      newOrders.length === 1
        ? `Pedido ${newOrders[0].order_number} (${newOrders[0].customer_name}) adicionado à esteira.`
        : `${newOrders.length} pedidos do Kyte adicionados à esteira.`
    );
    setTimeout(() => setSuccessToast(null), 4500);
  };

  // Filtered and FIFO sorted orders (menor horário no topo)
  const filteredOrders = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return orders
      .filter((o) => {
        const matchSearch =
          !q ||
          o.order_number.toLowerCase().includes(q) ||
          o.customer_name.toLowerCase().includes(q) ||
          o.items.some(
            (it) =>
              it.product_name.toLowerCase().includes(q) ||
              (it.collection_code && it.collection_code.toLowerCase().includes(q)) ||
              (it.color_code && it.color_code.toLowerCase().includes(q))
          );
        const matchChannel = selectedChannel === 'ALL' || o.channel === selectedChannel;
        const matchOperator =
          selectedOperator === 'ALL'
            ? true
            : selectedOperator === 'UNASSIGNED'
            ? !o.assigned_to_name
            : (o.assigned_to_name && o.assigned_to_name.includes(selectedOperator)) ||
              o.assigned_to_id === selectedOperator;
        return matchSearch && matchChannel && matchOperator;
      })
      .sort((a, b) => parseOrderTimeScore(a.created_at) - parseOrderTimeScore(b.created_at));
  }, [orders, searchQuery, selectedChannel, selectedOperator]);

  const activeStatusOrders = useMemo(
    () => filteredOrders.filter((o) => o.status === activeStatus),
    [filteredOrders, activeStatus]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px' }}>
      {/* Clean Monochrome Success Banner */}
      {successToast && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-hover)',
            color: 'var(--text-primary)',
            fontWeight: 600,
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={15} color="var(--text-primary)" />
            <span>{successToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessToast(null)}
            style={{
              border: 'none',
              background: 'transparent',
              padding: '2px',
              height: '24px',
              width: '24px',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Fechar aviso"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Clean Borderless Top Controls Row */}
      <div
        style={{
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          flexWrap: isTablet ? 'wrap' : 'nowrap',
          alignItems: isMobile ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        {/* Left: Back (optional) + Monochrome Segmented Channel Control + Mobile +Kyte */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexShrink: 0,
            minWidth: 0,
          }}
        >
          {onGoBack && !isMobile && <BackButton onClick={onGoBack} />}

          <div
            className="hb-hide-scrollbar"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: 'var(--bg-card)',
              padding: '3px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              gap: '2px',
              overflowX: 'auto',
              maxWidth: '100%',
            }}
          >
            {[
              { id: 'ALL' as const, label: 'Todos', count: orders.length },
              { id: 'SHOPEE' as const, label: 'Shopee', count: shopeeCount },
              { id: 'KYTE' as const, label: 'Kyte', count: kyteCount },
            ].map((ch) => {
              const active = selectedChannel === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setSelectedChannel(ch.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: isMobile ? '6px 11px' : '6px 14px',
                    fontSize: isMobile ? '12px' : '12.5px',
                    fontWeight: active ? 600 : 500,
                    borderRadius: 'var(--radius-pill)',
                    border: 'none',
                    background: active ? 'var(--helen-black)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all var(--transition-fast)',
                  }}
                >
                  <span>{ch.label}</span>
                  <span style={{ opacity: active ? 0.78 : 0.65, fontSize: '11px', fontVariantNumeric: 'tabular-nums' }}>
                    {ch.count}
                  </span>
                </button>
              );
            })}
          </div>

          {isMobile && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsKyteModalOpen(true)}
              style={{
                height: '36px',
                padding: '0 13px',
                borderRadius: '10px',
                fontSize: '12.5px',
                fontWeight: 600,
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              <Receipt size={13} />
              <span>+ Kyte</span>
            </button>
          )}
        </div>

        {/* Right: Search + Operator Filter + Desktop Importar Kyte */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: isMobile ? 'stretch' : 'flex-end',
            flex: '1 1 auto',
            minWidth: 0,
            gap: '8px',
            flexWrap: isMobile || isTablet ? 'wrap' : 'nowrap',
          }}
        >
          <div style={{ position: 'relative', flex: isMobile ? '1 1 180px' : '1 1 220px', maxWidth: isMobile ? '100%' : '300px', minWidth: '150px' }}>
            <input
              type="text"
              placeholder="Buscar pedido ou cliente..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                height: '38px',
                padding: '0 12px 0 34px',
                borderRadius: '10px',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                fontSize: isMobile ? '16px' : '13px',
                outline: 'none',
              }}
            />
            <Search
              size={14}
              color="var(--text-muted)"
              style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
          </div>

          <div style={{ position: 'relative', flex: isMobile ? '1 1 140px' : '0 0 auto' }}>
            <select
              value={selectedOperator}
              onChange={(e) => setSelectedOperator(e.target.value)}
              style={{
                width: isMobile ? '100%' : 'auto',
                height: '38px',
                padding: '0 12px 0 32px',
                borderRadius: '10px',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-card)',
                color: selectedOperator !== 'ALL' ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontSize: isMobile ? '14px' : '12.5px',
                fontWeight: selectedOperator !== 'ALL' ? 600 : 500,
                outline: 'none',
                cursor: 'pointer',
              }}
              title="Filtrar por operador responsável"
            >
              <option value="ALL">Operadores</option>
              {availableOperators.map((op) => (
                <option key={op.id} value={op.name}>
                  {op.name}
                </option>
              ))}
              <option value="UNASSIGNED">Sem Operador</option>
            </select>
            <UserIcon
              size={13}
              color={selectedOperator !== 'ALL' ? 'var(--text-primary)' : 'var(--text-muted)'}
              style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
          </div>

          {!isMobile && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsKyteModalOpen(true)}
              style={{
                height: '38px',
                padding: '0 15px',
                borderRadius: '10px',
                fontSize: '12.5px',
                fontWeight: 600,
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              <Receipt size={14} />
              <span>+ Importar Kyte</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Locked Order Banner (1 pedido por vez) */}
      {userActivePickingOrder && (
        <div
          style={{
            padding: isMobile ? '12px 14px' : '12px 16px',
            borderRadius: '14px',
            border: '1px solid var(--border-hover)',
            background: 'var(--bg-card)',
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            alignItems: isMobile ? 'stretch' : 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '9px',
                background: 'var(--helen-black)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Barcode size={15} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                Em separação: {userActivePickingOrder.order_number}
              </div>
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {userActivePickingOrder.customer_name} · {userActivePickingOrder.scanned_items}/
                {userActivePickingOrder.total_items} conferidos
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleOpenPickingTerminal(userActivePickingOrder)}
            style={{
              height: '36px',
              padding: '0 15px',
              borderRadius: '10px',
              fontSize: '12.5px',
              fontWeight: 600,
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Barcode size={14} />
            <span>Continuar Bipagem</span>
          </button>
        </div>
      )}

      {singleOrderNotice && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '10px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-hover)',
            color: 'var(--text-primary)',
            fontSize: '12.5px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span>{singleOrderNotice}</span>
          <button
            type="button"
            onClick={() => setSingleOrderNotice(null)}
            style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
            aria-label="Fechar aviso"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Unified Underline Status Tabs (Desktop & Mobile — 100% monochrome) */}
      <div
        className="hb-hide-scrollbar"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: isMobile ? '18px' : '26px',
          borderBottom: '1px solid var(--border-light)',
          overflowX: 'auto',
          paddingTop: '2px',
        }}
      >
        {STATUS_TABS.map((tab) => {
          const count = filteredOrders.filter((o) => o.status === tab.status).length;
          const active = activeStatus === tab.status;
          return (
            <button
              key={tab.status}
              type="button"
              onClick={() => setActiveStatus(tab.status)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '0 2px 11px',
                border: 'none',
                borderBottom: active ? '2px solid var(--helen-black)' : '2px solid transparent',
                marginBottom: '-1px',
                background: 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                fontSize: isMobile ? '13px' : '13.5px',
                fontWeight: active ? 700 : 500,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                cursor: 'pointer',
                transition: 'color var(--transition-fast), border-color var(--transition-fast)',
              }}
            >
              <span>{isMobile ? tab.shortTitle : tab.title}</span>
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  background: active ? 'var(--bg-surface-hover)' : 'transparent',
                  padding: active ? '1px 7px' : '0',
                  borderRadius: '9999px',
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Monochrome Receipt Grid (3 cols Desktop, 2 cols Tablet, 1 col Mobile) */}
      {activeStatusOrders.length === 0 ? (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            borderRadius: '14px',
            padding: '48px 20px',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '13px',
          }}
        >
          Nenhum pedido nesta etapa.
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile
              ? '1fr'
              : isTablet
              ? 'repeat(2, minmax(0, 1fr))'
              : 'repeat(3, minmax(0, 1fr))',
            gap: isMobile ? '12px' : '14px',
            alignItems: 'stretch',
          }}
        >
          {activeStatusOrders.map((ord, index) => {
            const isLocked = isOrderLockedForUser(ord);
            const statusIdx = STATUS_FLOW.indexOf(ord.status);
            const prevStatus = statusIdx > 0 ? STATUS_FLOW[statusIdx - 1] : null;
            const nextStatus = statusIdx < STATUS_FLOW.length - 1 ? STATUS_FLOW[statusIdx + 1] : null;

            return (
              <div
                key={ord.id}
                onClick={() => setSelectedOrderModalId(ord.id)}
                style={{
                  padding: '16px',
                  borderRadius: '14px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-light)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  cursor: 'pointer',
                  opacity: isLocked ? 0.78 : 1,
                  transition: 'border-color var(--transition-fast)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-hover)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-light)';
                }}
              >
                {/* Row 1: Queue # + Order Code + Subtle Channel Tag + Short Time */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        color: index === 0 ? '#FFFFFF' : 'var(--text-secondary)',
                        background: index === 0 ? 'var(--helen-black)' : 'var(--bg-surface-hover)',
                        padding: '2px 7px',
                        borderRadius: '6px',
                        flexShrink: 0,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {index + 1}º
                    </span>

                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: 700,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {ord.order_number}
                    </span>

                    {selectedChannel === 'ALL' && (
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 600,
                          color: 'var(--text-secondary)',
                          background: 'var(--bg-surface-hover)',
                          border: '1px solid var(--border-light)',
                          padding: '1px 6px',
                          borderRadius: '5px',
                          flexShrink: 0,
                        }}
                      >
                        {ord.channel === 'SHOPEE' ? 'Shopee' : 'Kyte'}
                      </span>
                    )}
                  </div>

                  <span
                    style={{
                      fontSize: '11.5px',
                      color: 'var(--text-muted)',
                      fontWeight: 500,
                      fontVariantNumeric: 'tabular-nums',
                      flexShrink: 0,
                    }}
                  >
                    {formatShortTime(ord.created_at)}
                  </span>
                </div>

                {/* Row 2: Customer Name */}
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    lineHeight: 1.3,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {ord.customer_name}
                </div>

                {/* Operator / Divergence meta strip */}
                {(ord.assigned_to_name || ord.status === 'PICKING' || ord.has_divergence) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    {(ord.status === 'PICKING' || ord.assigned_to_name) && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '11px',
                          color: 'var(--text-secondary)',
                          background: 'var(--bg-surface-hover)',
                          border: '1px solid var(--border-light)',
                          padding: '2px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        <UserIcon size={11} color="var(--text-muted)" />
                        <span>
                          {ord.status === 'CHECKED'
                            ? 'Conferido: '
                            : ord.status === 'PICKING'
                            ? 'Separador: '
                            : 'Atribuído: '}
                          <strong style={{ color: 'var(--text-primary)' }}>
                            {formatShortUserName(ord.assigned_to_name) || 'Operador'}
                          </strong>
                        </span>
                      </span>
                    )}

                    {ord.has_divergence && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11px',
                          fontWeight: 600,
                          background: 'var(--bg-surface-hover)',
                          border: '1px solid var(--border-hover)',
                          color: 'var(--text-primary)',
                          padding: '2px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        <ShieldAlert size={11} color="var(--text-secondary)" />
                        <span>{ord.divergences?.length || 1} divergência(s)</span>
                      </span>
                    )}
                  </div>
                )}

                {/* Row 3: Monochrome Receipt Items List */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    paddingTop: '10px',
                    borderTop: '1px dashed var(--border-light)',
                    flex: 1,
                  }}
                >
                  {ord.items.map((it) => (
                    <div
                      key={it.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        fontSize: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
                        <span
                          style={{
                            color: 'var(--text-primary)',
                            fontWeight: 500,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {it.product_name}
                        </span>
                        {(it.collection_code || it.color_code) && (
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '11px',
                              fontWeight: 500,
                              color: 'var(--text-muted)',
                              flexShrink: 0,
                            }}
                          >
                            {[it.collection_code, it.color_code].filter(Boolean).join(' ')}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                        <UomBadge uom={it.uom_type} />
                        <span
                          style={{
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          x{it.quantity_ordered}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Row 4: Clean Full-Width Action Bar */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    paddingTop: '6px',
                  }}
                >
                  {isLocked ? (
                    <div
                      style={{
                        flex: 1,
                        height: '38px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '0 12px',
                        borderRadius: '10px',
                        background: 'var(--bg-surface-hover)',
                        border: '1px dashed var(--border-light)',
                        color: 'var(--text-muted)',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      <Lock size={12} />
                      <span>Em andamento por {formatShortUserName(ord.assigned_to_name)}</span>
                    </div>
                  ) : (
                    <>
                      {prevStatus && isAdmin ? (
                        <button
                          type="button"
                          onClick={() => handleMoveOrderStatus(ord.id, prevStatus)}
                          style={{
                            height: '38px',
                            width: '32px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-light)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-secondary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                          title="Voltar etapa (Admin)"
                        >
                          <ChevronLeft size={14} />
                        </button>
                      ) : null}

                      {ord.status === 'PENDING' ? (
                        userActivePickingOrder ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleClaimAndStartPicking(ord)}
                            style={{
                              flex: 1,
                              height: '38px',
                              justifyContent: 'center',
                              fontSize: '12.5px',
                              borderRadius: '10px',
                              opacity: 0.7,
                            }}
                            title={`Finalize ou cancele ${userActivePickingOrder.order_number} antes de iniciar outro`}
                          >
                            <Lock size={13} />
                            <span>Finalize o pedido atual</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => handleClaimAndStartPicking(ord)}
                            style={{
                              flex: 1,
                              height: '38px',
                              justifyContent: 'center',
                              fontSize: '12.5px',
                              fontWeight: 600,
                              borderRadius: '10px',
                            }}
                          >
                            <PackageCheck size={14} />
                            <span>Separar Pedido</span>
                          </button>
                        )
                      ) : ord.status === 'PICKING' ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => handleOpenPickingTerminal(ord)}
                          style={{
                            flex: 1,
                            height: '38px',
                            justifyContent: 'center',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            borderRadius: '10px',
                          }}
                        >
                          <Barcode size={14} />
                          <span>Bipar Pedido</span>
                        </button>
                      ) : ord.status === 'CHECKED' ? (
                        <button
                          type="button"
                          onClick={() => handleMoveOrderStatus(ord.id, 'DISPATCHED')}
                          className="btn btn-secondary"
                          style={{
                            flex: 1,
                            height: '38px',
                            justifyContent: 'center',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            borderRadius: '10px',
                          }}
                        >
                          <Truck size={14} />
                          <span>Despachar</span>
                        </button>
                      ) : (
                        <div
                          style={{
                            flex: 1,
                            height: '38px',
                            borderRadius: '10px',
                            background: 'var(--bg-surface-hover)',
                            border: '1px solid var(--border-light)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <CheckCircle2 size={13} />
                          <span>Expedido</span>
                        </div>
                      )}

                      {nextStatus && isAdmin ? (
                        <button
                          type="button"
                          onClick={() => handleMoveOrderStatus(ord.id, nextStatus)}
                          style={{
                            height: '38px',
                            width: '32px',
                            borderRadius: '10px',
                            border: '1px solid var(--border-light)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-secondary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                          title="Avançar etapa (Admin)"
                        >
                          <ChevronRight size={14} />
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Detail Modal on Card Click */}
      {selectedOrderModal && (
        <div
          className="modal-overlay"
          onClick={() => setSelectedOrderModalId(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(17, 24, 39, 0.48)',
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
              maxWidth: isMobile ? '100%' : '470px',
              maxHeight: isMobile ? '100dvh' : '88vh',
              height: isMobile ? '100dvh' : 'auto',
              borderRadius: isMobile ? '0' : '12px',
              background: 'var(--bg-card)',
              border: isMobile ? 'none' : '1px solid var(--border-hover)',
              boxShadow: isMobile ? 'none' : '0 24px 60px rgba(0, 0, 0, 0.22)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              color: 'var(--text-primary)',
            }}
          >
            {/* Cabeçalho Fixo da Notinha (Monocromático) */}
            <div
              style={{
                padding: isMobile ? '14px 16px' : '18px 22px 14px',
                borderBottom: '1px dashed var(--border-hover)',
                background: 'var(--bg-card)',
                display: 'flex',
                alignItems: isMobile ? 'center' : 'flex-start',
                justifyContent: 'space-between',
                gap: '12px',
                flexShrink: 0,
              }}
            >
              {isMobile && (
                <BackButton
                  variant="icon"
                  onClick={() => setSelectedOrderModalId(null)}
                  ariaLabel="Voltar para pedidos"
                />
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  HELEN COLOR • {selectedOrderModal.channel === 'SHOPEE' ? 'SHOPEE' : 'KYTE'}
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
                  <h2
                    style={{
                      fontSize: isMobile ? '17px' : '19px',
                      fontWeight: 800,
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-primary)',
                      letterSpacing: '-0.02em',
                      margin: 0,
                    }}
                  >
                    {selectedOrderModal.order_number}
                  </h2>
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: 'var(--text-secondary)',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-surface-hover)',
                    }}
                  >
                    {selectedOrderModal.status === 'PENDING'
                      ? 'Pendente'
                      : selectedOrderModal.status === 'PICKING'
                      ? 'Em Separação'
                      : selectedOrderModal.status === 'CHECKED'
                      ? 'Conferido'
                      : 'Expedido'}
                  </span>
                </div>

                <div
                  style={{
                    fontSize: '11.5px',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                    marginTop: '2px',
                  }}
                >
                  {selectedOrderModal.created_at}
                  {selectedOrderModal.seller_name ? ` • Vendedora: ${selectedOrderModal.seller_name}` : ''}
                </div>
              </div>

              {!isMobile && (
                <button
                  type="button"
                  onClick={() => setSelectedOrderModalId(null)}
                  aria-label="Fechar nota"
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '6px',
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
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Corpo Rolável da Notinha */}
            <div
              style={{
                padding: '16px 22px',
                overflowY: 'auto',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              {/* Bloco Cliente (Padronizado estilo nota) */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  paddingBottom: '14px',
                  borderBottom: '1px dashed var(--border-hover)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>
                    Cliente
                  </span>
                  {selectedOrderModal.customer_phone && (
                    <a
                      href={`https://wa.me/55${selectedOrderModal.customer_phone.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontSize: '11.5px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-secondary)',
                        textDecoration: 'none',
                        borderBottom: '1px dotted var(--border-hover)',
                      }}
                      title="Abrir contato"
                    >
                      {selectedOrderModal.customer_phone}
                    </a>
                  )}
                </div>

                <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {selectedOrderModal.customer_name}
                </div>

                {selectedOrderModal.customer_document && (
                  <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                    DOC: {selectedOrderModal.customer_document}
                  </div>
                )}

                {selectedOrderModal.shipping_address && (
                  <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {selectedOrderModal.shipping_address}
                    {selectedOrderModal.shipping_city ? ` — ${selectedOrderModal.shipping_city}` : ''}
                  </div>
                )}

                {selectedOrderModal.notes && (
                  <div
                    style={{
                      marginTop: '4px',
                      padding: '7px 10px',
                      borderLeft: '2px solid var(--border-hover)',
                      background: 'var(--bg-surface-hover)',
                      fontSize: '11.5px',
                      color: 'var(--text-secondary)',
                      lineHeight: 1.4,
                    }}
                  >
                    <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>OBS: </strong>
                    {selectedOrderModal.notes}
                  </div>
                )}
              </div>

              {/* Bloco Operador na Esteira (Sem cores, direto ao ponto) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  paddingBottom: '14px',
                  borderBottom: '1px dashed var(--border-hover)',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)' }}>
                    Separador na Esteira
                  </div>
                  <div
                    style={{
                      fontSize: '12.5px',
                      fontWeight: selectedOrderModal.assigned_to_name ? 700 : 500,
                      color: selectedOrderModal.assigned_to_name ? 'var(--text-primary)' : 'var(--text-muted)',
                      marginTop: '2px',
                    }}
                  >
                    {selectedOrderModal.assigned_to_name || 'Não atribuído'}
                  </div>
                </div>

                {isAdmin && (
                  <select
                    value={selectedOrderModal.assigned_to_name || ''}
                    onChange={(e) => {
                      const selectedName = e.target.value;
                      const found = availableOperators.find((op) => op.name === selectedName);
                      handleReassignOrderOperator(
                        selectedOrderModal.id,
                        found ? found.id : '',
                        found ? found.name : ''
                      );
                    }}
                    style={{
                      height: '32px',
                      padding: '0 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      fontSize: '12px',
                      fontWeight: 500,
                      outline: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="">Sem operador</option>
                    {availableOperators.map((op) => (
                      <option key={op.id} value={op.name}>
                        {op.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Divergências Registradas (se houver — estilo nota monocromática) */}
              {selectedOrderModal.has_divergence &&
                selectedOrderModal.divergences &&
                selectedOrderModal.divergences.length > 0 && (
                  <div
                    style={{
                      padding: '10px 12px',
                      border: '1px solid var(--border-hover)',
                      borderRadius: '6px',
                      background: 'var(--bg-surface-hover)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        color: 'var(--text-primary)',
                      }}
                    >
                      Divergências na Bipagem ({selectedOrderModal.divergences.length})
                    </div>
                    {selectedOrderModal.divergences.map((div, idx) => (
                      <div
                        key={div.id || idx}
                        style={{
                          fontSize: '11.5px',
                          color: 'var(--text-secondary)',
                          paddingTop: idx > 0 ? '6px' : 0,
                          borderTop: idx > 0 ? '1px dashed var(--border-light)' : 'none',
                          lineHeight: 1.4,
                        }}
                      >
                        <div>
                          <strong style={{ color: 'var(--text-primary)' }}>{div.product_name}</strong>
                          {div.scanned_code ? ` (${div.scanned_code})` : ''}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {div.operator_name}
                          {div.created_at ? ` • ${div.created_at}` : ''} — "{div.reason}"
                        </div>
                      </div>
                    ))}
                  </div>
                )}

              {/* Tabela de Itens estilo Notinha */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '48px 1fr auto',
                    gap: '10px',
                    paddingBottom: '6px',
                    borderBottom: '1px solid var(--border-hover)',
                    fontSize: '10px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <span>QTD</span>
                  <span>ITEM / CÓDIGO / LOCAL</span>
                  <span style={{ textAlign: 'right' }}>BIPADO</span>
                </div>

                <div>
                  {selectedOrderModal.items.map((it, idx) => {
                    const isItemDone = it.status === 'CHECKED' || it.quantity_scanned >= it.quantity_ordered;
                    return (
                      <div
                        key={it.id}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '48px 1fr auto',
                          gap: '10px',
                          padding: '10px 0',
                          borderBottom:
                            idx < selectedOrderModal.items.length - 1
                              ? '1px dashed var(--border-light)'
                              : 'none',
                          alignItems: 'start',
                        }}
                      >
                        {/* QTD + UoM */}
                        <div style={{ fontFamily: 'var(--font-mono)' }}>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                            {it.quantity_ordered}x
                          </div>
                          <div style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '2px' }}>
                            {it.uom_type}
                          </div>
                        </div>

                        {/* Produto, Código, Localização */}
                        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                            {it.product_name}
                            {(it.collection_code || it.color_code) && (
                              <span
                                style={{
                                  marginLeft: '6px',
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {[it.collection_code, it.color_code].filter(Boolean).join(' ')}
                              </span>
                            )}
                            {it.aroma_flavor && !it.collection_code && (
                              <span style={{ marginLeft: '5px', fontSize: '11.5px', fontWeight: 400, color: 'var(--text-muted)' }}>
                                ({it.aroma_flavor})
                              </span>
                            )}
                          </div>

                          <div
                            style={{
                              fontSize: '11px',
                              fontFamily: 'var(--font-mono)',
                              color: 'var(--text-muted)',
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: '4px 8px',
                            }}
                          >
                            <span>{it.variant_sku}</span>
                            <span>•</span>
                            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                              {it.location_code}
                            </span>
                            {it.lot_number && (
                              <>
                                <span>•</span>
                                <span>{it.lot_number}</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Conferência / Bipado */}
                        <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                          <div
                            style={{
                              fontSize: '12px',
                              fontWeight: isItemDone ? 800 : 600,
                              color: isItemDone ? 'var(--text-primary)' : 'var(--text-muted)',
                            }}
                          >
                            {isItemDone ? '✓ ' : ''}
                            {it.quantity_scanned}/{it.quantity_ordered}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Resumo Operacional da Notinha (Somente Estoque / Conferência) */}
              <div
                style={{
                  borderTop: '1px dashed var(--border-hover)',
                  paddingTop: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                  <span>TOTAL DE ITENS</span>
                  <span>{selectedOrderModal.items.length} {selectedOrderModal.items.length === 1 ? 'linha' : 'linhas'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                  <span>VOLUME TOTAL</span>
                  <span>{selectedOrderModal.total_items} un</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    marginTop: '4px',
                    paddingTop: '8px',
                    borderTop: '1px solid var(--border-light)',
                    fontSize: '13.5px',
                    fontWeight: 800,
                    color: 'var(--text-primary)',
                  }}
                >
                  <span>CONFERÊNCIA</span>
                  <span>
                    {selectedOrderModal.scanned_items} / {selectedOrderModal.total_items}
                  </span>
                </div>
              </div>
            </div>

            {/* Rodapé Fixo de Ações */}
            <div
              style={{
                padding: isMobile ? '16px 18px calc(20px + env(safe-area-inset-bottom, 0px))' : '14px 22px',
                borderTop: '1px solid var(--border-light)',
                background: isMobile ? 'var(--bg-card)' : 'var(--bg-surface)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexShrink: 0,
              }}
            >
              {!isMobile && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSelectedOrderModalId(null)}
                  style={{ borderRadius: 'var(--radius-pill)', padding: '8px 18px', fontSize: '12.5px' }}
                >
                  Fechar
                </button>
              )}

              {isOrderLockedForUser(selectedOrderModal) ? (
                <div
                  style={{
                    flex: isMobile ? 1 : 'initial',
                    justifyContent: isMobile ? 'center' : 'flex-start',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                  }}
                >
                  <Lock size={13} />
                  <span>Em andamento por {formatShortUserName(selectedOrderModal.assigned_to_name)}</span>
                </div>
              ) : selectedOrderModal.status === 'PENDING' ? (
                userActivePickingOrder ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleOpenPickingTerminal(userActivePickingOrder)}
                    style={{
                      flex: isMobile ? 1 : 'initial',
                      height: isMobile ? '44px' : 'auto',
                      justifyContent: 'center',
                      borderRadius: 'var(--radius-pill)',
                      padding: '8px 20px',
                      fontSize: isMobile ? '13.5px' : '12.5px',
                    }}
                  >
                    <Barcode size={15} />
                    <span>Continuar {userActivePickingOrder.order_number}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      handleClaimAndStartPicking(selectedOrderModal);
                    }}
                    style={{
                      flex: isMobile ? 1 : 'initial',
                      height: isMobile ? '44px' : 'auto',
                      justifyContent: 'center',
                      borderRadius: 'var(--radius-pill)',
                      padding: '8px 20px',
                      fontSize: isMobile ? '13.5px' : '12.5px',
                    }}
                  >
                    <PackageCheck size={15} />
                    <span>Separar Pedido</span>
                  </button>
                )
              ) : selectedOrderModal.status === 'PICKING' ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleOpenPickingTerminal(selectedOrderModal)}
                  style={{
                    flex: isMobile ? 1 : 'initial',
                    height: isMobile ? '44px' : 'auto',
                    justifyContent: 'center',
                    borderRadius: 'var(--radius-pill)',
                    padding: '8px 20px',
                    fontSize: isMobile ? '13.5px' : '12.5px',
                  }}
                >
                  <Barcode size={15} />
                  <span>Ir para Bipagem</span>
                </button>
              ) : selectedOrderModal.status === 'CHECKED' ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    handleMoveOrderStatus(selectedOrderModal.id, 'DISPATCHED');
                    setSelectedOrderModalId(null);
                  }}
                  style={{
                    flex: isMobile ? 1 : 'initial',
                    height: isMobile ? '44px' : 'auto',
                    justifyContent: 'center',
                    borderRadius: 'var(--radius-pill)',
                    padding: '8px 20px',
                    fontSize: isMobile ? '13.5px' : '12.5px',
                  }}
                >
                  <Truck size={15} />
                  <span>Despachar Pedido</span>
                </button>
              ) : isMobile ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSelectedOrderModalId(null)}
                  style={{ flex: 1, height: '44px', justifyContent: 'center', borderRadius: 'var(--radius-pill)', fontSize: '13px' }}
                >
                  Voltar aos Pedidos
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      <KyteImportModal
        isOpen={isKyteModalOpen}
        onClose={() => setIsKyteModalOpen(false)}
        products={appContext.products}
        onImportOrders={handleImportKyteOrders}
      />
    </div>
  );
};
