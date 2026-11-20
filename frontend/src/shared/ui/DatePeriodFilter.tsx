import React from 'react';
import { Calendar, ChevronDown, X } from 'lucide-react';

export type PeriodFilterMode =
  | 'ALL'
  | 'TODAY'
  | 'YESTERDAY'
  | 'LAST_7_DAYS'
  | 'THIS_MONTH'
  | 'YEAR_2026'
  | 'YEAR_2025'
  | 'DATE_RANGE';

export const parseHelenDate = (raw?: string): string => {
  if (!raw) return '2026-10-27';
  const str = raw.trim();
  if (str.startsWith('Hoje') || str.startsWith('Agora mesmo')) {
    return '2026-10-27';
  }
  if (str.startsWith('Ontem')) {
    return '2026-10-26';
  }
  // DD/MM/YYYY
  const ddmmyyyy = str.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (ddmmyyyy) {
    return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
  }
  // YYYY-MM-DD
  const yyyymmdd = str.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (yyyymmdd) {
    return `${yyyymmdd[1]}-${yyyymmdd[2]}-${yyyymmdd[3]}`;
  }
  return '2026-10-27';
};

export const filterByPeriod = (
  rawDate: string | undefined,
  period: PeriodFilterMode,
  startDate?: string,
  endDate?: string
): boolean => {
  if (period === 'ALL') return true;
  const d = parseHelenDate(rawDate);
  switch (period) {
    case 'TODAY':
      return d === '2026-10-27';
    case 'YESTERDAY':
      return d === '2026-10-26';
    case 'LAST_7_DAYS':
      return d >= '2026-10-20' && d <= '2026-10-27';
    case 'THIS_MONTH':
      return d.startsWith('2026-10');
    case 'YEAR_2026':
      return d.startsWith('2026');
    case 'YEAR_2025':
      return d.startsWith('2025');
    case 'DATE_RANGE':
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    default:
      return true;
  }
};

interface DatePeriodFilterProps {
  period: PeriodFilterMode;
  onPeriodChange: (mode: PeriodFilterMode) => void;
  startDate?: string;
  onStartDateChange?: (date: string) => void;
  endDate?: string;
  onEndDateChange?: (date: string) => void;
  style?: React.CSSProperties;
}

export const DatePeriodFilter: React.FC<DatePeriodFilterProps> = ({
  period,
  onPeriodChange,
  startDate = '2026-10-01',
  onStartDateChange,
  endDate = '2026-10-27',
  onEndDateChange,
  style,
}) => {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', ...style }}>
      {/* Dropdown Principal de Período */}
      <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
        <Calendar
          size={13}
          color="var(--text-secondary)"
          style={{ position: 'absolute', left: '10px', pointerEvents: 'none' }}
        />
        <select
          value={period}
          onChange={(e) => onPeriodChange(e.target.value as PeriodFilterMode)}
          style={{
            height: '34px',
            padding: '0 28px 0 30px',
            borderRadius: 'var(--radius-pill)',
            border: '1px solid var(--border-light)',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            outline: 'none',
            appearance: 'none',
            WebkitAppearance: 'none',
          }}
          title="Filtrar por data"
        >
          <option value="ALL">🗓 Todos os Períodos</option>
          <option value="TODAY">Hoje (27/10/2026)</option>
          <option value="YESTERDAY">Ontem (26/10/2026)</option>
          <option value="LAST_7_DAYS">Últimos 7 dias</option>
          <option value="THIS_MONTH">Este Mês (Out/26)</option>
          <option value="YEAR_2026">Ano 2026</option>
          <option value="YEAR_2025">Ano 2025</option>
          <option value="DATE_RANGE">Personalizado...</option>
        </select>
        <ChevronDown
          size={12}
          color="var(--text-muted)"
          style={{ position: 'absolute', right: '10px', pointerEvents: 'none' }}
        />
      </div>

      {/* Inputs Inline quando Personalizado for Selecionado */}
      {period === 'DATE_RANGE' && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: 'var(--bg-surface-hover)',
            padding: '2px 8px',
            borderRadius: 'var(--radius-pill)',
            border: '1px solid var(--border-light)',
          }}
        >
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>De</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => onStartDateChange && onStartDateChange(e.target.value)}
            style={{
              height: '28px',
              padding: '0 6px',
              borderRadius: '6px',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              fontSize: '11.5px',
              outline: 'none',
              fontFamily: 'var(--font-mono)',
            }}
          />
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>até</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => onEndDateChange && onEndDateChange(e.target.value)}
            style={{
              height: '28px',
              padding: '0 6px',
              borderRadius: '6px',
              border: '1px solid var(--border-light)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              fontSize: '11.5px',
              outline: 'none',
              fontFamily: 'var(--font-mono)',
            }}
          />
          <button
            type="button"
            onClick={() => onPeriodChange('ALL')}
            title="Limpar período"
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '50%',
              border: 'none',
              background: 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              padding: 0,
            }}
          >
            <X size={12} />
          </button>
        </div>
      )}
    </div>
  );
};

