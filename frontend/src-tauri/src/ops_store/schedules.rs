use chrono::{Duration, Utc};
use rusqlite::{params, Connection};
use tauri::AppHandle;
use uuid::Uuid;

use super::{open_ops_store, ScheduledJob};

const DLQ_FAILURE_THRESHOLD: i64 = 3;

pub fn cadence_to_interval_secs(cadence: &str) -> i64 {
    match cadence.trim().to_ascii_lowercase().as_str() {
        "hourly" => 3_600,
        "daily" => 86_400,
        "weekly" => 604_800,
        _ => 0,
    }
}

pub fn upsert_scheduled_job(
    app: &AppHandle,
    id: Option<&str>,
    name: &str,
    job_type: &str,
    cadence: &str,
    payload_json: &str,
    enabled: bool,
) -> Result<ScheduledJob, String> {
    let conn = open_ops_store(app)?;
    upsert_scheduled_job_with_conn(&conn, id, name, job_type, cadence, payload_json, enabled)
}

pub(crate) fn upsert_scheduled_job_with_conn(
    conn: &Connection,
    id: Option<&str>,
    name: &str,
    job_type: &str,
    cadence: &str,
    payload_json: &str,
    enabled: bool,
) -> Result<ScheduledJob, String> {
    let interval_secs = cadence_to_interval_secs(cadence);
    let now = Utc::now();
    let next_run_at = if interval_secs > 0 {
        (now + Duration::seconds(interval_secs)).to_rfc3339()
    } else {
        now.to_rfc3339()
    };
    let job = ScheduledJob {
        id: id
            .filter(|v| !v.trim().is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| Uuid::new_v4().to_string()),
        name: name.trim().to_string(),
        job_type: job_type.trim().to_string(),
        cadence: cadence.trim().to_ascii_lowercase(),
        interval_secs,
        payload_json: payload_json.to_string(),
        enabled: enabled && interval_secs > 0,
        next_run_at,
        last_run_at: None,
        last_status: if enabled && interval_secs > 0 {
            "scheduled".to_string()
        } else {
            "manual".to_string()
        },
        consecutive_failures: 0,
        dlq_reason: None,
        created_at: now.to_rfc3339(),
    };

    conn.execute(
        "
        INSERT INTO scheduled_jobs (
          id, name, job_type, cadence, interval_secs, payload_json, enabled,
          next_run_at, last_run_at, last_status, consecutive_failures, dlq_reason, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          job_type = excluded.job_type,
          cadence = excluded.cadence,
          interval_secs = excluded.interval_secs,
          payload_json = excluded.payload_json,
          enabled = excluded.enabled,
          next_run_at = excluded.next_run_at,
          last_status = excluded.last_status,
          consecutive_failures = 0,
          dlq_reason = NULL
        ",
        params![
            job.id,
            job.name,
            job.job_type,
            job.cadence,
            job.interval_secs,
            job.payload_json,
            if job.enabled { 1 } else { 0 },
            job.next_run_at,
            job.last_run_at,
            job.last_status,
            job.consecutive_failures,
            job.dlq_reason,
            job.created_at,
        ],
    )
    .map_err(|error| format!("Failed to save scheduled job: {error}"))?;

    Ok(job)
}

pub fn list_due_jobs(app: &AppHandle) -> Result<Vec<ScheduledJob>, String> {
    let conn = open_ops_store(app)?;
    list_due_jobs_with_conn(&conn, &Utc::now().to_rfc3339())
}

pub(crate) fn list_due_jobs_with_conn(
    conn: &Connection,
    now_iso: &str,
) -> Result<Vec<ScheduledJob>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT id, name, job_type, cadence, interval_secs, payload_json, enabled,
                   next_run_at, last_run_at, last_status, consecutive_failures, dlq_reason, created_at
            FROM scheduled_jobs
            WHERE enabled = 1 AND interval_secs > 0 AND next_run_at <= ?1
            ORDER BY next_run_at ASC
            LIMIT 25
            ",
        )
        .map_err(|error| format!("Failed to prepare due jobs query: {error}"))?;
    let rows = stmt
        .query_map(params![now_iso], row_to_job)
        .map_err(|error| format!("Failed to query due jobs: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to read due jobs: {error}"))
}

pub fn record_job_success(app: &AppHandle, job_id: &str, interval_secs: i64) -> Result<(), String> {
    let conn = open_ops_store(app)?;
    record_job_success_with_conn(&conn, job_id, interval_secs)
}

