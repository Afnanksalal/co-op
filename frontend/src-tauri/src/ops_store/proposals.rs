use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use super::{open_ops_store, ExecutionReceipt, StagedProposal};
use tauri::AppHandle;

pub struct NewProposal<'a> {
    pub run_id: &'a str,
    pub tool_name: &'a str,
    pub title: &'a str,
    pub summary: &'a str,
    pub risk_tier: &'a str,
    pub payload_json: &'a str,
    pub diff_preview: &'a str,
    pub idempotency_key: &'a str,
}

pub fn create_proposal(app: &AppHandle, input: NewProposal<'_>) -> Result<StagedProposal, String> {
    let conn = open_ops_store(app)?;
    create_proposal_with_conn(&conn, input)
}

pub(crate) fn create_proposal_with_conn(
    conn: &Connection,
    input: NewProposal<'_>,
) -> Result<StagedProposal, String> {
    if let Some(existing) = get_proposal_by_idempotency_key(conn, input.idempotency_key)? {
        return Ok(existing);
    }

    let proposal = StagedProposal {
        id: Uuid::new_v4().to_string(),
        run_id: input.run_id.to_string(),
        tool_name: input.tool_name.to_string(),
        title: input.title.trim().to_string(),
        summary: input.summary.trim().to_string(),
        risk_tier: normalize_risk_tier(input.risk_tier).to_string(),
        payload_json: input.payload_json.to_string(),
        diff_preview: input.diff_preview.to_string(),
        status: "pending".to_string(),
        idempotency_key: input.idempotency_key.to_string(),
        created_at: Utc::now().to_rfc3339(),
        decided_at: None,
        executed_at: None,
        execution_error: None,
    };

    conn.execute(
        "
        INSERT INTO staged_proposals (
          id, run_id, tool_name, title, summary, risk_tier, payload_json,
          diff_preview, status, idempotency_key, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
        ",
        params![
            proposal.id,
            proposal.run_id,
            proposal.tool_name,
            proposal.title,
            proposal.summary,
            proposal.risk_tier,
            proposal.payload_json,
            proposal.diff_preview,
            proposal.status,
            proposal.idempotency_key,
            proposal.created_at,
        ],
    )
    .map_err(|error| format!("Failed to stage proposal: {error}"))?;

    Ok(proposal)
}

pub fn get_proposal(app: &AppHandle, proposal_id: &str) -> Result<Option<StagedProposal>, String> {
    let conn = open_ops_store(app)?;
    get_proposal_with_conn(&conn, proposal_id)
}

pub(crate) fn get_proposal_with_conn(
    conn: &Connection,
    proposal_id: &str,
) -> Result<Option<StagedProposal>, String> {
    conn.query_row(
        "
        SELECT id, run_id, tool_name, title, summary, risk_tier, payload_json,
               diff_preview, status, idempotency_key, created_at, decided_at,
               executed_at, execution_error
        FROM staged_proposals
        WHERE id = ?1
        ",
        params![proposal_id],
        row_to_proposal,
    )
    .optional()
    .map_err(|error| format!("Failed to fetch staged proposal: {error}"))
}

fn get_proposal_by_idempotency_key(
    conn: &Connection,
    key: &str,
) -> Result<Option<StagedProposal>, String> {
    conn.query_row(
        "
        SELECT id, run_id, tool_name, title, summary, risk_tier, payload_json,
               diff_preview, status, idempotency_key, created_at, decided_at,
               executed_at, execution_error
        FROM staged_proposals
        WHERE idempotency_key = ?1
        ",
        params![key],
        row_to_proposal,
    )
    .optional()
    .map_err(|error| format!("Failed to check proposal idempotency: {error}"))
}

pub(crate) fn list_proposals_with_conn(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<StagedProposal>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT id, run_id, tool_name, title, summary, risk_tier, payload_json,
                   diff_preview, status, idempotency_key, created_at, decided_at,
                   executed_at, execution_error
            FROM staged_proposals
            ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC
            LIMIT ?1
            ",
        )
        .map_err(|error| format!("Failed to prepare proposals query: {error}"))?;
    let rows = stmt
        .query_map(params![limit.clamp(1, 500) as i64], row_to_proposal)
        .map_err(|error| format!("Failed to list proposals: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to read proposals: {error}"))
}

pub fn mark_proposal_executed(
    app: &AppHandle,
    proposal_id: &str,
) -> Result<StagedProposal, String> {
    let conn = open_ops_store(app)?;
    mark_proposal_executed_with_conn(&conn, proposal_id)
}

pub(crate) fn mark_proposal_executed_with_conn(
    conn: &Connection,
    proposal_id: &str,
) -> Result<StagedProposal, String> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "
        UPDATE staged_proposals
        SET status = 'executed', decided_at = COALESCE(decided_at, ?1), executed_at = ?1, execution_error = NULL
        WHERE id = ?2
        ",
        params![now, proposal_id],
    )
    .map_err(|error| format!("Failed to mark proposal executed: {error}"))?;
    get_proposal_with_conn(conn, proposal_id)?
        .ok_or_else(|| "Staged proposal not found".to_string())
}

