use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use tauri::AppHandle;
use uuid::Uuid;

use super::{open_ops_store, BudgetPolicy, BudgetStatus, TokenUsageEntry};

/// Estimate USD cost per 1M tokens for common cloud models; local Ollama models cost $0.
pub fn estimate_cost_usd(
    provider: &str,
    model: &str,
    prompt_tokens: u64,
    completion_tokens: u64,
) -> f64 {
    if provider.eq_ignore_ascii_case("ollama") {
        return 0.0;
    }
    let m = model.to_ascii_lowercase();
    let (input_per_m, output_per_m) = if m.contains("gpt-4.1-nano") || m.contains("gpt-4o-mini") {
        (0.15, 0.60)
    } else if m.contains("gpt-4.1-mini") {
        (0.40, 1.60)
    } else if m.contains("gpt-4.1") || m.contains("gpt-4o") {
        (2.50, 10.00)
    } else if m.contains("claude-3-5-haiku") || m.contains("claude-haiku") {
        (0.80, 4.00)
    } else if m.contains("claude") && m.contains("opus") {
        (15.00, 75.00)
    } else if m.contains("claude") {
        (3.00, 15.00)
    } else if m.contains("gemini") && m.contains("flash") {
        (0.15, 0.60)
    } else if m.contains("gemini") {
        (1.25, 5.00)
    } else if m.contains("deepseek") {
        (0.27, 1.10)
    } else {
        // Conservative default for unknown OpenAI-compatible endpoints
        (1.00, 3.00)
    };

    let cost = ((prompt_tokens as f64) * input_per_m + (completion_tokens as f64) * output_per_m)
        / 1_000_000.0;
    (cost * 1_000_000.0).round() / 1_000_000.0
}

pub fn record_token_usage(
    app: &AppHandle,
    run_id: &str,
    surface: &str,
    provider: &str,
    model: &str,
    prompt_tokens: u64,
    completion_tokens: u64,
) -> Result<TokenUsageEntry, String> {
    let conn = open_ops_store(app)?;
    record_token_usage_with_conn(
        &conn,
        run_id,
        surface,
        provider,
        model,
        prompt_tokens,
        completion_tokens,
    )
}

