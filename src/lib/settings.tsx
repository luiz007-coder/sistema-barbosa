import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { load, Store } from "@tauri-apps/plugin-store";
import { invoke } from "@tauri-apps/api/core";
import { setFormatoData, FormatoData } from "./format";

export interface Configuracoes {
  // Conta
  nome: string;
  apelido: string;
  telefone: string;
  email: string;
  // Backups
  backupAuto: boolean;
  backupFrequencia: "diario" | "semanal" | "mensal";
  backupManter: number;
  backupPasta: string;
  ultimoBackup: string; // ISO
  // Aparência
  tamanhoLetra: "normal" | "grande" | "extra";
  fonte: EstiloLetra;
  acoesParcela: "icones" | "texto";
  tema: "claro" | "escuro" | "sistema";
  altoContraste: boolean;
  reduzirAnimacoes: boolean;
  // Segurança
  senhaAtiva: boolean;
  senhaHash: string;
  senhaDica: string;
  bloqueioMinutos: number; // 0 = nunca
  confirmarExcluir: boolean;
  // Notificações
  avisoDiasAntes: number; // -1 = não avisar
  avisarAtrasadas: boolean;
  somAvisos: boolean;
  ultimoAviso: string; // AAAA-MM-DD
  // Idioma e região
  formatoData: FormatoData;
  // Sistema
  abrirComWindows: boolean;
  aoFechar: "fechar" | "bandeja";
  // Atualizações
  modoAtualizacao: "perguntar" | "automatico" | "nunca";
  mostrarNovidades: boolean;
  ultimaVerificacao: string; // ISO
  ultimaVersaoVista: string;
  // Valores e PDFs
  ocultarValores: boolean;
  corretagemNoPdf: boolean;
}

export const PADRAO: Configuracoes = {
  nome: "",
  apelido: "",
  telefone: "",
  email: "",
  backupAuto: true,
  backupFrequencia: "diario",
  backupManter: 15,
  backupPasta: "",
  ultimoBackup: "",
  tamanhoLetra: "grande",
  fonte: "classico",
  acoesParcela: "icones",
  tema: "claro",
  altoContraste: false,
  reduzirAnimacoes: false,
  senhaAtiva: false,
  senhaHash: "",
  senhaDica: "",
  bloqueioMinutos: 0,
  confirmarExcluir: true,
  avisoDiasAntes: 3,
  avisarAtrasadas: true,
  somAvisos: true,
  ultimoAviso: "",
  formatoData: "curto",
  abrirComWindows: false,
  aoFechar: "fechar",
  modoAtualizacao: "perguntar",
  mostrarNovidades: true,
  ultimaVerificacao: "",
  ultimaVersaoVista: "",
  ocultarValores: false,
  corretagemNoPdf: false,
};

interface Ctx {
  cfg: Configuracoes;
  pronto: boolean;
  set: <K extends keyof Configuracoes>(k: K, v: Configuracoes[K]) => Promise<void>;
  setVarios: (parcial: Partial<Configuracoes>) => Promise<void>;
}

const SettingsCtx = createContext<Ctx | null>(null);
let storePromise: Promise<Store> | null = null;
const getStore = () => (storePromise ??= load("config.json", { autoSave: true }));

const TAMANHOS = { normal: "16px", grande: "18px", extra: "21px" };

const INTER = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = '"Source Serif 4", Georgia, serif';
const POPPINS = 'Poppins, Inter, system-ui, sans-serif';

/** Estilos de letra do app: títulos (--serif) e texto (--sans). */
export const ESTILOS_LETRA = {
  classico: { nome: "Clássico", desc: "Títulos com serifa, texto limpo", titulo: SERIF, texto: INTER },
  moderno: { nome: "Moderno", desc: "Tudo em Inter", titulo: INTER, texto: INTER },
  poppins: { nome: "Poppins", desc: "Arredondada e limpa", titulo: POPPINS, texto: POPPINS },
  times: { nome: "Times", desc: "Times New Roman, cara de documento", titulo: '"Times New Roman", Times, serif', texto: '"Times New Roman", Times, serif' },
  georgia: { nome: "Georgia", desc: "Serifada e bem legível", titulo: "Georgia, serif", texto: "Georgia, serif" },
  windows: { nome: "Windows", desc: "Segoe UI, a letra do Windows", titulo: '"Segoe UI", system-ui, sans-serif', texto: '"Segoe UI", system-ui, sans-serif' },
  arial: { nome: "Arial", desc: "Simples e direta", titulo: "Arial, Helvetica, sans-serif", texto: "Arial, Helvetica, sans-serif" },
} as const;
export type EstiloLetra = keyof typeof ESTILOS_LETRA;

function aplicarNaTela(c: Configuracoes) {
  const root = document.documentElement;
  root.style.setProperty("--base", TAMANHOS[c.tamanhoLetra]);
  const estilo = ESTILOS_LETRA[c.fonte] ?? ESTILOS_LETRA.classico;
  root.style.setProperty("--serif", estilo.titulo);
  root.style.setProperty("--sans", estilo.texto);
  root.dataset.fonte = c.fonte;
  const escuro = c.tema === "escuro" || (c.tema === "sistema" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.dataset.tema = escuro ? "escuro" : "claro";
  root.dataset.contraste = c.altoContraste ? "alto" : "normal";
  root.dataset.animacoes = c.reduzirAnimacoes ? "reduzidas" : "normais";
  setFormatoData(c.formatoData);
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [cfg, setCfg] = useState<Configuracoes>(PADRAO);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    (async () => {
      const store = await getStore();
      const salvo: Partial<Configuracoes> = {};
      for (const [k, v] of await store.entries<unknown>()) (salvo as Record<string, unknown>)[k] = v;
      const final = { ...PADRAO, ...salvo };
      if (!final.backupPasta) {
        try {
          final.backupPasta = await invoke<string>("default_backup_dir");
        } catch {
          /* sem pasta padrão: a pessoa escolhe depois */
        }
      }
      setCfg(final);
      aplicarNaTela(final);
      invoke("set_close_to_tray", { enabled: final.aoFechar === "bandeja" }).catch(() => {});
      setPronto(true);
    })();
  }, []);

  useEffect(() => {
    if (cfg.tema !== "sistema") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = () => aplicarNaTela(cfg);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [cfg]);

  const setVarios = useCallback(async (parcial: Partial<Configuracoes>) => {
    setCfg((atual) => {
      const novo = { ...atual, ...parcial };
      aplicarNaTela(novo);
      return novo;
    });
    const store = await getStore();
    for (const [k, v] of Object.entries(parcial)) await store.set(k, v);
    if ("aoFechar" in parcial) invoke("set_close_to_tray", { enabled: parcial.aoFechar === "bandeja" }).catch(() => {});
  }, []);

  const set = useCallback(
    async <K extends keyof Configuracoes>(k: K, v: Configuracoes[K]) => setVarios({ [k]: v } as Partial<Configuracoes>),
    [setVarios]
  );

  return <SettingsCtx.Provider value={{ cfg, pronto, set, setVarios }}>{children}</SettingsCtx.Provider>;
}

export function useSettings() {
  const c = useContext(SettingsCtx);
  if (!c) throw new Error("useSettings fora do SettingsProvider");
  return c;
}

/** Hash simples da senha (SHA-256 com sal fixo). Fica só neste computador. */
export async function hashSenha(senha: string): Promise<string> {
  const dados = new TextEncoder().encode("sistema-barbosa::" + senha);
  const buf = await crypto.subtle.digest("SHA-256", dados);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
