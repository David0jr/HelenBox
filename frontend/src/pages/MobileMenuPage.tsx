import React, { useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  MapPin,
  ArrowLeftRight,
  FileSpreadsheet,
  Boxes,
  Users,
  History,
  Settings,
  Plus,
  LogOut,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../features/auth';

export const MobileMenuPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();

  const corporateProfile = useMemo(() => {
    try {
      const saved = localStorage.getItem('helenbox_corporate_settings');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return null;
  }, [user?.avatar_url, user?.name]);

  const rawName = corporateProfile?.responsibleName || user?.name || 'Operador HelenBox';
  const cleanName = rawName.replace(/\s*\(.*?\)\s*/g, '').trim();
  const displayEmail = corporateProfile?.email || user?.email || 'operacao@helencolor.com.br';
  const avatarUrl =
    corporateProfile && typeof corporateProfile.avatarUrl === 'string'
      ? corporateProfile.avatarUrl
      : user?.avatar_url;
  const initials = cleanName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p: string) => p[0])
    .join('')
    .toUpperCase();

  const menuSections = [
    {
      title: 'Operação de Galpão',
      items: [
        { label: 'Mapa do Galpão', path: '/mapa-galpao', icon: <MapPin size={17} /> },
        { label: 'Realocar Carga', path: '/realocar-carga', icon: <ArrowLeftRight size={17} /> },
        { label: 'Invoices China', path: '/invoices-cn', icon: <FileSpreadsheet size={17} /> },
        { label: 'Movimentações', path: '/movimentacoes', icon: <Boxes size={17} /> },
      ],
    },
    {
      title: 'Gestão & Sistema',
      items: [
        { label: 'Meu Time', path: '/permissoes', icon: <Users size={17} /> },
        { label: 'Auditoria', path: '/auditoria', icon: <History size={17} /> },
        { label: 'Configurações', path: '/configuracoes', icon: <Settings size={17} /> },
      ],
    },
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '18px',
        width: '100%',
        paddingBottom: '12px',
      }}
    >
      {/* Executive User Profile Card (clicks directly to /configuracoes without flicker) */}
      <button
        type="button"
        onClick={() => navigate('/configuracoes')}
        style={{
          width: '100%',
          padding: '16px',
          borderRadius: '16px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-light)',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '50%',
              overflow: 'hidden',
              background: 'linear-gradient(145deg, #1F2937 0%, #111827 100%)',
              border: '1px solid var(--border-light)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '14px',
              fontWeight: 700,
              letterSpacing: '0.03em',
              flexShrink: 0,
            }}
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={cleanName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              initials || 'HB'
            )}
          </div>

          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {cleanName}
              </span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  padding: '2px 7px',
                  borderRadius: '9999px',
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                  color: 'var(--text-secondary)',
                  flexShrink: 0,
                }}
              >
                {user?.role === 'ADMIN' ? 'Admin' : 'Operador'}
              </span>
            </div>
            <div
              style={{
                fontSize: '12px',
                color: 'var(--text-muted)',
                marginTop: '2px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {displayEmail}
            </div>
          </div>
        </div>

        <ChevronRight size={17} color="var(--text-muted)" style={{ flexShrink: 0 }} />
      </button>

      {/* Primary Action: Cadastrar Novo Produto */}
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => navigate('/produtos/novo')}
        style={{
          width: '100%',
          height: '50px',
          borderRadius: '14px',
          padding: '0 18px',
          fontSize: '14px',
          fontWeight: 600,
          justifyContent: 'space-between',
          boxShadow: '0 4px 14px rgba(17, 24, 39, 0.14)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
          <span
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.14)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Plus size={15} strokeWidth={2.4} />
          </span>
          <span>Cadastrar Novo Produto</span>
        </span>
        <ChevronRight size={17} style={{ opacity: 0.7 }} />
      </button>

      {/* Grouped Navigation Sections */}
      {menuSections.map((section) => (
        <div key={section.title} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--text-muted)',
              paddingLeft: '6px',
            }}
          >
            {section.title}
          </div>
          <div
            style={{
              borderRadius: '16px',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-card)',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)',
              overflow: 'hidden',
            }}
          >
            {section.items.map((item, idx) => {
              const isActive = location.pathname.startsWith(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  style={{
                    width: '100%',
                    minHeight: '56px',
                    padding: '12px 16px',
                    border: 'none',
                    borderBottom:
                      idx < section.items.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                    background: isActive ? 'var(--bg-surface-hover)' : 'transparent',
                    color: 'var(--text-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background var(--transition-fast)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        background: isActive ? 'var(--helen-black)' : 'var(--bg-surface-hover)',
                        border: isActive ? '1px solid var(--helen-black)' : '1px solid var(--border-light)',
                        color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {item.icon}
                    </span>
                    <span style={{ fontSize: '14px', fontWeight: isActive ? 700 : 500 }}>
                      {item.label}
                    </span>
                  </div>
                  <ChevronRight size={16} color="var(--text-muted)" />
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* Sair da Conta como último botão da tela, sempre 100% alcançável no scroll */}
      <div style={{ paddingTop: '8px', paddingBottom: '8px' }}>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/login', { replace: true });
          }}
          style={{
            width: '100%',
            height: '48px',
            borderRadius: '14px',
            border: '1px solid rgba(220, 38, 38, 0.2)',
            background: 'rgba(220, 38, 38, 0.05)',
            color: '#DC2626',
            fontSize: '14px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            cursor: 'pointer',
          }}
        >
          <LogOut size={16} strokeWidth={2.1} />
          <span>Sair da Conta</span>
        </button>
      </div>
    </div>
  );
};
