import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Home, ShoppingBag, Barcode, Package, Menu } from 'lucide-react';
import { ROUTE_TAB_MAP } from '../Sidebar/Sidebar';

export const MobileBottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const isMenuRoute = location.pathname === '/menu';
  const currentTab = isMenuRoute
    ? 'menu'
    : ROUTE_TAB_MAP[location.pathname] ||
      (location.pathname.startsWith('/produtos') ? 'products' : undefined) ||
      (location.pathname.startsWith('/invoices') ? 'invoices' : undefined) ||
      'dashboard';

  const isMenuTabActive =
    isMenuRoute ||
    ['warehouse', 'relocate', 'invoices', 'movements', 'permissions', 'logs', 'settings'].includes(currentTab);

  const goTo = (targetPath: string) => {
    if (location.pathname === targetPath) return;
    navigate(targetPath);
  };

  return (
    <nav className="mobile-bottom-nav" aria-label="Navegação principal mobile">
      <button
        type="button"
        className={`mobile-bottom-nav-item ${currentTab === 'dashboard' ? 'active' : ''}`}
        onClick={() => goTo('/dashboard')}
      >
        <Home size={20} strokeWidth={currentTab === 'dashboard' ? 2.2 : 1.75} />
        <span>Início</span>
      </button>

      <button
        type="button"
        className={`mobile-bottom-nav-item ${currentTab === 'orders' ? 'active' : ''}`}
        onClick={() => goTo('/pedidos')}
      >
        <ShoppingBag size={20} strokeWidth={currentTab === 'orders' ? 2.2 : 1.75} />
        <span>Pedidos</span>
      </button>

      <button
        type="button"
        className={`mobile-bottom-nav-center ${currentTab === 'picking' ? 'active' : ''}`}
        onClick={() => goTo('/bipagem-picking')}
        aria-label="Abrir Terminal de Bipagem"
      >
        <div className="mobile-bottom-nav-center-fab">
          <Barcode size={22} strokeWidth={2} />
        </div>
        <span>Bipar</span>
      </button>

      <button
        type="button"
        className={`mobile-bottom-nav-item ${currentTab === 'products' ? 'active' : ''}`}
        onClick={() => goTo('/produtos')}
      >
        <Package size={20} strokeWidth={currentTab === 'products' ? 2.2 : 1.75} />
        <span>Produtos</span>
      </button>

      <button
        type="button"
        className={`mobile-bottom-nav-item ${isMenuTabActive ? 'active' : ''}`}
        onClick={() => goTo('/menu')}
      >
        <Menu size={20} strokeWidth={isMenuTabActive ? 2.2 : 1.75} />
        <span>Menu</span>
      </button>
    </nav>
  );
};
