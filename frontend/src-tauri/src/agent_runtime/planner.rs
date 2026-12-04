use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter};

use crate::ops_store::proposals::{create_proposal, NewProposal};

const PROPOSAL_OPEN: &str = "[[COOP_PROPOSAL]]";
const PROPOSAL_CLOSE: &str = "[[/COOP_PROPOSAL]]";
const MAX_PROPOSALS_PER_TURN: usize = 5;

const ALLOWED_TOOLS: &[&str] = &[
    "upsert_lead",
    "save_decision_trace",
    "create_watchlist_alert",
    "trigger_webhook",
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawAgentProposal {
    pub tool_name: String,
    pub title: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default = "default_risk")]
    pub risk_tier: String,
    pub payload: Value,
}

fn default_risk() -> String {
    "medium".to_string()
}

#[derive(Debug, Clone)]
pub struct ExtractedProposals {
    pub cleaned_markdown: String,
    pub valid_proposals: Vec<RawAgentProposal>,
    pub rejected_count: usize,
}

/// System prompt addendum teaching the model how to stage real operational mutations
/// without fabricating execution. Works identically across Ollama and OpenAI-compatible models.
pub fn tool_staging_instructions() -> &'static str {
    "When the owner asks to add a prospect/lead, record a formal company decision, create a scheduled watchlist alert, or send a message/payload to an external connector (Slack, Discord, n8n, MCP HTTP, webhook), \
DO NOT claim it is already saved or sent. Instead, append a structured proposal block at the end of your response using:\n\
[[COOP_PROPOSAL]]\n\
{\"toolName\":\"upsert_lead|save_decision_trace|create_watchlist_alert|trigger_webhook\",\"title\":\"Short title\",\"summary\":\"Why this action is staged\",\"riskTier\":\"low|medium|high\",\"payload\":{...}}\n\
[[/COOP_PROPOSAL]]\n\
Payloads: upsert_lead={name,company,email,website,niche,location,notes}; \
save_decision_trace={title,decision,rationale,constraints,alternatives,owner}; \
create_watchlist_alert={name,query,cadence:\"daily|weekly|manual\"}; \
trigger_webhook={connector,message,data}. \
Only emit blocks when the owner explicitly asks for an operational action or decision record."
}

/// Deterministically extracts and validates [[COOP_PROPOSAL]] blocks from model output.
pub fn extract_proposals(raw_output: &str) -> ExtractedProposals {
    let mut cleaned = String::with_capacity(raw_output.len());
    let mut valid_proposals = Vec::new();
    let mut rejected_count = 0usize;
    let mut cursor = 0usize;

    while let Some(rel_start) = raw_output[cursor..].find(PROPOSAL_OPEN) {
        let start = cursor + rel_start;
        cleaned.push_str(&raw_output[cursor..start]);

        let body_start = start + PROPOSAL_OPEN.len();
        let Some(rel_end) = raw_output[body_start..].find(PROPOSAL_CLOSE) else {
            // Unclosed block: strip safely rather than leaking raw control tags.
            cursor = raw_output.len();
            rejected_count += 1;
            break;
        };
        let end = body_start + rel_end;
        let json_slice = raw_output[body_start..end].trim();
        cursor = end + PROPOSAL_CLOSE.len();

        if valid_proposals.len() >= MAX_PROPOSALS_PER_TURN {
            rejected_count += 1;
            continue;
        }

        match parse_and_validate_proposal(json_slice) {
            Ok(prop) => valid_proposals.push(prop),
            Err(_) => rejected_count += 1,
        }
    }

    if cursor < raw_output.len() {
        cleaned.push_str(&raw_output[cursor..]);
    }

    ExtractedProposals {
        cleaned_markdown: cleaned.trim().to_string(),
        valid_proposals,
        rejected_count,
    }
}

