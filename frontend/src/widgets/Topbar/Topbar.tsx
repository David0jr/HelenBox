import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Search,
  Bell,
  Sun,
  Moon,
  X,
  MapPin,
  Package,
  LogOut,
  Menu,
} from 'lucide-react';
import type { User, Product, ProductVariant } from '../../shared/types';
import type { NavTab } from '../Sidebar/Sidebar';
import { HashtagSwatch } from '../../shared/ui/HashtagSwatch';
import { BackButton } from '../../shared/ui/BackButton';

import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth';
import { ROUTE_TAB_MAP } from '../Sidebar/Sidebar';
import { useViewport } from '../../shared/hooks/useViewport';
import { useMobileBackNav } from '../../shared/hooks/useMobileBackNav';

interface TopbarProps {
  currentTab?: NavTab;
  products?: (Product & { variants: ProductVariant[] })[];
  onSelectProduct?: (product: Product, variant?: ProductVariant) => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  currentUser?: User;
  onNavigateToSettings?: () => void;
  onGoBack?: () => void;
  onOpenTabletDrawer?: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  currentTab: propTab,
  products = [],
  onSelectProduct,
  theme = 'light',
  onToggleTheme,
  currentUser: propUser,
  onNavigateToSettings,
  onGoBack,
  onOpenTabletDrawer,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user: authUser, logout } = useAuth();
  const { isMobile, isTablet } = useViewport();
  const { isRootDashboard, goBack } = useMobileBackNav();
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsMobileSearchOpen(false);
    setIsDropdownOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (isMobileSearchOpen) {
      const timer = setTimeout(() => {
        mobileSearchInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isMobileSearchOpen]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const currentTab =
    propTab ||
    ROUTE_TAB_MAP[location.pathname] ||
    (location.pathname.startsWith('/invoices') ? 'invoices' : undefined) ||
    (location.pathname.startsWith('/produtos') ? 'products' : undefined) ||
    'dashboard';
  const currentUser: User = propUser || authUser || {
    id: 'user-admin',
    name: 'David Junior',
    email: 'oficialactos@gmail.com',
    role: 'ADMIN',
    active: true,
  };

  // Carregar dados de perfil corporativo caso salvos (re-sincroniza quando o usuário altera foto/nome)
  const corporateProfile = useMemo(() => {
    try {
      const saved = localStorage.getItem('helenbox_corporate_settings');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return null;
  }, [currentUser.avatar_url, currentUser.name]);

  const displayName = corporateProfile?.responsibleName || currentUser.name;
  const avatarUrl =
    corporateProfile && typeof corporateProfile.avatarUrl === 'string'
      ? corporateProfile.avatarUrl
      : currentUser.avatar_url;

  const handleGoToSettings = () => {
    if (onNavigateToSettings) {
      onNavigateToSettings();
    } else {
      navigate('/configuracoes');
    }
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const tabTitles: Record<NavTab, string> = {
    dashboard: 'VISÃO GERAL',
    movements: 'MOVIMENTAÇÕES',
    products: 'PRODUTOS',
    invoices: 'INVOICES',
    warehouse: 'MAPA DO GALPÃO',
    relocate: 'REALOCAR CARGA',
    picking: 'BIPAGEM / PICKING',
    orders: 'PEDIDOS',
    permissions: 'MEU TIME',
    logs: 'AUDITORIA',
    settings: 'CONFIGURAÇÕES',
  };

  // Global Ctrl+K focuses the inline search input directly
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setIsDropdownOpen(true);
      }
      if (e.key === 'Escape') {
        setIsDropdownOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const q = searchTerm.toLowerCase().trim();

  // Search matching products & variants
  const results: { product: Product; variant: ProductVariant }[] = [];
  products.forEach((prod) => {
    prod.variants.forEach((v) => {
      const match =
        !q ||
        prod.name_pt.toLowerCase().includes(q) ||
        (prod.name_cn && prod.name_cn.toLowerCase().includes(q)) ||
        prod.supplier_code.toLowerCase().includes(q) ||
        prod.sku_helenbox.toLowerCase().includes(q) ||
        v.variant_sku.toLowerCase().includes(q) ||
        (v.factory_barcode && v.factory_barcode.toLowerCase().includes(q)) ||
        (v.extra_unit_barcodes && v.extra_unit_barcodes.some((c) => c.toLowerCase().includes(q))) ||
        (v.box_barcode && v.box_barcode.toLowerCase().includes(q)) ||
        (v.extra_box_barcodes && v.extra_box_barcodes.some((c) => c.toLowerCase().includes(q))) ||
        (v.collection_code && v.collection_code.toLowerCase().includes(q)) ||
        (v.color_code && v.color_code.toLowerCase().includes(q)) ||
        (v.aroma_flavor && v.aroma_flavor.toLowerCase().includes(q)) ||
        (v.color_name && v.color_name.toLowerCase().includes(q)) ||
        (v.aisle && `rua ${v.aisle}`.toLowerCase().includes(q));

      if (match) {
        results.push({ product: prod, variant: v });
      }
    });
  });

  const mobileTabTitles: Record<NavTab, string> = {
    dashboard: 'Início',
    movements: 'Movimentações',
    products: 'Produtos',
    invoices: 'Invoices',
    warehouse: 'Mapa do Galpão',
    relocate: 'Realocar Carga',
    picking: 'Bipagem',
    orders: 'Pedidos',
    permissions: 'Meu Time',
    logs: 'Auditoria',
    settings: 'Configurações',
  };

  const isMenuRoute = location.pathname === '/menu';
  const mobilePageTitle = isMenuRoute
    ? 'Menu'
    : location.pathname.startsWith('/produtos/novo') || location.pathname.startsWith('/produtos/cadastrar')
      ? 'Novo Produto'
      : location.pathname.startsWith('/invoices-cn/') || location.pathname.startsWith('/invoices/')
        ? 'Container'
        : mobileTabTitles[currentTab] || 'HelenBox';

  const handleSelectItem = (prod: Product, variant: ProductVariant) => {
    if (onSelectProduct) {
      onSelectProduct(prod, variant);
    }
    setIsDropdownOpen(false);
    setIsMobileSearchOpen(false);
    setSearchTerm('');
  };

  // =========================================================================
  // MOBILE APP BAR (< 768px) — Native app header with ← Back + Full Search
  // =========================================================================
  if (isMobile) {
    return (
      <>
        <header className="topbar">
          {/* Left: Brand logo on root Dashboard OR ← Back + Page Title on any sub-screen */}
          {isRootDashboard ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '7px',
                  backgroundColor: '#111827',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '11px',
                  fontWeight: 800,
                  letterSpacing: '-0.3px',
                  flexShrink: 0,
                }}
              >
                HB
              </div>
              <span style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.3px' }}>
                Helen<span style={{ color: 'var(--helen-red)' }}>box</span>
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
              <BackButton
                variant="icon"
                onClick={() => (onGoBack ? onGoBack() : goBack())}
                ariaLabel="Voltar"
              />
              <span
                style={{
                  fontSize: '16.5px',
                  fontWeight: 700,
                  letterSpacing: '-0.015em',
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {mobilePageTitle}
              </span>
            </div>
          )}

          {/* Right: Quick Search Trigger (+ Theme toggle on Menu, Avatar on Dashboard) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
            {isMenuRoute ? (
              <button
                type="button"
                className="hb-icon-btn"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
                title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
              >
                {theme === 'dark' ? <Sun size={17} strokeWidth={2} /> : <Moon size={17} strokeWidth={2} />}
              </button>
            ) : (
              <button
                type="button"
                className="hb-icon-btn"
                onClick={() => setIsMobileSearchOpen(true)}
                aria-label="Buscar produtos ou SKUs"
              >
                <Search size={17} strokeWidth={2} />
              </button>
            )}

            {isRootDashboard && (
              <button
                type="button"
                onClick={handleGoToSettings}
                aria-label="Perfil e Configurações"
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  border: '1px solid var(--border-light)',
                  padding: 0,
                  overflow: 'hidden',
                  backgroundColor: '#111827',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.1)',
                }}
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  displayName.slice(0, 2).toUpperCase()
                )}
              </button>
            )}
          </div>
        </header>

        {/* Full-Screen Mobile Search Overlay with ← Back */}
        {isMobileSearchOpen && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1060,
              backgroundColor: 'var(--bg-app)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div className="hb-mobile-header">
              <BackButton
                variant="icon"
                onClick={() => setIsMobileSearchOpen(false)}
                ariaLabel="Fechar busca"
              />

              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-light)',
                  borderRadius: '9999px',
                  padding: '0 14px',
                  height: '40px',
                }}
              >
                <Search size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  placeholder="Buscar produto, SKU, cor ou rua..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{
                    flex: 1,
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    padding: '0 8px',
                    fontSize: '16px',
                    color: 'var(--text-primary)',
                  }}
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      mobileSearchInputRef.current?.focus();
                    }}
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', padding: '0 4px' }}>
                {searchTerm ? `Resultados (${results.length})` : 'Acesso Rápido'}
              </div>

              {results.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--text-muted)' }}>
                  <Package size={28} style={{ margin: '0 auto 10px', opacity: 0.35 }} />
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>Nenhum produto encontrado</div>
                  <div style={{ fontSize: '12px', marginTop: '4px' }}>Pesquise pelo código, nome, cor ou rua.</div>
                </div>
              ) : (
                results.slice(0, 25).map(({ product, variant }) => (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => handleSelectItem(product, variant)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-light)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                      <img
                        src={variant.image_url || product.image_url}
                        alt={product.name_pt}
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '8px',
                          objectFit: 'cover',
                          border: '1px solid var(--border-light)',
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {product.name_pt}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>
                            {variant.variant_sku}
                          </span>
                          {variant.collection_code && (
                            <HashtagSwatch
                              collectionCode={variant.collection_code}
                              colorCode={variant.color_code}
                              hexColor={variant.hex_color}
                              size="sm"
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {variant.stock_units || 0} un
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '3px', fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        <MapPin size={10} color="var(--helen-red)" />
                        <span>Rua {variant.aisle || 'A'}</span>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <header className="topbar">
      {/* Left: Tablet Menu Button + Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: isTablet ? 'auto' : '160px' }}>
        {isTablet && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onOpenTabletDrawer}
            aria-label="Abrir menu"
            style={{
              width: '36px',
              height: '36px',
              padding: 0,
              borderRadius: '8px',
              border: '1px solid var(--border-light)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              marginRight: '4px',
              flexShrink: 0,
            }}
          >
            <Menu size={18} />
          </button>
        )}
        {!isTablet && (
          <>
            <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)', letterSpacing: '0.6px', textTransform: 'uppercase' }}>
              SISTEMA
            </span>
            <span style={{ fontSize: '11px', color: 'var(--border-hover)', opacity: 0.7 }}>/</span>
          </>
        )}
        {location.pathname.startsWith('/produtos/novo') || location.pathname.startsWith('/produtos/cadastrar') ? (
          <>
            <span
              onClick={() => navigate('/produtos')}
              style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-secondary)', letterSpacing: '0.4px', textTransform: 'uppercase', cursor: 'pointer' }}
            >
              PRODUTOS
            </span>
            <span style={{ fontSize: '11px', color: 'var(--border-hover)', opacity: 0.7 }}>/</span>
            <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '0.4px', textTransform: 'uppercase' }}>
              NOVO PRODUTO
            </span>
          </>
        ) : location.pathname.startsWith('/invoices-cn/') || location.pathname.startsWith('/invoices/') ? (
          <>
            <span
              onClick={() => navigate('/invoices-cn')}
              style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-secondary)', letterSpacing: '0.4px', textTransform: 'uppercase', cursor: 'pointer' }}
            >
              INVOICES
            </span>
            <span style={{ fontSize: '11px', color: 'var(--border-hover)', opacity: 0.7 }}>/</span>
            <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '0.4px', textTransform: 'uppercase' }}>
              PLANILHA DO CONTAINER
            </span>
          </>
        ) : (
          <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '0.4px', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            {tabTitles[currentTab] || 'VISÃO GERAL'}
          </span>
        )}
      </div>

      {/* Center: Sophisticated, Compact Pill Search Bar */}
      <div
        ref={containerRef}
        style={{
          position: 'relative',
          width: isTablet ? '240px' : '300px',
          flexShrink: 1,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            background: 'var(--bg-input)',
            border: isDropdownOpen ? '1px solid var(--border-focus)' : '1px solid var(--border-light)',
            borderRadius: 'var(--radius-pill)',
            padding: '0 12px',
            height: '32px',
            transition: 'all var(--transition-fast)',
            boxShadow: 'none',
          }}
        >
          <Search size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            placeholder="Buscar produtos, #hashtags ou SKUs..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              if (!isDropdownOpen) setIsDropdownOpen(true);
            }}
            onFocus={() => setIsDropdownOpen(true)}
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              padding: '0 8px',
              fontSize: '11.5px',
              color: 'var(--text-primary)',
              fontFamily: 'var(--font-sans)',
            }}
          />

          {searchTerm ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setSearchTerm('');
                inputRef.current?.focus();
              }}
              style={{ padding: '2px', color: 'var(--text-muted)', width: '20px', height: '20px' }}
            >
              <X size={12} />
            </button>
          ) : (
            <kbd
              style={{
                background: 'var(--bg-surface)',
                padding: '1px 5px',
                borderRadius: '4px',
                fontSize: '9.5px',
                fontWeight: 600,
                fontFamily: 'var(--font-sans)',
                border: '1px solid var(--border-light)',
                color: 'var(--text-muted)',
                userSelect: 'none',
                lineHeight: 1,
              }}
            >
              Ctrl K
            </kbd>
          )}
        </div>

        {/* Inline Autocomplete Dropdown directly under the search bar */}
        {isDropdownOpen && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              right: 0,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: 'var(--radius-md)',
              boxShadow: 'var(--shadow-lg)',
              zIndex: 50,
              maxHeight: '340px',
              overflowY: 'auto',
              padding: '6px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            {results.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '18px 14px', color: 'var(--text-muted)' }}>
                <Package size={22} style={{ margin: '0 auto 6px', opacity: 0.4 }} />
                <p style={{ fontSize: '12px', fontWeight: 600 }}>Nenhum produto encontrado</p>
                <p style={{ fontSize: '10.5px', marginTop: '2px' }}>Tente pesquisar por #861, aroma ou SKU</p>
              </div>
            ) : (
              <>
                <div style={{ padding: '4px 8px', fontSize: '9.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {searchTerm ? `Resultados (${results.length})` : 'Acesso Rápido'}
                </div>

                {results.slice(0, 5).map(({ product, variant }) => (
                  <div
                    key={variant.id}
                    onClick={() => handleSelectItem(product, variant)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 9px',
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'pointer',
                      transition: 'background var(--transition-fast)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--bg-surface-hover)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    {/* Left: Thumbnail & Details */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <img
                        src={variant.image_url || product.image_url}
                        alt={product.name_pt}
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '4px',
                          objectFit: 'cover',
                          border: '1px solid var(--border-light)',
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {product.name_pt}
                          </span>
                          {variant.collection_code && (
                            <HashtagSwatch
                              collectionCode={variant.collection_code}
                              colorCode={variant.color_code}
                              hexColor={variant.hex_color}
                              size="sm"
                            />
                          )}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '1px' }}>
                          SKU: {variant.variant_sku}
                        </div>
                      </div>
                    </div>

                    {/* Right: Location & Stock */}
                    <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '8px' }}>
                      <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {variant.stock_units || 0} un
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '2px', fontSize: '9.5px', color: 'var(--text-muted)', marginTop: '1px' }}>
                        <MapPin size={9} color="var(--helen-red)" />
                        <span>Rua {variant.aisle || 'A'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Right Controls: Matching Reference (Theme, Bell with dot, Divider, User Profile) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: isTablet ? '6px' : '8px', minWidth: isTablet ? 'auto' : '160px', justifyContent: 'flex-end' }}>
        {/* Theme Toggle (Moon / Sun) */}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={onToggleTheme}
          style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%', color: 'var(--text-secondary)' }}
          title={theme === 'dark' ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        {/* Notifications Bell with subtle red indicator dot */}
        <button
          type="button"
          className="btn btn-ghost"
          style={{ width: '30px', height: '30px', padding: 0, borderRadius: '50%', color: 'var(--text-secondary)', position: 'relative' }}
          title="Notificações: 2 lotes próximos do vencimento"
          onClick={() => alert('Notificações HelenBox: 2 lotes próximos do vencimento (FEFO)')}
        >
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Bell size={15} />
            <span
              style={{
                position: 'absolute',
                top: '-2px',
                right: '-2px',
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: 'var(--helen-red)',
                boxShadow: '0 0 0 1.5px var(--bg-topbar)',
              }}
            />
          </div>
        </button>

        {/* Subtle Divider Line */}
        <div style={{ width: '1px', height: '18px', backgroundColor: 'var(--border-light)', margin: '0 2px' }} />

        {/* User Profile Pill Button (Click navigates directly to Settings Page) */}
        <button
          type="button"
          onClick={handleGoToSettings}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            cursor: 'pointer',
            padding: '2px 10px 2px 3px',
            borderRadius: 'var(--radius-pill)',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-light)',
            outline: 'none',
            height: '32px',
            transition: 'all var(--transition-fast)',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'var(--border-hover)';
            e.currentTarget.style.backgroundColor = 'var(--bg-surface-hover)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--border-light)';
            e.currentTarget.style.backgroundColor = 'var(--bg-surface)';
          }}
          title="Configurações da Conta"
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={displayName}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                objectFit: 'cover',
              }}
            />
          ) : (
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: 'radial-gradient(circle at 40% 40%, #2b3d42 0%, #172428 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                border: '1px solid #3a4f55',
              }}
            >
              <span
                style={{
                  fontSize: '8px',
                  fontWeight: 800,
                  letterSpacing: '0.5px',
                  background: 'linear-gradient(180deg, #f5d485 0%, #c49942 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                AC
              </span>
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.1 }}>
              {displayName.split(' ')[0]}
            </span>
            <span style={{ fontSize: '9px', color: 'var(--helen-red)', fontWeight: 700, letterSpacing: '0.3px', lineHeight: 1.1 }}>
              {currentUser.role}
            </span>
          </div>
        </button>

        {/* Quick Logout Button next to profile */}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={handleLogout}
          style={{
            width: '30px',
            height: '30px',
            padding: 0,
            borderRadius: '50%',
            color: 'var(--text-secondary)',
            transition: 'all var(--transition-fast)',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'var(--color-danger)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--text-secondary)';
          }}
          title="Sair"
        >
          <LogOut size={15} />
        </button>
      </div>
    </header>
  );
};
