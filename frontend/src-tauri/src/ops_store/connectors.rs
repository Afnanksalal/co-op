use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use uuid::Uuid;

use super::open_ops_store;
use crate::validation::sanitize_http_base_url;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionConnector {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub endpoint_url: String,
    pub enabled: bool,
    pub last_status: Option<String>,
    pub created_at: String,
}

pub fn save_connector(
    app: &AppHandle,
    name: &str,
    kind: &str,
    endpoint_url: &str,
) -> Result<ActionConnector, String> {
    let conn = open_ops_store(app)?;
    save_connector_with_conn(&conn, name, kind, endpoint_url)
}

pub(crate) fn save_connector_with_conn(
    conn: &Connection,
    name: &str,
    kind: &str,
    endpoint_url: &str,
) -> Result<ActionConnector, String> {
    let clean_name = name.trim();
    if clean_name.len() < 2 || clean_name.len() > 80 {
        return Err("Connector name must be 2–80 characters.".to_string());
    }
    let clean_kind = match kind.trim().to_ascii_lowercase().as_str() {
        "slack" => "slack",
        "discord" => "discord",
        "n8n" => "n8n",
        "mcp_http" => "mcp_http",
        _ => "webhook",
    };
    let clean_url = sanitize_http_base_url(endpoint_url, true, false, "Connector URL")?;

    let connector = ActionConnector {
        id: Uuid::new_v4().to_string(),
        name: clean_name.to_string(),
        kind: clean_kind.to_string(),
        endpoint_url: clean_url,
        enabled: true,
        last_status: None,
        created_at: Utc::now().to_rfc3339(),
    };

    conn.execute(
        "
        INSERT INTO action_connectors (id, name, kind, endpoint_url, enabled, last_status, created_at)
        VALUES (?1, ?2, ?3, ?4, 1, NULL, ?5)
        ",
        params![
            connector.id,
            connector.name,
            connector.kind,
            connector.endpoint_url,
            connector.created_at,
        ],
    )
    .map_err(|error| format!("Failed to save connector: {error}"))?;

    Ok(connector)
}

pub fn get_connector(app: &AppHandle, id_or_name: &str) -> Result<Option<ActionConnector>, String> {
    let conn = open_ops_store(app)?;
    conn.query_row(
        "
        SELECT id, name, kind, endpoint_url, enabled, last_status, created_at
        FROM action_connectors
        WHERE id = ?1 OR lower(name) = lower(?1)
        LIMIT 1
        ",
        params![id_or_name.trim()],
        row_to_connector,
    )
    .optional()
    .map_err(|error| format!("Failed to load connector: {error}"))
}

pub fn update_connector_status(app: &AppHandle, id: &str, status: &str) -> Result<(), String> {
    let conn = open_ops_store(app)?;
    conn.execute(
        "UPDATE action_connectors SET last_status = ?1 WHERE id = ?2",
        params![status.chars().take(120).collect::<String>(), id],
    )
    .map_err(|error| format!("Failed to update connector status: {error}"))?;
    Ok(())
}

pub fn delete_connector(app: &AppHandle, id: &str) -> Result<(), String> {
    let conn = open_ops_store(app)?;
    conn.execute("DELETE FROM action_connectors WHERE id = ?1", params![id])
        .map_err(|error| format!("Failed to delete connector: {error}"))?;
    Ok(())
}

pub(crate) fn list_connectors_with_conn(
    conn: &Connection,
    limit: usize,
) -> Result<Vec<ActionConnector>, String> {
    let mut stmt = conn
        .prepare(
            "
            SELECT id, name, kind, endpoint_url, enabled, last_status, created_at
            FROM action_connectors
            ORDER BY created_at DESC
            LIMIT ?1
            ",
        )
        .map_err(|error| format!("Failed to prepare connectors query: {error}"))?;
    let rows = stmt
        .query_map(params![limit.clamp(1, 100) as i64], row_to_connector)
        .map_err(|error| format!("Failed to list connectors: {error}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Failed to read connectors: {error}"))
}

fn row_to_connector(row: &rusqlite::Row<'_>) -> rusqlite::Result<ActionConnector> {
    Ok(ActionConnector {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: row.get(2)?,
        endpoint_url: row.get(3)?,
        enabled: row.get::<_, i64>(4)? != 0,
        last_status: row.get(5)?,
        created_at: row.get(6)?,
    })
}
