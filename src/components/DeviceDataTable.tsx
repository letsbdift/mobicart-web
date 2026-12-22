import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';

export interface TableColumn<T> {
  id: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  minWidthClass?: string;
}

interface DeviceDataTableProps<T> {
  items: T[];
  columns: TableColumn<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  defaultSortId?: string;
  defaultSortDir?: 'asc' | 'desc';
  emptyMessage?: string;
}

export function DeviceDataTable<T>({
  items,
  columns,
  rowKey,
  onRowClick,
  defaultSortId,
  defaultSortDir = 'desc',
  emptyMessage = 'No records matching filters.'
}: DeviceDataTableProps<T>) {
  const [sortId, setSortId] = useState<string | undefined>(defaultSortId);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [pageSize, setPageSize] = useState<number>(15);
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
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm font-medium text-slate-500 shadow-sm">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead className="bg-slate-900 text-white">
            <tr>
              {columns.map((col) => {
                const active = sortId === col.id;
                const alignCls =
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                return (
                  <th
                    key={col.id}
                    onClick={() => toggleSort(col)}
                    className={`whitespace-nowrap px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider ${alignCls} ${col.minWidthClass || ''} ${col.sortValue ? 'cursor-pointer select-none hover:bg-slate-800' : ''}`}
                  >
                    <span className={`inline-flex items-center gap-1 ${col.align === 'right' ? 'justify-end' : ''}`}>
                      {col.label}
                      {col.sortValue && (
                        active ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-emerald-400" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-slate-400" />
                        )
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {pageItems.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`odd:bg-white even:bg-slate-50/70 transition ${onRowClick ? 'cursor-pointer hover:bg-emerald-50/60' : 'hover:bg-slate-100/60'}`}
              >
                {columns.map((col) => {
                  const alignCls =
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                  return (
                    <td
                      key={col.id}
                      className={`whitespace-nowrap px-3 py-2.5 font-medium text-slate-900 tabular-nums ${alignCls}`}
                    >
                      {col.render(row)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
        <span className="font-bold tabular-nums text-slate-700">
          Showing {startIdx + 1}–{endIdx} of {totalCount}
        </span>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            {[15, 30, 50].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setPageSize(sz);
                  setPage(0);
                }}
                className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  pageSize === sz ? 'border-[#134E35] bg-[#134E35] text-white' : 'border-slate-300 bg-white text-slate-700'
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
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="flex min-h-[32px] items-center rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 font-bold tabular-nums text-slate-800">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="flex min-h-[32px] items-center rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-700 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
