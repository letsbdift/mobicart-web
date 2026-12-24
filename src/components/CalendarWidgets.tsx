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
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-0.5 flex items-center gap-1 text-xs font-semibold text-[#646464]">
        <Calendar className="h-3.5 w-3.5" /> Date:
      </span>
      <div className="inline-flex flex-wrap items-center gap-0.5 rounded-full border border-[#DCDCDC] bg-[#EBEBEB] p-1">
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onChange({ ...value, preset: p.key })}
            className={`min-h-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
              value.preset === p.key
                ? 'bg-[#171717] text-white'
                : 'text-[#525252] hover:bg-[#DFDFDF] hover:text-[#171717]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {value.preset === 'custom' && (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={value.customStart}
            onChange={(e) => onChange({ ...value, customStart: e.target.value })}
            className="rounded-full border border-[#D4D4D4] bg-white px-3 py-1 text-xs text-[#171717]"
          />
          <span className="text-xs text-[#646464]">to</span>
          <input
            type="date"
            value={value.customEnd}
            onChange={(e) => onChange({ ...value, customEnd: e.target.value })}
            className="rounded-full border border-[#D4D4D4] bg-white px-3 py-1 text-xs text-[#171717]"
          />
        </div>
      )}
    </div>
  );
};
