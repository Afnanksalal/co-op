'use client';

import { useState } from 'react';
import { Bell, Plus, Trash, X } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { deleteAlert, runAlertNow, saveAlert, type DesktopState } from '@/lib/desktop/runtime';
import { EmptyState, Field, SelectField, TextArea } from '../shared';
import { MarkdownOutput } from '../markdown';
import type { RunWithState, WatchlistSurfaceProps } from './types';

export function WatchlistSurface({
  state,
  alert,
  busyAction,
  runWithState,
  onAlertChange,
}: WatchlistSurfaceProps) {
  const [showForm, setShowForm] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Competitor & market monitors</p>
        <Button
          size="sm"
          className="h-8 gap-1.5 px-3 text-xs"
          onClick={() => setShowForm((v) => !v)}
        >
          {showForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showForm ? 'Close' : 'New'}
        </Button>
      </div>

      {showForm && (
        <form
          className="coop-surface space-y-3 rounded-xl p-5"
          onSubmit={(event) => {
            event.preventDefault();
            void runWithState('alert', () => saveAlert(alert), 'Saved.').then((ok) => {
              if (ok) setShowForm(false);
            });
          }}
        >
        <Field
          label="Name"
          value={alert.name}
          onChange={(name) => onAlertChange({ ...alert, name })}
        />
        <TextArea
          label="Query"
          value={alert.query}
          onChange={(query) => onAlertChange({ ...alert, query })}
        />
        <SelectField
          label="Cadence"
          value={alert.cadence}
          onChange={(cadence) => onAlertChange({ ...alert, cadence })}
          options={['manual', 'daily', 'weekly']}
        />
        <Button className="mt-3 h-8 px-4 text-xs" size="sm" type="submit">
          Save
        </Button>
      </form>
      )}
      <AlertList state={state} busyAction={busyAction} runWithState={runWithState} framed={false} />
    </div>
  );
}

export function AlertList({
  state,
  busyAction,
  runWithState,
  framed = true,
}: {
  state: DesktopState;
  busyAction: string;
  runWithState: RunWithState;
  framed?: boolean;
}) {
  const content = (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        {state.alerts.map((alert) => (
          <article key={alert.id} className="rounded-md border border-border bg-background p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-medium">{alert.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{alert.query}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyAction === 'alert-run'}
                  onClick={() =>
                    void runWithState('alert-run', () => runAlertNow(alert.id), 'Alert refreshed.')
                  }
                >
                  Run
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Delete alert"
                  disabled={busyAction === 'alert-delete'}
                  onClick={() =>
                    void runWithState(
                      'alert-delete',
                      () => deleteAlert(alert.id),
                      'Alert deleted.'
                    )
                  }
                >
                  <Trash className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {alert.lastResult && (
              <MarkdownOutput
                text={alert.lastResult}
                compact
                className="coop-scrollbar mt-3 max-h-44 overflow-auto rounded-md bg-muted p-3 text-xs"
              />
            )}
          </article>
        ))}
        {state.alerts.length === 0 && (
          <EmptyState
            icon={Bell}
            title="No saved watch items"
            text="Save competitor or market questions and run them when needed."
          />
        )}
      </div>
    </>
  );

  if (!framed) return <div>{content}</div>;

  return (
    <section className="rounded-lg border border-border bg-card p-5 xl:col-span-2">
      {content}
    </section>
  );
}
