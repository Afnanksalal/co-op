use chrono::Utc;
use serde::Deserialize;
use tauri::AppHandle;
use uuid::Uuid;

use crate::ops_store::{
    connectors::{get_connector, update_connector_status},
    decisions::{create_decision_trace, NewDecisionTrace},
    proposals::{
        get_proposal, mark_proposal_executed, mark_proposal_failed, record_receipt,
    },
    schedules::upsert_scheduled_job,
    StagedProposal,
};
use crate::providers::http_client;
use crate::storage::{load_or_create_state, save_state};
use crate::types::{Alert, Lead};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpsertLeadPayload {
    name: String,
    #[serde(default)]
    company: String,
    #[serde(default)]
    email: String,
    #[serde(default)]
    website: String,
    #[serde(default)]
    niche: String,
    #[serde(default)]
    location: String,
    #[serde(default)]
    notes: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveDecisionPayload {
    title: String,
    decision: String,
    #[serde(default)]
    rationale: String,
    #[serde(default)]
    constraints: String,
    #[serde(default)]
    alternatives: String,
    #[serde(default)]
    owner: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateAlertPayload {
    name: String,
    query: String,
    #[serde(default = "default_cadence")]
    cadence: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TriggerWebhookPayload {
    connector: String,
    #[serde(default)]
    message: String,
    #[serde(default)]
    data: serde_json::Value,
}

fn default_cadence() -> String {
    "daily".to_string()
}

/// Executes an approved staged proposal idempotently and writes an immutable execution receipt.
pub async fn approve_and_execute(
    app: &AppHandle,
    proposal_id: &str,
) -> Result<StagedProposal, String> {
    let proposal = get_proposal(app, proposal_id)?
        .ok_or_else(|| "Staged proposal not found.".to_string())?;

    if proposal.status == "executed" {
        return Ok(proposal);
    }
    if proposal.status != "pending" && proposal.status != "failed" {
        return Err(format!(
            "Cannot execute proposal in '{}' state.",
            proposal.status
        ));
    }

    let execution = execute_tool_payload(app, &proposal).await;
    match execution {
        Ok(output_summary) => {
            let updated = mark_proposal_executed(app, proposal_id)?;
            let _ = record_receipt(
                app,
                Some(proposal_id),
                &proposal.tool_name,
                "owner",
                &proposal.title,
                &output_summary,
                "executed",
            );
            Ok(updated)
        }
        Err(err) => {
            let _ = mark_proposal_failed(app, proposal_id, &err);
            let _ = record_receipt(
                app,
                Some(proposal_id),
                &proposal.tool_name,
                "owner",
                &proposal.title,
                &err,
                "failed",
            );
            Err(err)
        }
    }
}

async fn execute_tool_payload(
    app: &AppHandle,
    proposal: &StagedProposal,
) -> Result<String, String> {
    match proposal.tool_name.as_str() {
        "upsert_lead" => {
            let payload: UpsertLeadPayload = serde_json::from_str(&proposal.payload_json)
                .map_err(|e| format!("Invalid upsert_lead payload: {e}"))?;
            let mut state = load_or_create_state(app)?;
            let now = Utc::now().to_rfc3339();
            let lead = Lead {
                id: Uuid::new_v4().to_string(),
                lead_type: "person".to_string(),
                name: payload.name.trim().to_string(),
                company_name: payload.company.trim().to_string(),
                email: payload.email.trim().to_string(),
                website: payload.website.trim().to_string(),
                profile_url: String::new(),
                platform: "agent".to_string(),
                niche: payload.niche.trim().to_string(),
                location: payload.location.trim().to_string(),
                description: payload.notes.trim().to_string(),
                lead_score: if payload.email.trim().is_empty() { 0 } else { 75 },
                status: "new".to_string(),
                source: "agent_proposal".to_string(),
                created_at: now,
            };
            let summary = format!("Added lead '{}' ({})", lead.name, lead.company_name);
            state.leads.insert(0, lead);
            save_state(app, &state)?;
            Ok(summary)
        }
        "save_decision_trace" => {
            let payload: SaveDecisionPayload = serde_json::from_str(&proposal.payload_json)
                .map_err(|e| format!("Invalid save_decision_trace payload: {e}"))?;
            let trace = create_decision_trace(
                app,
                NewDecisionTrace {
                    title: &payload.title,
                    decision: &payload.decision,
                    rationale: &payload.rationale,
                    constraints: &payload.constraints,
                    alternatives: &payload.alternatives,
                    owner: &payload.owner,
                    source_run_id: Some(&proposal.run_id),
                },
            )?;
            Ok(format!("Recorded decision trace '{}'", trace.title))
        }
        "create_watchlist_alert" => {
            let payload: CreateAlertPayload = serde_json::from_str(&proposal.payload_json)
                .map_err(|e| format!("Invalid create_watchlist_alert payload: {e}"))?;
            let mut state = load_or_create_state(app)?;
            let now = Utc::now().to_rfc3339();
            let alert_id = Uuid::new_v4().to_string();
            let alert = Alert {
                id: alert_id.clone(),
                name: payload.name.trim().to_string(),
                query: payload.query.trim().to_string(),
                cadence: payload.cadence.trim().to_ascii_lowercase(),
                enabled: true,
                last_result: None,
                created_at: now,
            };
            let cadence = alert.cadence.clone();
            let name = alert.name.clone();
            state.alerts.insert(0, alert);
            save_state(app, &state)?;
            let _ = upsert_scheduled_job(
                app,
                Some(&alert_id),
                &name,
                "watchlist_alert",
                &cadence,
                &serde_json::json!({ "alertId": alert_id }).to_string(),
                true,
            );
            Ok(format!("Created watchlist alert '{}' ({})", name, cadence))
        }
        "trigger_webhook" => {
            let payload: TriggerWebhookPayload = serde_json::from_str(&proposal.payload_json)
                .map_err(|e| format!("Invalid trigger_webhook payload: {e}"))?;
            let connector = get_connector(app, &payload.connector)?
                .ok_or_else(|| format!("Connector '{}' not found.", payload.connector))?;
            let body = if connector.kind == "slack" {
                serde_json::json!({ "text": payload.message })
            } else if connector.kind == "discord" {
                serde_json::json!({ "content": payload.message })
            } else {
                serde_json::json!({
                    "source": "co-op",
                    "connector": connector.name,
                    "message": payload.message,
                    "data": payload.data,
                })
            };
            let res = http_client()?
                .post(&connector.endpoint_url)
                .json(&body)
                .send()
                .await
                .map_err(|e| format!("Webhook request failed: {e}"))?;
            let status_code = res.status().as_u16();
            let status_label = format!("HTTP {status_code}");
            let _ = update_connector_status(app, &connector.id, &status_label);
            if !res.status().is_success() {
                return Err(format!("Connector '{}' returned {status_label}", connector.name));
            }
            Ok(format!("Delivered payload to '{}' ({status_label})", connector.name))
        }
        other => Err(format!("Unsupported staged tool '{}'", other)),
    }
}
