'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Brain,
  Briefcase,
  Calculator,
  CheckSquareOffset,
  Key,
  MagnifyingGlass,
  TerminalWindow,
  UsersThree,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import {
  approveStagedProposal,
  getOpsOverview,
  rejectStagedProposal,
  type DesktopState,
  type OpsOverview,
} from '@/lib/desktop/runtime';
import type { View } from '../shell-types';
import { workspaceCompletion } from '../utils';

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

  const completion = workspaceCompletion(state.workspace);
  const pending = ops?.proposals.filter((p) => p.status === 'pending') ?? [];
  const nextApproval = pending[0] ?? null;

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

  async function handleQuickDecision(action: 'approve' | 'reject', id: string) {
    setBusyId(id);
    try {
      if (action === 'approve') await approveStagedProposal(id);
      else await rejectStagedProposal(id);
      setOps(await getOpsOverview());
    } finally {
      setBusyId('');
    }
  }

  const shortcuts: { id: View; label: string; meta: string; icon: typeof Briefcase }[] = [
    { id: 'ops', label: 'Approvals', meta: `${pending.length} pending`, icon: CheckSquareOffset },
    { id: 'outreach', label: 'Customers', meta: `${state.leads.length} prospects`, icon: UsersThree },
    { id: 'rag', label: 'Knowledge', meta: `${state.documents.length} files`, icon: Brain },
    { id: 'tools', label: 'Money', meta: `${state.capTables.length} models`, icon: Calculator },
  ];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 py-4">
      {/* Calm Header + Single Input */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 className="font-serif text-3xl font-semibold tracking-tight">
              {state.workspace.companyName || 'Co-Op'}
            </h2>
            {state.workspace.tagline && (
              <p className="mt-1 text-sm text-muted-foreground">{state.workspace.tagline}</p>
            )}
          </div>
          {completion < 100 && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs text-muted-foreground"
              onClick={() => onNavigate('workspace')}
            >
              Setup {completion}% <ArrowRight className="ml-1 h-3 w-3" />
            </Button>
          )}
        </div>

        <form onSubmit={handleAsk} className="flex gap-2">
          <div className="flex flex-1 items-center gap-2.5 rounded-lg border border-border bg-card px-3.5 py-2.5 transition-colors focus-within:border-foreground">
            <TerminalWindow className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="Ask anything, add a prospect, or log a decision…"
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <Button type="submit" className="h-10 px-5" disabled={!quickPrompt.trim()}>
            Ask
          </Button>
        </form>
      </section>

      {/* 3 Calm Numbers */}
      <section className="grid grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('ops')}
          className="coop-surface coop-surface-interactive rounded-xl p-5 text-left"
        >
          <p className="text-xs text-muted-foreground">Pending approvals</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">{pending.length}</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('ops')}
          className="coop-surface coop-surface-interactive rounded-xl p-5 text-left"
        >
          <p className="text-xs text-muted-foreground">Monthly spend</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            ${(ops?.budgetStatus.spentUsd ?? 0).toFixed(2)}
            <span className="text-sm font-normal text-muted-foreground">
              {' '}
              / ${(ops?.budgetStatus.monthlyCapUsd ?? 25).toFixed(0)}
            </span>
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('outreach')}
          className="coop-surface coop-surface-interactive rounded-xl p-5 text-left"
        >
          <p className="text-xs text-muted-foreground">Prospects</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">{state.leads.length}</p>
        </button>
      </section>

      {/* Next Pending Approval (only shown when something needs you) */}
      {nextApproval && (
        <section className="coop-surface flex flex-wrap items-center justify-between gap-4 rounded-xl p-5">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Needs approval</p>
            <p className="mt-1 truncate font-medium">{nextApproval.title}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{nextApproval.summary}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              className="h-8 px-3"
              disabled={busyId === nextApproval.id}
              onClick={() => void handleQuickDecision('approve', nextApproval.id)}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3"
              disabled={busyId === nextApproval.id}
              onClick={() => void handleQuickDecision('reject', nextApproval.id)}
            >
              Reject
            </Button>
          </div>
        </section>
      )}

      {/* Clean 4-Way Workspace Jump */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="coop-surface coop-surface-interactive group flex items-center justify-between rounded-xl px-4 py-3.5 text-left"
            >
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 text-muted-foreground group-hover:text-foreground" />
                <div>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.meta}</p>
                </div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          );
        })}
      </section>
    </div>
  );
}

export function LoadingWorkbench() {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center text-center">
      <MagnifyingGlass className="h-5 w-5 animate-pulse text-muted-foreground" />
      <p className="mt-3 text-sm text-muted-foreground">Loading workspace…</p>
    </div>
  );
}

export function LockedPanel({ onActivate }: { onActivate: () => void }) {
  return (
    <div className="mx-auto flex min-h-[320px] max-w-md flex-col items-center justify-center text-center">
      <Key className="h-6 w-6 text-muted-foreground" />
      <h2 className="mt-4 font-serif text-2xl font-semibold">Activate Co-Op</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Enter your license key to unlock your private local workspace.
      </p>
      <Button className="mt-6 h-9 px-5" onClick={onActivate}>
        Activate
      </Button>
    </div>
  );
}
