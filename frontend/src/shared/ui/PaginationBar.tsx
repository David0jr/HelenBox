import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useViewport } from '../hooks/useViewport';

interface PaginationBarProps {
  totalItems: number;
  itemsPerPage?: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  totalItems,
  itemsPerPage = 10,
  currentPage,
  onPageChange,
  itemLabel = 'itens',
}) => {
  const { isMobile } = useViewport();

  if (totalItems <= itemsPerPage) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * itemsPerPage;
  const endIdx = Math.min(totalItems, startIdx + itemsPerPage);

  const getVisiblePageNumbers = (): (number | 'ellipsis')[] => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis')[] = [1];
    const windowStart = Math.max(2, safePage - 1);
    const windowEnd = Math.min(totalPages - 1, safePage + 1);
    if (windowStart > 2) pages.push('ellipsis');
    for (let p = windowStart; p <= windowEnd; p++) pages.push(p);
    if (windowEnd < totalPages - 1) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  };

  return (
    <div
      style={{
        padding: isMobile ? '12px 14px' : '12px 20px',
        borderTop: '1px solid var(--border-light)',
        background: 'var(--bg-surface)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        flexWrap: 'wrap',
      }}
    >
      <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500 }}>
        {startIdx + 1}–{endIdx} de {totalItems.toLocaleString('pt-BR')} {itemLabel}
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          aria-label="Página anterior"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--border-light)',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
            opacity: safePage <= 1 ? 0.35 : 1,
            padding: 0,
          }}
        >
          <ChevronLeft size={15} />
        </button>

        {isMobile ? (
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              padding: '0 10px',
            }}
          >
            {safePage} / {totalPages}
          </span>
        ) : (
          getVisiblePageNumbers().map((entry, idx) =>
            entry === 'ellipsis' ? (
              <span
                key={`el-${idx}`}
                style={{
                  padding: '0 6px',
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                }}
              >
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                onClick={() => onPageChange(entry)}
                style={{
                  minWidth: '32px',
                  height: '32px',
                  padding: '0 8px',
                  borderRadius: '8px',
                  border:
                    entry === safePage
                      ? '1px solid var(--helen-black)'
                      : '1px solid var(--border-light)',
                  background: entry === safePage ? 'var(--helen-black)' : 'var(--bg-card)',
                  color: entry === safePage ? '#FFFFFF' : 'var(--text-secondary)',
                  fontSize: '12px',
                  fontWeight: entry === safePage ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {entry}
              </button>
            )
          )
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          aria-label="Próxima página"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            border: '1px solid var(--border-light)',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
            opacity: safePage >= totalPages ? 0.35 : 1,
            padding: 0,
          }}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
};
