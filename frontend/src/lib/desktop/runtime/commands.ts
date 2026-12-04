'use client';

import type {
  ActionConnector,
  BudgetPolicy,
  CreateDecisionTraceRequest,
  DecisionTrace,
  OpsOverview,
  SaveBudgetPolicyRequest,
  SaveConnectorRequest,
  StageProposalRequest,
  StagedProposal,
  VaultSyncResult,
} from './ops-types';
import { previewState } from './preview-state';
import type {
  ActivateLicenseRequest,
  AlertRequest,
  BookmarkRequest,
  BusinessToolResult,
  CampaignEmailRequest,
  CampaignRequest,
  CapTableRequest,
  ChatRequest,
  DesktopState,
  DiscoverLeadsRequest,
  DocumentRequest,
  IntegrationRequest,
  KnowledgeGraphSnapshot,
  LeadRequest,
  MemoryRequest,
  MemorySearchRequest,
  MemorySearchResult,
  ModelSettingsUpdate,
  PitchDeckRequest,
  ResearchRequest,
  ResearchRun,
  SearchRequest,
  SearchResult,
  StartupProfile,
  WorkflowRequest,
  WorkflowRun,
} from './types';

const webLockedState: DesktopState = {
  ...previewState,
  activation: null,
  isUsable: false,
};

function canUseBrowserPreview(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_TAURI === '1';
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ ||
    (window as unknown as { __TAURI__?: unknown }).__TAURI__
  );
}

export async function getActivationState(): Promise<DesktopState> {
  if (!isTauriRuntime()) return canUseBrowserPreview() ? previewState : webLockedState;
  return invokeDesktop<DesktopState>('get_activation_state');
}

export async function activateLicense(request: ActivateLicenseRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) {
    throw new Error('License activation must be completed inside Co-Op Desktop.');
  }
  return invokeDesktop<DesktopState>('activate_license', { request });
}

export async function refreshLicense(): Promise<DesktopState> {
  if (!isTauriRuntime()) {
    throw new Error('License refresh is only available inside Co-Op Desktop.');
  }
  return invokeDesktop<DesktopState>('heartbeat_license');
}

export async function clearActivation(): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Local activation');
  return invokeDesktop<DesktopState>('clear_activation');
}

export async function saveModelSettings(settings: ModelSettingsUpdate): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Model settings');
  return invokeDesktop<DesktopState>('save_model_settings', { settings });
}

export async function saveWorkspaceProfile(profile: StartupProfile): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Workspace profile');
  return invokeDesktop<DesktopState>('save_workspace_profile', { profile });
}

export async function runBusinessWorkflow(request: WorkflowRequest): Promise<WorkflowRun> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Business workflows run inside Co-Op Desktop because they use local models and local state.'
    );
  }
  return invokeDesktop<WorkflowRun>('run_business_workflow', { request });
}

export async function approveWorkflowRun(runId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Workflow approval');
  return invokeDesktop<DesktopState>('approve_workflow_run', { runId });
}

export async function rejectWorkflowRun(runId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Workflow rejection');
  return invokeDesktop<DesktopState>('reject_workflow_run', { runId });
}

export async function runAgentChat(request: ChatRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throw new Error('Agent chat runs inside Co-Op Desktop.');
  return invokeDesktop<DesktopState>('run_agent_chat', { request });
}

export async function cancelChat(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invokeDesktop<void>('cancel_chat');
}

export async function deleteChatSession(sessionId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Chat deletion');
  return invokeDesktop<DesktopState>('delete_chat_session', { sessionId });
}

export async function pinChatSession(sessionId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Chat pinning');
  return invokeDesktop<DesktopState>('pin_chat_session', { sessionId });
}

export async function addKnowledgeDocument(request: DocumentRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Knowledge documents');
  return invokeDesktop<DesktopState>('add_knowledge_document', { request });
}

export async function searchKnowledge(request: SearchRequest): Promise<SearchResult[]> {
  if (!isTauriRuntime()) throwDesktopOnly('Knowledge search');
  return invokeDesktop<SearchResult[]>('search_knowledge', { request });
}

export async function saveBusinessMemory(request: MemoryRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Memory');
  return invokeDesktop<DesktopState>('save_business_memory', { request });
}

export async function searchBusinessMemory(
  request: MemorySearchRequest
): Promise<MemorySearchResult[]> {
  if (!isTauriRuntime()) throwDesktopOnly('Memory search');
  return invokeDesktop<MemorySearchResult[]>('search_business_memory', { request });
}

