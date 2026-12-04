use serde::Deserialize;
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use crate::ops_store::{
    connectors::{delete_connector, get_connector, save_connector, update_connector_status, ActionConnector},
    decisions::{create_decision_trace, delete_decision_trace, NewDecisionTrace},
    ledger::save_budget_policy,
    load_ops_overview,
    proposals::{create_proposal, record_receipt, reject_proposal, NewProposal},
    schedules::{delete_scheduled_job, retry_dlq_job},
    BudgetPolicy, DecisionTrace, OpsOverview, StagedProposal,
};
use crate::providers::http_client;
use crate::storage::{load_or_create_state, require_usable_activation};

use super::{
    executor::approve_and_execute,
    scheduler::run_due_jobs_once,
    vault::{sync_vault_folder, VaultSyncResult},
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveConnectorRequest {
    pub name: String,
    pub kind: String,
    pub endpoint_url: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StageProposalRequest {
    pub run_id: Option<String>,
    pub tool_name: String,
    pub title: String,
    pub summary: String,
    pub risk_tier: Option<String>,
    pub payload_json: String,
    pub diff_preview: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveBudgetPolicyRequest {
    pub monthly_cap_usd: f64,
    pub warn_threshold_pct: u32,
    pub hard_stop_enabled: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateDecisionTraceRequest {
    pub title: String,
    pub decision: String,
    pub rationale: String,
    pub constraints: String,
    pub alternatives: String,
    pub owner: String,
    pub source_run_id: Option<String>,
}

#[tauri::command]
pub fn get_ops_overview(app: AppHandle) -> Result<OpsOverview, String> {
    load_ops_overview(&app)
}

#[tauri::command]
pub fn stage_agent_proposal(
    app: AppHandle,
    request: StageProposalRequest,
) -> Result<StagedProposal, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    let run_id = request
        .run_id
        .unwrap_or_else(|| format!("manual-{}", Uuid::new_v4()));
    let idempotency_key = format!("{}:{}:{}", run_id, request.tool_name, Uuid::new_v4());
    let proposal = create_proposal(
        &app,
        NewProposal {
            run_id: &run_id,
            tool_name: &request.tool_name,
            title: &request.title,
            summary: &request.summary,
            risk_tier: request.risk_tier.as_deref().unwrap_or("medium"),
            payload_json: &request.payload_json,
            diff_preview: &request.diff_preview,
            idempotency_key: &idempotency_key,
        },
    )?;
    let _ = app.emit("ops-updated", ());
    Ok(proposal)
}

#[tauri::command]
pub async fn approve_staged_proposal(
    app: AppHandle,
    proposal_id: String,
) -> Result<StagedProposal, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    let updated = approve_and_execute(&app, &proposal_id).await?;
    let _ = app.emit("ops-updated", ());
    Ok(updated)
}

#[tauri::command]
pub fn reject_staged_proposal(
    app: AppHandle,
    proposal_id: String,
) -> Result<StagedProposal, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    let updated = reject_proposal(&app, &proposal_id)?;
    let _ = app.emit("ops-updated", ());
    Ok(updated)
}

#[tauri::command]
pub fn save_ops_budget_policy(
    app: AppHandle,
    request: SaveBudgetPolicyRequest,
) -> Result<BudgetPolicy, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    save_budget_policy(
        &app,
        request.monthly_cap_usd,
        request.warn_threshold_pct,
        request.hard_stop_enabled,
    )
}

#[tauri::command]
pub fn save_decision_trace(
    app: AppHandle,
    request: CreateDecisionTraceRequest,
) -> Result<DecisionTrace, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    create_decision_trace(
        &app,
        NewDecisionTrace {
            title: &request.title,
            decision: &request.decision,
            rationale: &request.rationale,
            constraints: &request.constraints,
            alternatives: &request.alternatives,
            owner: &request.owner,
            source_run_id: request.source_run_id.as_deref(),
        },
    )
}

#[tauri::command]
pub fn remove_decision_trace(app: AppHandle, id: String) -> Result<OpsOverview, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    delete_decision_trace(&app, &id)?;
    load_ops_overview(&app)
}

#[tauri::command]
pub fn retry_scheduled_job(app: AppHandle, job_id: String) -> Result<OpsOverview, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    retry_dlq_job(&app, &job_id)?;
    load_ops_overview(&app)
}

#[tauri::command]
pub fn remove_scheduled_job(app: AppHandle, job_id: String) -> Result<OpsOverview, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    delete_scheduled_job(&app, &job_id)?;
    load_ops_overview(&app)
}

#[tauri::command]
pub async fn trigger_scheduler_tick(app: AppHandle) -> Result<usize, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    run_due_jobs_once(&app).await
}

#[tauri::command]
pub fn save_action_connector(
    app: AppHandle,
    request: SaveConnectorRequest,
) -> Result<ActionConnector, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    save_connector(&app, &request.name, &request.kind, &request.endpoint_url)
}

#[tauri::command]
pub fn remove_action_connector(app: AppHandle, id: String) -> Result<OpsOverview, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    delete_connector(&app, &id)?;
    load_ops_overview(&app)
}

#[tauri::command]
pub async fn test_action_connector(app: AppHandle, id: String) -> Result<OpsOverview, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    let connector =
        get_connector(&app, &id)?.ok_or_else(|| "Action connector not found.".to_string())?;
    let payload = if connector.kind == "slack" {
        serde_json::json!({ "text": "Co-Op Desktop connector test ping." })
    } else if connector.kind == "discord" {
        serde_json::json!({ "content": "Co-Op Desktop connector test ping." })
    } else {
        serde_json::json!({ "source": "co-op", "event": "connector_test", "connector": connector.name })
    };
    let res = http_client()?
        .post(&connector.endpoint_url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Connector ping failed: {e}"))?;
    let status = format!("HTTP {}", res.status().as_u16());
    let _ = update_connector_status(&app, &connector.id, &status);
    let _ = record_receipt(
        &app,
        None,
        "test_action_connector",
        "owner",
        &connector.name,
        &format!("Test ping returned {status}"),
        if res.status().is_success() { "ok" } else { "failed" },
    );
    if !res.status().is_success() {
        return Err(format!("Connector returned {status}"));
    }
    load_ops_overview(&app)
}

#[tauri::command]
pub async fn sync_local_vault(
    app: AppHandle,
    folder_path: String,
) -> Result<VaultSyncResult, String> {
    let state = load_or_create_state(&app)?;
    require_usable_activation(&state)?;
    sync_vault_folder(&app, &folder_path).await
}
