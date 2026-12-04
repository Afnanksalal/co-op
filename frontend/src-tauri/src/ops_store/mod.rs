pub mod connectors;
pub mod decisions;
pub mod ledger;
pub mod proposals;
pub mod schedules;
mod schema;

#[cfg(test)]
mod tests;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, time::Duration};
use tauri::{AppHandle, Manager};

const OPS_DB_FILE: &str = "ops.db";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StagedProposal {
    pub id: String,
    pub run_id: String,
    pub tool_name: String,
    pub title: String,
    pub summary: String,
    pub risk_tier: String,
    pub payload_json: String,
    pub diff_preview: String,
    pub status: String,
    pub idempotency_key: String,
    pub created_at: String,
    pub decided_at: Option<String>,
    pub executed_at: Option<String>,
    pub execution_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionReceipt {
    pub id: String,
    pub proposal_id: Option<String>,
    pub tool_name: String,
    pub actor: String,
    pub input_summary: String,
    pub output_summary: String,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUsageEntry {
    pub id: String,
    pub run_id: String,
    pub surface: String,
    pub provider: String,
    pub model: String,
    pub prompt_tokens: u64,
    pub completion_tokens: u64,
    pub total_tokens: u64,
    pub estimated_cost_usd: f64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetPolicy {
    pub monthly_cap_usd: f64,
    pub warn_threshold_pct: u32,
    pub hard_stop_enabled: bool,
    pub updated_at: String,
}

impl Default for BudgetPolicy {
    fn default() -> Self {
        Self {
            monthly_cap_usd: 25.0,
            warn_threshold_pct: 80,
            hard_stop_enabled: true,
            updated_at: chrono::Utc::now().to_rfc3339(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetStatus {
    pub month_key: String,
    pub spent_usd: f64,
    pub total_tokens: u64,
    pub run_count: u64,
    pub monthly_cap_usd: f64,
    pub warn_threshold_pct: u32,
    pub hard_stop_enabled: bool,
    pub utilization_pct: f64,
    pub warning_triggered: bool,
    pub hard_stopped: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DecisionTrace {
    pub id: String,
    pub title: String,
    pub decision: String,
    pub rationale: String,
    pub constraints: String,
    pub alternatives: String,
    pub owner: String,
    pub source_run_id: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledJob {
    pub id: String,
    pub name: String,
    pub job_type: String,
    pub cadence: String,
    pub interval_secs: i64,
    pub payload_json: String,
    pub enabled: bool,
    pub next_run_at: String,
    pub last_run_at: Option<String>,
    pub last_status: String,
    pub consecutive_failures: i64,
    pub dlq_reason: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpsOverview {
    pub proposals: Vec<StagedProposal>,
    pub receipts: Vec<ExecutionReceipt>,
    pub budget_status: BudgetStatus,
    pub recent_usage: Vec<TokenUsageEntry>,
    pub decision_traces: Vec<DecisionTrace>,
    pub scheduled_jobs: Vec<ScheduledJob>,
    pub connectors: Vec<connectors::ActionConnector>,
}

pub fn open_ops_store(app: &AppHandle) -> Result<Connection, String> {
    let path = ops_db_path(app)?;
    open_ops_store_at(&path)
}

pub(crate) fn open_ops_store_at(path: &PathBuf) -> Result<Connection, String> {
    let conn = Connection::open(path)
        .map_err(|error| format!("Failed to open local ops database: {error}"))?;
    conn.busy_timeout(Duration::from_secs(5))
        .map_err(|error| format!("Failed to configure ops database timeout: {error}"))?;
    schema::init_schema(&conn)?;
    Ok(conn)
}

fn ops_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Failed to resolve app data directory: {error}"))?;
    fs::create_dir_all(&dir)
        .map_err(|error| format!("Failed to create app data directory: {error}"))?;
    Ok(dir.join(OPS_DB_FILE))
}

pub fn load_ops_overview(app: &AppHandle) -> Result<OpsOverview, String> {
    let conn = open_ops_store(app)?;
    Ok(OpsOverview {
        proposals: proposals::list_proposals_with_conn(&conn, 100)?,
        receipts: proposals::list_receipts_with_conn(&conn, 100)?,
        budget_status: ledger::get_budget_status_with_conn(&conn)?,
        recent_usage: ledger::list_recent_usage_with_conn(&conn, 50)?,
        decision_traces: decisions::list_decisions_with_conn(&conn, 100)?,
        scheduled_jobs: schedules::list_jobs_with_conn(&conn, 100)?,
        connectors: connectors::list_connectors_with_conn(&conn, 100)?,
    })
}