pub(crate) fn record_job_success_with_conn(
    conn: &Connection,
    job_id: &str,
    interval_secs: i64,
) -> Result<(), String> {
    let now = Utc::now();
    let next_run = (now + Duration::seconds(interval_secs.max(60))).to_rfc3339();
    conn.execute(
        "
        UPDATE scheduled_jobs
        SET last_run_at = ?1,
            next_run_at = ?2,
            last_status = 'ok',
            consecutive_failures = 0,
            dlq_reason = NULL
        WHERE id = ?3
        ",
        params![now.to_rfc3339(), next_run, job_id],
    )
    .map_err(|error| format!("Failed to update scheduled job success: {error}"))?;
    Ok(())
}

pub fn record_job_failure(
    app: &AppHandle,
    job_id: &str,
    interval_secs: i64,
    reason: &str,
) -> Result<bool, String> {
    let conn = open_ops_store(app)?;
    record_job_failure_with_conn(&conn, job_id, interval_secs, reason)
}

/// Returns true if the job crossed the failure threshold and moved to the Dead-Letter Queue (DLQ).
pub(crate) fn record_job_failure_with_conn(
    conn: &Connection,
    job_id: &str,
    interval_secs: i64,
    reason: &str,
) -> Result<bool, String> {
    let failures: i64 = conn
        .query_row(
            "SELECT consecutive_failures FROM scheduled_jobs WHERE id = ?1",
            params![job_id],
            |row| row.get(0),
        )
        .unwrap_or(0)
        + 1;
    let now = Utc::now();
    let moved_to_dlq = failures >= DLQ_FAILURE_THRESHOLD;
    let next_run = (now + Duration::seconds(interval_secs.max(300))).to_rfc3339();
    let status = if moved_to_dlq { "dlq" } else { "retrying" };
    let enabled = if moved_to_dlq { 0 } else { 1 };
    let dlq_reason = if moved_to_dlq {
        Some(reason.chars().take(400).collect::<String>())
    } else {
        None
    };

    conn.execute(
        "
        UPDATE scheduled_jobs
        SET last_run_at = ?1,
            next_run_at = ?2,
            last_status = ?3,
            consecutive_failures = ?4,
            enabled = ?5,
            dlq_reason = ?6
        WHERE id = ?7
        ",
        params![
            now.to_rfc3339(),
            next_run,
            status,
            failures,
            enabled,
            dlq_reason,
            job_id,
        ],
    )
    .map_err(|error| format!("Failed to update scheduled job failure: {error}"))?;
    Ok(moved_to_dlq)
}

pub fn retry_dlq_job(app: &AppHandle, job_id: &str) -> Result<(), String> {
    let conn = open_ops_store(app)?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "
        UPDATE scheduled_jobs
        SET enabled = 1, consecutive_failures = 0, dlq_reason = NULL, last_status = 'scheduled', next_run_at = ?1
        WHERE id = ?2
        ",
        params![now, job_id],
    )
    .map_err(|error| format!("Failed to re-enable DLQ job: {error}"))?;
    Ok(())
}

pub fn delete_scheduled_job(app: &AppHandle, job_id: &str) -> Result<(), String> {
    let conn = open_ops_store(app)?;
    conn.execute("DELETE FROM scheduled_jobs WHERE id = ?1", params![job_id])
        .map_err(|error| format!("Failed to delete scheduled job: {error}"))?;
    Ok(())
}

pub(crate) fn list_jobs_with_conn(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<ScheduledJob>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT id, name, job_type, cadence, interval_secs, payload_json, enabled,
                   next_run_at, last_run_at, last_status, consecutive_failures, dlq_reason, created_at
            FROM scheduled_jobs
            ORDER BY enabled DESC, next_run_at ASC
            LIMIT ?1
            ",
        )
        .map_err(|error| format!("Failed to prepare scheduled jobs query: {error}"))?;
    let rows = stmt
        .query_map(params![limit.clamp(1, 200) as i64], row_to_job)
        .map_err(|error| format!("Failed to list scheduled jobs: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to read scheduled jobs: {error}"))
}

fn row_to_job(row: &rusqlite::Row<'_>) -> rusqlite::Result<ScheduledJob> {
    Ok(ScheduledJob {
        id: row.get(0)?,
        name: row.get(1)?,
        job_type: row.get(2)?,
        cadence: row.get(3)?,
        interval_secs: row.get(4)?,
        payload_json: row.get(5)?,
        enabled: row.get::<_, i64>(6)? != 0,
        next_run_at: row.get(7)?,
        last_run_at: row.get(8)?,
        last_status: row.get(9)?,
        consecutive_failures: row.get(10)?,
        dlq_reason: row.get(11)?,
        created_at: row.get(12)?,
    })
}