export async function getKnowledgeGraph(): Promise<KnowledgeGraphSnapshot> {
  if (!isTauriRuntime()) {
    return {
      generatedAt: new Date().toISOString(),
      nodes: [
        { id: 'n-company', label: 'Sample Company', nodeType: 'company', summary: 'B2B customer operations workspace ($18k MRR, 42 active customers).' },
        { id: 'n-doc-1', label: 'Pricing & Margin SOP', nodeType: 'document', summary: 'Minimum $49/seat annual floor; no custom discounting below 10 seats.' },
        { id: 'n-doc-2', label: 'Onboarding Playbook', nodeType: 'document', summary: '3-step activation checklist driving 84% week-1 retention.' },
        { id: 'n-doc-3', label: 'Competitor Teardown', nodeType: 'document', summary: 'Comparison against Notion AI, ClickUp Brain, and Attio.' },
        { id: 'n-mem-1', label: 'Pricing Floor Decision', nodeType: 'memory', summary: 'Locked $49/seat minimum to protect support gross margin.' },
        { id: 'n-mem-2', label: 'Local-First Boundary', nodeType: 'memory', summary: 'Customer files and prompts never leave the desktop machine.' },
        { id: 'n-lead-1', label: 'Northstar Ops', nodeType: 'lead', summary: 'High-fit B2B service agency (88% fit, contactable).' },
        { id: 'n-lead-2', label: 'Kestrel Field Services', nodeType: 'lead', summary: 'Mid-market field ops team evaluating workflow automation.' },
        { id: 'n-wf-1', label: '30-Day Pipeline Plan', nodeType: 'workflow', summary: 'Focus on onboarding fixes and 18 high-fit prospect follow-ups.' },
        { id: 'n-camp-1', label: 'Q2 Founder Outbound', nodeType: 'campaign', summary: 'AI-personalized outreach targeting owner-led service firms.' },
        { id: 'n-alert-1', label: 'Competitor Pricing Watch', nodeType: 'alert', summary: 'Daily scheduled heartbeat scanning competitor tier changes.' },
      ],
      edges: [
        { id: 'e1', source: 'n-company', target: 'n-doc-1', relationship: 'owns', weight: 1 },
        { id: 'e2', source: 'n-company', target: 'n-doc-2', relationship: 'owns', weight: 1 },
        { id: 'e3', source: 'n-company', target: 'n-doc-3', relationship: 'owns', weight: 1 },
        { id: 'e4', source: 'n-company', target: 'n-mem-1', relationship: 'decided', weight: 1 },
        { id: 'e5', source: 'n-company', target: 'n-mem-2', relationship: 'decided', weight: 1 },
        { id: 'e6', source: 'n-company', target: 'n-wf-1', relationship: 'executed', weight: 1 },
        { id: 'e7', source: 'n-company', target: 'n-camp-1', relationship: 'runs', weight: 1 },
        { id: 'e8', source: 'n-company', target: 'n-alert-1', relationship: 'monitors', weight: 1 },
        { id: 'e9', source: 'n-doc-1', target: 'n-mem-1', relationship: 'enforces', weight: 0.9 },
        { id: 'e10', source: 'n-camp-1', target: 'n-lead-1', relationship: 'targets', weight: 0.85 },
        { id: 'e11', source: 'n-camp-1', target: 'n-lead-2', relationship: 'targets', weight: 0.8 },
        { id: 'e12', source: 'n-wf-1', target: 'n-doc-2', relationship: 'references', weight: 0.8 },
        { id: 'e13', source: 'n-alert-1', target: 'n-doc-3', relationship: 'updates', weight: 0.75 },
      ],
    };
  }
  return invokeDesktop<KnowledgeGraphSnapshot>('get_knowledge_graph');
}

export async function runResearchQuery(request: ResearchRequest): Promise<ResearchRun> {
  if (!isTauriRuntime()) throw new Error('Research runs inside Co-Op Desktop.');
  return invokeDesktop<ResearchRun>('run_research_query', { request });
}

export async function createLead(request: LeadRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Lead management');
  return invokeDesktop<DesktopState>('create_lead', { request });
}

export async function discoverLeads(request: DiscoverLeadsRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throw new Error('Lead discovery runs inside Co-Op Desktop.');
  return invokeDesktop<DesktopState>('discover_leads', { request });
}

export async function createCampaign(request: CampaignRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Campaign management');
  return invokeDesktop<DesktopState>('create_campaign', { request });
}

export async function generateCampaignEmails(request: CampaignEmailRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throw new Error('Email generation runs inside Co-Op Desktop.');
  return invokeDesktop<DesktopState>('generate_campaign_emails', { request });
}

