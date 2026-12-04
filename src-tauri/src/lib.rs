use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::UNIX_EPOCH,
};

use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, State, WindowEvent,
};
use tauri_plugin_sql::{Migration, MigrationKind};

/// Nome do arquivo do banco. O plugin SQL guarda `sqlite:barbosa.db` na pasta de configuração do app.
const DB_FILE: &str = "barbosa.db";

/// Quando ligado, fechar a janela só esconde o app (fica perto do relógio).
struct CloseToTray(AtomicBool);

#[derive(Serialize)]
struct BackupInfo {
    path: String,
    name: String,
    size: u64,
    modified: u64,
}

#[derive(Serialize)]
struct StorageInfo {
    db_bytes: u64,
    backups_bytes: u64,
    data_dir: String,
    db_path: String,
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join(DB_FILE))
        .map_err(|e| e.to_string())
}

fn file_size(p: &Path) -> u64 {
    fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

fn list_db_files(dir: &Path) -> Vec<BackupInfo> {
    let mut out: Vec<BackupInfo> = fs::read_dir(dir)
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .filter(|e| e.path().extension().map(|x| x == "db").unwrap_or(false))
                .map(|e| {
                    let meta = e.metadata().ok();
                    BackupInfo {
                        path: e.path().to_string_lossy().to_string(),
                        name: e.file_name().to_string_lossy().to_string(),
                        size: meta.as_ref().map(|m| m.len()).unwrap_or(0),
                        modified: meta
                            .and_then(|m| m.modified().ok())
                            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                            .map(|d| d.as_secs())
                            .unwrap_or(0),
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    out
}

#[tauri::command]
fn default_backup_dir(app: AppHandle) -> Result<String, String> {
    let docs = app.path().document_dir().map_err(|e| e.to_string())?;
    Ok(docs
        .join("Sistema Barbosa")
        .join("Backups")
        .to_string_lossy()
        .to_string())
}

#[tauri::command]
fn ensure_dir(path: String) -> Result<(), String> {
    fs::create_dir_all(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_backups(dir: String) -> Vec<BackupInfo> {
    list_db_files(Path::new(&dir))
}

/// Mantém só os `keep` backups mais novos da pasta.
#[tauri::command]
fn prune_backups(dir: String, keep: usize) -> Result<usize, String> {
    let files = list_db_files(Path::new(&dir));
    let mut removed = 0;
    for f in files.iter().skip(keep.max(1)) {
        if fs::remove_file(&f.path).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

/// Substitui o banco atual por um backup. O front-end fecha a conexão antes e reinicia o app depois.
#[tauri::command]
fn restore_backup(app: AppHandle, src: String) -> Result<(), String> {
    let dest = db_path(&app)?;
    for ext in ["-wal", "-shm"] {
        let _ = fs::remove_file(format!("{}{}", dest.to_string_lossy(), ext));
    }
    fs::copy(&src, &dest).map(|_| ()).map_err(|e| e.to_string())
}

/// Apaga o banco. Na próxima abertura as migrações criam um banco vazio.
#[tauri::command]
fn delete_database(app: AppHandle) -> Result<(), String> {
    let p = db_path(&app)?;
    for suffix in ["", "-wal", "-shm"] {
        let _ = fs::remove_file(format!("{}{}", p.to_string_lossy(), suffix));
    }
    Ok(())
}

#[tauri::command]
fn storage_info(app: AppHandle, backup_dir: String) -> Result<StorageInfo, String> {
    let p = db_path(&app)?;
    let backups = list_db_files(Path::new(&backup_dir))
        .iter()
        .map(|b| b.size)
        .sum();
    Ok(StorageInfo {
        db_bytes: file_size(&p),
        backups_bytes: backups,
        data_dir: p
            .parent()
            .map(|d| d.to_string_lossy().to_string())
            .unwrap_or_default(),
        db_path: p.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(&path, contents).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_close_to_tray(state: State<CloseToTray>, enabled: bool) {
    state.0.store(enabled, Ordering::Relaxed);
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "esquema inicial",
            sql: include_str!("../migrations/001_inicial.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "dados completos dos compradores e da unidade",
            sql: include_str!("../migrations/002_dados_completos.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:barbosa.db", migrations())
                .build(),
        )
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init());

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                None,
            ));
    }

    builder
        .manage(CloseToTray(AtomicBool::new(false)))
        .setup(|app| {
            let abrir = MenuItem::with_id(app, "abrir", "Abrir Sistema Barbosa", true, None::<&str>)?;
            let sair = MenuItem::with_id(app, "sair", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&abrir, &sair])?;
            let mut tray = TrayIconBuilder::with_id("principal")
                .tooltip("Sistema Barbosa")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "abrir" => show_main(app),
                    "sair" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.app_handle().state::<CloseToTray>();
                if state.0.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            default_backup_dir,
            ensure_dir,
            list_backups,
            prune_backups,
            restore_backup,
            delete_database,
            storage_info,
            write_text_file,
            read_text_file,
            set_close_to_tray
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Sistema Barbosa");
}