pub fn mark_proposal_failed(
    app: &AppHandle,
    proposal_id: &str,
    error_message: &str,
) -> Result<StagedProposal, String> {
    let conn = open_ops_store(app)?;
    mark_proposal_failed_with_conn(&conn, proposal_id, error_message)
}

pub(crate) fn mark_proposal_failed_with_conn(
    conn: &Connection,
    proposal_id: &str,
    error_message: &str,
) -> Result<StagedProposal, String> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "
        UPDATE staged_proposals
        SET status = 'failed', decided_at = COALESCE(decided_at, ?1), execution_error = ?2
        WHERE id = ?3
        ",
        params![now, error_message, proposal_id],
    )
    .map_err(|error| format!("Failed to mark proposal failed: {error}"))?;
    get_proposal_with_conn(conn, proposal_id)?
        .ok_or_else(|| "Staged proposal not found".to_string())
}

pub fn reject_proposal(app: &AppHandle, proposal_id: &str) -> Result<StagedProposal, String> {
    let conn = open_ops_store(app)?;
    reject_proposal_with_conn(&conn, proposal_id)
}

pub(crate) fn reject_proposal_with_conn(
    conn: &Connection,
    proposal_id: &str,
) -> Result<StagedProposal, String> {
    let existing = get_proposal_with_conn(conn, proposal_id)?
        .ok_or_else(|| "Staged proposal not found".to_string())?;
    if existing.status != "pending" && existing.status != "failed" {
        return Err(format!(
            "Cannot reject proposal in '{}' state",
            existing.status
        ));
    }
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE staged_proposals SET status = 'rejected', decided_at = ?1 WHERE id = ?2",
        params![now, proposal_id],
    )
    .map_err(|error| format!("Failed to reject proposal: {error}"))?;
    get_proposal_with_conn(conn, proposal_id)?
        .ok_or_else(|| "Staged proposal not found".to_string())
}

pub fn record_receipt(
    app: &AppHandle,
    proposal_id: Option<&str>,
    tool_name: &str,
    actor: &str,
    input_summary: &str,
    output_summary: &str,
    status: &str,
) -> Result<ExecutionReceipt, String> {
    let conn = open_ops_store(app)?;
    record_receipt_with_conn(
        &conn,
        proposal_id,
        tool_name,
        actor,
        input_summary,
        output_summary,
        status,
    )
}

pub(crate) fn record_receipt_with_conn(
    conn: &Connection,
    proposal_id: Option<&str>,
    tool_name: &str,
    actor: &str,
    input_summary: &str,
    output_summary: &str,
    status: &str,
) -> Result<ExecutionReceipt, String> {
    let receipt = ExecutionReceipt {
        id: Uuid::new_v4().to_string(),
        proposal_id: proposal_id.map(str::to_string),
        tool_name: tool_name.to_string(),
        actor: actor.to_string(),
        input_summary: input_summary.chars().take(400).collect(),
        output_summary: output_summary.chars().take(600).collect(),
        status: status.to_string(),
        created_at: Utc::now().to_rfc3339(),
    };
    conn.execute(
        "
        INSERT INTO execution_receipts (
          id, proposal_id, tool_name, actor, input_summary, output_summary, status, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
        ",
        params![
            receipt.id,
            receipt.proposal_id,
            receipt.tool_name,
            receipt.actor,
            receipt.input_summary,
            receipt.output_summary,
            receipt.status,
            receipt.created_at,
        ],
    )
    .map_err(|error| format!("Failed to write execution receipt: {error}"))?;
    Ok(receipt)
}

pub(crate) fn list_receipts_with_conn(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<ExecutionReceipt>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT id, proposal_id, tool_name, actor, input_summary, output_summary, status, created_at
            FROM execution_receipts
            ORDER BY created_at DESC
            LIMIT ?1
            ",
        )
        .map_err(|error| format!("Failed to prepare receipts query: {error}"))?;
    let rows = stmt
        .query_map(params![limit.clamp(1, 500) as i64], |row| {
            Ok(ExecutionReceipt {
                id: row.get(0)?,
                proposal_id: row.get(1)?,
                tool_name: row.get(2)?,
                actor: row.get(3)?,
                input_summary: row.get(4)?,
                output_summary: row.get(5)?,
                status: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|error| format!("Failed to list execution receipts: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to read execution receipts: {error}"))
}

fn row_to_proposal(row: &rusqlite::Row<'_>) -> rusqlite::Result<StagedProposal> {
    Ok(StagedProposal {
        id: row.get(0)?,
        run_id: row.get(1)?,
        tool_name: row.get(2)?,
        title: row.get(3)?,
        summary: row.get(4)?,
        risk_tier: row.get(5)?,
        payload_json: row.get(6)?,
        diff_preview: row.get(7)?,
        status: row.get(8)?,
        idempotency_key: row.get(9)?,
        created_at: row.get(10)?,
        decided_at: row.get(11)?,
        executed_at: row.get(12)?,
        execution_error: row.get(13)?,
    })
}

fn normalize_risk_tier(value: &str) -> &'static str {
    match value.trim().to_ascii_lowercase().as_str() {
        "high" => "high",
        "medium" => "medium",
        _ => "low",
    }
}
