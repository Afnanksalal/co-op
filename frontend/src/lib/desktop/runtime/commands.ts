'use client';

import type {
  BudgetPolicy,
  CreateDecisionTraceRequest,
  DecisionTrace,
  OpsOverview,
  SaveBudgetPolicyRequest,
  StageProposalRequest,
  StagedProposal,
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
      generatedAt: new Date(0).toISOString(),
      nodes: [],
      edges: [],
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
    return {
      proposals: [],
      receipts: [],
      budgetStatus: {
        monthKey: new Date().toISOString().slice(0, 7),
        spentUsd: 0,
        totalTokens: 0,
        runCount: 0,
        monthlyCapUsd: 25,
        warnThresholdPct: 80,
        hardStopEnabled: true,
        utilizationPct: 0,
        warningTriggered: false,
        hardStopped: false,
      },
      recentUsage: [],
      decisionTraces: [],
      scheduledJobs: [],
    };
  }
  return invokeDesktop<OpsOverview>('get_ops_overview');
}

export async function stageAgentProposal(request: StageProposalRequest): Promise<StagedProposal> {
  if (!isTauriRuntime()) throwDesktopOnly('Staging proposals');
  return invokeDesktop<StagedProposal>('stage_agent_proposal', { request });
}

export async function approveStagedProposal(proposalId: string): Promise<StagedProposal> {
  if (!isTauriRuntime()) throwDesktopOnly('Proposal execution');
  return invokeDesktop<StagedProposal>('approve_staged_proposal', { proposalId });
}

export async function rejectStagedProposal(proposalId: string): Promise<StagedProposal> {
  if (!isTauriRuntime()) throwDesktopOnly('Proposal rejection');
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

function throwDesktopOnly(feature: string): never {
  throw new Error(`Co-Op Desktop is required for ${feature.toLowerCase()}.`);
}

async function invokeDesktop<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}
