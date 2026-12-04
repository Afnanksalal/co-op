use chrono::Utc;
use rusqlite::{params, Connection};
use tauri::AppHandle;
use uuid::Uuid;

use super::{open_ops_store, DecisionTrace};

pub struct NewDecisionTrace<'a> {
    pub title: &'a str,
    pub decision: &'a str,
    pub rationale: &'a str,
    pub constraints: &'a str,
    pub alternatives: &'a str,
    pub owner: &'a str,
    pub source_run_id: Option<&'a str>,
}

pub fn create_decision_trace(
    app: &AppHandle,
    input: NewDecisionTrace<'_>,
) -> Result<DecisionTrace, String> {
    let conn = open_ops_store(app)?;
    create_decision_trace_with_conn(&conn, input)
}

pub(crate) fn create_decision_trace_with_conn(
    conn: &Connection,
    input: NewDecisionTrace<'_>,
) -> Result<DecisionTrace, String> {
    let title = input.title.trim();
    let decision = input.decision.trim();
    if title.is_empty() || decision.is_empty() {
        return Err("Decision trace requires a title and decision statement.".to_string());
    }

    let trace = DecisionTrace {
        id: Uuid::new_v4().to_string(),
        title: title.to_string(),
        decision: decision.to_string(),
        rationale: input.rationale.trim().to_string(),
        constraints: input.constraints.trim().to_string(),
        alternatives: input.alternatives.trim().to_string(),
        owner: if input.owner.trim().is_empty() {
            "Owner".to_string()
        } else {
            input.owner.trim().to_string()
        },
        source_run_id: input.source_run_id.map(str::to_string),
        created_at: Utc::now().to_rfc3339(),
    };

    conn.execute(
        "
        INSERT INTO decision_traces (
          id, title, decision, rationale, constraints, alternatives, owner, source_run_id, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
        ",
        params![
            trace.id,
            trace.title,
            trace.decision,
            trace.rationale,
            trace.constraints,
            trace.alternatives,
            trace.owner,
            trace.source_run_id,
            trace.created_at,
        ],
    )
    .map_err(|error| format!("Failed to save decision trace: {error}"))?;

    Ok(trace)
}

pub fn delete_decision_trace(app: &AppHandle, id: &str) -> Result<(), String> {
    let conn = open_ops_store(app)?;
    conn.execute("DELETE FROM decision_traces WHERE id = ?1", params![id])
        .map_err(|error| format!("Failed to delete decision trace: {error}"))?;
    Ok(())
}

pub fn list_decision_traces(app: &AppHandle, limit: usize) -> Result<Vec<DecisionTrace>, String> {
    let conn = open_ops_store(app)?;
    list_decisions_with_conn(&conn, limit)
}

pub(crate) fn list_decisions_with_conn(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<DecisionTrace>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT id, title, decision, rationale, constraints, alternatives, owner, source_run_id, created_at
            FROM decision_traces
            ORDER BY created_at DESC
            LIMIT ?1
            ",
        )
        .map_err(|error| format!("Failed to prepare decision traces query: {error}"))?;
    let rows = stmt
        .query_map(params![limit.clamp(1, 200) as i64], |row| {
            Ok(DecisionTrace {
                id: row.get(0)?,
                title: row.get(1)?,
                decision: row.get(2)?,
                rationale: row.get(3)?,
                constraints: row.get(4)?,
                alternatives: row.get(5)?,
                owner: row.get(6)?,
                source_run_id: row.get(7)?,
                created_at: row.get(8)?,
            })
        })
        .map_err(|error| format!("Failed to list decision traces: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to read decision traces: {error}"))
}

pub fn decision_traces_context(app: &AppHandle, limit: usize) -> String {
    let Ok(traces) = list_decision_traces(app, limit) else {
        return String::new();
    };
    if traces.is_empty() {
        return String::new();
    }
    traces
        .into_iter()
        .map(|trace| {
            let mut lines = vec![format!(
                "- [{}] {}: {}",
                trace.owner, trace.title, trace.decision
            )];
            if !trace.rationale.is_empty() {
                lines.push(format!("  Why: {}", trace.rationale));
            }
            if !trace.constraints.is_empty() {
                lines.push(format!("  Constraints: {}", trace.constraints));
            }
            lines.join("\n")
        })
        .collect::<Vec<String>>()
        .join("\n")
}
