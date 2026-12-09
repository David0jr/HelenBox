import React, { useState, useMemo } from 'react';
import {
  History,
  Shield,
  Search,
  Filter,
  Barcode,
  ArrowRightLeft,
  FileSpreadsheet,
  UserCheck,
  AlertTriangle,
  Calendar,
  Receipt,
} from 'lucide-react';
import type { ActionAuditLog } from '../shared/types';
import { BackButton } from '../shared/ui/BackButton';
import { useApp } from '../app/context/AppContext';
import { DatePeriodFilter, filterByPeriod, PeriodFilterMode } from '../shared/ui/DatePeriodFilter';
import { useViewport } from '../shared/hooks/useViewport';

interface SecurityLogsPageProps {
  logs?: ActionAuditLog[];
  onGoBack?: () => void;
}

export const SecurityLogsPage: React.FC<SecurityLogsPageProps> = ({ logs: propLogs, onGoBack }) => {
  const appContext = useApp();
  const { isMobile } = useViewport();
  const logs = propLogs || appContext.logs;

  const [filterAction, setFilterAction] = useState('ALL');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterMode>('ALL');
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-10-27');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      // 1. Text Search
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        l.user_name.toLowerCase().includes(q) ||
        (l.details && l.details.toLowerCase().includes(q)) ||
        (l.query_term && l.query_term.toLowerCase().includes(q)) ||
        (l.location && l.location.toLowerCase().includes(q)) ||
        (l.target_id && l.target_id.toLowerCase().includes(q));

      // 2. Action Type
      const matchesAction = filterAction === 'ALL' || l.action_type === filterAction;

      // 3. Date / Period Filter
      const matchesPeriod = filterByPeriod(l.created_at, periodFilter, startDate, endDate);

      return matchesSearch && matchesAction && matchesPeriod;
    });
  }, [logs, searchQuery, filterAction, periodFilter, startDate, endDate]);

  const getActionBadge = (action: string) => {
    const isDivergence = action === 'SCAN_DIVERGENCE';

    const getIconAndLabel = () => {
      switch (action) {
        case 'SCAN_DIVERGENCE':
          return { icon: <AlertTriangle size={12} color="#DC2626" />, label: 'Divergência Bipagem' };
        case 'SCAN_OUT':
          return { icon: <Barcode size={12} color="var(--text-secondary)" />, label: 'Bipagem Saída' };
        case 'RELOCATE':
          return { icon: <ArrowRightLeft size={12} color="var(--text-secondary)" />, label: 'Realocação' };
        case 'SEARCH':
          return { icon: <Search size={12} color="var(--text-secondary)" />, label: 'Consulta Saldo' };
        case 'INVOICE_IMPORT':
          return { icon: <FileSpreadsheet size={12} color="var(--text-secondary)" />, label: 'Importação CN' };
        case 'KYTE_IMPORT':
          return { icon: <Receipt size={12} color="var(--text-secondary)" />, label: 'Pedido Kyte' };
        case 'CREATE_PRODUCT':
          return { icon: <Shield size={12} color="var(--text-secondary)" />, label: 'Cadastro SKU' };
        case 'LOGIN':
        default:
          return { icon: <UserCheck size={12} color="var(--text-secondary)" />, label: 'Sessão & Acesso' };
      }
    };

    const { icon, label } = getIconAndLabel();

    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '11.5px',
          fontWeight: 500,
          padding: '3px 8px',
          borderRadius: '6px',
          background: isDivergence ? 'rgba(239, 68, 68, 0.07)' : 'var(--bg-surface-hover)',
          color: isDivergence ? '#B91C1C' : 'var(--text-primary)',
          border: isDivergence ? '1px solid rgba(239, 68, 68, 0.2)' : '1px solid var(--border-light)',
          whiteSpace: 'nowrap',
        }}
      >
        {icon}
        <span>{label}</span>
      </span>
    );
  };

  const hasActiveFilters = filterAction !== 'ALL' || periodFilter !== 'ALL' || searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setFilterAction('ALL');
    setPeriodFilter('ALL');
    setSearchQuery('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header (desktop/tablet only; mobile uses App Bar) */}
      {!isMobile && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {onGoBack && <BackButton onClick={onGoBack} />}
          <h1 style={{ fontSize: '20px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '-0.025em', margin: 0 }}>
            Auditoria
          </h1>
        </div>
      )}

      {/* Filters Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          background: 'var(--bg-card)',
          padding: '12px 16px',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border-light)',
        }}
      >
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Action Type Filter */}
          <select
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            style={{
              height: '34px',
              padding: '0 12px',
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            <option value="ALL">Todas as Ações</option>
            <option value="SCAN_DIVERGENCE">Divergências de Bipagem</option>
            <option value="SCAN_OUT">Bipagem de Saída</option>
            <option value="RELOCATE">Realocação de Carga</option>
            <option value="SEARCH">Consultas de Estoque</option>
            <option value="INVOICE_IMPORT">Importação de Invoice</option>
            <option value="KYTE_IMPORT">Importação Kyte</option>
            <option value="CREATE_PRODUCT">Cadastro de Produtos</option>
            <option value="LOGIN">Sessão & Acesso</option>
          </select>

          {/* Date / Period Filter */}
          <DatePeriodFilter
            period={periodFilter}
            onPeriodChange={setPeriodFilter}
            startDate={startDate}
            onStartDateChange={setStartDate}
            endDate={endDate}
            onEndDateChange={setEndDate}
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '11.5px',
                cursor: 'pointer',
                textDecoration: 'underline',
                padding: '0 4px',
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>

        {/* Count & Search Box */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500 }}>
            {filteredLogs.length} {filteredLogs.length === 1 ? 'registro' : 'registros'}
          </span>
          <div style={{ position: 'relative', width: isMobile ? '100%' : '280px' }}>
            <input
              type="text"
              placeholder="Filtrar por operador, termo ou detalhe..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                height: '34px',
                padding: '0 12px 0 34px',
                borderRadius: 'var(--radius-pill)',
                border: '1px solid var(--border-light)',
                background: 'var(--bg-input)',
                color: 'var(--text-primary)',
                fontSize: '12px',
                outline: 'none',
              }}
            />
            <Search
              size={14}
              color="var(--text-muted)"
              style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
          </div>
        </div>
      </div>

      {/* Audit Log Mobile Cards vs Desktop/Tablet Table */}
      {isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredLogs.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}>
              <History size={28} style={{ margin: '0 auto 8px', opacity: 0.4, display: 'block' }} />
              <p style={{ margin: 0, fontSize: '13px', fontWeight: 500 }}>
                Nenhum log de auditoria encontrado para os filtros selecionados.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="btn btn-secondary"
                  style={{ marginTop: '12px', fontSize: '12px', padding: '6px 14px' }}
                >
                  Limpar Filtros
                </button>
              )}
            </div>
          ) : (
            filteredLogs.map((log) => (
              <div
                key={log.id}
                className="card"
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  {getActionBadge(log.action_type)}
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{log.created_at}</span>
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-primary)', lineHeight: 1.4 }}>
                  {log.details || (log.query_term ? `Termo pesquisado: "${log.query_term}"` : '—')}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11.5px', color: 'var(--text-secondary)', paddingTop: '6px', borderTop: '1px dashed var(--border-light)' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{log.user_name}</span>
                  <span>{log.location || log.target_id || '—'}</span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
      <div className="table-container">
        <table className="hb-table">
          <thead>
            <tr>
              <th style={{ width: '16%' }}>Data & Hora</th>
              <th style={{ width: '18%' }}>Operador / Usuário</th>
              <th style={{ width: '16%' }}>Tipo de Ação</th>
              <th style={{ width: '16%' }}>Localização / Ref</th>
              <th>Detalhes da Operação</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                  <History size={32} style={{ margin: '0 auto 8px', opacity: 0.4, display: 'block' }} />
                  <p style={{ margin: 0, fontSize: '13px', fontWeight: 500 }}>
                    Nenhum log de auditoria encontrado para os filtros selecionados.
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="btn btn-secondary"
                      style={{ marginTop: '12px', fontSize: '12px', padding: '6px 14px' }}
                    >
                      Limpar Filtros
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                      {log.created_at}
                    </span>
                  </td>

                  <td>
                    <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-primary)' }}>
                      {log.user_name}
                    </span>
                  </td>

                  <td>{getActionBadge(log.action_type)}</td>

                  <td>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                      {log.location || log.target_id || '—'}
                    </span>
                  </td>

                  <td>
                    <span style={{ fontSize: '12.5px', color: 'var(--text-primary)' }}>
                      {log.details || (log.query_term ? `Termo pesquisado: "${log.query_term}"` : '—')}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
};
