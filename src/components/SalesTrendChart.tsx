import React, { useState } from 'react';
import { formatINR } from '../lib/translations';

interface DayPoint {
  date: string;
  label: string;
  total: number;
}

export const SalesTrendChart: React.FC<{
  series: DayPoint[];
  loading?: boolean;
}> = ({ series, loading = false }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (loading) {
    return (
      <div className="h-44 rounded-xl bg-[#FAF8F2] animate-pulse border border-[#EAE5DA]" />
    );
  }

  const maxTotal = Math.max(...series.map((d) => d.total), 100);
  const hasAnySales = series.some((d) => d.total > 0);

  return (
    <div className="w-full">
      <div className="flex items-end justify-between gap-2 sm:gap-3 h-44 pt-6 pb-2 px-1">
        {series.map((point, idx) => {
          const pct = hasAnySales ? Math.max(point.total > 0 ? 10 : 3, Math.round((point.total / maxTotal) * 100)) : 6;
          const isToday = idx === series.length - 1;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={point.date}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="relative flex-1 flex flex-col items-center justify-end h-full group"
            >
              {isHovered && (
                <div className="absolute -top-2 z-10 whitespace-nowrap rounded-lg bg-[#292B27] px-2.5 py-1 text-[11px] font-medium text-white shadow-sm font-mono-tabular">
                  {point.date}: {formatINR(point.total)}
                </div>
              )}
              <div className="w-full flex items-end justify-center h-32">
                <div
                  className={`w-full max-w-[38px] rounded-t-lg transition-all duration-200 ${
                    point.total === 0
                      ? 'bg-[#EAE5DA]'
                      : isToday
                        ? 'bg-[#315C46]'
                        : 'bg-[#86A894] group-hover:bg-[#315C46]'
                  }`}
                  style={{ height: `${pct}%` }}
                />
              </div>
              <span
                className={`mt-2 text-xs ${
                  isToday ? 'font-semibold text-[#315C46]' : 'text-[#6F726B]'
                }`}
              >
                {point.label}
              </span>
            </div>
          );
        })}
      </div>
      {!hasAnySales && (
        <p className="text-center text-xs text-[#6F726B] mt-1">
          No sales recorded in the past 7 days yet. Record a sale by voice or manually to see your live trend.
        </p>
      )}
    </div>
  );
};
