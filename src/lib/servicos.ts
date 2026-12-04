// Backups, atualizações e notificações.
import { invoke } from "@tauri-apps/api/core";
import { check, Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { closeDb, copiarBancoPara, parcelasEmAberto } from "./db";
import { brl, hojeISO, isoDe } from "./format";
import type { Configuracoes } from "./settings";

// ---------- Backups ----------

export interface BackupInfo {
  path: string;
  name: string;
  size: number;
  modified: number;
}

const sep = (p: string) => (p.includes("\\") ? "\\" : "/");

export async function fazerBackup(pasta: string, manter: number): Promise<string> {
  await invoke("ensure_dir", { path: pasta });
  const d = new Date();
  const carimbo = `${isoDe(d)}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}`;
  const destino = `${pasta}${sep(pasta)}barbosa-${carimbo}.db`;
  await copiarBancoPara(destino);
  await invoke("prune_backups", { dir: pasta, keep: manter });
  return destino;
}

export const listarBackups = (pasta: string) => invoke<BackupInfo[]>("list_backups", { dir: pasta });

export async function restaurarBackup(caminho: string) {
  await closeDb();
  await invoke("restore_backup", { src: caminho });
  await relaunch();
}

export async function apagarTudo() {
  await closeDb();
  await invoke("delete_database");
  await relaunch();
}

const INTERVALO_MS = { diario: 86_400_000, semanal: 7 * 86_400_000, mensal: 30 * 86_400_000 };

/** Roda ao abrir o app: faz backup se já passou o intervalo escolhido. */
export async function backupAutomaticoSePreciso(cfg: Configuracoes): Promise<string | null> {
  if (!cfg.backupAuto || !cfg.backupPasta) return null;
  const ultimo = cfg.ultimoBackup ? new Date(cfg.ultimoBackup).getTime() : 0;
  if (Date.now() - ultimo < INTERVALO_MS[cfg.backupFrequencia]) return null;
  await fazerBackup(cfg.backupPasta, cfg.backupManter);
  return new Date().toISOString();
}

// ---------- Atualizações ----------

export async function procurarAtualizacao(): Promise<Update | null> {
  return check();
}

export interface ProgressoDownload {
  fase: "baixando" | "instalando";
  baixado: number;
  total: number; // 0 quando o servidor não informa o tamanho
}

export async function instalarAtualizacao(update: Update, aoProgredir?: (p: ProgressoDownload) => void) {
  let total = 0;
  let baixado = 0;
  await update.downloadAndInstall((ev) => {
    if (ev.event === "Started") total = ev.data.contentLength ?? 0;
    if (ev.event === "Progress") baixado += ev.data.chunkLength;
    if (ev.event === "Finished") return aoProgredir?.({ fase: "instalando", baixado, total });
    aoProgredir?.({ fase: "baixando", baixado, total });
  });
  await relaunch();
}

// ---------- Notificações ----------

/** Avisa uma vez por dia sobre parcelas vencendo e atrasadas. Devolve true se avisou. */
export async function avisarVencimentos(cfg: Configuracoes): Promise<boolean> {
  const hoje = hojeISO();
  if (cfg.ultimoAviso === hoje) return false;
  if (cfg.avisoDiasAntes < 0 && !cfg.avisarAtrasadas) return false;

  const limite = new Date();
  limite.setDate(limite.getDate() + Math.max(0, cfg.avisoDiasAntes));
  const abertas = await parcelasEmAberto(isoDe(limite));
  const atrasadas = abertas.filter((p) => p.vencimento < hoje);
  const proximas = cfg.avisoDiasAntes >= 0 ? abertas.filter((p) => p.vencimento >= hoje) : [];
  const lista = [...(cfg.avisarAtrasadas ? atrasadas : []), ...proximas];
  if (!lista.length) return false;

  let ok = await isPermissionGranted();
  if (!ok) ok = (await requestPermission()) === "granted";
  if (!ok) return false;

  const soma = lista.reduce((a, p) => a + p.valor, 0);
  const partes: string[] = [];
  if (cfg.avisarAtrasadas && atrasadas.length) partes.push(`${atrasadas.length} atrasada(s)`);
  if (proximas.length) partes.push(`${proximas.length} vencendo em breve`);
  sendNotification({
    title: "Sistema Barbosa · pagamentos",
    body: `${partes.join(" e ")} · total ${brl(soma)}`,
    ...(cfg.somAvisos ? { sound: "default" } : {}),
  });
  return true;
}
