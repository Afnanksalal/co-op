'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ClockCountdown,
  Key,
  MagnifyingGlass,
  Play,
  TerminalWindow,
} from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  approveStagedProposal,
  getOpsOverview,
  rejectStagedProposal,
  triggerSchedulerTick,
  type DesktopState,
  type OpsOverview,
} from '@/lib/desktop/runtime';
import type { View } from '../shell-types';
import { FunnelBar } from '../viz/funnel-bar';
import { Sparkline } from '../viz/sparkline';

export function DashboardPanel({
  state,
  onNavigate,
  onSummonCopilot,
}: {
  state: DesktopState;
  onNavigate: (view: View) => void;
  onSummonCopilot?: (seed?: { agentType?: string; prompt?: string }) => void;
}) {
  const [ops, setOps] = useState<OpsOverview | null>(null);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    void getOpsOverview()
      .then(setOps)
      .catch(() => undefined);
  }, []);

  const pending = ops?.proposals.filter((p) => p.status === 'pending') ?? [];
  const withEmailCount = state.leads.filter((l) => l.email.trim().length > 0).length;
  const highFitCount = state.leads.filter((l) => l.leadScore >= 70).length;
  const draftedCount = state.campaignEmails.length;
  const sentCount = state.campaignEmails.filter((e) => e.status === 'sent').length;

  function handleAsk(event: React.FormEvent) {
    event.preventDefault();
    if (!quickPrompt.trim()) return;
    if (onSummonCopilot) {
      onSummonCopilot({ agentType: 'operations', prompt: quickPrompt.trim() });
    } else {
      onNavigate('chat');
    }
    setQuickPrompt('');
  }

  async function handleDecision(action: 'approve' | 'reject', id: string) {
    setBusyId(id);
    try {
      const updated =
        action === 'approve'
          ? await approveStagedProposal(id)
          : await rejectStagedProposal(id);
      setOps((prev) =>
        prev
          ? {
              ...prev,
              proposals: prev.proposals.map((p) =>
                p.id === id ? { ...p, status: updated.status } : p
              ),
            }
          : prev
      );
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-4">
      {/* Row 1: Compact Action Command Bar */}
      <form onSubmit={handleAsk} className="flex items-center gap-2.5">
        <div className="flex h-10 flex-1 items-center gap-2.5 rounded-lg border border-border bg-card px-3.5 focus-within:border-foreground">
          <TerminalWindow className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            placeholder="Command Copilot — add a prospect, log a decision, schedule a monitor…"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded border border-border/70 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline">
            ⌘J
          </kbd>
        </div>
        <Button type="submit" size="sm" className="h-10 px-5 text-sm" disabled={!quickPrompt.trim()}>
          Ask
        </Button>
      </form>

      {/* Row 2: Actionable Split — Approval Queue (Left) + Spend & Heartbeats (Right) */}
      <section className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {/* Actionable Approval Queue */}
        <div className="coop-surface rounded-xl p-5">
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Action Queue</span>
              <Badge variant={pending.length > 0 ? 'warning' : 'success'}>
                {pending.length}
              </Badge>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2.5 text-sm text-muted-foreground"
              onClick={() => onNavigate('ops')}
            >
              All <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>

          {pending.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/70 px-4 py-6 text-center text-sm text-muted-foreground">
              Queue clear. Ask Copilot to stage leads, decisions, or alerts.
            </div>
          ) : (
            <div className="space-y-3">
              {pending.slice(0, 4).map((item) => (
                <article
                  key={item.id}
                  className="rounded-lg border border-border/60 bg-background/80 p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium">{item.title}</p>
                      <p className="mt-1 truncate text-[13px] text-muted-foreground">
                        {item.summary}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        size="sm"
                        className="h-8 px-3 text-[13px]"
                        disabled={busyId === item.id}
                        onClick={() => void handleDecision('approve', item.id)}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 px-3 text-[13px]"
                        disabled={busyId === item.id}
                        onClick={() => void handleDecision('reject', item.id)}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                  {item.diffPreview && (
                    <pre className="mt-2.5 overflow-x-auto rounded bg-muted/50 px-3 py-2 font-mono text-xs text-muted-foreground">
                      {item.diffPreview}
                    </pre>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Live Telemetry: Spend Sparkline + Active Heartbeats */}
        <div className="space-y-4">
          <div className="coop-surface rounded-xl p-5">
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold">AI Spend</span>
              <span className="font-mono text-sm font-semibold tabular-nums">
                ${(ops?.budgetStatus.spentUsd ?? 0).toFixed(2)}{' '}
                <span className="font-normal text-muted-foreground">
                  / ${(ops?.budgetStatus.monthlyCapUsd ?? 25).toFixed(0)}
                </span>
              </span>
            </div>
            <Sparkline
              data={[...(ops?.recentUsage ?? [])]
                .reverse()
                .map((u, idx) => ({
                  label: `#${idx + 1} ${u.surface}`,
                  value: u.totalTokens,
                  detail: `$${u.estimatedCostUsd.toFixed(2)}`,
                }))}
              formatValue={(v) => `${Math.round(v).toLocaleString()} tok`}
              emptyText="No cloud spend yet."
              height={96}
            />
          </div>

          <div className="coop-surface rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <ClockCountdown className="h-4 w-4 text-muted-foreground" />
                Heartbeats
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-[13px]"
                onClick={() => void triggerSchedulerTick().then(() => getOpsOverview().then(setOps))}
              >
                <Play className="h-3.5 w-3.5" />
                Run
              </Button>
            </div>
            <div className="space-y-2">
              {(ops?.scheduledJobs ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No scheduled jobs.</p>
              ) : (
                ops!.scheduledJobs.slice(0, 3).map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-background/60 px-3 py-2 text-sm"
                  >
                    <span className="truncate font-medium">{job.name}</span>
                    <Badge variant={job.lastStatus === 'dlq' ? 'destructive' : 'outline'}>
                      {job.cadence}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Row 3: Live Customer Pipeline Funnel + Company Decisions */}
      <section className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="coop-surface rounded-xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold">Pipeline</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2.5 text-sm text-muted-foreground"
              onClick={() => onNavigate('outreach')}
            >
              Customers <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
          <FunnelBar
            onSelectStage={() => onNavigate('outreach')}
            stages={[
              { id: 'all', label: 'Found', count: state.leads.length, accent: '#18181b' },
              { id: 'email', label: 'Email', count: withEmailCount, accent: '#2563eb' },
              { id: 'high_fit', label: 'Fit ≥70%', count: highFitCount, accent: '#059669' },
              { id: 'drafted', label: 'Draft', count: draftedCount, accent: '#d97706' },
              { id: 'sent', label: 'Sent', count: sentCount, accent: '#7c3aed' },
            ]}
          />
        </div>

        <div className="coop-surface rounded-xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold">Active Decisions</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2.5 text-sm text-muted-foreground"
              onClick={() => onNavigate('rag')}
            >
              Graph <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="space-y-2">
            {(ops?.decisionTraces ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No decisions logged.</p>
            ) : (
              ops!.decisionTraces.slice(0, 3).map((d) => (
                <div
                  key={d.id}
                  className="rounded-md border border-border/50 bg-background/60 px-3 py-2.5"
                >
                  <p className="truncate text-sm font-medium">{d.title}</p>
                  <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{d.decision}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export function LoadingWorkbench() {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center text-center">
      <MagnifyingGlass className="h-5 w-5 animate-pulse text-muted-foreground" />
      <p className="mt-2 text-xs text-muted-foreground">Loading workspace…</p>
    </div>
  );
}

export function LockedPanel({ onActivate }: { onActivate: () => void }) {
  return (
    <div className="mx-auto flex min-h-[280px] max-w-md flex-col items-center justify-center text-center">
      <Key className="h-5 w-5 text-muted-foreground" />
      <h2 className="mt-3 font-serif text-xl font-semibold">Activate Co-Op</h2>
      <p className="mt-1.5 text-xs text-muted-foreground">
        Enter your license key to unlock your local workspace.
      </p>
      <Button size="sm" className="mt-4 h-8 px-4 text-xs" onClick={onActivate}>
        Activate
      </Button>
    </div>
  );
}