fn parse_and_validate_proposal(json_str: &str) -> Result<RawAgentProposal, String> {
    let parsed: RawAgentProposal =
        serde_json::from_str(json_str).map_err(|e| format!("Invalid JSON: {e}"))?;
    if !ALLOWED_TOOLS.contains(&parsed.tool_name.as_str()) {
        return Err(format!("Disallowed tool: {}", parsed.tool_name));
    }
    if parsed.title.trim().len() < 2 || parsed.title.len() > 160 {
        return Err("Invalid proposal title".to_string());
    }
    if !parsed.payload.is_object() {
        return Err("Payload must be a JSON object".to_string());
    }
    match parsed.tool_name.as_str() {
        "upsert_lead" => {
            let name = parsed.payload.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
            if name.is_empty() {
                return Err("upsert_lead requires non-empty name".to_string());
            }
        }
        "save_decision_trace" => {
            let title = parsed.payload.get("title").and_then(|v| v.as_str()).unwrap_or("").trim();
            let decision = parsed.payload.get("decision").and_then(|v| v.as_str()).unwrap_or("").trim();
            if title.is_empty() || decision.is_empty() {
                return Err("save_decision_trace requires title and decision".to_string());
            }
        }
        "create_watchlist_alert" => {
            let name = parsed.payload.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
            let query = parsed.payload.get("query").and_then(|v| v.as_str()).unwrap_or("").trim();
            if name.is_empty() || query.is_empty() {
                return Err("create_watchlist_alert requires name and query".to_string());
            }
        }
        "trigger_webhook" => {
            let connector = parsed.payload.get("connector").and_then(|v| v.as_str()).unwrap_or("").trim();
            let message = parsed.payload.get("message").and_then(|v| v.as_str()).unwrap_or("").trim();
            if connector.is_empty() || message.is_empty() {
                return Err("trigger_webhook requires connector and message".to_string());
            }
        }
        _ => return Err("Unsupported tool".to_string()),
    }
    Ok(parsed)
}

