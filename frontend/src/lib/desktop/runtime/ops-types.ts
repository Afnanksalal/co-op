export interface StagedProposal {
  id: string;
  runId: string;
  toolName: string;
  title: string;
  summary: string;
  riskTier: 'low' | 'medium' | 'high' | string;
  payloadJson: string;
  diffPreview: string;
  status: 'pending' | 'approved' | 'executed' | 'rejected' | 'failed' | string;
  idempotencyKey: string;
  createdAt: string;
  decidedAt: string | null;
  executedAt: string | null;
  executionError: string | null;
}

export interface ExecutionReceipt {
  id: string;
  proposalId: string | null;
  toolName: string;
  actor: string;
  inputSummary: string;
  outputSummary: string;
  status: string;
  createdAt: string;
}

export interface TokenUsageEntry {
  id: string;
  runId: string;
  surface: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  createdAt: string;
}

export interface BudgetStatus {
  monthKey: string;
  spentUsd: number;
  totalTokens: number;
  runCount: number;
  monthlyCapUsd: number;
  warnThresholdPct: number;
  hardStopEnabled: boolean;
  utilizationPct: number;
  warningTriggered: boolean;
  hardStopped: boolean;
}

export interface BudgetPolicy {
  monthlyCapUsd: number;
  warnThresholdPct: number;
  hardStopEnabled: boolean;
  updatedAt: string;
}

export interface DecisionTrace {
  id: string;
  title: string;
  decision: string;
  rationale: string;
  constraints: string;
  alternatives: string;
  owner: string;
  sourceRunId: string | null;
  createdAt: string;
}

export interface ScheduledJob {
  id: string;
  name: string;
  jobType: string;
  cadence: string;
  intervalSecs: number;
  payloadJson: string;
  enabled: boolean;
  nextRunAt: string;
  lastRunAt: string | null;
  lastStatus: string;
  consecutiveFailures: number;
  dlqReason: string | null;
  createdAt: string;
}

export interface ActionConnector {
  id: string;
  name: string;
  kind: 'slack' | 'discord' | 'n8n' | 'mcp_http' | 'webhook' | string;
  endpointUrl: string;
  enabled: boolean;
  lastStatus: string | null;
  createdAt: string;
}

export interface SaveConnectorRequest {
  name: string;
  kind: string;
  endpointUrl: string;
}

export interface VaultSyncResult {
  folder: string;
  scannedFiles: number;
  indexedFiles: number;
  skippedFiles: number;
}

export interface OpsOverview {
  proposals: StagedProposal[];
  receipts: ExecutionReceipt[];
  budgetStatus: BudgetStatus;
  recentUsage: TokenUsageEntry[];
  decisionTraces: DecisionTrace[];
  scheduledJobs: ScheduledJob[];
  connectors: ActionConnector[];
}

export interface StageProposalRequest {
  runId?: string;
  toolName: string;
  title: string;
  summary: string;
  riskTier?: 'low' | 'medium' | 'high';
  payloadJson: string;
  diffPreview: string;
}

export interface SaveBudgetPolicyRequest {
  monthlyCapUsd: number;
  warnThresholdPct: number;
  hardStopEnabled: boolean;
}

export interface CreateDecisionTraceRequest {
  title: string;
  decision: string;
  rationale: string;
  constraints: string;
  alternatives: string;
  owner: string;
  sourceRunId?: string;
}
