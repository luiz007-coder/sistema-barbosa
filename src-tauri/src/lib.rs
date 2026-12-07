use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, UNIX_EPOCH},
};

use serde::Serialize;
use sha2::{Digest, Sha384};
use sqlx::{sqlite::SqliteConnectOptions, ConnectOptions, Row};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, State, WindowEvent,
};
use tauri_plugin_sql::{Migration, MigrationKind};

/// Migrações do banco (versão, SQL). Nunca altere uma já lançada: crie a próxima.
const MIGRACOES: &[(i64, &str, &str)] = &[
    (1, "esquema inicial", include_str!("../migrations/001_inicial.sql")),
    (2, "dados completos dos compradores e da unidade", include_str!("../migrations/002_dados_completos.sql")),
    (3, "pagamentos, chaves, empreendimentos e anexos", include_str!("../migrations/003_pagamentos_anexos.sql")),
    (4, "indices de correcao", include_str!("../migrations/004_indices.sql")),
    (5, "suite, assinatura, pos-obra e anexos detalhados", include_str!("../migrations/005_suite_posobra.sql")),
];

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
    disco_livre: u64,
    disco_total: u64,
}

/// Espaço (livre, total) do disco onde fica a pasta.
#[cfg(windows)]
fn espaco_disco(p: &Path) -> (u64, u64) {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let w: Vec<u16> = p.as_os_str().encode_wide().chain(Some(0)).collect();
    let (mut livre, mut total, mut _todo) = (0u64, 0u64, 0u64);
    let ok = unsafe { GetDiskFreeSpaceExW(w.as_ptr(), &mut livre, &mut total, &mut _todo) };
    if ok == 0 { (0, 0) } else { (livre, total) }
}

#[cfg(unix)]
fn espaco_disco(p: &Path) -> (u64, u64) {
    use std::os::unix::ffi::OsStrExt;
    let c = match std::ffi::CString::new(p.as_os_str().as_bytes()) {
        Ok(c) => c,
        Err(_) => return (0, 0),
    };
    let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut st) } != 0 {
        return (0, 0);
    }
    let bloco = st.f_frsize as u64;
    (st.f_bavail as u64 * bloco, st.f_blocks as u64 * bloco)
}

/// Busca a série no Banco Central (SGS). Devolve o JSON como veio: [{"data":"01/01/2026","valor":"0.35"}, ...]
#[tauri::command]
async fn buscar_indice(serie: u32, inicio: String, fim: String) -> Result<String, String> {
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let url = format!("https://api.bcb.gov.br/dados/serie/bcdata.sgs.{serie}/dados?formato=json&dataInicial={inicio}&dataFinal={fim}");
    let cliente = reqwest::Client::builder()
        .user_agent("SistemaBarbosa")
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    let r = cliente.get(url).send().await.map_err(|e| format!("Sem conexão com o Banco Central: {e}"))?;
    // O Banco Central responde 404 quando ainda não há índice no período (ex.: venda deste mês).
    if r.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok("[]".into());
    }
    if !r.status().is_success() {
        return Err(format!("O Banco Central respondeu {}", r.status()));
    }
    r.text().await.map_err(|e| e.to_string())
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
    let (disco_livre, disco_total) = espaco_disco(p.parent().unwrap_or(&p));
    Ok(StorageInfo {
        disco_livre,
        disco_total,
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

fn pasta_comprovantes(app: &AppHandle) -> Result<PathBuf, String> {
    let docs = app.path().document_dir().map_err(|e| e.to_string())?;
    Ok(docs.join("Sistema Barbosa").join("Comprovantes"))
}

/// Nome de arquivo seguro para o Windows (sem \\ / : * ? " < > |).
fn nome_seguro(nome: &str) -> String {
    let limpo: String = nome
        .chars()
        .map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { '-' } else { c })
        .collect();
    let limpo = limpo.trim().trim_end_matches('.').to_string();
    if limpo.is_empty() { "comprovante".into() } else { limpo }
}

/// Salva o PDF em Documentos/Sistema Barbosa/Comprovantes sem sobrescrever outro arquivo.
#[tauri::command]
fn salvar_pdf(app: AppHandle, nome: String, bytes: Vec<u8>) -> Result<String, String> {
    let pasta = pasta_comprovantes(&app)?;
    fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
    let base = nome_seguro(&nome);
    let mut caminho = pasta.join(format!("{base}.pdf"));
    let mut n = 2;
    while caminho.exists() {
        caminho = pasta.join(format!("{base} ({n}).pdf"));
        n += 1;
    }
    fs::write(&caminho, bytes).map_err(|e| e.to_string())?;
    Ok(caminho.to_string_lossy().to_string())
}

#[derive(Serialize)]
struct ArquivoAnexado {
    caminho: String,
    nome: String,
    tamanho: u64,
}

/// Copia um arquivo escolhido pela pessoa para Documentos/Sistema Barbosa/Anexos/<pasta>.
/// O original fica onde estava; o app guarda a própria cópia.
#[tauri::command]
fn anexar_arquivo(app: AppHandle, origem: String, pasta: String) -> Result<ArquivoAnexado, String> {
    let docs = app.path().document_dir().map_err(|e| e.to_string())?;
    let destino_pasta = docs.join("Sistema Barbosa").join("Anexos").join(nome_seguro(&pasta));
    fs::create_dir_all(&destino_pasta).map_err(|e| e.to_string())?;
    let origem_path = Path::new(&origem);
    let nome = origem_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "arquivo".into());
    let (base, ext) = match nome.rsplit_once('.') {
        Some((b, e)) => (nome_seguro(b), format!(".{}", nome_seguro(e))),
        None => (nome_seguro(&nome), String::new()),
    };
    let mut destino = destino_pasta.join(format!("{base}{ext}"));
    let mut n = 2;
    while destino.exists() {
        destino = destino_pasta.join(format!("{base} ({n}){ext}"));
        n += 1;
    }
    fs::copy(origem_path, &destino).map_err(|e| e.to_string())?;
    Ok(ArquivoAnexado {
        caminho: destino.to_string_lossy().to_string(),
        nome,
        tamanho: file_size(&destino),
    })
}

