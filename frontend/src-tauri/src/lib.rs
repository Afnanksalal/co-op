mod agent_runtime;
mod chat;
mod constants;
mod context_manager;
mod graph;
mod guardrails;
mod guardrails_rules;
mod knowledge_store;
mod license;
mod memory;
mod memory_store;
mod ops_store;
mod outreach;
mod outreach_helpers;
mod providers;
mod providers_email;
mod providers_stream;
mod rag;
mod research;
mod research_sources;
mod secrets;
mod security;
mod settings;
mod storage;
mod tools;
mod types;
mod validation;
#[macro_use]
mod workflows;
mod workspace;

use tauri::Manager;

pub use agent_runtime::commands::{
    approve_staged_proposal, get_ops_overview, reject_staged_proposal, remove_action_connector,
    remove_decision_trace, remove_scheduled_job, retry_scheduled_job, save_action_connector,
    save_decision_trace, save_ops_budget_policy, stage_agent_proposal, sync_local_vault,
    test_action_connector, trigger_scheduler_tick,
};
pub use chat::{run_agent_chat, delete_chat_session, pin_chat_session, cancel_chat, ChatCancelFlag};
pub use graph::get_knowledge_graph;
pub use license::{
    activate_license, clear_activation, get_activation_state, get_machine_fingerprint,
    heartbeat_license,
};
pub use memory::{save_business_memory, search_business_memory};
pub use outreach::{
    create_campaign, create_lead, delete_lead, discover_leads, generate_campaign_emails,
    send_campaign_emails, send_single_campaign_email, update_campaign_email, update_lead,
};
pub use rag::{add_knowledge_document, search_knowledge};
pub use research::run_research_query;
pub use settings::save_model_settings;
pub use storage::acknowledge_local_warning;
pub use tools::{
    analyze_pitch_deck, delete_alert, delete_cap_table, delete_pitch_deck, run_alert_now,
    run_calculator, save_alert, save_cap_table,
};
pub use workflows::*;
pub use workspace::{save_bookmark, save_integration, save_workspace_profile};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            activate_license,
            add_knowledge_document,
            acknowledge_local_warning,
            analyze_pitch_deck,
            approve_staged_proposal,
            clear_activation,
            create_campaign,
            create_lead,
            delete_alert,
            delete_cap_table,
            delete_lead,
            delete_pitch_deck,
            discover_leads,
            generate_campaign_emails,
            get_activation_state,
            get_knowledge_graph,
            get_machine_fingerprint,
            get_ops_overview,
            heartbeat_license,
            reject_staged_proposal,
            remove_action_connector,
            remove_decision_trace,
            remove_scheduled_job,
            retry_scheduled_job,
            save_action_connector,
            run_agent_chat,
            cancel_chat,
            delete_chat_session,
            pin_chat_session,
            run_alert_now,
            workflows::runner::run_business_workflow,
            workflows::runner::approve_workflow_run,
            workflows::runner::reject_workflow_run,
            run_calculator,
            run_research_query,
            save_alert,
            save_business_memory,
            save_bookmark,
            save_cap_table,
            save_decision_trace,
            save_integration,
            save_model_settings,
            save_ops_budget_policy,
            save_workspace_profile,
            search_knowledge,
            search_business_memory,
            send_campaign_emails,
            send_single_campaign_email,
            stage_agent_proposal,
            sync_local_vault,
            test_action_connector,
            trigger_scheduler_tick,
            update_campaign_email,
            update_lead,
        ])
        .setup(|app| {
            app.manage(ChatCancelFlag::default());
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let handle = app.handle().clone();
            agent_runtime::scheduler::spawn_heartbeat_scheduler(handle.clone());
            tauri::async_runtime::spawn(async move {
                if let Ok(state) = crate::storage::load_or_create_state(&handle) {
                    if let Ok(settings) = crate::validation::validate_read_only(&state.model_settings) {
                        crate::knowledge_store::reindex_stale_embeddings(&handle, &settings).await;
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
