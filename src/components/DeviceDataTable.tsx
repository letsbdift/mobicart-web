import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';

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
}

export function DeviceDataTable<T>({
  items,
  columns,
  rowKey,
  onRowClick,
  defaultSortId,
  defaultSortDir = 'desc',
  emptyMessage = 'No records matching filters.',
  defaultPageSize = 15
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
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500 shadow-sm">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left text-xs">
          <thead className="bg-slate-900 text-white">
            <tr>
              {columns.map((col) => {
                const active = sortId === col.id;
                const isSticky = col.stickyLeftPx !== undefined;
                const alignCls =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                const stickyStyle: React.CSSProperties = {
                  ...(col.widthPx ? { width: col.widthPx, minWidth: col.widthPx, maxWidth: col.widthPx } : {}),
                  ...(isSticky ? { position: 'sticky', left: col.stickyLeftPx, zIndex: 20 } : {})
                };
                return (
                  <th
                    key={col.id}
                    style={stickyStyle}
                    onClick={() => toggleSort(col)}
                    className={`whitespace-nowrap border-b border-slate-800 bg-slate-900 px-3 py-2.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-100 ${alignCls} ${col.minWidthClass || ''} ${col.sortValue ? 'cursor-pointer select-none hover:bg-slate-800' : ''} ${col.stickyDivider ? 'border-r border-slate-700 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.45)]' : ''}`}
                  >
                    {col.headerRender ? (
                      col.headerRender()
                    ) : (
                      <span className={`inline-flex items-center gap-1 ${col.align === 'right' ? 'justify-end' : ''}`}>
                        {col.label}
                        {col.sortValue && (
                          active ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <ArrowDown className="h-3 w-3 text-emerald-400" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-500" />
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
            {pageItems.map((row, rowIdx) => {
              const isEven = rowIdx % 2 === 1;
              const rowBg = isEven ? 'bg-slate-50' : 'bg-white';
              return (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`group ${rowBg} transition-colors ${onRowClick ? 'cursor-pointer hover:bg-emerald-50/70' : 'hover:bg-slate-100/70'}`}
                >
                  {columns.map((col) => {
                    const isSticky = col.stickyLeftPx !== undefined;
                    const alignCls =
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                    const stickyStyle: React.CSSProperties = {
                      ...(col.widthPx ? { width: col.widthPx, minWidth: col.widthPx, maxWidth: col.widthPx } : {}),
                      ...(isSticky ? { position: 'sticky', left: col.stickyLeftPx, zIndex: 10 } : {})
                    };
                    const stickyBg = isSticky
                      ? `${rowBg} ${onRowClick ? 'group-hover:bg-emerald-50' : 'group-hover:bg-slate-100'}`
                      : '';
                    return (
                      <td
                        key={col.id}
                        style={stickyStyle}
                        className={`whitespace-nowrap border-b border-slate-100 px-3 py-2.5 font-medium text-slate-800 tabular-nums ${alignCls} ${stickyBg} ${col.stickyDivider ? 'border-r border-slate-200 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.14)]' : ''}`}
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

      {/* Compact Pagination Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/90 px-4 py-2 text-xs">
        <span className="font-bold tabular-nums text-slate-700">
          Showing <span className="text-slate-900">{startIdx + 1}–{endIdx}</span> of{' '}
          <span className="text-slate-900">{totalCount}</span>
        </span>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            {[15, 30, 50, 100].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setPageSize(sz);
                  setPage(0);
                }}
                className={`min-h-[28px] rounded-lg border px-2 py-0.5 text-[11px] font-bold transition ${
                  pageSize === sz
                    ? 'border-[#134E35] bg-[#134E35] text-white'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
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
              className="flex min-h-[28px] items-center rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-[11px] font-bold tabular-nums text-slate-800">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage + 1 >= totalPages}
              aria-label="Next page"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="flex min-h-[28px] items-center rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
