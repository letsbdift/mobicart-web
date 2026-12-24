import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Smartphone } from 'lucide-react';

export const DeviceThumb: React.FC<{ photoUrl?: string; alt?: string }> = ({ photoUrl, alt = 'Device' }) => {
  const [failed, setFailed] = useState(false);
  const cleanUrl = (photoUrl || '').trim();
  const valid = Boolean(cleanUrl && !cleanUrl.startsWith('file://') && !failed);
  return (
    <span className="mc-device-thumb" aria-hidden="true">
      {valid ? (
        <img
          src={cleanUrl}
          alt={alt}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Smartphone className="h-4 w-4 text-[#646464]" />
      )}
    </span>
  );
};

export interface TableColumn<T> {
  id: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  minWidthClass?: string;
  widthPx?: number;
  stickyLeftPx?: number;
  stickyDivider?: boolean;
  headerRender?: () => React.ReactNode;
}

interface DeviceDataTableProps<T> {
  items: T[];
  columns: TableColumn<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  defaultSortId?: string;
  defaultSortDir?: 'asc' | 'desc';
  emptyMessage?: string;
  defaultPageSize?: number;
  compact?: boolean;
  isRowSelected?: (row: T) => boolean;
}

export function DeviceDataTable<T>({
  items,
  columns,
  rowKey,
  onRowClick,
  defaultSortId,
  defaultSortDir = 'desc',
  emptyMessage = 'No devices found.',
  defaultPageSize = 15,
  compact = false,
  isRowSelected
}: DeviceDataTableProps<T>) {
  const [sortId, setSortId] = useState<string | undefined>(defaultSortId);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  const [page, setPage] = useState<number>(0);

  const sorted = useMemo(() => {
    if (!sortId) return items;
    const col = columns.find((c) => c.id === sortId);
    if (!col?.sortValue) return items;
    const getter = col.sortValue;
    return [...items].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [items, columns, sortId, sortDir]);

  const totalCount = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const startIdx = safePage * pageSize;
  const endIdx = Math.min(totalCount, startIdx + pageSize);
  const pageItems = sorted.slice(startIdx, endIdx);

  const toggleSort = (col: TableColumn<T>) => {
    if (!col.sortValue) return;
    if (sortId === col.id) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortId(col.id);
      setSortDir('asc');
    }
    setPage(0);
  };

  if (items.length === 0) {
    return (
      <div className="mc-table-shell px-6 py-14 text-center text-sm font-medium text-[#646464]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="mc-table-shell">
      <div className="mc-table-scroll">
        <table className={`mc-table min-w-[920px] ${compact ? 'mc-table--compact' : ''}`}>
          <thead>
            <tr>
              {columns.map((col) => {
                const active = sortId === col.id;
                const isStickyLeft = col.stickyLeftPx !== undefined;
                const alignCls =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                const style: React.CSSProperties = {
                  position: 'sticky',
                  top: 0,
                  zIndex: isStickyLeft ? 30 : 20,
                  ...(isStickyLeft ? { left: col.stickyLeftPx } : {}),
                  ...(col.widthPx ? { width: col.widthPx, minWidth: col.widthPx, maxWidth: col.widthPx } : {})
                };
                return (
                  <th
                    key={col.id}
                    style={style}
                    onClick={() => toggleSort(col)}
                    className={`${alignCls} ${col.minWidthClass || ''} ${col.sortValue ? 'cursor-pointer select-none hover:text-[#171717]' : ''} ${col.stickyDivider ? 'border-r border-[#D8D8D8]' : ''}`}
                  >
                    {col.headerRender ? (
                      col.headerRender()
                    ) : (
                      <span className={`inline-flex items-center gap-1.5 ${col.align === 'right' ? 'justify-end' : ''}`}>
                        {col.label}
                        {col.sortValue && (
                          active ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-[#171717]" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-[#171717]" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-[#8E8E8E]" />
                          )
                        )}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageItems.map((row) => {
              const selected = isRowSelected ? isRowSelected(row) : false;
              return (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`group ${selected ? 'mc-row-selected' : ''} ${onRowClick ? 'cursor-pointer' : ''}`}
                >
                  {columns.map((col) => {
                    const isStickyLeft = col.stickyLeftPx !== undefined;
                    const alignCls =
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                    const stickyBg = isStickyLeft
                      ? selected
                        ? 'bg-[#DEDEDE] group-hover:bg-[#D8D8D8]'
                        : 'bg-[#EBEBEB] group-hover:bg-[#E2E2E2]'
                      : '';
                    const style: React.CSSProperties = {
                      ...(col.widthPx ? { width: col.widthPx, minWidth: col.widthPx, maxWidth: col.widthPx } : {}),
                      ...(isStickyLeft ? { position: 'sticky', left: col.stickyLeftPx, zIndex: 10 } : {})
                    };
                    return (
                      <td
                        key={col.id}
                        style={style}
                        className={`whitespace-nowrap mc-num ${alignCls} ${stickyBg} ${col.stickyDivider ? 'border-r border-[#D8D8D8]' : ''}`}
                      >
                        {col.render(row)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Compact Monochrome Pagination Footer */}
      <div className="mc-table-footer flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-[#646464]">
        <span className="mc-num">
          Showing <span className="font-semibold text-[#171717]">{startIdx + 1}–{endIdx}</span> of{' '}
          <span className="font-semibold text-[#171717]">{totalCount}</span>
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-full bg-[#DFDFDF] p-0.5">
            {[15, 30, 50].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setPageSize(sz);
                  setPage(0);
                }}
                className={`min-h-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  pageSize === sz ? 'bg-[#171717] text-white' : 'text-[#525252] hover:text-[#171717]'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage === 0}
              aria-label="Previous page"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="flex h-8 w-8 min-h-0 items-center justify-center rounded-full border border-[#CFCFCF] bg-[#EBEBEB] text-[#171717] transition hover:bg-[#DEDEDE] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="rounded-full bg-[#DCDCDC] px-3 py-1 text-[11px] font-semibold text-[#171717] mc-num">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage + 1 >= totalPages}
              aria-label="Next page"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="flex h-8 w-8 min-h-0 items-center justify-center rounded-full border border-[#CFCFCF] bg-[#EBEBEB] text-[#171717] transition hover:bg-[#DEDEDE] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
