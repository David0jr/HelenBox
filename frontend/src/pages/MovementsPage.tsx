import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownLeft,
  Search,
  TrendingUp,
  Download,
  X,
} from 'lucide-react';
import type { StockMovement } from '../shared/types';
import type { ProductSalesVelocity } from '../shared/mockData';
import { INITIAL_MOVEMENTS, INITIAL_SALES_VELOCITY } from '../shared/mockData';
import { BackButton } from '../shared/ui/BackButton';
import { DatePeriodFilter, filterByPeriod, PeriodFilterMode } from '../shared/ui/DatePeriodFilter';
import { PaginationBar } from '../shared/ui/PaginationBar';
import { useViewport } from '../shared/hooks/useViewport';
import { helenboxApi, isBackendApiEnabled } from '../shared/api/helenboxApi';

interface MovementsPageProps {
  onGoBack?: () => void;
}

const cleanLocationLabel = (loc?: string): string => {
  if (!loc) return '—';
  return loc
    .replace(/Galpão\s*1\s*[•·-]\s*/gi, 'DEP1 · ')
    .replace(/Galpão\s*2\s*[•·-]\s*/gi, 'DEP2 · ')
    .replace(/Galpão\s*3\s*[•·-]\s*/gi, 'DEP3 · ')
    .replace(/-\d+\s*\(N\d+\)/gi, '')
    .replace(/\s*\(N\d+\)/gi, '')
    .trim();
};

const shortOperatorName = (name: string): string =>
  name.replace(/\s*\(.*?\)\s*/g, '').split(' ').slice(0, 2).join(' ');

