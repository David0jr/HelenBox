import React, { useState, useEffect, useRef } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Sidebar } from '../Sidebar/Sidebar';
import { Topbar } from '../Topbar/Topbar';
import { MobileBottomNav } from '../MobileNav/MobileBottomNav';
import { QuickRelocateModal } from '../../features/relocate-stock/QuickRelocateModal';
import { BarcodeThermalLabelModal } from '../../shared/ui/BarcodeThermalLabelModal';
import { ProductDetailModal } from '../../shared/ui/ProductDetailModal';
import { useApp } from '../../app/context/AppContext';
import { useAuth } from '../../features/auth';
import { useViewport } from '../../shared/hooks/useViewport';

export const AppLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { isMobile, isTablet, isDesktop } = useViewport();
  const {
    theme,
    toggleTheme,
    products,
    orders,
    activePickingOrderId,
    setActivePickingOrderId,
    relocateTarget,
    openRelocateModal,
    closeRelocateModal,
    handleRelocateSuccess,
    labelModalTarget,
    closeLabelModal,
    openLabelModal,
    detailModalTarget,
    openDetailModal,
    closeDetailModal,
    deleteProduct,
    deleteProductVariant,
  } = useApp();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    return localStorage.getItem('helenbox_sidebar_collapsed') === 'true';
  });
  const [isTabletDrawerOpen, setIsTabletDrawerOpen] = useState(false);
  const mainContentRef = useRef<HTMLElement>(null);

  // Fecha gaveta do tablet e reseta scroll ao trocar de tela
  useEffect(() => {
    setIsTabletDrawerOpen(false);
    mainContentRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  // Ao abrir ou reabrir o app com um pedido travado em separação, retoma direto na tela de Bipagem
  useEffect(() => {
    if (!user) return;
    if (sessionStorage.getItem('helenbox_auto_resumed_picking_v1') === '1') return;

    const currentUserId = user.id || 'user-admin';
    const lockedOrder =
      (activePickingOrderId
        ? orders.find(
            (o) =>
              o.id === activePickingOrderId &&
              o.status === 'PICKING' &&
              (!o.assigned_to_id || o.assigned_to_id === currentUserId)
          )
        : null) ||
      orders.find((o) => o.status === 'PICKING' && o.assigned_to_id === currentUserId) ||
      null;

    if (!lockedOrder) return;

    if (activePickingOrderId !== lockedOrder.id) {
      setActivePickingOrderId(lockedOrder.id);
    }

    sessionStorage.setItem('helenbox_auto_resumed_picking_v1', '1');
    if (location.pathname === '/' || location.pathname === '/dashboard') {
      navigate(`/bipagem-picking?orderId=${lockedOrder.id}`, { replace: true });
    }
  }, [user, orders, activePickingOrderId, setActivePickingOrderId, location.pathname, navigate]);

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('helenbox_sidebar_collapsed', String(next));
      return next;
    });
  };

  return (
    <div className="app-layout">
      {/* Desktop: Collapsible Left Sidebar */}
      {isDesktop && (
        <Sidebar
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
          onAddNewProduct={() => navigate('/produtos/novo')}
        />
      )}

      {/* Tablet: Slide-over Drawer Sidebar */}
      {isTablet && isTabletDrawerOpen && (
        <div
          onClick={() => setIsTabletDrawerOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(2px)',
            zIndex: 1015,
            display: 'flex',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              height: '100%',
              display: 'flex',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)',
            }}
          >
            <Sidebar
              isCollapsed={false}
              onToggleCollapse={() => setIsTabletDrawerOpen(false)}
              onAddNewProduct={() => {
                setIsTabletDrawerOpen(false);
                navigate('/produtos/novo');
              }}
            />
          </div>
        </div>
      )}

      {/* Main Viewport */}
      <div className="main-viewport">
        {/* Topbar / Mobile App Bar */}
        <Topbar
          products={products}
          onSelectProduct={(product, variant) => {
            openDetailModal(product, variant);
          }}
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigateToSettings={() => navigate('/configuracoes')}
          onOpenTabletDrawer={() => setIsTabletDrawerOpen(true)}
        />

        {/* Content Area rendering individual page routes */}
        <main ref={mainContentRef} className="content-scrollable">
          <Outlet />
        </main>
      </div>

      {/* Mobile: Native App Bottom Navigation */}
      {isMobile && <MobileBottomNav />}

      {/* Product Details / Specifications Modal (padrão de especificações) */}
      <ProductDetailModal
        isOpen={detailModalTarget.isOpen}
        onClose={closeDetailModal}
        product={detailModalTarget.product}
        variant={detailModalTarget.variant}
        onOpenLabelModal={(prod, variant) => openLabelModal(prod, variant)}
        onOpenRelocateModal={(prod, variant) => openRelocateModal(prod, variant)}
        onEditProduct={(prod, variant) => {
          closeDetailModal();
          navigate('/produtos', {
            state: { editProductId: prod.id, editVariantId: variant?.id },
          });
        }}
        onDeleteProduct={(prod, variant) => {
          if (variant && prod.variants && prod.variants.length > 1) {
            deleteProductVariant(prod.id, variant.id);
          } else {
            deleteProduct(prod.id);
          }
        }}
      />

      {/* Agile Relocate Modal (2-Click without sales lock) */}
      <QuickRelocateModal
        isOpen={relocateTarget.isOpen}
        onClose={closeRelocateModal}
        productName={relocateTarget.productName}
        variant={relocateTarget.variant}
        onRelocateSuccess={handleRelocateSuccess}
      />

      {/* Barcode Thermal Label Modal (100x50mm preview) */}
      <BarcodeThermalLabelModal
        isOpen={labelModalTarget.isOpen}
        onClose={closeLabelModal}
        productName={labelModalTarget.productName}
        variant={labelModalTarget.variant}
        selectedUom={labelModalTarget.uom}
      />
    </div>
  );
};
