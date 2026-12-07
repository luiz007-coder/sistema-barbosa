// Índices de correção (INCC, IPCA, IGP-M) vindos do Banco Central (SGS).
// Ficam guardados no banco para funcionar sem internet.
import { invoke } from "@tauri-apps/api/core";
import { getDb } from "./db";

/** Código de cada índice no SGS do Banco Central (variação % mensal). */
export const SERIES: Record<string, number> = { INCC: 192, IPCA: 433, "IGP-M": 189 };

const atualizados = new Map<string, Promise<string | undefined>>();

/** Baixa os meses que faltam a partir de `desde` (uma vez por sessão). Devolve um aviso se não conseguiu. */
export function atualizarIndice(indice: string, desde: string): Promise<string | undefined> {
  const chave = `${indice}|${desde}`;
  if (!SERIES[indice]) return Promise.resolve(undefined);
  if (!atualizados.has(chave)) {
    atualizados.set(
      chave,
      (async () => {
        const db = await getDb();
        const [{ ultimo }] = await db.select<{ ultimo: string | null }[]>(`SELECT MAX(mes) AS ultimo FROM indices WHERE serie = $1`, [indice]);
        const [{ primeiro }] = await db.select<{ primeiro: string | null }[]>(`SELECT MIN(mes) AS primeiro FROM indices WHERE serie = $1`, [indice]);
        // Já temos tudo desde `desde`? Então só busca o que veio depois do último guardado.
        const inicio = primeiro && primeiro <= desde && ultimo ? ultimo : desde;
        const [a, m] = inicio.split("-");
        try {
          const h = new Date();
          const fim = `${String(h.getDate()).padStart(2, "0")}/${String(h.getMonth() + 1).padStart(2, "0")}/${h.getFullYear()}`;
          const texto = await invoke<string>("buscar_indice", { serie: SERIES[indice], inicio: `01/${m}/${a}`, fim });
          const dados = JSON.parse(texto);
          const linhas = (Array.isArray(dados) ? dados : []) as { data: string; valor: string }[];
          for (const l of linhas) {
            const [, mm, aa] = l.data.split("/");
            const v = parseFloat(String(l.valor).replace(",", "."));
            if (!isNaN(v)) await db.execute(`INSERT OR REPLACE INTO indices (serie, mes, valor) VALUES ($1, $2, $3)`, [indice, `${aa}-${mm}`, v]);
          }
          return undefined;
        } catch (e) {
          atualizados.delete(chave); // tenta de novo na próxima vez
          return ultimo
            ? `Sem internet agora: usando o ${indice} salvo até ${ultimo.split("-").reverse().join("/")}.`
            : `Não deu pra buscar o ${indice} agora (${String(e)}).`;
        }
      })()
    );
  }
  return atualizados.get(chave)!;
}

/** Valores mensais (%) do índice entre `de` e `ate` ('AAAA-MM', inclusive). */
export async function valoresDoIndice(indice: string, de: string, ate: string): Promise<{ valores: Map<string, number>; aviso?: string }> {
  const aviso = await atualizarIndice(indice, de);
  const db = await getDb();
  const linhas = await db.select<{ mes: string; valor: number }[]>(
    `SELECT mes, valor FROM indices WHERE serie = $1 AND mes >= $2 AND mes <= $3 ORDER BY mes`,
    [indice, de, ate]
  );
  return { valores: new Map(linhas.map((l) => [l.mes, l.valor])), aviso };
}

export interface Periodo {
  indice: string;
  de: string;
  ate: string;
  meses: { mes: string; valor: number | null }[]; // null = ainda não divulgado
  soma: number; // soma simples das variações (%)
  divulgados: number;
  aviso?: string;
}

/** Lista os meses de `de` a `ate` ('AAAA-MM'). */
export function mesesEntre(de: string, ate: string): string[] {
  const out: string[] = [];
  if (!/^\d{4}-\d{2}$/.test(de) || !/^\d{4}-\d{2}$/.test(ate) || de > ate) return out;
  let [a, m] = de.split("-").map(Number);
  for (let i = 0; i < 600; i++) {
    const s = `${a}-${String(m).padStart(2, "0")}`;
    out.push(s);
    if (s === ate) break;
    m++;
    if (m > 12) { m = 1; a++; }
  }
  return out;
}

/** INCC (ou outro índice) do período: soma simples de todos os meses. */
export async function somaDoPeriodo(indice: string, de: string, ate: string): Promise<Periodo> {
  const { valores, aviso } = await valoresDoIndice(indice, de, ate);
  const meses = mesesEntre(de, ate).map((m) => ({ mes: m, valor: valores.has(m) ? valores.get(m)! : null }));
  const soma = meses.reduce((s, x) => s + (x.valor ?? 0), 0);
  return { indice, de, ate, meses, soma, divulgados: meses.filter((x) => x.valor !== null).length, aviso };
}

/** Último mês guardado do índice (para o período automático). */
export async function ultimoMes(indice: string): Promise<string | null> {
  const db = await getDb();
  const [{ ultimo }] = await db.select<{ ultimo: string | null }[]>(`SELECT MAX(mes) AS ultimo FROM indices WHERE serie = $1`, [indice]);
  return ultimo;
}

/** Mês-base da venda: o mês da data da venda (ou do sinal). */
export function mesBaseVenda(v: { data_venda?: string; sinal_data?: string; criado_em?: string }) {
  return (v.data_venda || v.sinal_data || v.criado_em || "").slice(0, 7);
}
