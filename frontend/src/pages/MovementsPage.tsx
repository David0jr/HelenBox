import React, { useState, useMemo } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownLeft,
  Search,
  TrendingUp,
  Download,
  Flame,
  Clock,
  Truck,
  Receipt,
  AlertTriangle,
  Calendar,
  ChevronDown,
  X,
} from 'lucide-react';
import type { StockMovement } from '../shared/types';
import type { ProductSalesVelocity } from '../shared/mockData';
import { INITIAL_MOVEMENTS, INITIAL_SALES_VELOCITY } from '../shared/mockData';
import { HashtagSwatch } from '../shared/ui/HashtagSwatch';
import { UomBadge } from '../shared/ui/Badge';
import { BackButton } from '../shared/ui/BackButton';
import { DatePeriodFilter, filterByPeriod, PeriodFilterMode } from '../shared/ui/DatePeriodFilter';
import { useViewport } from '../shared/hooks/useViewport';

interface MovementsPageProps {
  onGoBack?: () => void;
}

export const MovementsPage: React.FC<MovementsPageProps> = ({ onGoBack }) => {
  const { isMobile, isCompact } = useViewport();
  const [activeView, setActiveView] = useState<'TABLE' | 'ANALYTICS'>('TABLE');
  const [flowFilter, setFlowFilter] = useState<'ALL' | 'OUT' | 'IN' | 'TRANSFER'>('ALL');
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'SHOPEE' | 'KYTE' | 'CHINA_INVOICE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Date Filtering states
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterMode>('ALL');
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-10-27');

  const [movements] = useState<StockMovement[]>(INITIAL_MOVEMENTS);
  const [salesVelocity] = useState<ProductSalesVelocity[]>(INITIAL_SALES_VELOCITY);

  // Filter movements
  const filteredMovements = useMemo(() => {
    return movements.filter((mov) => {
      // 1. Flow filter
      if (flowFilter === 'OUT' && mov.movement_type !== 'OUT_ORDER') return false;
      if (flowFilter === 'IN' && mov.movement_type !== 'IN_INVOICE') return false;
      if (flowFilter === 'TRANSFER' && mov.movement_type !== 'TRANSFER') return false;

      // 2. Channel filter
      if (channelFilter !== 'ALL' && mov.channel !== channelFilter) return false;

      // 3. Date / Period filter
      const matchesPeriod = filterByPeriod(mov.exact_time || mov.created_at, periodFilter, startDate, endDate);
      if (!matchesPeriod) return false;

      // 4. Search query
      const q = searchQuery.toLowerCase().trim();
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
  }, [movements, flowFilter, channelFilter, periodFilter, startDate, endDate, searchQuery]);

  // Calculate totals based on filtered results
  const totalOutUnits = filteredMovements
    .filter((m) => m.movement_type === 'OUT_ORDER')
    .reduce((acc, m) => acc + m.quantity_units, 0);

  const totalInUnits = filteredMovements
    .filter((m) => m.movement_type === 'IN_INVOICE')
    .reduce((acc, m) => acc + m.quantity_units, 0);

  const topProduct = salesVelocity[0];
  const lowestProduct = salesVelocity[salesVelocity.length - 1];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', textAlign: 'left', width: '100%' }}>
      {/* 1. Cabeçalho Sofisticado (+money style) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        {!isMobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {onGoBack && <BackButton onClick={onGoBack} />}
            <h1 style={{ fontSize: '20px', fontWeight: 600, margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.025em' }}>
              Movimentações
            </h1>
          </div>
        )}

        {/* View Mode Toggle, Filtro de Período & Export */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Toggle: Tabela Operacional vs Giro de Vendas */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: 'var(--bg-surface-hover)',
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
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 12px',
                fontSize: '12px',
                fontWeight: activeView === 'TABLE' ? 600 : 500,
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: activeView === 'TABLE' ? 'var(--helen-black)' : 'transparent',
                color: activeView === 'TABLE' ? '#FFFFFF' : 'var(--text-secondary)',
                cursor: 'pointer',
                transition: 'all var(--transition-fast)',
              }}
            >
              <ArrowLeftRight size={13} />
              <span>Tabela Operacional</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('ANALYTICS')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 12px',
                fontSize: '12px',
                fontWeight: activeView === 'ANALYTICS' ? 600 : 500,
                borderRadius: 'var(--radius-pill)',
                border: 'none',
                background: activeView === 'ANALYTICS' ? 'var(--helen-black)' : 'transparent',
                color: activeView === 'ANALYTICS' ? '#FFFFFF' : 'var(--text-secondary)',
                cursor: 'pointer',
                transition: 'all var(--transition-fast)',
              }}
            >
              <TrendingUp size={13} />
              <span>Giro de Vendas</span>
            </button>
          </div>

          {/* Seletor de Período quando em modo Analytics */}
          {activeView === 'ANALYTICS' && (
            <DatePeriodFilter
              period={periodFilter}
              onPeriodChange={setPeriodFilter}
              startDate={startDate}
              onStartDateChange={setStartDate}
              endDate={endDate}
              onEndDateChange={setEndDate}
            />
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => alert('Exportando relatório completo de entradas e saídas (CSV/Excel)...')}
            style={{ height: '32px', padding: '0 12px', fontSize: '12px', borderRadius: 'var(--radius-pill)', fontWeight: 500 }}
          >
            <Download size={12} />
            <span>Exportar</span>
          </button>
        </div>
      </div>

      {/* 2. Top Metric Cards (Design Limpo e Sofisticado) */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(210px, 1fr))', gap: isMobile ? '10px' : '12px' }}>
        {/* Card 1: Total Saídas */}
        <div className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Saídas
            </span>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-surface-hover)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
              }}
            >
              <ArrowUpRight size={13} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.02em', display: 'flex', alignItems: 'baseline', gap: '4px' }}>
              {totalOutUnits.toLocaleString('pt-BR')} <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>un</span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Expedição Shopee & Kyte
            </div>
          </div>
        </div>

        {/* Card 2: Total Entradas */}
        <div className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Entradas
            </span>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-surface-hover)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#10B981',
              }}
            >
              <ArrowDownLeft size={13} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 600, color: '#10B981', letterSpacing: '-0.02em', display: 'flex', alignItems: 'baseline', gap: '4px' }}>
              {totalInUnits.toLocaleString('pt-BR')} <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>un</span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Invoices & Containers
            </div>
          </div>
        </div>

        {/* Card 3: Mais Vendido */}
        <div className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Top Giro
            </span>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-surface-hover)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#3B82F6',
              }}
            >
              <Flame size={13} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: '17px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>{topProduct.collection_code} {topProduct.color_code}</span>
              <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>({topProduct.units_sold_30d} un)</span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {topProduct.product_name}
            </div>
          </div>
        </div>

        {/* Card 4: Menor Giro */}
        <div className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Menor Giro
            </span>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-surface-hover)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#F59E0B',
              }}
            >
              <Clock size={13} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
              {lowestProduct.units_sold_30d} <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>un / 30d</span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {lowestProduct.product_name}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Main View: Table OR Sales Analytics */}
      {activeView === 'TABLE' ? (
        <div
          className="table-container"
          style={{
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '16px',
            border: '1px solid var(--border-light)',
            width: '100%',
            overflow: 'hidden',
          }}
        >
          {/* Barra de Filtros Integrada (Sem estourar a tela) */}
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              backgroundColor: 'var(--bg-card)',
            }}
          >
            {/* Left: Abas Segmentadas de Fluxo */}
            <div
              className="hb-hide-scrollbar"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                background: 'var(--bg-surface-hover)',
                padding: '3px',
                borderRadius: 'var(--radius-pill)',
                border: '1px solid var(--border-light)',
                gap: '2px',
                overflowX: 'auto',
                maxWidth: '100%',
              }}
            >
              {[
                { id: 'ALL' as const, label: 'Todas', count: filteredMovements.length },
                { id: 'OUT' as const, label: 'Saídas', count: filteredMovements.filter((m) => m.movement_type === 'OUT_ORDER').length },
                { id: 'IN' as const, label: 'Entradas', count: filteredMovements.filter((m) => m.movement_type === 'IN_INVOICE').length },
                { id: 'TRANSFER' as const, label: 'Transferências', count: filteredMovements.filter((m) => m.movement_type === 'TRANSFER').length },
              ].map((tab) => {
                const isActive = flowFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFlowFilter(tab.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '4px 10px',
                      fontSize: '11.5px',
                      fontWeight: isActive ? 600 : 500,
                      borderRadius: 'var(--radius-pill)',
                      border: 'none',
                      background: isActive ? 'var(--helen-black)' : 'transparent',
                      color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      transition: 'all var(--transition-fast)',
                    }}
                  >
                    <span>{tab.label}</span>
                    <span
                      style={{
                        fontSize: '10px',
                        padding: '1px 5px',
                        borderRadius: '9999px',
                        background: isActive ? 'rgba(255, 255, 255, 0.2)' : 'var(--bg-surface)',
                        color: isActive ? '#FFFFFF' : 'var(--text-muted)',
                        fontWeight: 600,
                      }}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right: Filtros de Período e Busca */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <DatePeriodFilter
                period={periodFilter}
                onPeriodChange={setPeriodFilter}
                startDate={startDate}
                onStartDateChange={setStartDate}
                endDate={endDate}
                onEndDateChange={setEndDate}
              />

              {(flowFilter !== 'ALL' || channelFilter !== 'ALL' || periodFilter !== 'ALL' || searchQuery.trim().length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setFlowFilter('ALL');
                    setChannelFilter('ALL');
                    setPeriodFilter('ALL');
                    setSearchQuery('');
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: '11px',
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    padding: '0 4px',
                  }}
                >
                  Limpar
                </button>
              )}

              {/* Campo de Busca Compacto */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-light)',
                  borderRadius: 'var(--radius-pill)',
                  padding: '0 10px',
                  height: '32px',
                  width: isMobile ? '100%' : '180px',
                }}
              >
                <Search size={12} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                <input
                  type="text"
                  placeholder="Buscar produto, SKU..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    flex: 1,
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    padding: '0 6px',
                    fontSize: '11.5px',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-sans)',
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)', padding: 0 }}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              {/* Seletor de Canal */}
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as any)}
                style={{
                  height: '32px',
                  padding: '0 12px',
                  borderRadius: 'var(--radius-pill)',
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  fontSize: '11.5px',
                  fontFamily: 'var(--font-sans)',
                  fontWeight: 500,
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">Todos os Canais</option>
                <option value="SHOPEE">Shopee</option>
                <option value="KYTE">Kyte</option>
                <option value="CHINA_INVOICE">Invoices China</option>
              </select>
            </div>
          </div>

          {/* Mobile Stacked Cards vs Tablet/Desktop Table */}
          {isMobile ? (
            <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', background: 'var(--bg-surface)' }}>
              {filteredMovements.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 12px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
                  Nenhuma movimentação encontrada para o período selecionado.
                </div>
              ) : (
                filteredMovements.map((mov) => {
                  const isOut = mov.movement_type === 'OUT_ORDER';
                  const isIn = mov.movement_type === 'IN_INVOICE';
                  const isTransfer = mov.movement_type === 'TRANSFER';
                  return (
                    <div
                      key={mov.id}
                      style={{
                        padding: '12px',
                        borderRadius: '10px',
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-light)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            backgroundColor: 'var(--bg-surface-hover)',
                            color: 'var(--text-primary)',
                            border: '1px solid var(--border-light)',
                          }}
                        >
                          {isOut && <ArrowUpRight size={11} />}
                          {isIn && <ArrowDownLeft size={11} />}
                          {isTransfer && <ArrowLeftRight size={11} />}
                          <span>{isOut ? 'Saída' : isIn ? 'Entrada' : 'Transferência'}</span>
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {mov.created_at} • {mov.exact_time.includes('às') ? mov.exact_time.split('às')[1].trim().slice(0, 5) : mov.exact_time.slice(0, 5)}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                            {mov.product_name}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            SKU: {mov.variant_sku || 'N/A'} {mov.order_number ? `• ${mov.order_number}` : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                          <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                            {mov.quantity_units.toLocaleString('pt-BR')}
                          </span>
                          <UomBadge uom={mov.uom_detected} />
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px', color: 'var(--text-secondary)', paddingTop: '6px', borderTop: '1px dashed var(--border-light)' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {isTransfer
                            ? `${mov.from_location_code?.replace(/Galpão \d+ • /g, '')} → ${mov.to_location_code?.replace(/Galpão \d+ • /g, '')}`
                            : isOut
                            ? `De: ${mov.from_location_code?.replace(/Galpão \d+ • /g, '')}`
                            : `Para: ${mov.to_location_code?.replace(/Galpão \d+ • /g, '')}`}
                        </span>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)', flexShrink: 0 }}>
                          {mov.user_name.replace(/ \(Admin\)|\(Operador\)/g, '')}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
          <div style={{ width: '100%', overflowX: 'auto' }}>
          <table
            className="hb-table"
            style={{
              width: '100%',
              tableLayout: 'auto',
              borderCollapse: 'collapse',
            }}
          >
            <thead>
              <tr style={{ background: 'var(--bg-surface-hover)', borderBottom: '1px solid var(--border-light)' }}>
                <th style={{ width: '95px', padding: '10px 14px', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Data
                </th>
                <th style={{ width: '90px', padding: '10px 10px', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Fluxo
                </th>
                <th style={{ padding: '10px 14px', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Produto & Variação
                </th>
                <th style={{ width: '85px', padding: '10px 10px', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Qtd
                </th>
                <th style={{ width: '220px', padding: '10px 14px', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Destino & Documento
                </th>
                <th style={{ width: '130px', padding: '10px 14px', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Operador
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
                    Nenhuma movimentação encontrada para o período selecionado.
                  </td>
                </tr>
              ) : (
                filteredMovements.map((mov) => {
                  const isOut = mov.movement_type === 'OUT_ORDER';
                  const isIn = mov.movement_type === 'IN_INVOICE';
                  const isTransfer = mov.movement_type === 'TRANSFER';

                  return (
                    <tr key={mov.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      {/* 1. Data e Hora compacta */}
                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {mov.created_at}
                        </div>
                        <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          {mov.exact_time.includes('às') ? mov.exact_time.split('às')[1].trim().slice(0, 5) : mov.exact_time.slice(0, 5)}
                        </div>
                      </td>

                      {/* 2. Fluxo */}
                      <td style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '11px',
                            fontWeight: 500,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            backgroundColor: 'var(--bg-surface-hover)',
                            color: 'var(--text-primary)',
                            border: '1px solid var(--border-light)',
                          }}
                        >
                          {isOut && <ArrowUpRight size={11} color="var(--text-secondary)" />}
                          {isIn && <ArrowDownLeft size={11} color="var(--text-secondary)" />}
                          {isTransfer && <ArrowLeftRight size={11} color="var(--text-secondary)" />}
                          <span>{isOut ? 'Saída' : isIn ? 'Entrada' : 'Transferência'}</span>
                        </span>
                      </td>

                      {/* 3. Produto & Variação */}
                      <td style={{ padding: '12px 14px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                              {mov.product_name}
                            </span>
                            {mov.collection_code && (
                              <HashtagSwatch
                                collectionCode={mov.collection_code}
                                colorCode={mov.color_code}
                                hexColor={mov.hex_color}
                                size="sm"
                              />
                            )}
                          </div>
                          <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                            SKU: <strong style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{mov.variant_sku || 'N/A'}</strong>
                          </div>
                        </div>
                      </td>

                      {/* 4. Quantidade */}
                      <td style={{ padding: '12px 10px', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                            {mov.quantity_units.toLocaleString('pt-BR')}
                          </span>
                          <UomBadge uom={mov.uom_detected} />
                        </div>
                      </td>

                      {/* 5. Destino & Documento / Origem (Coluna Unificada e Limpa) */}
                      <td style={{ padding: '12px 14px' }}>
                        {isOut && (
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 500,
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  backgroundColor: 'var(--bg-surface-hover)',
                                  color: 'var(--text-secondary)',
                                  border: '1px solid var(--border-light)',
                                }}
                              >
                                {mov.channel === 'SHOPEE' ? 'Shopee' : 'Kyte'}
                              </span>
                              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                                {mov.order_number}
                              </span>
                            </div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              De: {mov.from_location_code?.replace(/Galpão \d+ • /g, '')}
                            </div>
                          </div>
                        )}

                        {isTransfer && (
                          <div>
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                background: 'var(--bg-surface-hover)',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                border: '1px solid var(--border-light)',
                              }}
                            >
                              <span style={{ color: 'var(--text-secondary)' }}>
                                {mov.from_location_code?.replace(/Galpão \d+ • /g, '')}
                              </span>
                              <span style={{ color: 'var(--text-muted)', fontSize: '10px' }}>➔</span>
                              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                {mov.to_location_code?.replace(/Galpão \d+ • /g, '')}
                              </span>
                            </div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Realocação física
                            </div>
                          </div>
                        )}

                        {isIn && (
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <span
                                style={{
                                  fontSize: '9.5px',
                                  fontWeight: 600,
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: '#F8FAFC',
                                  color: '#475569',
                                  border: '1px solid #E2E8F0',
                                }}
                              >
                                China
                              </span>
                              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                                {mov.order_number}
                              </span>
                            </div>
                            <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Entrada em: {mov.to_location_code?.replace(/Galpão \d+ • /g, '')}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* 6. Operador Responsável */}
                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                          <div
                            style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: '50%',
                              backgroundColor: '#111827',
                              color: '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '10.5px',
                              fontWeight: 600,
                              flexShrink: 0,
                            }}
                          >
                            {mov.user_name.charAt(0)}
                          </div>
                          <div style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {mov.user_name.replace(/ \(Admin\)|\(Operador\)/g, '')}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
          )}
        </div>
      ) : (
        /* 4. Sales Velocity & ABC Analysis View (Mais Vendidos vs Menos Vendidos) */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: isCompact ? '1fr' : 'minmax(0, 1.2fr) minmax(320px, 1fr)', gap: '16px' }}>
            {/* Left Card: Ranking dos Mais Vendidos */}
            <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Flame size={14} color="#3B82F6" />
                  <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                    Produtos Mais Vendidos (Alta Rotatividade)
                  </h3>
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', margin: 0 }}>
                  Velocidade diária de saída em pedidos multicanal (Shopee & Kyte)
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {salesVelocity
                  .filter((p) => p.status === 'HIGH_TURNOVER' || p.status === 'MEDIUM_TURNOVER')
                  .map((item, index) => {
                    const percentOfTop = Math.round((item.units_sold_30d / topProduct.units_sold_30d) * 100);

                    return (
                      <div
                        key={item.variant_sku}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: 'var(--bg-surface-hover)',
                          border: '1px solid var(--border-light)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                            <span
                              style={{
                                width: '20px',
                                height: '20px',
                                borderRadius: '50%',
                                backgroundColor: index === 0 ? 'var(--helen-black)' : 'var(--border-light)',
                                color: index === 0 ? '#FFFFFF' : 'var(--text-secondary)',
                                fontSize: '10.5px',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {index + 1}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                                  {item.product_name}
                                </span>
                                {item.collection_code && (
                                  <HashtagSwatch
                                    collectionCode={item.collection_code}
                                    colorCode={item.color_code}
                                    hexColor={item.hex_color}
                                    size="sm"
                                  />
                                )}
                              </div>
                              <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                                SKU: {item.variant_sku}
                              </span>
                            </div>
                          </div>

                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                              {item.units_sold_30d.toLocaleString('pt-BR')} un
                            </div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                              ~{item.daily_sales_rate} un/dia
                            </div>
                          </div>
                        </div>

                        {/* Progress Bar of Sales */}
                        <div>
                          <div style={{ height: '4px', width: '100%', backgroundColor: 'var(--bg-surface)', borderRadius: '2px', overflow: 'hidden' }}>
                            <div
                              style={{
                                height: '100%',
                                width: `${percentOfTop}%`,
                                backgroundColor: 'var(--helen-black)',
                                borderRadius: '2px',
                                transition: 'width 0.4s ease',
                              }}
                            />
                          </div>
                        </div>

                        {/* AI Suggested Action */}
                        <div style={{ fontSize: '10.5px', fontWeight: 500, color: 'var(--text-secondary)' }}>
                          {item.suggested_action}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Right Card: Alerta de Menor Giro & Estoque Parado */}
            <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={14} color="#F59E0B" />
                  <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                    Menor Giro (Atenção)
                  </h3>
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', margin: 0 }}>
                  Itens com baixa demanda nos últimos 30 dias
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {salesVelocity
                  .filter((p) => p.status === 'LOW_TURNOVER')
                  .map((item) => (
                    <div
                      key={item.variant_sku}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'var(--bg-surface-hover)',
                        border: '1px solid var(--border-light)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '5px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                            {item.product_name}
                          </div>
                          <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                            SKU: {item.variant_sku} • Estoque: {item.current_stock_units} un
                          </span>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                            {item.units_sold_30d} un
                          </span>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            {item.days_of_stock_left} dias de sobra
                          </div>
                        </div>
                      </div>

                      <div style={{ fontSize: '10.5px', fontWeight: 500, color: 'var(--text-secondary)' }}>
                        {item.suggested_action}
                      </div>
                    </div>
                  ))}
              </div>

              {/* Multichannel Distribution Summary */}
              <div
                style={{
                  marginTop: 'auto',
                  padding: '12px',
                  borderRadius: '10px',
                  background: 'var(--bg-surface-hover)',
                  border: '1px solid var(--border-light)',
                }}
              >
                <div style={{ fontSize: '10.5px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Distribuição de Expedição
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px', fontSize: '11.5px' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Truck size={12} color="#EA580C" />
                    <span style={{ color: 'var(--text-secondary)' }}>Shopee Express:</span>
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>68% (1.931 un)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11.5px' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Receipt size={12} color="var(--text-secondary)" />
                    <span style={{ color: 'var(--text-secondary)' }}>Catálogo Kyte:</span>
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>32% (909 un)</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