export const MovementsPage: React.FC<MovementsPageProps> = ({ onGoBack }) => {
  const { isMobile, isTablet } = useViewport();
  const [activeView, setActiveView] = useState<'TABLE' | 'ANALYTICS'>('TABLE');
  const [flowFilter, setFlowFilter] = useState<'ALL' | 'IN' | 'OUT' | 'TRANSFER'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 10;

  const [periodFilter, setPeriodFilter] = useState<PeriodFilterMode>('ALL');
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-10-27');

  const [movements, setMovements] = useState<StockMovement[]>(() =>
    isBackendApiEnabled() ? [] : INITIAL_MOVEMENTS
  );
  const [salesVelocity] = useState<ProductSalesVelocity[]>(() =>
    isBackendApiEnabled() ? [] : INITIAL_SALES_VELOCITY
  );

  useEffect(() => {
    if (!isBackendApiEnabled()) return;
    let active = true;
    helenboxApi
      .listMovements({ page: 1, limit: 200 })
      .then((res) => {
        if (active) setMovements(res.items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [flowFilter, periodFilter, startDate, endDate, searchQuery]);

  // Movements filtered by date + search (used for KPI totals & tab counts)
  const baseFilteredMovements = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return movements.filter((mov) => {
      const matchesPeriod = filterByPeriod(mov.exact_time || mov.created_at, periodFilter, startDate, endDate);
      if (!matchesPeriod) return false;
      if (!q) return true;
      return (
        mov.product_name.toLowerCase().includes(q) ||
        (mov.variant_sku && mov.variant_sku.toLowerCase().includes(q)) ||
        (mov.collection_code && mov.collection_code.toLowerCase().includes(q)) ||
        (mov.color_code && mov.color_code.toLowerCase().includes(q)) ||
        (mov.order_number && mov.order_number.toLowerCase().includes(q)) ||
        mov.user_name.toLowerCase().includes(q) ||
        mov.barcode_scanned.toLowerCase().includes(q)
      );
    });
  }, [movements, periodFilter, startDate, endDate, searchQuery]);

  const filteredMovements = useMemo(() => {
    return baseFilteredMovements.filter((mov) => {
      if (flowFilter === 'OUT') return mov.movement_type === 'OUT_ORDER';
      if (flowFilter === 'IN') return mov.movement_type === 'IN_INVOICE';
      if (flowFilter === 'TRANSFER') return mov.movement_type === 'TRANSFER';
      return true;
    });
  }, [baseFilteredMovements, flowFilter]);

  const totalInUnits = useMemo(
    () =>
      baseFilteredMovements
        .filter((m) => m.movement_type === 'IN_INVOICE')
        .reduce((acc, m) => acc + m.quantity_units, 0),
    [baseFilteredMovements]
  );

  const totalOutUnits = useMemo(
    () =>
      baseFilteredMovements
        .filter((m) => m.movement_type === 'OUT_ORDER')
        .reduce((acc, m) => acc + m.quantity_units, 0),
    [baseFilteredMovements]
  );

  const totalTransfersCount = useMemo(
    () => baseFilteredMovements.filter((m) => m.movement_type === 'TRANSFER').length,
    [baseFilteredMovements]
  );

  const totalPages = Math.max(1, Math.ceil(filteredMovements.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedMovements = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredMovements.slice(start, start + PAGE_SIZE);
  }, [filteredMovements, safePage]);

  const hasFilters = flowFilter !== 'ALL' || periodFilter !== 'ALL' || searchQuery.trim().length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '14px' : '18px', textAlign: 'left', width: '100%' }}>
      {/* Clean Header Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        {!isMobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {onGoBack && <BackButton onClick={onGoBack} />}
            <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              Movimentações
            </h1>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto', justifyContent: isMobile ? 'space-between' : 'flex-end' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: 'var(--bg-card)',
              padding: '3px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              gap: '2px',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveView('TABLE')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 12px',
                fontSize: '12px',
                fontWeight: activeView === 'TABLE' ? 600 : 500,
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: activeView === 'TABLE' ? 'var(--helen-black)' : 'transparent',
                color: activeView === 'TABLE' ? '#FFFFFF' : 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <ArrowLeftRight size={13} />
              <span>Registros</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('ANALYTICS')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 12px',
                fontSize: '12px',
                fontWeight: activeView === 'ANALYTICS' ? 600 : 500,
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: activeView === 'ANALYTICS' ? 'var(--helen-black)' : 'transparent',
                color: activeView === 'ANALYTICS' ? '#FFFFFF' : 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <TrendingUp size={13} />
              <span>Giro</span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => alert('Exportando relatório de movimentações (CSV)...')}
            style={{ height: '34px', padding: '0 13px', fontSize: '12px', borderRadius: '10px', fontWeight: 600 }}
          >
            <Download size={13} />
            <span>Exportar</span>
          </button>
        </div>
      </div>

      {/* 3 Minimalist Monochrome KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? 'repeat(3, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))',
          gap: isMobile ? '8px' : '14px',
        }}
      >
        {[
          {
            label: 'Entradas',
            value: `+${totalInUnits.toLocaleString('pt-BR')}`,
            suffix: 'un',
            icon: <ArrowDownLeft size={14} />,
          },
          {
            label: isMobile ? 'Saídas' : 'Saídas (Pedidos)',
            value: `-${totalOutUnits.toLocaleString('pt-BR')}`,
            suffix: 'un',
            icon: <ArrowUpRight size={14} />,
          },
          {
            label: 'Realocações',
            value: totalTransfersCount.toLocaleString('pt-BR'),
            suffix: 'mov',
            icon: <ArrowLeftRight size={14} />,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: '14px',
              padding: isMobile ? '12px' : '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
              <span
                style={{
                  fontSize: isMobile ? '11px' : '12px',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {kpi.label}
              </span>
              {!isMobile && (
                <div
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '8px',
                    background: 'var(--bg-surface-hover)',
                    color: 'var(--text-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {kpi.icon}
                </div>
              )}
            </div>
            <div
              style={{
                fontSize: isMobile ? '17px' : '22px',
                fontWeight: 700,
                color: 'var(--text-primary)',
                letterSpacing: '-0.02em',
                fontVariantNumeric: 'tabular-nums',
                display: 'flex',
                alignItems: 'baseline',
                gap: '4px',
              }}
            >
              <span>{kpi.value}</span>
              <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>{kpi.suffix}</span>
            </div>
          </div>
        ))}
      </div>

      {activeView === 'TABLE' ? (
        <>
          {/* Clean Borderless Filter Row */}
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
            {/* Segmented Type Filter */}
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
                { id: 'ALL' as const, label: 'Todas' },
                { id: 'IN' as const, label: 'Entradas' },
                { id: 'OUT' as const, label: 'Saídas' },
                { id: 'TRANSFER' as const, label: 'Realocações' },
              ].map((tab) => {
                const active = flowFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFlowFilter(tab.id)}
                    style={{
                      padding: isMobile ? '6px 12px' : '6px 14px',
                      fontSize: '12.5px',
                      fontWeight: active ? 600 : 500,
                      borderRadius: 'var(--radius-pill)',
                      border: 'none',
                      background: active ? 'var(--helen-black)' : 'transparent',
                      color: active ? '#FFFFFF' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {tab.label}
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

              <div style={{ position: 'relative', flex: isMobile ? '1 1 180px' : '0 0 240px' }}>
                <input
                  type="text"
                  placeholder="Buscar produto ou operador..."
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

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setFlowFilter('ALL');
                    setPeriodFilter('ALL');
                    setSearchQuery('');
                  }}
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

          {/* Crisp Executive Table Card (Desktop) / Stacked Clean Rows (Mobile) */}
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-light)',
              borderRadius: '14px',
              overflow: 'hidden',
            }}
          >
            {filteredMovements.length === 0 ? (
              <div style={{ padding: '44px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                Nenhuma movimentação encontrada para os filtros selecionados.
              </div>
            ) : isMobile ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {paginatedMovements.map((mov) => {
                  const isOut = mov.movement_type === 'OUT_ORDER';
                  const isIn = mov.movement_type === 'IN_INVOICE';
                  const isTransfer = mov.movement_type === 'TRANSFER';
                  const qtySign = isOut ? '-' : isIn ? '+' : '';
                  const docText = isOut
                    ? `Saída${mov.order_number ? ` · ${mov.order_number}` : ''}`
                    : isIn
                    ? `Entrada${mov.order_number ? ` · ${mov.order_number}` : ''}`
                    : 'Realocação';

                  const addressText = isTransfer
                    ? `${cleanLocationLabel(mov.from_location_code)} → ${cleanLocationLabel(mov.to_location_code)}`
                    : isOut
                    ? cleanLocationLabel(mov.from_location_code)
                    : cleanLocationLabel(mov.to_location_code);

                  return (
                    <div
                      key={mov.id}
                      style={{
                        padding: '13px 14px',
                        borderBottom: '1px solid var(--border-light)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                      }}
                    >
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '9999px',
                          background: 'var(--bg-surface-hover)',
                          border: '1px solid var(--border-light)',
                          color: 'var(--text-primary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: '2px',
                        }}
                      >
                        {isOut ? <ArrowUpRight size={14} /> : isIn ? <ArrowDownLeft size={14} /> : <ArrowLeftRight size={14} />}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                          <span
                            style={{
                              fontSize: '13.5px',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {mov.product_name}
                          </span>
                          <span
                            style={{
                              fontSize: '13.5px',
                              fontWeight: 700,
                              color: 'var(--text-primary)',
                              fontVariantNumeric: 'tabular-nums',
                              flexShrink: 0,
                            }}
                          >
                            {qtySign}
                            {mov.quantity_units.toLocaleString('pt-BR')} un
                          </span>
                        </div>

                        <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {docText} · {addressText}
                        </div>

                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                          {shortOperatorName(mov.user_name)} · {mov.created_at}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(220px, 2fr) minmax(150px, 1.15fr) minmax(150px, 1.15fr) 100px minmax(150px, 1fr)',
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
                  <span>Produto</span>
                  <span>Tipo / Doc</span>
                  <span>Endereço</span>
                  <span style={{ textAlign: 'right' }}>Quantidade</span>
                  <span style={{ textAlign: 'right' }}>Operador · Data</span>
                </div>

                {paginatedMovements.map((mov) => {
                  const isOut = mov.movement_type === 'OUT_ORDER';
                  const isIn = mov.movement_type === 'IN_INVOICE';
                  const isTransfer = mov.movement_type === 'TRANSFER';
                  const qtySign = isOut ? '-' : isIn ? '+' : '';
                  const docText = isOut
                    ? `Saída${mov.order_number ? ` · ${mov.order_number}` : ''}`
                    : isIn
                    ? `Entrada${mov.order_number ? ` · ${mov.order_number}` : ''}`
                    : 'Realocação';

                  const addressText = isTransfer
                    ? `${cleanLocationLabel(mov.from_location_code)} → ${cleanLocationLabel(mov.to_location_code)}`
                    : isOut
                    ? cleanLocationLabel(mov.from_location_code)
                    : cleanLocationLabel(mov.to_location_code);

                  return (
                    <div
                      key={mov.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(220px, 2fr) minmax(150px, 1.15fr) minmax(150px, 1.15fr) 100px minmax(150px, 1fr)',
                        alignItems: 'center',
                        gap: '14px',
                        padding: '13px 20px',
                        borderBottom: '1px solid var(--border-light)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '11px', minWidth: 0 }}>
                        <div
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '9999px',
                            background: 'var(--bg-surface-hover)',
                            border: '1px solid var(--border-light)',
                            color: 'var(--text-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {isOut ? <ArrowUpRight size={14} /> : isIn ? <ArrowDownLeft size={14} /> : <ArrowLeftRight size={14} />}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: '13.5px',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {mov.product_name}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                            {mov.variant_sku || '—'}
                            {mov.color_code ? ` · ${mov.color_code}` : ''}
                          </div>
                        </div>
                      </div>

                      <span
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {docText}
                      </span>

                      <span
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {addressText}
                      </span>

                      <span
                        style={{
                          textAlign: 'right',
                          fontSize: '13.5px',
                          fontWeight: 700,
                          color: 'var(--text-primary)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {qtySign}
                        {mov.quantity_units.toLocaleString('pt-BR')} un
                      </span>

                      <div style={{ textAlign: 'right', minWidth: 0 }}>
                        <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {shortOperatorName(mov.user_name)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                          {mov.created_at}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            <PaginationBar
              currentPage={safePage}
              totalItems={filteredMovements.length}
              itemsPerPage={PAGE_SIZE}
              itemLabel="registros"
              onPageChange={(p) => {
                setCurrentPage(p);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        </>
      ) : (
        /* Clean Monochrome Sales Velocity (Giro) Table */
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
            borderRadius: '14px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '14px 20px',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <h2 style={{ fontSize: '14.5px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              Giro de Produtos (30 dias)
            </h2>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {salesVelocity.length} itens monitorados
            </span>
          </div>

          {salesVelocity.map((item, idx) => (
            <div
              key={`${item.product_name}-${idx}`}
              style={{
                padding: isMobile ? '12px 14px' : '13px 20px',
                borderBottom: idx === salesVelocity.length - 1 ? 'none' : '1px solid var(--border-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <span
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '6px',
                    background: idx === 0 ? 'var(--helen-black)' : 'var(--bg-surface-hover)',
                    color: idx === 0 ? '#FFFFFF' : 'var(--text-secondary)',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.product_name}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                    {[item.collection_code, item.color_code].filter(Boolean).join(' ') || 'Catálogo'} · Saldo{' '}
                    {item.current_stock_units.toLocaleString('pt-BR')} un
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                  {item.units_sold_30d.toLocaleString('pt-BR')} un
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>em 30 dias</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
