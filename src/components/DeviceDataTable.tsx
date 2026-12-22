import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';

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
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm font-medium text-slate-400">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="max-h-[68vh] overflow-auto">
        <table className="w-full min-w-[920px] border-separate border-spacing-0 text-left text-[13px]">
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
                    className={`whitespace-nowrap border-b border-slate-200 bg-slate-50/95 px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 backdrop-blur-sm ${alignCls} ${col.minWidthClass || ''} ${col.sortValue ? 'cursor-pointer select-none hover:text-slate-900' : ''} ${col.stickyDivider ? 'border-r border-slate-200/80' : ''}`}
                  >
                    {col.headerRender ? (
                      col.headerRender()
                    ) : (
                      <span className={`inline-flex items-center gap-1 ${col.align === 'right' ? 'justify-end' : ''}`}>
                        {col.label}
                        {col.sortValue && active && (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#134E35]" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-[#134E35]" />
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
                  className={`group transition-colors ${selected ? 'bg-emerald-50/55 hover:bg-emerald-50/80' : 'bg-white hover:bg-slate-50/90'} ${onRowClick ? 'cursor-pointer' : ''}`}
                >
                  {columns.map((col) => {
                    const isStickyLeft = col.stickyLeftPx !== undefined;
                    const alignCls =
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                    const style: React.CSSProperties = {
                      ...(col.widthPx ? { width: col.widthPx, minWidth: col.widthPx, maxWidth: col.widthPx } : {}),
                      ...(isStickyLeft ? { position: 'sticky', left: col.stickyLeftPx, zIndex: 10 } : {})
                    };
                    return (
                      <td
                        key={col.id}
                        style={style}
                        className={`whitespace-nowrap border-b border-slate-200/70 px-4 py-3.5 text-slate-800 tabular-nums ${alignCls} ${isStickyLeft ? (selected ? 'bg-emerald-50/95 group-hover:bg-emerald-50' : 'bg-white group-hover:bg-slate-50') : ''} ${col.stickyDivider ? 'border-r border-slate-200/70' : ''}`}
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

      {/* Minimal Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 py-2.5 text-xs text-slate-500">
        <span className="tabular-nums">
          {startIdx + 1}–{endIdx} of <span className="font-semibold text-slate-800">{totalCount}</span>
        </span>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            {[15, 30, 50].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setPageSize(sz);
                  setPage(0);
                }}
                className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                  pageSize === sz ? 'bg-[#134E35] text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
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
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-[11px] font-medium tabular-nums text-slate-700">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage + 1 >= totalPages}
              aria-label="Next page"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