pub(crate) fn record_token_usage_with_conn(
    conn: &Connection,
    run_id: &str,
    surface: &str,
    provider: &str,
    model: &str,
    prompt_tokens: u64,
    completion_tokens: u64,
) -> Result<TokenUsageEntry, String> {
    let total_tokens = prompt_tokens.saturating_add(completion_tokens);
    let estimated_cost_usd = estimate_cost_usd(provider, model, prompt_tokens, completion_tokens);
    let entry = TokenUsageEntry {
        id: Uuid::new_v4().to_string(),
        run_id: run_id.to_string(),
        surface: surface.to_string(),
        provider: provider.to_string(),
        model: model.to_string(),
        prompt_tokens,
        completion_tokens,
        total_tokens,
        estimated_cost_usd,
        created_at: Utc::now().to_rfc3339(),
    };
    conn.execute(
        "
        INSERT INTO token_ledger (
          id, run_id, surface, provider, model,
          prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
        ",
        params![
            entry.id,
            entry.run_id,
            entry.surface,
            entry.provider,
            entry.model,
            entry.prompt_tokens as i64,
            entry.completion_tokens as i64,
            entry.total_tokens as i64,
            entry.estimated_cost_usd,
            entry.created_at,
        ],
    )
    .map_err(|error| format!("Failed to record token usage: {error}"))?;
    Ok(entry)
}

pub(crate) fn get_budget_policy_with_conn(conn: &Connection) -> Result<BudgetPolicy, String> {
    let existing = conn
        .query_row(
            "
            SELECT monthly_cap_usd, warn_threshold_pct, hard_stop_enabled, updated_at
            FROM budget_policy
            WHERE singleton_id = 1
            ",
            [],
            |row| {
                let warn: i64 = row.get(1)?;
                let hard_stop: i64 = row.get(2)?;
                Ok(BudgetPolicy {
                    monthly_cap_usd: row.get(0)?,
                    warn_threshold_pct: warn.clamp(1, 100) as u32,
                    hard_stop_enabled: hard_stop != 0,
                    updated_at: row.get(3)?,
                })
            },
        )
        .optional()
        .map_err(|error| format!("Failed to read budget policy: {error}"))?;
    Ok(existing.unwrap_or_default())
}

pub fn save_budget_policy(
    app: &AppHandle,
    monthly_cap_usd: f64,
    warn_threshold_pct: u32,
    hard_stop_enabled: bool,
) -> Result<BudgetPolicy, String> {
    let conn = open_ops_store(app)?;
    save_budget_policy_with_conn(&conn, monthly_cap_usd, warn_threshold_pct, hard_stop_enabled)
}

pub(crate) fn save_budget_policy_with_conn(
    conn: &Connection,
    monthly_cap_usd: f64,
    warn_threshold_pct: u32,
    hard_stop_enabled: bool,
) -> Result<BudgetPolicy, String> {
    if !monthly_cap_usd.is_finite() || monthly_cap_usd <= 0.0 || monthly_cap_usd > 100_000.0 {
        return Err("Monthly budget cap must be between $0.01 and $100,000.".to_string());
    }
    let warn = warn_threshold_pct.clamp(10, 99);
    let policy = BudgetPolicy {
        monthly_cap_usd,
        warn_threshold_pct: warn,
        hard_stop_enabled,
        updated_at: Utc::now().to_rfc3339(),
    };
    conn.execute(
        "
        INSERT INTO budget_policy (singleton_id, monthly_cap_usd, warn_threshold_pct, hard_stop_enabled, updated_at)
        VALUES (1, ?1, ?2, ?3, ?4)
        ON CONFLICT(singleton_id) DO UPDATE SET
          monthly_cap_usd = excluded.monthly_cap_usd,
          warn_threshold_pct = excluded.warn_threshold_pct,
          hard_stop_enabled = excluded.hard_stop_enabled,
          updated_at = excluded.updated_at
        ",
        params![
            policy.monthly_cap_usd,
            policy.warn_threshold_pct as i64,
            if policy.hard_stop_enabled { 1 } else { 0 },
            policy.updated_at,
        ],
    )
    .map_err(|error| format!("Failed to save budget policy: {error}"))?;
    Ok(policy)
}

pub fn get_budget_status(app: &AppHandle) -> Result<BudgetStatus, String> {
    let conn = open_ops_store(app)?;
    get_budget_status_with_conn(&conn)
}

pub(crate) fn get_budget_status_with_conn(conn: &Connection) -> Result<BudgetStatus, String> {
    let policy = get_budget_policy_with_conn(conn)?;
    let month_key = Utc::now().format("%Y-%m").to_string();
    let prefix = format!("{month_key}%");
    let (spent_usd, total_tokens, run_count): (f64, i64, i64) = conn
        .query_row(
            "
            SELECT COALESCE(SUM(estimated_cost_usd), 0.0),
                   COALESCE(SUM(total_tokens), 0),
                   COUNT(*)
            FROM token_ledger
            WHERE created_at LIKE ?1
            ",
            params![prefix],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|error| format!("Failed to aggregate monthly spend: {error}"))?;

    let utilization_pct = if policy.monthly_cap_usd > 0.0 {
        ((spent_usd / policy.monthly_cap_usd) * 100.0).min(999.0)
    } else {
        0.0
    };
    let warning_triggered = utilization_pct >= (policy.warn_threshold_pct as f64);
    let hard_stopped = policy.hard_stop_enabled && spent_usd >= policy.monthly_cap_usd;

    Ok(BudgetStatus {
        month_key,
        spent_usd,
        total_tokens: total_tokens.max(0) as u64,
        run_count: run_count.max(0) as u64,
        monthly_cap_usd: policy.monthly_cap_usd,
        warn_threshold_pct: policy.warn_threshold_pct,
        hard_stop_enabled: policy.hard_stop_enabled,
        utilization_pct,
        warning_triggered,
        hard_stopped,
    })
}

pub fn enforce_budget_circuit_breaker(app: &AppHandle, provider: &str) -> Result<BudgetStatus, String> {
    let status = get_budget_status(app)?;
    if provider.eq_ignore_ascii_case("ollama") {
        // Local Ollama execution costs $0 and is never blocked by cloud USD spend caps.
        return Ok(status);
    }
    if status.hard_stopped {
        return Err(format!(
            "Monthly cloud AI budget cap reached (${:.2} / ${:.2}). Increase the cap in Operations or switch to local Ollama.",
            status.spent_usd, status.monthly_cap_usd
        ));
    }
    Ok(status)
}

pub(crate) fn list_recent_usage_with_conn(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<TokenUsageEntry>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT id, run_id, surface, provider, model,
                   prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, created_at
            FROM token_ledger
            ORDER BY created_at DESC
            LIMIT ?1
            ",
        )
        .map_err(|error| format!("Failed to prepare token usage query: {error}"))?;
    let rows = stmt
        .query_map(params![limit.clamp(1, 200) as i64], |row| {
            Ok(TokenUsageEntry {
                id: row.get(0)?,
                run_id: row.get(1)?,
                surface: row.get(2)?,
                provider: row.get(3)?,
                model: row.get(4)?,
                prompt_tokens: row.get::<_, i64>(5)?.max(0) as u64,
                completion_tokens: row.get::<_, i64>(6)?.max(0) as u64,
                total_tokens: row.get::<_, i64>(7)?.max(0) as u64,
                estimated_cost_usd: row.get(8)?,
                created_at: row.get(9)?,
            })
        })
        .map_err(|error| format!("Failed to list token usage: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to read token usage: {error}"))
}
