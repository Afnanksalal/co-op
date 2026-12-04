'use client';

export interface FunnelStage {
  id: string;
  label: string;
  count: number;
  accent?: string;
}

export function FunnelBar({
  stages,
  activeStageId,
  onSelectStage,
}: {
  stages: FunnelStage[];
  activeStageId?: string;
  onSelectStage?: (stageId: string) => void;
}) {
  const maxCount = Math.max(...stages.map((s) => s.count), 1);

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      {stages.map((stage, idx) => {
        const pct = Math.round((stage.count / maxCount) * 100);
        const conversion =
          idx > 0 && stages[0].count > 0
            ? `${Math.round((stage.count / stages[0].count) * 100)}%`
            : '100%';
        const selected = activeStageId === stage.id;
        return (
          <button
            key={stage.id}
            type="button"
            onClick={() => onSelectStage?.(stage.id)}
            className={`group rounded-md border p-3 text-left transition-colors ${
              selected
                ? 'border-foreground bg-muted/60'
                : 'border-border/60 bg-background hover:border-foreground/40'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {stage.label}
              </span>
              <span className="font-mono text-[10px] text-muted-foreground">{conversion}</span>
            </div>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums">{stage.count}</p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${stage.count === 0 ? 0 : Math.max(6, pct)}%`,
                  backgroundColor: stage.accent ?? 'hsl(var(--foreground))',
                }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}
