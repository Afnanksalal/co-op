'use client';

import { useState } from 'react';

export interface SparkPoint {
  label: string;
  value: number;
  detail?: string;
}

export function Sparkline({
  data,
  height = 140,
  formatValue = (v) => String(v),
  threshold,
  thresholdLabel,
  emptyText = 'No telemetry data yet.',
  strokeClass = 'stroke-foreground',
  fillClass = 'fill-foreground/10',
}: {
  data: SparkPoint[];
  height?: number;
  formatValue?: (value: number) => string;
  threshold?: number;
  thresholdLabel?: string;
  emptyText?: string;
  strokeClass?: string;
  fillClass?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-dashed border-border/60 text-xs text-muted-foreground"
        style={{ height }}
      >
        {emptyText}
      </div>
    );
  }

  const width = 480;
  const padX = 12;
  const padY = 16;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const rawMax = Math.max(...data.map((d) => d.value), threshold ?? 0, 1e-6);
  const rawMin = Math.min(...data.map((d) => d.value), 0);
  const span = Math.max(rawMax - rawMin, 1e-6);

  const coords = data.map((point, index) => {
    const x =
      data.length === 1
        ? padX + innerW / 2
        : padX + (index / (data.length - 1)) * innerW;
    const y = padY + innerH - ((point.value - rawMin) / span) * innerH;
    return { x, y, point };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`;

  const thresholdY =
    threshold !== undefined
      ? padY + innerH - ((threshold - rawMin) / span) * innerH
      : null;

  const active = hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="font-mono text-muted-foreground">{active.point.label}</span>
        <span className="font-mono font-semibold tabular-nums">
          {formatValue(active.point.value)}
          {active.point.detail ? (
            <span className="ml-2 font-normal text-muted-foreground">{active.point.detail}</span>
          ) : null}
        </span>
      </div>
      <div className="relative w-full overflow-hidden rounded-md border border-border/50 bg-background/60">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full"
          style={{ height }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {thresholdY !== null && thresholdY >= padY && thresholdY <= padY + innerH && (
            <g>
              <line
                x1={padX}
                x2={width - padX}
                y1={thresholdY}
                y2={thresholdY}
                className="stroke-amber-500/70"
                strokeDasharray="4 4"
                strokeWidth={1.2}
              />
              {thresholdLabel && (
                <text
                  x={width - padX - 4}
                  y={Math.max(padY + 10, thresholdY - 4)}
                  textAnchor="end"
                  className="fill-amber-600 text-[10px] font-mono dark:fill-amber-400"
                >
                  {thresholdLabel}
                </text>
              )}
            </g>
          )}

          <path d={areaPath} className={fillClass} />
          <path d={linePath} fill="none" className={strokeClass} strokeWidth={2} strokeLinejoin="round" />

          {hoverIdx !== null && (
            <line
              x1={active.x}
              x2={active.x}
              y1={padY}
              y2={padY + innerH}
              className="stroke-border"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
          )}

          <circle
            cx={active.x}
            cy={active.y}
            r={3.5}
            className="fill-background stroke-foreground"
            strokeWidth={2}
          />

          {coords.map((c, idx) => {
            const sliceW = innerW / Math.max(data.length, 1);
            return (
              <rect
                key={`${c.point.label}-${idx}`}
                x={Math.max(0, c.x - sliceW / 2)}
                y={0}
                width={sliceW}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}