export async function sendCampaignEmails(request: CampaignEmailRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throw new Error('Campaign sending runs inside Co-Op Desktop.');
  return invokeDesktop<DesktopState>('send_campaign_emails', { request });
}

export async function updateCampaignEmail(
  emailId: string,
  subject: string,
  body: string
): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Email editing');
  return invokeDesktop<DesktopState>('update_campaign_email', { emailId, subject, body });
}

export async function sendSingleCampaignEmail(
  emailId: string,
  dryRun: boolean
): Promise<DesktopState> {
  if (!isTauriRuntime()) throw new Error('Email sending runs inside Co-Op Desktop.');
  return invokeDesktop<DesktopState>('send_single_campaign_email', { emailId, dryRun });
}

export async function saveAlert(request: AlertRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Alerts');
  return invokeDesktop<DesktopState>('save_alert', { request });
}

export async function runAlertNow(alertId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throw new Error('Alerts run inside Co-Op Desktop.');
  return invokeDesktop<DesktopState>('run_alert_now', { alertId });
}

export async function analyzePitchDeck(request: PitchDeckRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throw new Error('Pitch analysis runs inside Co-Op Desktop.');
  return invokeDesktop<DesktopState>('analyze_pitch_deck', { request });
}

export async function saveCapTable(request: CapTableRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Cap tables');
  return invokeDesktop<DesktopState>('save_cap_table', { request });
}

export async function runCalculator(
  toolType: string,
  values: number[]
): Promise<BusinessToolResult> {
  if (!isTauriRuntime()) throw new Error('Calculators run inside Co-Op Desktop.');
  return invokeDesktop<BusinessToolResult>('run_calculator', { toolType, values });
}

export async function saveBookmark(request: BookmarkRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Bookmarks');
  return invokeDesktop<DesktopState>('save_bookmark', { request });
}

export async function saveIntegration(request: IntegrationRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Integrations');
  return invokeDesktop<DesktopState>('save_integration', { request });
}

export async function acknowledgeLocalWarning(): Promise<DesktopState> {
  if (!isTauriRuntime()) return getActivationState();
  return invokeDesktop<DesktopState>('acknowledge_local_warning');
}

export async function updateLead(leadId: string, request: LeadRequest): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Prospect editing');
  return invokeDesktop<DesktopState>('update_lead', { leadId, request });
}

export async function deleteLead(leadId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Prospect deletion');
  return invokeDesktop<DesktopState>('delete_lead', { leadId });
}

export async function deleteAlert(alertId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Alert deletion');
  return invokeDesktop<DesktopState>('delete_alert', { alertId });
}

export async function deleteCapTable(capTableId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Cap table deletion');
  return invokeDesktop<DesktopState>('delete_cap_table', { capTableId });
}

export async function deletePitchDeck(pitchDeckId: string): Promise<DesktopState> {
  if (!isTauriRuntime()) throwDesktopOnly('Pitch review deletion');
  return invokeDesktop<DesktopState>('delete_pitch_deck', { pitchDeckId });
}

