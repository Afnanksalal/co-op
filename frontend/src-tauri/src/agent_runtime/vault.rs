use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

use crate::ops_store::proposals::record_receipt;
use crate::rag::add_knowledge_document;
use crate::types::DocumentRequest;

const MAX_VAULT_FILES: usize = 60;
const MAX_FILE_BYTES: u64 = 512_000;
const ALLOWED_EXTENSIONS: &[&str] = &["md", "markdown", "txt", "csv", "json"];
const SKIP_DIRS: &[&str] = &[".git", "node_modules", ".obsidian", "target", ".next", "dist"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultSyncResult {
    pub folder: String,
    pub scanned_files: usize,
    pub indexed_files: usize,
    pub skipped_files: usize,
}

pub fn collect_vault_files(root: &Path, limit: usize) -> Result<Vec<PathBuf>, String> {
    if !root.exists() || !root.is_dir() {
        return Err(format!("Folder does not exist: {}", root.display()));
    }
    let mut found = Vec::new();
    walk_dir(root, limit, 0, &mut found)?;
    Ok(found)
}

fn walk_dir(
    dir: &Path,
    limit: usize,
    depth: usize,
    out: &mut Vec<PathBuf>,
) -> Result<(), String> {
    if depth > 6 || out.len() >= limit {
        return Ok(());
    }
    let entries =
        fs::read_dir(dir).map_err(|e| format!("Failed to read folder {}: {e}", dir.display()))?;
    for entry in entries.flatten() {
        if out.len() >= limit {
            break;
        }
        let path = entry.path();
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if path.is_dir() {
            if SKIP_DIRS.iter().any(|s| s.eq_ignore_ascii_case(&name_str))
                || name_str.starts_with('.')
            {
                continue;
            }
            walk_dir(&path, limit, depth + 1, out)?;
        } else if path.is_file() {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            if ALLOWED_EXTENSIONS.contains(&ext.as_str()) {
                if let Ok(meta) = entry.metadata() {
                    if meta.len() > 0 && meta.len() <= MAX_FILE_BYTES {
                        out.push(path);
                    }
                }
            }
        }
    }
    Ok(())
}

/// Scans a local folder or Obsidian vault and indexes readable plain-text/Markdown files
/// directly into Co-Op's local SQLite knowledge store (deduplicated by content hash).
pub async fn sync_vault_folder(app: &AppHandle, folder_path: &str) -> Result<VaultSyncResult, String> {
    let trimmed = folder_path.trim();
    if trimmed.is_empty() {
        return Err("Folder path is required.".to_string());
    }
    let root = PathBuf::from(trimmed);
    let files = collect_vault_files(&root, MAX_VAULT_FILES)?;
    let scanned_files = files.len();
    let mut indexed_files = 0usize;
    let mut skipped_files = 0usize;

    for path in files {
        let Ok(content) = fs::read_to_string(&path) else {
            skipped_files += 1;
            continue;
        };
        if content.trim().len() < 10 {
            skipped_files += 1;
            continue;
        }
        let rel = path
            .strip_prefix(&root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        let title = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Untitled")
            .to_string();

        let req = DocumentRequest {
            title,
            source: format!("vault:{rel}"),
            content,
        };
        if add_knowledge_document(app.clone(), req).await.is_ok() {
            indexed_files += 1;
        } else {
            skipped_files += 1;
        }
    }

    let _ = record_receipt(
        app,
        None,
        "sync_local_vault",
        "owner",
        trimmed,
        &format!("Synced {indexed_files}/{scanned_files} files from local folder."),
        "ok",
    );

    Ok(VaultSyncResult {
        folder: trimmed.to_string(),
        scanned_files,
        indexed_files,
        skipped_files,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn collects_markdown_and_skips_hidden_or_node_modules() {
        let root = std::env::temp_dir().join(format!("coop-vault-test-{}", Uuid::new_v4()));
        fs::create_dir_all(root.join("notes")).unwrap();
        fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        fs::create_dir_all(root.join(".obsidian")).unwrap();

        fs::write(root.join("notes/pricing.md"), "# Pricing\nFloor is $49/seat.").unwrap();
        fs::write(root.join("node_modules/pkg/readme.md"), "ignored").unwrap();
        fs::write(root.join(".obsidian/app.json"), "{}").unwrap();

        let files = collect_vault_files(&root, 20).unwrap();
        assert_eq!(files.len(), 1);
        assert!(files[0].ends_with("pricing.md"));

        let _ = fs::remove_dir_all(root);
    }
}
