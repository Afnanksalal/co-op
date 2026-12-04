'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle,
  ClockCountdown,
  GitBranch,
  Play,
  PlugsConnected,
  Plus,
  Receipt,
  Sliders,
  Trash,
  X,
} from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  approveStagedProposal,
  getOpsOverview,
  rejectStagedProposal,
  removeActionConnector,
  removeDecisionTrace,
  removeScheduledJob,
  retryScheduledJob,
  saveActionConnector,
  saveDecisionTrace,
  saveOpsBudgetPolicy,
  testActionConnector,
  triggerSchedulerTick,
  type OpsOverview,
} from '@/lib/desktop/runtime';
import { DesktopPage, EmptyState, Field, SelectField, TextArea } from '../shared';
import { errorMessage } from '../utils';
import { DonutChart } from '../viz/donut-chart';
import { Sparkline } from '../viz/sparkline';

type OpsTab = 'approvals' | 'budget' | 'decisions' | 'heartbeats' | 'connectors';

export function OperationsPanel({
  refreshWorkspace,
  setError,
  setMessage,
}: {
  refreshWorkspace: () => Promise<void>;
  setError: (value: string) => void;
  setMessage: (value: string) => void;
}) {
  const [tab, setTab] = useState<OpsTab>('approvals');
  const [ops, setOps] = useState<OpsOverview | null>(null);
  const [busy, setBusy] = useState('');
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [showDecisionForm, setShowDecisionForm] = useState(false);
  const [showConnectorForm, setShowConnectorForm] = useState(false);

  const [cName, setCName] = useState('');
  const [cKind, setCKind] = useState('slack');
  const [cUrl, setCUrl] = useState('');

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
      setError(errorMessage(err, 'Failed to load operations'));
    }
  }

  useEffect(() => {
    void loadOps();
  }, []);

  async function handleProposal(action: 'approve' | 'reject', id: string) {
    setBusy(`${action}:${id}`);
    setError('');
    try {
      const updated =
        action === 'approve'
          ? await approveStagedProposal(id)
          : await rejectStagedProposal(id);
      setMessage(action === 'approve' ? 'Executed.' : 'Rejected.');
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
      await refreshWorkspace();
    } catch (err) {
      setError(errorMessage(err, `Failed to ${action}`));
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
      setShowBudgetForm(false);
      setMessage('Saved.');
    } catch (err) {
      setError(errorMessage(err, 'Failed to save cap'));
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
      setShowDecisionForm(false);
      await loadOps();
      setMessage('Saved.');
    } catch (err) {
      setError(errorMessage(err, 'Failed to save decision'));
    } finally {
      setBusy('');
    }
  }

  const pendingCount = ops?.proposals.filter((p) => p.status === 'pending').length ?? 0;
  const tabs: { id: OpsTab; label: string }[] = [
    { id: 'approvals', label: pendingCount > 0 ? `Queue (${pendingCount})` : 'Queue' },
    { id: 'connectors', label: 'Connectors' },
    { id: 'budget', label: 'Budget' },
    { id: 'decisions', label: 'Decisions' },
    { id: 'heartbeats', label: 'Jobs' },
  ];

  return (
    <DesktopPage>
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-1 rounded-lg border border-border/70 bg-muted/40 p-1">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-7 rounded-md px-3 text-xs font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {tab === 'budget' && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => setShowBudgetForm((v) => !v)}
              >
                {showBudgetForm ? <X className="h-3.5 w-3.5" /> : <Sliders className="h-3.5 w-3.5" />}
                {showBudgetForm ? 'Close' : 'Edit cap'}
              </Button>
            )}
            {tab === 'connectors' && (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => setShowConnectorForm((v) => !v)}
              >
                {showConnectorForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {showConnectorForm ? 'Close' : 'New'}
              </Button>
            )}
            {tab === 'decisions' && (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs"
                onClick={() => setShowDecisionForm((v) => !v)}
              >
                {showDecisionForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {showDecisionForm ? 'Close' : 'New'}
              </Button>
            )}
            {tab === 'heartbeats' && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 px-3 text-xs"
                disabled={busy === 'tick'}
                onClick={async () => {
                  setBusy('tick');
                  try {
                    const ran = await triggerSchedulerTick();
                    await Promise.all([loadOps(), refreshWorkspace()]);
                    setMessage(ran > 0 ? `Ran ${ran} job(s).` : 'Nothing due.');
                  } catch (err) {
                    setError(errorMessage(err, 'Run failed'));
                  } finally {
                    setBusy('');
                  }
                }}
              >
                <Play className="h-3.5 w-3.5" />
                Run
              </Button>
            )}
          </div>
        </div>

        {tab === 'approvals' && (
          <section className="space-y-3">
            {!ops || ops.proposals.length === 0 ? (
              <EmptyState
                icon={CheckCircle}
                title="Queue is clear"
                text="Proposed actions from Ask or Copilot appear here for 1-click approval."
              />
            ) : (
              ops.proposals.map((item) => (
                <article key={item.id} className="coop-surface rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-medium">{item.title}</h3>
                        <Badge variant="outline">{item.status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{item.summary}</p>
                    </div>
                    {(item.status === 'pending' || item.status === 'failed') && (
                      <div className="flex shrink-0 gap-2">
                        <Button
                          size="sm"
                          className="h-8 px-3 text-xs"
                          disabled={Boolean(busy)}
                          onClick={() => void handleProposal('approve', item.id)}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 px-3 text-xs"
                          disabled={Boolean(busy)}
                          onClick={() => void handleProposal('reject', item.id)}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                  {item.diffPreview && (
                    <pre className="mt-3 overflow-x-auto rounded-lg bg-muted/50 p-3 font-mono text-xs">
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

        {tab === 'connectors' && ops && (
          <section className="space-y-4">
            {showConnectorForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy('connector');
                  setError('');
                  try {
                    await saveActionConnector({ name: cName, kind: cKind, endpointUrl: cUrl });
                    setCName('');
                    setCUrl('');
                    setShowConnectorForm(false);
                    await loadOps();
                    setMessage('Connector saved.');
                  } catch (err) {
                    setError(errorMessage(err, 'Failed to save connector'));
                  } finally {
                    setBusy('');
                  }
                }}
                className="coop-surface space-y-3 rounded-xl p-5"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name" value={cName} onChange={setCName} placeholder="e.g. #founders Slack" />
                  <SelectField
                    label="Type"
                    value={cKind}
                    onChange={setCKind}
                    options={['slack', 'discord', 'n8n', 'mcp_http', 'webhook']}
                    labels={{
                      slack: 'Slack Webhook',
                      discord: 'Discord Webhook',
                      n8n: 'n8n / Zapier / Make',
                      mcp_http: 'MCP HTTP Endpoint',
                      webhook: 'Generic Webhook',
                    }}
                  />
                </div>
                <Field
                  label="Endpoint URL (HTTPS or localhost)"
                  value={cUrl}
                  onChange={setCUrl}
                  placeholder="https://hooks.slack.com/services/..."
                />
                <Button
                  type="submit"
                  size="sm"
                  className="h-8 px-4 text-xs"
                  disabled={busy === 'connector' || !cName.trim() || !cUrl.trim()}
                >
                  Save
                </Button>
              </form>
            )}

            {(ops.connectors ?? []).length === 0 ? (
              <EmptyState
                icon={PlugsConnected}
                title="No connectors yet"
                text="Connect Slack, Discord, n8n, Zapier, or an HTTP MCP endpoint so approved actions execute outside Co-Op."
              />
            ) : (
              <div className="space-y-2.5">
                {ops.connectors.map((conn) => (
                  <article
                    key={conn.id}
                    className="coop-surface flex flex-wrap items-center justify-between gap-3 rounded-xl p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-sm font-medium">{conn.name}</h3>
                        <Badge variant="outline">{conn.kind}</Badge>
                        {conn.lastStatus && <Badge variant="secondary">{conn.lastStatus}</Badge>}
                      </div>
                      <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                        {conn.endpointUrl}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 px-3 text-xs"
                        disabled={busy === `test:${conn.id}`}
                        onClick={async () => {
                          setBusy(`test:${conn.id}`);
                          setError('');
                          try {
                            setOps(await testActionConnector(conn.id));
                            setMessage('Ping succeeded.');
                          } catch (err) {
                            setError(errorMessage(err, 'Connector ping failed'));
                          } finally {
                            setBusy('');
                          }
                        }}
                      >
                        Test
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        aria-label="Delete connector"
                        onClick={async () => {
                          setOps(await removeActionConnector(conn.id));
                          setMessage('Removed.');
                        }}
                      >
                        <Trash className="h-4 w-4" />
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'budget' && ops && (
          <section className="space-y-4">
            <div className="coop-surface rounded-xl p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-muted-foreground">{ops.budgetStatus.monthKey}</span>
                <span className="font-mono text-lg font-semibold tabular-nums">
                  ${ops.budgetStatus.spentUsd.toFixed(4)}{' '}
                  <span className="text-sm font-normal text-muted-foreground">
                    / ${ops.budgetStatus.monthlyCapUsd.toFixed(2)}
                  </span>
                </span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full ${ops.budgetStatus.hardStopped ? 'bg-destructive' : 'bg-foreground'}`}
                  style={{ width: `${Math.min(100, ops.budgetStatus.utilizationPct)}%` }}
                />
              </div>
              <div className="mt-5">
                <Sparkline
                  data={[...ops.recentUsage]
                    .reverse()
                    .map((u, idx) => ({
                      label: `#${idx + 1} · ${u.surface}`,
                      value: u.totalTokens,
                      detail: `$${u.estimatedCostUsd.toFixed(5)}`,
                    }))}
                  formatValue={(v) => `${Math.round(v).toLocaleString()} tok`}
                  emptyText="No cloud spend yet (Ollama runs free)."
                  height={120}
                />
              </div>
            </div>

            {showBudgetForm && (
              <form onSubmit={handleSaveBudget} className="coop-surface space-y-4 rounded-xl p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Monthly cap (USD)" type="number" value={capUsd} onChange={setCapUsd} />
                  <Field label="Warning (%)" type="number" value={warnPct} onChange={setWarnPct} />
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={hardStop}
                    onChange={(e) => setHardStop(e.target.checked)}
                  />
                  Stop cloud calls at 100% cap
                </label>
                <Button type="submit" size="sm" className="h-8 px-4 text-xs" disabled={busy === 'budget'}>
                  Save
                </Button>
              </form>
            )}

            {ops.recentUsage.length > 0 && (
              <div className="coop-surface rounded-xl p-5">
                <DonutChart
                  centerLabel="Runs"
                  centerValue={String(ops.recentUsage.length)}
                  slices={Object.entries(
                    ops.recentUsage.reduce<Record<string, number>>((acc, item) => {
                      acc[item.surface] = (acc[item.surface] ?? 0) + item.totalTokens;
                      return acc;
                    }, {})
                  ).map(([surface, tokens], idx) => ({
                    label: surface,
                    value: tokens,
                    color: ['#18181b', '#2563eb', '#059669', '#d97706', '#7c3aed'][idx % 5],
                    detail: `${tokens.toLocaleString()} tok`,
                  }))}
                />
              </div>
            )}
          </section>
        )}

        {tab === 'decisions' && ops && (
          <section className="space-y-4">
            {showDecisionForm && (
              <form onSubmit={handleAddDecision} className="coop-surface space-y-3 rounded-xl p-5">
                <Field label="Title" value={dTitle} onChange={setDTitle} placeholder="e.g. Pricing floor" />
                <TextArea label="Decision" value={dDecision} onChange={setDDecision} minHeight="min-h-16" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Why" value={dRationale} onChange={setDRationale} />
                  <Field label="Constraints" value={dConstraints} onChange={setDConstraints} />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  className="h-8 px-4 text-xs"
                  disabled={busy === 'decision' || !dTitle.trim() || !dDecision.trim()}
                >
                  Save
                </Button>
              </form>
            )}

            {ops.decisionTraces.length === 0 ? (
              <EmptyState
                icon={GitBranch}
                title="No decisions yet"
                text="Log key decisions and constraints so Ask and Plans stay aligned."
              />
            ) : (
              <div className="space-y-2.5">
                {ops.decisionTraces.map((trace) => (
                  <article key={trace.id} className="coop-surface flex items-start justify-between gap-3 rounded-xl p-4">
                    <div>
                      <h3 className="text-sm font-medium">{trace.title}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">{trace.decision}</p>
                      {trace.rationale && (
                        <p className="mt-1 text-xs text-muted-foreground">Why: {trace.rationale}</p>
                      )}
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      aria-label="Delete"
                      onClick={async () => {
                        setOps(await removeDecisionTrace(trace.id));
                        setMessage('Removed.');
                      }}
                    >
                      <Trash className="h-3.5 w-3.5" />
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'heartbeats' && ops && (
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="coop-surface space-y-3 rounded-xl p-5">
              <p className="text-xs font-medium text-muted-foreground">Scheduled jobs</p>
              {ops.scheduledJobs.length === 0 ? (
                <EmptyState
                  icon={ClockCountdown}
                  title="No jobs"
                  text="Daily or weekly watchlist alerts run here automatically."
                />
              ) : (
                ops.scheduledJobs.map((job) => (
                  <div key={job.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/50 p-3 text-xs">
                    <span className="truncate font-medium">{job.name}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={job.lastStatus === 'dlq' ? 'destructive' : 'outline'}>
                        {job.cadence}
                      </Badge>
                      {job.lastStatus === 'dlq' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={async () => setOps(await retryScheduledJob(job.id))}
                        >
                          Retry
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        aria-label="Delete"
                        onClick={async () => setOps(await removeScheduledJob(job.id))}
                      >
                        <Trash className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="coop-surface space-y-3 rounded-xl p-5">
              <p className="text-xs font-medium text-muted-foreground">Receipts</p>
              {ops.receipts.length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title="No receipts"
                  text="Executed approvals and jobs leave an audit receipt here."
                />
              ) : (
                ops.receipts.slice(0, 15).map((receipt) => (
                  <div key={receipt.id} className="rounded-lg border border-border/50 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{receipt.toolName}</span>
                      <Badge variant="outline">{receipt.status}</Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground">{receipt.outputSummary}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        )}
      </div>
    </DesktopPage>
  );
}