export async function getOpsOverview(): Promise<OpsOverview> {
  if (!isTauriRuntime()) {
    const now = new Date().toISOString();
    return {
      proposals: [
        {
          id: 'prop-preview-1',
          runId: 'chat-preview-1',
          toolName: 'upsert_lead',
          title: 'Add Northstar Ops to prospects',
          summary: 'High-fit B2B service operator surfaced from Q2 outreach discussion.',
          riskTier: 'medium',
          payloadJson: '{"name":"Arjun Mehta","company":"Northstar Ops","email":"arjun@northstarops.io"}',
          diffPreview: '+ Lead: Arjun Mehta (Northstar Ops)\n+ Email: arjun@northstarops.io',
          status: 'pending',
          idempotencyKey: 'preview-1',
          createdAt: now,
          decidedAt: null,
          executedAt: null,
          executionError: null,
        },
        {
          id: 'prop-preview-2',
          runId: 'run-preview-1',
          toolName: 'create_watchlist_alert',
          title: 'Monitor Attio & Notion AI pricing weekly',
          summary: 'Scheduled weekly heartbeat to detect competitor packaging changes.',
          riskTier: 'low',
          payloadJson: '{"name":"Competitor Pricing Watch","query":"Attio Notion AI pricing changes","cadence":"weekly"}',
          diffPreview: '+ Alert: Competitor Pricing Watch (weekly)',
          status: 'pending',
          idempotencyKey: 'preview-2',
          createdAt: now,
          decidedAt: null,
          executedAt: null,
          executionError: null,
        },
      ],
      receipts: [
        {
          id: 'rcpt-1',
          proposalId: null,
          toolName: 'approve_workflow_run',
          actor: 'owner',
          inputSummary: '30-day customer pipeline plan',
          outputSummary: 'Approved plan and committed to local business memory.',
          status: 'executed',
          createdAt: now,
        },
        {
          id: 'rcpt-2',
          proposalId: null,
          toolName: 'watchlist_alert',
          actor: 'scheduler',
          inputSummary: 'Competitor Pricing Watch',
          outputSummary: 'Completed daily scan with 3 verified sources.',
          status: 'ok',
          createdAt: now,
        },
      ],
      budgetStatus: {
        monthKey: now.slice(0, 7),
        spentUsd: 4.82,
        totalTokens: 284_500,
        runCount: 7,
        monthlyCapUsd: 25,
        warnThresholdPct: 80,
        hardStopEnabled: true,
        utilizationPct: 19.3,
        warningTriggered: false,
        hardStopped: false,
      },
      recentUsage: [
        { id: 'u7', runId: 'r7', surface: 'workflow', provider: 'openai_compatible', model: 'gpt-4.1-mini', promptTokens: 32000, completionTokens: 8400, totalTokens: 40400, estimatedCostUsd: 0.94, createdAt: now },
        { id: 'u6', runId: 'r6', surface: 'chat', provider: 'openai_compatible', model: 'gpt-4.1-mini', promptTokens: 21000, completionTokens: 6100, totalTokens: 27100, estimatedCostUsd: 0.62, createdAt: now },
        { id: 'u5', runId: 'r5', surface: 'research', provider: 'openai_compatible', model: 'gpt-4.1-mini', promptTokens: 48000, completionTokens: 11200, totalTokens: 59200, estimatedCostUsd: 1.18, createdAt: now },
        { id: 'u4', runId: 'r4', surface: 'outreach', provider: 'ollama', model: 'llama3.1', promptTokens: 18500, completionTokens: 4900, totalTokens: 23400, estimatedCostUsd: 0, createdAt: now },
        { id: 'u3', runId: 'r3', surface: 'chat', provider: 'openai_compatible', model: 'gpt-4.1-mini', promptTokens: 29000, completionTokens: 7800, totalTokens: 36800, estimatedCostUsd: 0.78, createdAt: now },
        { id: 'u2', runId: 'r2', surface: 'workflow', provider: 'openai_compatible', model: 'gpt-4.1-mini', promptTokens: 41000, completionTokens: 9600, totalTokens: 50600, estimatedCostUsd: 0.85, createdAt: now },
        { id: 'u1', runId: 'r1', surface: 'research', provider: 'openai_compatible', model: 'gpt-4.1-mini', promptTokens: 38000, completionTokens: 9000, totalTokens: 47000, estimatedCostUsd: 0.45, createdAt: now },
      ],
      decisionTraces: [
        {
          id: 'dt-1',
          title: 'Minimum $49/seat annual floor',
          decision: 'No custom discounts below $49/seat annual on Team plans.',
          rationale: 'Protects gross margin and keeps onboarding high-touch.',
          constraints: 'Never propose free team seats in outbound drafts.',
          alternatives: 'Usage-based credits',
          owner: 'Founder',
          sourceRunId: 'run-preview-1',
          createdAt: now,
        },
        {
          id: 'dt-2',
          title: 'Local-first privacy boundary',
          decision: 'Keep all company files, prompts, and run history strictly on-device.',
          rationale: 'Core trust moat for owner-led B2B operators.',
          constraints: 'Cloud backend handles licensing only.',
          alternatives: 'Hosted multi-tenant workspace',
          owner: 'Founder',
          sourceRunId: null,
          createdAt: now,
        },
      ],
      scheduledJobs: [
        {
          id: 'job-1',
          name: 'Competitor Pricing Watch',
          jobType: 'watchlist_alert',
          cadence: 'daily',
          intervalSecs: 86400,
          payloadJson: '{"alertId":"alert-1"}',
          enabled: true,
          nextRunAt: now,
          lastRunAt: now,
          lastStatus: 'ok',
          consecutiveFailures: 0,
          dlqReason: null,
          createdAt: now,
        },
      ],
      connectors: [
        {
          id: 'conn-1',
          name: '#founders Slack',
          kind: 'slack',
          endpointUrl: 'https://hooks.slack.com/services/T000/B000/XXXX',
          enabled: true,
          lastStatus: 'HTTP 200',
          createdAt: now,
        },
        {
          id: 'conn-2',
          name: 'n8n CRM Sync',
          kind: 'n8n',
          endpointUrl: 'https://n8n.example.com/webhook/coop-leads',
          enabled: true,
          lastStatus: 'HTTP 200',
          createdAt: now,
        },
      ],
    };
  }
  return invokeDesktop<OpsOverview>('get_ops_overview');
}

