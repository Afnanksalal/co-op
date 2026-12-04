'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle,
  ClockCountdown,
  CurrencyDollar,
  GitBranch,
  Play,
  Trash,
  XCircle,
} from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  approveStagedProposal,
  getOpsOverview,
  rejectStagedProposal,
  removeDecisionTrace,
  removeScheduledJob,
  retryScheduledJob,
  saveDecisionTrace,
  saveOpsBudgetPolicy,
  triggerSchedulerTick,
  type OpsOverview,
} from '@/lib/desktop/runtime';
import { DesktopPage, EmptyState, Field, PanelTitle, SegmentedTabs, TextArea } from '../shared';
import { errorMessage } from '../utils';

export function OperationsPanel({
  refreshWorkspace,
  setError,
  setMessage,
}: {
  refreshWorkspace: () => Promise<void>;
  setError: (value: string) => void;
  setMessage: (value: string) => void;
}) {
  const [tab, setTab] = useState<'approvals' | 'budget' | 'decisions' | 'heartbeats'>('approvals');
  const [ops, setOps] = useState<OpsOverview | null>(null);
  const [busy, setBusy] = useState('');

  const [capUsd, setCapUsd] = useState('25');
  const [warnPct, setWarnPct] = useState('80');
  const [hardStop, setHardStop] = useState(true);

  const [dTitle, setDTitle] = useState('');
  const [dDecision, setDDecision] = useState('');
  const [dRationale, setDRationale] = useState('');
  const [dConstraints, setDConstraints] = useState('');

  async function loadOps() {
    try {
      const data = await getOpsOverview();
      setOps(data);
      setCapUsd(String(data.budgetStatus.monthlyCapUsd));
      setWarnPct(String(data.budgetStatus.warnThresholdPct));
      setHardStop(data.budgetStatus.hardStopEnabled);
    } catch (err) {
      setError(errorMessage(err, 'Failed to load operations overview'));
    }
  }

  useEffect(() => {
    void loadOps();
  }, []);

  async function handleProposal(action: 'approve' | 'reject', id: string) {
    setBusy(`${action}:${id}`);
    setError('');
    try {
      if (action === 'approve') {
        await approveStagedProposal(id);
        setMessage('Proposal executed and receipt logged.');
      } else {
        await rejectStagedProposal(id);
        setMessage('Proposal rejected.');
      }
      await Promise.all([loadOps(), refreshWorkspace()]);
    } catch (err) {
      setError(errorMessage(err, `Failed to ${action} proposal`));
    } finally {
      setBusy('');
    }
  }

  async function handleSaveBudget(event: React.FormEvent) {
    event.preventDefault();
    setBusy('budget');
    setError('');
    try {
      await saveOpsBudgetPolicy({
        monthlyCapUsd: Number(capUsd),
        warnThresholdPct: Number(warnPct),
        hardStopEnabled: hardStop,
      });
      await loadOps();
      setMessage('Spend cap policy updated.');
    } catch (err) {
      setError(errorMessage(err, 'Failed to save budget cap'));
    } finally {
      setBusy('');
    }
  }

  async function handleAddDecision(event: React.FormEvent) {
    event.preventDefault();
    setBusy('decision');
    setError('');
    try {
      await saveDecisionTrace({
        title: dTitle,
        decision: dDecision,
        rationale: dRationale,
        constraints: dConstraints,
        alternatives: '',
        owner: 'Founder',
      });
      setDTitle('');
      setDDecision('');
      setDRationale('');
      setDConstraints('');
      await loadOps();
      setMessage('Decision trace recorded into Company Brain.');
    } catch (err) {
      setError(errorMessage(err, 'Failed to save decision trace'));
    } finally {
      setBusy('');
    }
  }

  const pendingCount = ops?.proposals.filter((p) => p.status === 'pending').length ?? 0;

  return (
    <DesktopPage>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
          items={[
            { id: 'approvals', label: `Approvals (${pendingCount})` },
            { id: 'budget', label: 'Spend & Caps' },
            { id: 'decisions', label: 'Decision Traces' },
            { id: 'heartbeats', label: 'Heartbeats & Receipts' },
          ]}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={busy === 'tick'}
          onClick={async () => {
            setBusy('tick');
            try {
              const ran = await triggerSchedulerTick();
              await Promise.all([loadOps(), refreshWorkspace()]);
              setMessage(ran > 0 ? `Executed ${ran} due scheduled job(s).` : 'No jobs due right now.');
            } catch (err) {
              setError(errorMessage(err, 'Heartbeat tick failed'));
            } finally {
              setBusy('');
            }
          }}
        >
          <Play className="mr-1.5 h-3.5 w-3.5" />
          Run due jobs
        </Button>
      </div>

      {tab === 'approvals' && (
        <section className="space-y-3">
          <PanelTitle icon={CheckCircle} title="Morning Approval Queue" />
          {!ops || ops.proposals.length === 0 ? (
            <EmptyState text="No staged actions yet. High-impact agent mutations land here for 1-click execution with immutable receipts." />
          ) : (
            ops.proposals.map((item) => (
              <article key={item.id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium">{item.title}</h3>
                      <Badge variant="outline">{item.toolName}</Badge>
                      <Badge variant={item.riskTier === 'high' ? 'destructive' : 'secondary'}>
                        {item.riskTier} risk
                      </Badge>
                      <Badge variant="outline">{item.status}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{item.summary}</p>
                  </div>
                  {(item.status === 'pending' || item.status === 'failed') && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={Boolean(busy)}
                        onClick={() => void handleProposal('approve', item.id)}
                      >
                        <CheckCircle className="mr-1.5 h-4 w-4" />
                        Approve & Execute
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={Boolean(busy)}
                        onClick={() => void handleProposal('reject', item.id)}
                      >
                        <XCircle className="mr-1.5 h-4 w-4" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
                {item.diffPreview && (
                  <pre className="mt-3 overflow-x-auto rounded bg-muted/60 p-3 text-xs">
                    {item.diffPreview}
                  </pre>
                )}
                {item.executionError && (
                  <p className="mt-2 text-xs text-destructive">{item.executionError}</p>
                )}
              </article>
            ))
          )}
        </section>
      )}

      {tab === 'budget' && ops && (
        <section className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <form onSubmit={handleSaveBudget} className="space-y-4 rounded-lg border border-border bg-card p-5">
            <PanelTitle icon={CurrencyDollar} title="Hard Budget Circuit-Breaker" />
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{ops.budgetStatus.monthKey} spend</span>
                <span className="font-semibold">
                  ${ops.budgetStatus.spentUsd.toFixed(4)} / ${ops.budgetStatus.monthlyCapUsd.toFixed(2)}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full ${ops.budgetStatus.hardStopped ? 'bg-destructive' : ops.budgetStatus.warningTriggered ? 'bg-amber-500' : 'bg-primary'}`}
                  style={{ width: `${Math.min(100, ops.budgetStatus.utilizationPct)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {ops.budgetStatus.totalTokens.toLocaleString()} tokens across {ops.budgetStatus.runCount} runs. Local Ollama runs always cost $0.
              </p>
            </div>
            <Field label="Monthly cloud cap (USD)">
              <Input value={capUsd} onChange={(e) => setCapUsd(e.target.value)} type="number" step="0.5" min="0.5" />
            </Field>
            <Field label="Warning threshold (%)">
              <Input value={warnPct} onChange={(e) => setWarnPct(e.target.value)} type="number" min="10" max="99" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={hardStop} onChange={(e) => setHardStop(e.target.checked)} />
              Hard-stop cloud calls at 100% cap
            </label>
            <Button type="submit" disabled={busy === 'budget'}>Save budget policy</Button>
          </form>

          <div className="space-y-3 rounded-lg border border-border bg-card p-5">
            <h3 className="font-medium">Recent Token Ledger</h3>
            {ops.recentUsage.length === 0 ? (
              <EmptyState text="No model runs logged yet." />
            ) : (
              <div className="space-y-2">
                {ops.recentUsage.slice(0, 20).map((entry) => (
                  <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/50 p-2.5 text-xs">
                    <div>
                      <span className="font-medium">{entry.model}</span>{' '}
                      <span className="text-muted-foreground">({entry.surface} · {entry.provider})</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span>{entry.totalTokens.toLocaleString()} tok</span>
                      <Badge variant="outline">${entry.estimatedCostUsd.toFixed(5)}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === 'decisions' && ops && (
        <section className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <form onSubmit={handleAddDecision} className="space-y-3 rounded-lg border border-border bg-card p-5">
            <PanelTitle icon={GitBranch} title="Record Decision Trace" />
            <Field label="Title">
              <Input value={dTitle} onChange={(e) => setDTitle(e.target.value)} placeholder="e.g. Minimum enterprise contract floor" required />
            </Field>
            <Field label="Decision">
              <TextArea value={dDecision} onChange={(e) => setDDecision(e.target.value)} placeholder="What was decided?" rows={2} required />
            </Field>
            <Field label="Rationale (the why)">
              <TextArea value={dRationale} onChange={(e) => setDRationale(e.target.value)} placeholder="Why this over alternatives?" rows={2} />
            </Field>
            <Field label="Constraints / guardrails">
              <Input value={dConstraints} onChange={(e) => setDConstraints(e.target.value)} placeholder="Non-negotiables for agents to respect" />
            </Field>
            <Button type="submit" disabled={busy === 'decision'}>Save to Company Brain</Button>
          </form>

          <div className="space-y-3">
            {ops.decisionTraces.length === 0 ? (
              <EmptyState text="No decision traces recorded yet. Every decision logged here automatically steers Ask and Plans." />
            ) : (
              ops.decisionTraces.map((trace) => (
                <article key={trace.id} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-medium">{trace.title}</h3>
                      <p className="mt-1 text-sm">{trace.decision}</p>
                      {trace.rationale && <p className="mt-1 text-xs text-muted-foreground">Why: {trace.rationale}</p>}
                      {trace.constraints && <p className="mt-1 text-xs text-muted-foreground">Constraints: {trace.constraints}</p>}
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Delete decision trace"
                      onClick={async () => {
                        const updated = await removeDecisionTrace(trace.id);
                        setOps(updated);
                        setMessage('Decision trace removed.');
                      }}
                    >
                      <Trash className="h-4 w-4" />
                    </Button>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'heartbeats' && ops && (
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-border bg-card p-5">
            <PanelTitle icon={ClockCountdown} title="Scheduled Heartbeats & DLQ" />
            {ops.scheduledJobs.length === 0 ? (
              <EmptyState text="No scheduled background jobs yet. Create a daily or weekly Watchlist alert in Money to schedule one." />
            ) : (
              ops.scheduledJobs.map((job) => (
                <div key={job.id} className="rounded border border-border/50 p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{job.name}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={job.lastStatus === 'dlq' ? 'destructive' : 'outline'}>
                        {job.cadence} · {job.lastStatus}
                      </Badge>
                      {job.lastStatus === 'dlq' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            setOps(await retryScheduledJob(job.id));
                            setMessage('Job re-queued from DLQ.');
                          }}
                        >
                          Retry
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete scheduled job"
                        onClick={async () => {
                          setOps(await removeScheduledJob(job.id));
                        }}
                      >
                        <Trash className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  {job.dlqReason && <p className="mt-1 text-xs text-destructive">{job.dlqReason}</p>}
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-card p-5">
            <h3 className="font-medium">Immutable Execution Receipts</h3>
            {ops.receipts.length === 0 ? (
              <EmptyState text="No execution receipts yet." />
            ) : (
              ops.receipts.slice(0, 25).map((receipt) => (
                <div key={receipt.id} className="rounded border border-border/50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{receipt.toolName}</span>
                    <Badge variant="outline">{receipt.actor} · {receipt.status}</Badge>
                  </div>
                  <p className="mt-1 text-muted-foreground">{receipt.outputSummary}</p>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </DesktopPage>
  );
}
