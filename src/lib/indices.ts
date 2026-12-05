// Correção do saldo pelo INCC / IPCA / IGP-M.
// Os índices mensais vêm do Banco Central (SGS) e ficam guardados no banco para funcionar sem internet.
import { invoke } from "@tauri-apps/api/core";
import { getDb } from "./db";

/** Código de cada índice no SGS do Banco Central (variação % mensal). */
export const SERIES: Record<string, number> = { INCC: 192, IPCA: 433, "IGP-M": 189 };

export interface Correcao {
  indice: string;
  de: string; // 'AAAA-MM' do primeiro mês somado
  ate: string; // 'AAAA-MM' do último mês divulgado
  meses: number;
  pct: number; // variação acumulada em %
  fator: number;
  aviso?: string; // ex.: sem internet, usando os índices salvos
}

const atualizados = new Map<string, Promise<string | undefined>>();

/** Baixa os meses que faltam (uma vez por sessão). Devolve um aviso se não conseguiu. */
function atualizar(indice: string, desde: string): Promise<string | undefined> {
  const chave = `${indice}|${desde}`;
  if (!atualizados.has(chave)) {
    atualizados.set(
      chave,
      (async () => {
        const db = await getDb();
        const [{ ultimo }] = await db.select<{ ultimo: string | null }[]>(`SELECT MAX(mes) AS ultimo FROM indices WHERE serie = $1`, [indice]);
        const inicio = ultimo && ultimo > desde ? ultimo : desde;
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
          return ultimo ? `Sem internet agora: usando o ${indice} salvo até ${ultimo.split("-").reverse().join("/")}.` : `Não deu pra buscar o ${indice} agora (${String(e)}).`;
        }
      })()
    );
  }
  return atualizados.get(chave)!;
}

/**
 * Variação acumulada do índice nos meses depois do mês-base (o mês da venda) até o último divulgado.
 * Ex.: venda em jun/2026 → soma jul, ago, set… compostos mês a mês.
 */
export async function correcaoDesde(indice: string, mesBase: string): Promise<Correcao | null> {
  if (!SERIES[indice] || !/^\d{4}-\d{2}$/.test(mesBase)) return null;
  const aviso = await atualizar(indice, mesBase);
  const db = await getDb();
  const meses = await db.select<{ mes: string; valor: number }[]>(`SELECT mes, valor FROM indices WHERE serie = $1 AND mes > $2 ORDER BY mes`, [indice, mesBase]);
  if (!meses.length) return aviso ? { indice, de: mesBase, ate: mesBase, meses: 0, pct: 0, fator: 1, aviso } : { indice, de: mesBase, ate: mesBase, meses: 0, pct: 0, fator: 1 };
  const fator = meses.reduce((f, x) => f * (1 + x.valor / 100), 1);
  return { indice, de: meses[0].mes, ate: meses[meses.length - 1].mes, meses: meses.length, pct: (fator - 1) * 100, fator, aviso };
}

/** Mês-base da venda: o mês da data da venda (ou do sinal). */
export function mesBaseVenda(v: { data_venda?: string; sinal_data?: string; criado_em?: string }) {
  return (v.data_venda || v.sinal_data || v.criado_em || "").slice(0, 7);
}
