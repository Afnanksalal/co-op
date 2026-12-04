'use client';

import { useState } from 'react';

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
  detail?: string;
}

export function DonutChart({
  slices,
  centerLabel,
  centerValue,
  size = 152,
}: {
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
  size?: number;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const valid = slices.filter((s) => s.value > 0);
  const total = valid.reduce((sum, s) => sum + s.value, 0);

  if (total <= 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded-md border border-dashed border-border/60 text-xs text-muted-foreground">
        Enter values to visualize distribution.
      </div>
    );
  }

  const radius = 52;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const focused = activeIdx !== null ? valid[activeIdx] : null;

  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 140 140" className="-rotate-90" width={size} height={size}>
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            className="stroke-muted/50"
            strokeWidth={strokeWidth}
          />
          {valid.map((slice, idx) => {
            const pct = slice.value / total;
            const dash = pct * circumference;
            const dashOffset = -offset;
            offset += dash;
            const dimmed = activeIdx !== null && activeIdx !== idx;
            return (
              <circle
                key={slice.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={activeIdx === idx ? strokeWidth + 3 : strokeWidth}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={dashOffset}
                className="cursor-pointer transition-all duration-150"
                style={{ opacity: dimmed ? 0.35 : 1 }}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-sm font-semibold tabular-nums">
            {focused ? `${((focused.value / total) * 100).toFixed(1)}%` : centerValue}
          </span>
          <span className="max-w-[90px] truncate text-[10px] text-muted-foreground">
            {focused ? focused.label : centerLabel}
          </span>
        </div>
      </div>

      <div className="min-w-[160px] flex-1 space-y-2">
        {valid.map((slice, idx) => {
          const pct = (slice.value / total) * 100;
          return (
            <button
              key={slice.label}
              type="button"
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs transition-colors ${
                activeIdx === idx ? 'bg-muted/80' : 'hover:bg-muted/40'
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate font-medium">{slice.label}</span>
              </span>
              <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                {pct.toFixed(1)}%{slice.detail ? ` · ${slice.detail}` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
