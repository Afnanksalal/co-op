use rusqlite::Connection;

pub(crate) fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS staged_proposals (
          id TEXT PRIMARY KEY,
          run_id TEXT NOT NULL,
          tool_name TEXT NOT NULL,
          title TEXT NOT NULL,
          summary TEXT NOT NULL,
          risk_tier TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          diff_preview TEXT NOT NULL,
          status TEXT NOT NULL,
          idempotency_key TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL,
          decided_at TEXT,
          executed_at TEXT,
          execution_error TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_staged_proposals_status_created
          ON staged_proposals(status, created_at DESC);

        CREATE TABLE IF NOT EXISTS execution_receipts (
          id TEXT PRIMARY KEY,
          proposal_id TEXT,
          tool_name TEXT NOT NULL,
          actor TEXT NOT NULL,
          input_summary TEXT NOT NULL,
          output_summary TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_execution_receipts_created
          ON execution_receipts(created_at DESC);

        CREATE TABLE IF NOT EXISTS token_ledger (
          id TEXT PRIMARY KEY,
          run_id TEXT NOT NULL,
          surface TEXT NOT NULL,
          provider TEXT NOT NULL,
          model TEXT NOT NULL,
          prompt_tokens INTEGER NOT NULL,
          completion_tokens INTEGER NOT NULL,
          total_tokens INTEGER NOT NULL,
          estimated_cost_usd REAL NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_token_ledger_created
          ON token_ledger(created_at DESC);

        CREATE TABLE IF NOT EXISTS budget_policy (
          singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
          monthly_cap_usd REAL NOT NULL,
          warn_threshold_pct INTEGER NOT NULL,
          hard_stop_enabled INTEGER NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS decision_traces (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          decision TEXT NOT NULL,
          rationale TEXT NOT NULL,
          constraints TEXT NOT NULL,
          alternatives TEXT NOT NULL,
          owner TEXT NOT NULL,
          source_run_id TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_decision_traces_created
          ON decision_traces(created_at DESC);

        CREATE TABLE IF NOT EXISTS scheduled_jobs (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          job_type TEXT NOT NULL,
          cadence TEXT NOT NULL,
          interval_secs INTEGER NOT NULL,
          payload_json TEXT NOT NULL,
          enabled INTEGER NOT NULL,
          next_run_at TEXT NOT NULL,
          last_run_at TEXT,
          last_status TEXT NOT NULL,
          consecutive_failures INTEGER NOT NULL DEFAULT 0,
          dlq_reason TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_due
          ON scheduled_jobs(enabled, next_run_at ASC);

        CREATE TABLE IF NOT EXISTS action_connectors (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          kind TEXT NOT NULL,
          endpoint_url TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          last_status TEXT,
          created_at TEXT NOT NULL
        );
        ",
    )
    .map_err(|error| format!("Failed to initialize ops database schema: {error}"))
}
