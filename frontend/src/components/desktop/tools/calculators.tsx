'use client';

import { Calculator } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Field, PanelTitle, Rows, SelectField } from '../shared';
import { MarkdownOutput } from '../markdown';
import { Sparkline, type SparkPoint } from '../viz/sparkline';
import { calculatorSpecs, type CalculatorSurfaceProps } from './types';

function buildLiveProjection(toolType: string, firstRaw: string, secondRaw: string): {
  title: string;
  points: SparkPoint[];
  format: (v: number) => string;
  threshold?: number;
  thresholdLabel?: string;
} {
  const a = Number(firstRaw) || 0;
  const b = Number(secondRaw) || 0;
  if (toolType === 'runway') {
    const burn = Math.max(b, 0);
    const points: SparkPoint[] = Array.from({ length: 13 }, (_, month) => ({
      label: `M${month}`,
      value: Math.max(0, a - burn * month),
      detail: burn > 0 ? `${Math.max(0, Math.floor((a - burn * month) / burn))}m left` : 'No burn',
    }));
    return {
      title: '12-Month Cash Runway Curve',
      points,
      format: (v) => `$${Math.round(v).toLocaleString()}`,
      threshold: burn * 3,
      thresholdLabel: '3-mo safety floor',
    };
  }
  if (toolType === 'valuation') {
    const multiples = [3, 5, 7, 9, 11, 13, 15];
    return {
      title: 'Valuation Multiple Sensitivity',
      points: multiples.map((m) => ({
        label: `${m}x`,
        value: Math.max(0, a * m),
        detail: m === b ? 'selected' : undefined,
      })),
      format: (v) => `$${Math.round(v).toLocaleString()}`,
    };
  }
  if (toolType === 'unit_economics') {
    const ratios = [1, 2, 3, 4, 5].map((scale) => ({
      label: `${scale * 20}% CAC`,
      value: b > 0 ? Number((a / (b * scale * 0.2)).toFixed(2)) : 0,
    }));
    return {
      title: 'LTV : CAC Sensitivity',
      points: ratios,
      format: (v) => `${v.toFixed(2)}x`,
      threshold: 3,
      thresholdLabel: '3.0x healthy bar',
    };
  }
  const netBurn = Math.max(0, a - b);
  return {
    title: '6-Month Cumulative Burn Projection',
    points: Array.from({ length: 7 }, (_, m) => ({
      label: `M${m}`,
      value: netBurn * m,
    })),
    format: (v) => `$${Math.round(v).toLocaleString()}`,
  };
}

export function CalculatorSurface({
  busyAction,
  calculator,
  calculatorResult,
  onCalculatorChange,
  onSubmit,
}: CalculatorSurfaceProps) {
  const calculatorSpec = calculatorSpecs[calculator.toolType] ?? calculatorSpecs.runway;
  const projection = buildLiveProjection(
    calculator.toolType,
    calculator.first,
    calculator.second
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <form onSubmit={onSubmit}>
        <PanelTitle icon={Calculator} title="Money checks" />
        <div className="space-y-4">
          <SelectField
            label="Question"
            value={calculator.toolType}
            onChange={(toolType) => onCalculatorChange({ ...calculator, toolType })}
            options={['runway', 'burn_rate', 'valuation', 'unit_economics']}
            labels={Object.fromEntries(
              Object.entries(calculatorSpecs).map(([key, spec]) => [key, spec.label])
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={calculatorSpec.first}
              type="number"
              value={calculator.first}
              onChange={(first) => onCalculatorChange({ ...calculator, first })}
            />
            <Field
              label={calculatorSpec.second}
              type="number"
              value={calculator.second}
              onChange={(second) => onCalculatorChange({ ...calculator, second })}
            />
          </div>
        </div>
        <Button className="mt-5" type="submit" disabled={busyAction === 'calculator'}>
          Check
        </Button>
        <div className="mt-5 rounded-lg border border-border/60 bg-card p-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">{projection.title}</p>
          <Sparkline
            data={projection.points}
            formatValue={projection.format}
            threshold={projection.threshold}
            thresholdLabel={projection.thresholdLabel}
            height={145}
          />
        </div>
        {calculatorResult && (
          <MarkdownOutput
            text={calculatorResult.output}
            className="coop-scrollbar mt-4 max-h-72 overflow-auto rounded-md border border-border bg-background p-4"
          />
        )}
      </form>
      <div className="rounded-lg border border-border/50 bg-background p-4">
        <h3 className="font-serif text-lg font-medium">{calculatorSpec.label}</h3>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{calculatorSpec.formula}</p>
        <div className="mt-4 space-y-3 text-sm">
          <Rows
            rows={[
              ['Runway', 'Cash / monthly burn'],
              ['Burn rate', 'Spend minus revenue'],
              ['Valuation', 'Revenue x multiple'],
              ['Unit economics', 'LTV / CAC'],
            ]}
          />
        </div>
      </div>
    </div>
  );
}
