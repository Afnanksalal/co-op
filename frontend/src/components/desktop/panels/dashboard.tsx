'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Brain,
  Briefcase,
  ChartBar,
  ChartLine,
  CheckSquareOffset,
  ClockCountdown,
  CurrencyDollar,
  Key,
  MagnifyingGlass,
  ShieldCheck,
  TerminalWindow,
  UsersThree,
} from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  getOpsOverview,
  type DesktopState,
  type OpsOverview,
} from '@/lib/desktop/runtime';
import type { View } from '../shell-types';
import { providerDisplay, workspaceCompletion } from '../utils';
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

  useEffect(() => {
    void getOpsOverview()
      .then(setOps)
      .catch(() => undefined);
  }, []);

  const completion = workspaceCompletion(state.workspace);
  const pendingProposals = ops?.proposals.filter((p) => p.status === 'pending') ?? [];
  const dlqJobs = ops?.scheduledJobs.filter((j) => j.lastStatus === 'dlq') ?? [];
  const withEmailCount = state.leads.filter((l) => l.email.trim().length > 0).length;
  const highFitCount = state.leads.filter((l) => l.leadScore >= 70).length;
  const draftedCount = state.campaignEmails.length;
  const sentCount = state.campaignEmails.filter((e) => e.status === 'sent').length;

  const advisors = [
    {
      type: 'operations',
      label: 'Operations',
      icon: Briefcase,
      text: 'Priorities, bottlenecks, and weekly execution.',
      prompt: 'Audit our highest-leverage operational bottleneck this week.',
    },
    {
      type: 'finance',
      label: 'Finance',
      icon: ChartBar,
      text: 'Runway, pricing floor, and burn stress-tests.',
      prompt: 'Stress-test our runway, burn rate, and pricing margin assumptions.',
    },
    {
      type: 'sales',
      label: 'Sales',
      icon: UsersThree,
      text: 'ICP positioning, outbound angles, and pipeline.',
      prompt: 'Suggest 3 crisp outbound angles for our target customers.',
    },
    {
      type: 'legal',
      label: 'Legal & Risk',
      icon: ShieldCheck,
      text: 'Contract guardrails, compliance, and risk flags.',
      prompt: 'Identify the top 3 legal or operational risks to watch right now.',
    },
  ];

  function handleQuickAsk(event: React.FormEvent) {
    event.preventDefault();
    if (!quickPrompt.trim()) return;
    if (onSummonCopilot) {
      onSummonCopilot({ agentType: 'operations', prompt: quickPrompt.trim() });
    } else {
      onNavigate('chat');
    }
    setQuickPrompt('');
  }

  return (
    <div className="space-y-5">
      {/* Row 1: Executive Command Header */}
      <section className="coop-surface rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {providerDisplay(state.modelSettings.provider)}
              </span>
              {completion < 100 && (
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                >
                  Profile {completion}% · Complete setup →
                </button>
              )}
            </div>
            <h2 className="mt-2 truncate font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
              {state.workspace.companyName || 'Private Company Command Center'}
            </h2>
            {state.workspace.tagline && (
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {state.workspace.tagline}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => onNavigate('ops')}>
              <CheckSquareOffset className="mr-1.5 h-4 w-4" />
              Approvals ({pendingProposals.length})
            </Button>
            <Button size="sm" onClick={() => onNavigate('history')}>
              <ChartLine className="mr-1.5 h-4 w-4" />
              New Plan
            </Button>
          </div>
        </div>

        <form onSubmit={handleQuickAsk} className="mt-5 flex flex-wrap gap-2">
          <div className="flex min-w-[240px] flex-1 items-center gap-2.5 rounded-lg border border-border/80 bg-background px-3.5 py-2.5 focus-within:border-foreground">
            <TerminalWindow className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="Ask Copilot, stage a lead, record a decision, or schedule a watchlist alert…"
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <kbd className="hidden rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
              ⌘J
            </kbd>
          </div>
          <Button type="submit" disabled={!quickPrompt.trim()}>
            Summon Copilot
          </Button>
        </form>
      </section>

      {/* Row 2: Live Operational Telemetry Bento */}
      <section className="grid gap-4 lg:grid-cols-3">
        {/* Approval Queue Triage */}
        <article className="coop-surface coop-surface-interactive flex flex-col justify-between rounded-xl p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <CheckSquareOffset className="h-4 w-4" />
                Approval Queue
              </span>
              <Badge variant={pendingProposals.length > 0 ? 'warning' : 'success'}>
                {pendingProposals.length > 0 ? `${pendingProposals.length} pending` : 'Clear'}
              </Badge>
            </div>
            <p className="mt-3 font-mono text-3xl font-semibold tabular-nums">
              {pendingProposals.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {pendingProposals[0]
                ? `Next: ${pendingProposals[0].title} (${pendingProposals[0].toolName})`
                : 'All staged agent mutations reviewed. Receipts logged locally.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ops')}
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-foreground hover:underline"
          >
            Open triage queue <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>

        {/* Cloud Spend & Budget Circuit-Breaker */}
        <article className="coop-surface coop-surface-interactive flex flex-col justify-between rounded-xl p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <CurrencyDollar className="h-4 w-4" />
                Monthly Spend Guard
              </span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                ${(ops?.budgetStatus.spentUsd ?? 0).toFixed(3)} / $
                {(ops?.budgetStatus.monthlyCapUsd ?? 25).toFixed(0)}
              </span>
            </div>
            <div className="mt-3">
              <Sparkline
                data={[...(ops?.recentUsage ?? [])]
                  .reverse()
                  .slice(-12)
                  .map((u, idx) => ({
                    label: `#${idx + 1} ${u.surface}`,
                    value: u.totalTokens,
                    detail: `$${u.estimatedCostUsd.toFixed(4)}`,
                  }))}
                formatValue={(v) => `${Math.round(v).toLocaleString()} tok`}
                emptyText="No model spend logged yet (Ollama = $0)."
                height={76}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ops')}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-foreground hover:underline"
          >
            Configure budget caps <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>

        {/* Company Brain & Scheduled Heartbeats */}
        <article className="coop-surface coop-surface-interactive flex flex-col justify-between rounded-xl p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <Brain className="h-4 w-4" />
                Company Brain
              </span>
              {dlqJobs.length > 0 ? (
                <Badge variant="destructive">{dlqJobs.length} DLQ</Badge>
              ) : (
                <Badge variant="outline">
                  <ClockCountdown className="mr-1 h-3 w-3" />
                  {ops?.scheduledJobs.filter((j) => j.enabled).length ?? 0} active jobs
                </Badge>
              )}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-border/50 bg-background/70 p-2.5">
                <p className="font-mono text-lg font-semibold tabular-nums">
                  {state.documents.length}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Files</p>
              </div>
              <div className="rounded-lg border border-border/50 bg-background/70 p-2.5">
                <p className="font-mono text-lg font-semibold tabular-nums">
                  {ops?.decisionTraces.length ?? 0}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Decisions
                </p>
              </div>
              <div className="rounded-lg border border-border/50 bg-background/70 p-2.5">
                <p className="font-mono text-lg font-semibold tabular-nums">
                  {state.memories.length}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Notes</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rag')}
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-foreground hover:underline"
          >
            Explore 2D Spatial Knowledge Graph <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </article>
      </section>

      {/* Row 3: Customer Pipeline Funnel */}
      <section className="coop-surface rounded-xl p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <UsersThree className="h-4 w-4" />
            Customer Pipeline Funnel
          </span>
          <Button size="sm" variant="ghost" onClick={() => onNavigate('outreach')}>
            Open Customers <ArrowRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </div>
        <FunnelBar
          onSelectStage={() => onNavigate('outreach')}
          stages={[
            { id: 'all', label: 'Discovered', count: state.leads.length, accent: '#18181b' },
            { id: 'email', label: 'Has Email', count: withEmailCount, accent: '#2563eb' },
            { id: 'high_fit', label: 'High Fit ≥70%', count: highFitCount, accent: '#059669' },
            { id: 'drafted', label: 'Drafted', count: draftedCount, accent: '#d97706' },
            { id: 'sent', label: 'Sent', count: sentCount, accent: '#7c3aed' },
          ]}
        />
      </section>

      {/* Row 4: Specialist Agent Launchers */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {advisors.map((advisor) => {
          const Icon = advisor.icon;
          return (
            <button
              key={advisor.type}
              type="button"
              onClick={() =>
                onSummonCopilot
                  ? onSummonCopilot({ agentType: advisor.type, prompt: advisor.prompt })
                  : onNavigate('chat')
              }
              className="coop-surface coop-surface-interactive group rounded-xl p-4 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-muted-foreground group-hover:text-foreground" />
                  <h3 className="text-sm font-medium">{advisor.label}</h3>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{advisor.text}</p>
            </button>
          );
        })}
      </section>
    </div>
  );
}

export function LoadingWorkbench() {
  return (
    <div className="coop-surface flex min-h-[320px] flex-col items-center justify-center rounded-xl p-8 text-center">
      <MagnifyingGlass className="h-6 w-6 animate-pulse text-muted-foreground" />
      <p className="mt-3 font-serif text-lg font-medium">Loading local workspace…</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Hydrating encrypted credentials, SQLite ops ledger, and company context.
      </p>
    </div>
  );
}

export function LockedPanel({ onActivate }: { onActivate: () => void }) {
  return (
    <div className="coop-surface flex min-h-[360px] flex-col items-center justify-center rounded-xl p-8 text-center">
      <Key className="h-7 w-7 text-muted-foreground" />
      <h2 className="mt-4 font-serif text-2xl font-semibold">Activate Co-Op Desktop</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Enter your license key to unlock local company files, Ops & Approvals, spatial knowledge
        graph, and private AI routing.
      </p>
      <Button className="mt-6" onClick={onActivate}>
        Enter license key
      </Button>
    </div>
  );
}