export async function stageAgentProposal(request: StageProposalRequest): Promise<StagedProposal> {
  if (!isTauriRuntime()) throwDesktopOnly('Staging proposals');
  return invokeDesktop<StagedProposal>('stage_agent_proposal', { request });
}

export async function approveStagedProposal(proposalId: string): Promise<StagedProposal> {
  if (!isTauriRuntime()) {
    return {
      id: proposalId,
      runId: 'preview',
      toolName: 'preview',
      title: 'Preview action',
      summary: 'Approved in browser preview.',
      riskTier: 'low',
      payloadJson: '{}',
      diffPreview: '',
      status: 'executed',
      idempotencyKey: proposalId,
      createdAt: new Date().toISOString(),
      decidedAt: new Date().toISOString(),
      executedAt: new Date().toISOString(),
      executionError: null,
    };
  }
  return invokeDesktop<StagedProposal>('approve_staged_proposal', { proposalId });
}

export async function rejectStagedProposal(proposalId: string): Promise<StagedProposal> {
  if (!isTauriRuntime()) {
    return {
      id: proposalId,
      runId: 'preview',
      toolName: 'preview',
      title: 'Preview action',
      summary: 'Rejected in browser preview.',
      riskTier: 'low',
      payloadJson: '{}',
      diffPreview: '',
      status: 'rejected',
      idempotencyKey: proposalId,
      createdAt: new Date().toISOString(),
      decidedAt: new Date().toISOString(),
      executedAt: null,
      executionError: null,
    };
  }
  return invokeDesktop<StagedProposal>('reject_staged_proposal', { proposalId });
}

export async function saveOpsBudgetPolicy(request: SaveBudgetPolicyRequest): Promise<BudgetPolicy> {
  if (!isTauriRuntime()) throwDesktopOnly('Budget caps');
  return invokeDesktop<BudgetPolicy>('save_ops_budget_policy', { request });
}

export async function saveDecisionTrace(
  request: CreateDecisionTraceRequest
): Promise<DecisionTrace> {
  if (!isTauriRuntime()) throwDesktopOnly('Decision traces');
  return invokeDesktop<DecisionTrace>('save_decision_trace', { request });
}

export async function removeDecisionTrace(id: string): Promise<OpsOverview> {
  if (!isTauriRuntime()) throwDesktopOnly('Decision traces');
  return invokeDesktop<OpsOverview>('remove_decision_trace', { id });
}

export async function retryScheduledJob(jobId: string): Promise<OpsOverview> {
  if (!isTauriRuntime()) throwDesktopOnly('Scheduled jobs');
  return invokeDesktop<OpsOverview>('retry_scheduled_job', { jobId });
}

export async function removeScheduledJob(jobId: string): Promise<OpsOverview> {
  if (!isTauriRuntime()) throwDesktopOnly('Scheduled jobs');
  return invokeDesktop<OpsOverview>('remove_scheduled_job', { jobId });
}

export async function triggerSchedulerTick(): Promise<number> {
  if (!isTauriRuntime()) throwDesktopOnly('Heartbeat scheduler');
  return invokeDesktop<number>('trigger_scheduler_tick');
}

export async function saveActionConnector(
  request: SaveConnectorRequest
): Promise<ActionConnector> {
  if (!isTauriRuntime()) throwDesktopOnly('Action connectors');
  return invokeDesktop<ActionConnector>('save_action_connector', { request });
}

export async function removeActionConnector(id: string): Promise<OpsOverview> {
  if (!isTauriRuntime()) throwDesktopOnly('Action connectors');
  return invokeDesktop<OpsOverview>('remove_action_connector', { id });
}

export async function testActionConnector(id: string): Promise<OpsOverview> {
  if (!isTauriRuntime()) throwDesktopOnly('Action connectors');
  return invokeDesktop<OpsOverview>('test_action_connector', { id });
}

export async function syncLocalVault(folderPath: string): Promise<VaultSyncResult> {
  if (!isTauriRuntime()) throwDesktopOnly('Local vault sync');
  return invokeDesktop<VaultSyncResult>('sync_local_vault', { folderPath });
}

function throwDesktopOnly(feature: string): never {
  throw new Error(`Co-Op Desktop is required for ${feature.toLowerCase()}.`);
}

async function invokeDesktop<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}
