import React from 'react';
import { Calendar } from 'lucide-react';

export type DatePreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'quarter' | 'custom';

export interface DateFilterValue {
  preset: DatePreset;
  customStart: string;
  customEnd: string;
}

export function matchesDateFilter(ms: number, filter: DateFilterValue): boolean {
  if (!ms || filter.preset === 'all') return true;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86400000;
  switch (filter.preset) {
    case 'today':
      return ms >= startOfToday && ms < startOfToday + day;
    case 'yesterday':
      return ms >= startOfToday - day && ms < startOfToday;
    case 'week':
      return ms >= startOfToday - 6 * day;
    case 'month':
      return ms >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    case 'quarter':
      return ms >= startOfToday - 89 * day;
    case 'custom': {
      const s = filter.customStart ? new Date(filter.customStart).getTime() : 0;
      const e = filter.customEnd ? new Date(filter.customEnd).getTime() + day : Number.MAX_SAFE_INTEGER;
      return ms >= s && ms <= e;
    }
    default:
      return true;
  }
}

export const DateRangeFilterBar: React.FC<{
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
}> = ({ value, onChange }) => {
  const presets: { key: DatePreset; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'week', label: 'This Week' },
    { key: 'month', label: 'This Month' },
    { key: 'quarter', label: 'Quarter' },
    { key: 'custom', label: 'Custom Range' }
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1 text-xs font-semibold text-slate-500">
        <Calendar className="h-3.5 w-3.5" /> Date:
      </span>
      {presets.map((p) => (
        <button
          key={p.key}
          type="button"
          onClick={() => onChange({ ...value, preset: p.key })}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
            value.preset === p.key
              ? 'bg-[#134E35] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'
          }`}
        >
          {p.label}
        </button>
      ))}
      {value.preset === 'custom' && (
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={value.customStart}
            onChange={(e) => onChange({ ...value, customStart: e.target.value })}
            className="rounded-lg border px-2 py-1 text-xs"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={value.customEnd}
            onChange={(e) => onChange({ ...value, customEnd: e.target.value })}
            className="rounded-lg border px-2 py-1 text-xs"
          />
        </div>
      )}
    </div>
  );
};