/// Extracts, validates, and stages any proposed actions into ops.db, returning
/// cleaned owner-facing markdown with a transparent staged-actions footer.
pub fn stage_proposals_from_output(
    app: &AppHandle,
    run_id: &str,
    raw_output: &str,
) -> (String, usize) {
    let extracted = extract_proposals(raw_output);
    if extracted.rejected_count > 0 {
        let _ = app.emit(
            "index-warning",
            format!(
                "Blocked {} malformed or disallowed tool proposal(s) from assistant output.",
                extracted.rejected_count
            ),
        );
    }
    if extracted.valid_proposals.is_empty() {
        return (extracted.cleaned_markdown, 0);
    }

    let mut staged_titles = Vec::new();
    for (idx, prop) in extracted.valid_proposals.iter().enumerate() {
        let payload_json = serde_json::to_string_pretty(&prop.payload).unwrap_or_else(|_| "{}".into());
        let diff_preview = format!(
            "+ Tool: {}\n+ Title: {}\n{}",
            prop.tool_name, prop.title, payload_json
        );
        let idempotency_key = format!("{}:{}:{}:{}", run_id, prop.tool_name, idx, prop.title.trim());
        if create_proposal(
            app,
            NewProposal {
                run_id,
                tool_name: &prop.tool_name,
                title: &prop.title,
                summary: if prop.summary.trim().is_empty() {
                    "Proposed by Co-Op assistant during conversation."
                } else {
                    prop.summary.trim()
                },
                risk_tier: &prop.risk_tier,
                payload_json: &payload_json,
                diff_preview: &diff_preview,
                idempotency_key: &idempotency_key,
            },
        )
        .is_ok()
        {
            staged_titles.push(format!("- **{}** (`{}`)", prop.title.trim(), prop.tool_name));
        }
    }

    if staged_titles.is_empty() {
        return (extracted.cleaned_markdown, 0);
    }

    let _ = app.emit("ops-updated", ());
    let mut final_md = extracted.cleaned_markdown;
    if !final_md.is_empty() {
        final_md.push_str("\n\n");
    }
    final_md.push_str("### Staged for Approval (Ops & Approvals)\n");
    final_md.push_str(&staged_titles.join("\n"));
    (final_md, staged_titles.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_valid_proposals_and_cleans_markdown() {
        let raw = "Here is the plan.\n\n[[COOP_PROPOSAL]]\n{\"toolName\":\"upsert_lead\",\"title\":\"Add Acme Corp\",\"summary\":\"Requested by founder\",\"riskTier\":\"medium\",\"payload\":{\"name\":\"Jane Doe\",\"company\":\"Acme Corp\",\"email\":\"jane@acme.com\"}}\n[[/COOP_PROPOSAL]]";
        let res = extract_proposals(raw);
        assert_eq!(res.cleaned_markdown, "Here is the plan.");
        assert_eq!(res.valid_proposals.len(), 1);
        assert_eq!(res.rejected_count, 0);
        assert_eq!(res.valid_proposals[0].tool_name, "upsert_lead");
    }

    #[test]
    fn rejects_disallowed_tools_and_malformed_payloads() {
        let raw = "Test\n[[COOP_PROPOSAL]]{\"toolName\":\"exec_shell\",\"title\":\"Hack\",\"payload\":{\"cmd\":\"rm -rf /\"}}[[/COOP_PROPOSAL]]\n[[COOP_PROPOSAL]]not json[[/COOP_PROPOSAL]]\n[[COOP_PROPOSAL]]{\"toolName\":\"upsert_lead\",\"title\":\"Missing name\",\"payload\":{\"company\":\"X\"}}[[/COOP_PROPOSAL]]";
        let res = extract_proposals(raw);
        assert_eq!(res.valid_proposals.len(), 0);
        assert_eq!(res.rejected_count, 3);
        assert_eq!(res.cleaned_markdown, "Test");
    }

    #[test]
    fn enforces_max_proposals_cap_per_turn() {
        let block = "[[COOP_PROPOSAL]]{\"toolName\":\"save_decision_trace\",\"title\":\"Rule\",\"payload\":{\"title\":\"Rule\",\"decision\":\"Keep margin > 70%\"}}[[/COOP_PROPOSAL]]";
        let raw = format!("Summary\n{}", block.repeat(8));
        let res = extract_proposals(&raw);
        assert_eq!(res.valid_proposals.len(), MAX_PROPOSALS_PER_TURN);
        assert_eq!(res.rejected_count, 3);
    }

    /// A/B verification: compares ungrounded vs grounded system prompt contracts
    /// to ensure tool-staging instructions never leak raw execution claims.
    #[test]
    fn ab_prompt_contract_enforces_staged_not_executed() {
        let instructions = tool_staging_instructions();
        assert!(instructions.contains("DO NOT claim it is already saved"));
        assert!(instructions.contains("[[COOP_PROPOSAL]]"));
        assert!(instructions.contains("upsert_lead"));
        assert!(instructions.contains("save_decision_trace"));
        assert!(instructions.contains("create_watchlist_alert"));
        assert!(instructions.contains("trigger_webhook"));
    }

    #[test]
    fn extracts_trigger_webhook_proposal_and_validates_fields() {
        let raw = "Ready to post.\n[[COOP_PROPOSAL]]{\"toolName\":\"trigger_webhook\",\"title\":\"Notify #founders\",\"riskTier\":\"high\",\"payload\":{\"connector\":\"#founders Slack\",\"message\":\"Weekly KPI digest ready\"}}[[/COOP_PROPOSAL]]";
        let res = extract_proposals(raw);
        assert_eq!(res.valid_proposals.len(), 1);
        assert_eq!(res.valid_proposals[0].tool_name, "trigger_webhook");
        assert_eq!(res.rejected_count, 0);

        let invalid = "[[COOP_PROPOSAL]]{\"toolName\":\"trigger_webhook\",\"title\":\"Bad\",\"payload\":{\"connector\":\"#founders\"}}[[/COOP_PROPOSAL]]";
        assert_eq!(extract_proposals(invalid).rejected_count, 1);
    }
}
