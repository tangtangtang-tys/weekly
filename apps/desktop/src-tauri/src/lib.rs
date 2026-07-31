use serde::{Deserialize, Serialize};
use tauri::Manager;

const APP_SERVICE: &str = "cn.weekly.desktop";

#[tauri::command]
fn credential_set(key: String, value: String) -> Result<(), String> {
    keyring::Entry::new(APP_SERVICE, &key)
        .map_err(|_| "无法访问系统安全凭据".to_string())?
        .set_password(&value)
        .map_err(|_| "系统安全凭据写入失败".to_string())
}

#[tauri::command]
fn credential_get(key: String) -> Result<Option<String>, String> {
    let entry =
        keyring::Entry::new(APP_SERVICE, &key).map_err(|_| "无法访问系统安全凭据".to_string())?;
    match entry.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("系统安全凭据读取失败".to_string()),
    }
}

#[tauri::command]
fn credential_remove(key: String) -> Result<(), String> {
    let entry =
        keyring::Entry::new(APP_SERVICE, &key).map_err(|_| "无法访问系统安全凭据".to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("系统安全凭据删除失败".to_string()),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Stage0Environment {
    database_file_exists: bool,
    database_outside_source_directory: bool,
    database_file_name: &'static str,
}

#[tauri::command]
fn stage0_environment(app: tauri::AppHandle) -> Result<Stage0Environment, String> {
    let app_directory = app
        .path()
        .app_config_dir()
        .map_err(|_| "无法解析应用数据目录".to_string())?;
    let database_file = app_directory.join("weekly.db");
    let source_directory =
        std::env::current_dir().map_err(|_| "无法解析当前工作目录".to_string())?;
    Ok(Stage0Environment {
        database_file_exists: database_file.is_file(),
        database_outside_source_directory: !database_file.starts_with(source_directory),
        database_file_name: "weekly.db",
    })
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Stage0VerificationResult {
    phase: String,
    repository_mode: String,
    migration_applied: bool,
    database_file_exists: bool,
    database_outside_source_directory: bool,
    database_file_name: String,
    credential_write: bool,
    credential_read: bool,
    credential_remove: bool,
}

#[tauri::command]
fn stage0_record_verification(
    app: tauri::AppHandle,
    result: Stage0VerificationResult,
) -> Result<(), String> {
    let allowed_phases = [
        "created",
        "restarted_and_updated",
        "update_persisted_and_soft_deleted",
        "complete",
    ];
    if !allowed_phases.contains(&result.phase.as_str())
        || result.repository_mode != "sqlite"
        || result.database_file_name != "weekly.db"
    {
        return Err("阶段0验证结果格式无效".to_string());
    }
    let app_directory = app
        .path()
        .app_config_dir()
        .map_err(|_| "无法解析应用数据目录".to_string())?;
    std::fs::create_dir_all(&app_directory).map_err(|_| "无法创建应用数据目录".to_string())?;
    let payload =
        serde_json::to_vec_pretty(&result).map_err(|_| "无法序列化阶段0验证结果".to_string())?;
    std::fs::write(app_directory.join("stage0-verification.json"), payload)
        .map_err(|_| "无法保存阶段0验证结果".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            credential_set,
            credential_get,
            credential_remove,
            stage0_environment,
            stage0_record_verification
        ])
        .run(tauri::generate_context!())
        .expect("error while running weekly");
}
