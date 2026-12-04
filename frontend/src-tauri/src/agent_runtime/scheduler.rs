use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::ops_store::{
    proposals::record_receipt,
    schedules::{list_due_jobs, record_job_failure, record_job_success},
};

const HEARTBEAT_TICK_SECS: u64 = 60;

/// Spawns the durable local background heartbeat scheduler.
pub fn spawn_heartbeat_scheduler(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(HEARTBEAT_TICK_SECS));
        // Skip the immediate startup tick so the app finishes booting cleanly first.
        interval.tick().await;
        loop {
            interval.tick().await;
            let _ = run_due_jobs_once(&app).await;
        }
    });
}

pub async fn run_due_jobs_once(app: &AppHandle) -> Result<usize, String> {
    let due = list_due_jobs(app)?;
    let mut executed = 0usize;

    for job in due {
        let outcome = execute_scheduled_job(app, &job).await;
        match outcome {
            Ok(summary) => {
                let _ = record_job_success(app, &job.id, job.interval_secs);
                let _ = record_receipt(
                    app,
                    None,
                    &job.job_type,
                    "scheduler",
                    &job.name,
                    &summary,
                    "ok",
                );
                let _ = app.emit("ops-updated", ());
                executed += 1;
            }
            Err(err) => {
                let moved_to_dlq =
                    record_job_failure(app, &job.id, job.interval_secs, &err).unwrap_or(false);
                let status = if moved_to_dlq { "dlq" } else { "retrying" };
                let _ = record_receipt(
                    app,
                    None,
                    &job.job_type,
                    "scheduler",
                    &job.name,
                    &err,
                    status,
                );
                if moved_to_dlq {
                    let _ = app.emit(
                        "index-warning",
                        format!(
                            "Scheduled job '{}' failed 3 times and moved to Dead-Letter Queue: {}",
                            job.name, err
                        ),
                    );
                }
            }
        }
    }

    Ok(executed)
}

async fn execute_scheduled_job(
    app: &AppHandle,
    job: &crate::ops_store::ScheduledJob,
) -> Result<String, String> {
    match job.job_type.as_str() {
        "watchlist_alert" => {
            let payload: serde_json::Value =
                serde_json::from_str(&job.payload_json).unwrap_or_default();
            let alert_id = payload
                .get("alertId")
                .and_then(|v| v.as_str())
                .unwrap_or(&job.id)
                .to_string();
            let _ = crate::tools::run_alert_now(app.clone(), alert_id).await?;
            Ok(format!("Ran scheduled watchlist alert '{}'", job.name))
        }
        other => Err(format!("Unsupported scheduled job type '{}'", other)),
    }
}
