use super::{connectors, decisions, ledger, open_ops_store_at, proposals, schedules};
use std::env;
use uuid::Uuid;

fn temp_db() -> std::path::PathBuf {
    env::temp_dir().join(format!("co-op-ops-test-{}.db", Uuid::new_v4()))
}

#[test]
fn proposal_lifecycle_enforces_idempotency_and_records_receipts() {
    let path = temp_db();
    let conn = open_ops_store_at(&path).expect("open ops db");

    let p1 = proposals::create_proposal_with_conn(
        &conn,
        proposals::NewProposal {
            run_id: "run-1",
            tool_name: "upsert_lead",
            title: "Add Acme Corp lead",
            summary: "Stage new qualified prospect from chat",
            risk_tier: "medium",
            payload_json: r#"{"name":"Jane","company":"Acme"}"#,
            diff_preview: "+ Lead: Jane (Acme)",
            idempotency_key: "run-1:upsert_lead:acme",
        },
    )
    .expect("create proposal");

    let p2 = proposals::create_proposal_with_conn(
        &conn,
        proposals::NewProposal {
            run_id: "run-1",
            tool_name: "upsert_lead",
            title: "Duplicate",
            summary: "Should return existing",
            risk_tier: "high",
            payload_json: "{}",
            diff_preview: "",
            idempotency_key: "run-1:upsert_lead:acme",
        },
    )
    .expect("idempotent proposal");
    assert_eq!(p1.id, p2.id);

    let executed = proposals::mark_proposal_executed_with_conn(&conn, &p1.id).expect("execute");
    assert_eq!(executed.status, "executed");
    assert!(executed.executed_at.is_some());

    let receipt = proposals::record_receipt_with_conn(
        &conn,
        Some(&p1.id),
        "upsert_lead",
        "owner",
        "Acme",
        "Created lead",
        "ok",
    )
    .expect("receipt");
    assert_eq!(receipt.proposal_id.as_deref(), Some(p1.id.as_str()));

    drop(conn);
    let _ = std::fs::remove_file(path);
}

#[test]
fn budget_circuit_breaker_warns_and_hard_stops_at_cap() {
    let path = temp_db();
    let conn = open_ops_store_at(&path).expect("open ops db");

    ledger::save_budget_policy_with_conn(&conn, 1.0, 80, true).expect("save policy");

    // 400k input + 100k output on gpt-4.1-mini = $0.16 + $0.16 = $0.32
    ledger::record_token_usage_with_conn(
        &conn,
        "r1",
        "chat",
        "openai_compatible",
        "gpt-4.1-mini",
        400_000,
        100_000,
    )
    .expect("record 1");
    let status = ledger::get_budget_status_with_conn(&conn).expect("status 1");
    assert!(!status.warning_triggered);
    assert!(!status.hard_stopped);

    // Push past $1.00
    ledger::record_token_usage_with_conn(
        &conn,
        "r2",
        "workflow",
        "openai_compatible",
        "gpt-4.1-mini",
        1_000_000,
        500_000,
    )
    .expect("record 2");
    let status2 = ledger::get_budget_status_with_conn(&conn).expect("status 2");
    assert!(status2.warning_triggered);
    assert!(status2.hard_stopped);

    // Ollama always estimates $0
    assert_eq!(ledger::estimate_cost_usd("ollama", "llama3.1", 50_000, 10_000), 0.0);

    drop(conn);
    let _ = std::fs::remove_file(path);
}

#[test]
fn decision_traces_and_scheduled_job_dlq_work() {
    let path = temp_db();
    let conn = open_ops_store_at(&path).expect("open ops db");

    let trace = decisions::create_decision_trace_with_conn(
        &conn,
        decisions::NewDecisionTrace {
            title: "Pricing floor",
            decision: "Minimum $49/seat annual",
            rationale: "Protects gross margin on BYOK support",
            constraints: "No free team tier",
            alternatives: "Usage credits",
            owner: "Founder",
            source_run_id: Some("wf-1"),
        },
    )
    .expect("decision trace");
    assert_eq!(decisions::list_decisions_with_conn(&conn, 10).unwrap().len(), 1);
    assert_eq!(trace.title, "Pricing floor");

    let job = schedules::upsert_scheduled_job_with_conn(
        &conn,
        Some("alert-1"),
        "Competitor check",
        "watchlist_alert",
        "daily",
        r#"{"alertId":"alert-1"}"#,
        true,
    )
    .expect("job");

    assert!(!schedules::record_job_failure_with_conn(&conn, &job.id, 86_400, "err 1").unwrap());
    assert!(!schedules::record_job_failure_with_conn(&conn, &job.id, 86_400, "err 2").unwrap());
    assert!(schedules::record_job_failure_with_conn(&conn, &job.id, 86_400, "err 3").unwrap());

    let jobs = schedules::list_jobs_with_conn(&conn, 10).unwrap();
    assert_eq!(jobs[0].last_status, "dlq");
    assert!(!jobs[0].enabled);

    drop(conn);
    let _ = std::fs::remove_file(path);
}

#[test]
fn action_connectors_save_list_and_reject_invalid_urls() {
    let path = temp_db();
    let conn = open_ops_store_at(&path).expect("open ops db");

    let c1 = connectors::save_connector_with_conn(
        &conn,
        "#founders Slack",
        "slack",
        "https://hooks.slack.com/services/T00/B00/XXX",
    )
    .expect("save slack connector");
    assert_eq!(c1.kind, "slack");
    assert!(c1.enabled);

    let err = connectors::save_connector_with_conn(
        &conn,
        "Bad",
        "webhook",
        "javascript:alert(1)",
    );
    assert!(err.is_err());

    let listed = connectors::list_connectors_with_conn(&conn, 10).expect("list");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, c1.id);

    drop(conn);
    let _ = std::fs::remove_file(path);
}