/// Apaga a cópia de um anexo (só dentro da pasta de anexos do app).
#[tauri::command]
fn excluir_arquivo(app: AppHandle, caminho: String) -> Result<(), String> {
    let docs = app.path().document_dir().map_err(|e| e.to_string())?;
    let raiz = docs.join("Sistema Barbosa").join("Anexos");
    let alvo = PathBuf::from(&caminho);
    if !alvo.starts_with(&raiz) {
        return Err("Arquivo fora da pasta de anexos".into());
    }
    let _ = fs::remove_file(&alvo);
    Ok(())
}

#[tauri::command]
fn caminho_comprovantes(app: AppHandle) -> Result<String, String> {
    let pasta = pasta_comprovantes(&app)?;
    fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
    Ok(pasta.to_string_lossy().to_string())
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
    MIGRACOES
        .iter()
        .map(|(version, description, sql)| Migration {
            version: *version,
            description,
            sql,
            kind: MigrationKind::Up,
        })
        .collect()
}

/// O banco guarda uma "impressão digital" (checksum) de cada migração já aplicada.
/// O Git no Windows troca as quebras de linha dos .sql (LF/CRLF) conforme onde o app foi
/// compilado, e a impressão digital muda sem o conteúdo mudar. Isso impedia o banco de abrir.
/// Aqui a impressão digital é atualizada quando a única diferença é a quebra de linha.
#[tauri::command]
async fn preparar_banco(app: AppHandle) -> Result<u32, String> {
    let caminho = db_path(&app)?;
    if !caminho.exists() {
        return Ok(0);
    }
    let mut conn = SqliteConnectOptions::new()
        .filename(&caminho)
        .connect()
        .await
        .map_err(|e| e.to_string())?;
    let linhas = match sqlx::query("SELECT version, checksum FROM _sqlx_migrations")
        .fetch_all(&mut conn)
        .await
    {
        Ok(l) => l,
        Err(_) => return Ok(0), // banco novo, sem migrações ainda
    };
    let mut corrigidas = 0;
    for linha in linhas {
        let versao: i64 = linha.get(0);
        let atual: Vec<u8> = linha.get(1);
        let Some((_, _, sql)) = MIGRACOES.iter().find(|(v, _, _)| *v == versao) else {
            continue;
        };
        let certo = Sha384::digest(sql.as_bytes()).to_vec();
        if atual == certo {
            continue;
        }
        let lf = sql.replace("\r\n", "\n");
        let crlf = lf.replace('\n', "\r\n");
        let mesma_migracao = [lf, crlf]
            .iter()
            .any(|v| Sha384::digest(v.as_bytes()).to_vec() == atual);
        if mesma_migracao {
            sqlx::query("UPDATE _sqlx_migrations SET checksum = ? WHERE version = ?")
                .bind(certo)
                .bind(versao)
                .execute(&mut conn)
                .await
                .map_err(|e| e.to_string())?;
            corrigidas += 1;
        }
    }
    drop(conn);
    Ok(corrigidas)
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
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build());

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
            preparar_banco,
            salvar_pdf,
            anexar_arquivo,
            excluir_arquivo,
            caminho_comprovantes,
            default_backup_dir,
            ensure_dir,
            list_backups,
            prune_backups,
            restore_backup,
            delete_database,
            storage_info,
            buscar_indice,
            write_text_file,
            read_text_file,
            set_close_to_tray
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Sistema Barbosa");
}
