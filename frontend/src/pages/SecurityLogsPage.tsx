import React, { useState, useMemo, useEffect } from 'react';
import { History, Search, X } from 'lucide-react';
import type { ActionAuditLog } from '../shared/types';
import { BackButton } from '../shared/ui/BackButton';
import { useApp } from '../app/context/AppContext';
import { DatePeriodFilter, filterByPeriod, PeriodFilterMode } from '../shared/ui/DatePeriodFilter';
import { PaginationBar } from '../shared/ui/PaginationBar';
import { useViewport } from '../shared/hooks/useViewport';

interface SecurityLogsPageProps {
  logs?: ActionAuditLog[];
  onGoBack?: () => void;
}

type AuditCategory = 'ALL' | 'PICKING' | 'DIVERGENCE' | 'STOCK' | 'ACCESS';

const getUserInitials = (name: string): string => {
  const clean = name.replace(/\s*\(.*?\)\s*/g, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const getActionLabel = (action: string): string => {
  switch (action) {
    case 'SCAN_DIVERGENCE':
      return 'Divergência';
    case 'SCAN_OUT':
      return 'Bipagem';
    case 'RELOCATE':
      return 'Realocação';
    case 'SEARCH':
      return 'Consulta';
    case 'INVOICE_IMPORT':
      return 'Importação CN';
    case 'KYTE_IMPORT':
      return 'Pedido Kyte';
    case 'CREATE_PRODUCT':
      return 'Catálogo';
    case 'LOGIN':
    default:
      return 'Acesso';
  }
};

const matchesCategory = (action: string, category: AuditCategory): boolean => {
  if (category === 'ALL') return true;
  if (category === 'PICKING') return action === 'SCAN_OUT' || action === 'KYTE_IMPORT';
  if (category === 'DIVERGENCE') return action === 'SCAN_DIVERGENCE';
  if (category === 'STOCK') {
    return action === 'RELOCATE' || action === 'INVOICE_IMPORT' || action === 'CREATE_PRODUCT' || action === 'SEARCH';
  }
  if (category === 'ACCESS') return action === 'LOGIN';
  return true;
};

export const SecurityLogsPage: React.FC<SecurityLogsPageProps> = ({ logs: propLogs, onGoBack }) => {
  const appContext = useApp();
  const { isMobile, isTablet } = useViewport();
  const logs = propLogs || appContext.logs;

  const [activeCategory, setActiveCategory] = useState<AuditCategory>('ALL');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterMode>('ALL');
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-10-27');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 10;

  useEffect(() => {
    setCurrentPage(1);
  }, [activeCategory, periodFilter, startDate, endDate, searchQuery]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return logs.filter((l) => {
      if (!matchesCategory(l.action_type, activeCategory)) return false;

      const matchesPeriod = filterByPeriod(l.created_at, periodFilter, startDate, endDate);
      if (!matchesPeriod) return false;

      if (!q) return true;
      return (
        l.user_name.toLowerCase().includes(q) ||
        getActionLabel(l.action_type).toLowerCase().includes(q) ||
        (l.details && l.details.toLowerCase().includes(q)) ||
        (l.query_term && l.query_term.toLowerCase().includes(q)) ||
        (l.location && l.location.toLowerCase().includes(q)) ||
        (l.target_id && l.target_id.toLowerCase().includes(q))
      );
    });
  }, [logs, searchQuery, activeCategory, periodFilter, startDate, endDate]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredLogs.slice(start, start + PAGE_SIZE);
  }, [filteredLogs, safePage]);

  const hasActiveFilters = activeCategory !== 'ALL' || periodFilter !== 'ALL' || searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setActiveCategory('ALL');
    setPeriodFilter('ALL');
    setSearchQuery('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px', textAlign: 'left' }}>
      {/* Clean Header (Desktop/Tablet) */}
      {!isMobile && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {onGoBack && <BackButton onClick={onGoBack} />}
          <h1 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em', margin: 0 }}>
            Auditoria
          </h1>
        </div>
      )}

      {/* Borderless Top Filters Row */}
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
        {/* Left: Monochrome Segmented Category Pills */}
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
            { id: 'ALL' as const, label: 'Todos' },
            { id: 'PICKING' as const, label: 'Bipagem' },
            { id: 'DIVERGENCE' as const, label: 'Divergências' },
            { id: 'STOCK' as const, label: 'Estoque' },
            { id: 'ACCESS' as const, label: 'Acessos' },
          ].map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                style={{
                  padding: isMobile ? '6px 11px' : '6px 14px',
                  fontSize: '12.5px',
                  fontWeight: active ? 600 : 500,
                  borderRadius: 'var(--radius-pill)',
                  border: 'none',
                  background: active ? 'var(--helen-black)' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Right: Date Filter + Search */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            justifyContent: isMobile ? 'stretch' : 'flex-end',
          }}
        >
          <DatePeriodFilter
            period={periodFilter}
            onPeriodChange={setPeriodFilter}
            startDate={startDate}
            onStartDateChange={setStartDate}
            endDate={endDate}
            onEndDateChange={setEndDate}
          />

          <div style={{ position: 'relative', flex: isMobile ? '1 1 180px' : '0 0 250px' }}>
            <input
              type="text"
              placeholder="Buscar usuário, pedido ou ação..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                height: '38px',
                padding: searchQuery ? '0 32px 0 34px' : '0 12px 0 34px',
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
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '2px',
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted)',
                fontSize: '12px',
                cursor: 'pointer',
                textDecoration: 'underline',
                padding: '0 4px',
              }}
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Main Executive Card: Table (Desktop) / Stacked Clean Cards (Mobile) */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-light)',
          borderRadius: '14px',
          overflow: 'hidden',
        }}
      >
        {filteredLogs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '44px 20px', color: 'var(--text-muted)' }}>
            <History size={26} style={{ margin: '0 auto 8px', opacity: 0.4, display: 'block' }} />
            <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Nenhum registro de auditoria encontrado
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn btn-secondary"
                style={{ marginTop: '12px', fontSize: '12px', padding: '6px 14px', borderRadius: '10px' }}
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {paginatedLogs.map((log) => (
              <div
                key={log.id}
                style={{
                  padding: '13px 14px',
                  borderBottom: '1px solid var(--border-light)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '7px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '9999px',
                        background: 'var(--bg-surface-hover)',
                        border: '1px solid var(--border-light)',
                        color: 'var(--text-primary)',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {getUserInitials(log.user_name)}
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
                      {log.user_name.replace(/\s*\(.*?\)\s*/g, '')}
                    </span>
                  </div>

                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: '6px',
                      background: 'var(--bg-surface-hover)',
                      border: '1px solid var(--border-light)',
                      color: 'var(--text-primary)',
                      flexShrink: 0,
                    }}
                  >
                    {getActionLabel(log.action_type)}
                  </span>
                </div>

                <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  {log.details || (log.query_term ? `Termo pesquisado: "${log.query_term}"` : '—')}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>{log.location || log.target_id || 'Sistema'}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{log.created_at}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(170px, 1.15fr) 124px minmax(240px, 2fr) minmax(130px, 0.9fr) 130px',
                alignItems: 'center',
                gap: '14px',
                padding: '12px 20px',
                borderBottom: '1px solid var(--border-light)',
                fontSize: '11px',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                color: 'var(--text-muted)',
              }}
            >
              <span>Usuário</span>
              <span>Ação</span>
              <span>Detalhes</span>
              <span>Local</span>
              <span style={{ textAlign: 'right' }}>Data / Hora</span>
            </div>

            {paginatedLogs.map((log) => (
              <div
                key={log.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(170px, 1.15fr) 124px minmax(240px, 2fr) minmax(130px, 0.9fr) 130px',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '13px 20px',
                  borderBottom: '1px solid var(--border-light)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <span
                    style={{
                      width: '30px',
                      height: '30px',
                      borderRadius: '9999px',
                      background: 'var(--bg-surface-hover)',
                      border: '1px solid var(--border-light)',
                      color: 'var(--text-primary)',
                      fontSize: '11px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {getUserInitials(log.user_name)}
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
                    {log.user_name.replace(/\s*\(.*?\)\s*/g, '')}
                  </span>
                </div>

                <div>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      padding: '3px 9px',
                      borderRadius: '6px',
                      background: 'var(--bg-surface-hover)',
                      border: '1px solid var(--border-light)',
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {getActionLabel(log.action_type)}
                  </span>
                </div>

                <span
                  style={{
                    fontSize: '12.5px',
                    color: 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={log.details || log.query_term || ''}
                >
                  {log.details || (log.query_term ? `Termo pesquisado: "${log.query_term}"` : '—')}
                </span>

                <span
                  style={{
                    fontSize: '12px',
                    color: 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {log.location || log.target_id || '—'}
                </span>

                <span
                  style={{
                    textAlign: 'right',
                    fontSize: '12px',
                    color: 'var(--text-muted)',
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {log.created_at}
                </span>
              </div>
            ))}
          </>
        )}

        <PaginationBar
          currentPage={safePage}
          totalItems={filteredLogs.length}
          itemsPerPage={PAGE_SIZE}
          itemLabel="registros"
          onPageChange={(p) => {
            setCurrentPage(p);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      </div>
    </div>
  );
};
