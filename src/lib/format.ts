// Formatação no padrão brasileiro. Dinheiro sempre em CENTAVOS (inteiro).

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_CAP = MESES.map((m) => m[0].toUpperCase() + m.slice(1));

export type FormatoData = "curto" | "extenso";
let formatoData: FormatoData = "curto";
export const setFormatoData = (f: FormatoData) => {
  formatoData = f;
};

const nf2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const nfPct = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** 125000 -> "R$ 1.250,00" */
export const brl = (centavos: number) => "R$ " + nf2.format((centavos || 0) / 100);

/** Versão curta para painéis: sem centavos quando o valor é redondo. */
export const brlCurto = (centavos: number) =>
  centavos % 100 === 0 ? "R$ " + nf0.format(centavos / 100) : brl(centavos);

/** Texto do campo de dinheiro: 125000 -> "1.250,00" */
export const centavosParaCampo = (centavos: number) => (centavos ? nf2.format(centavos / 100) : "");

/** Lê o que a pessoa digitou ("250.000", "1.500,50", "1500") e devolve centavos. */
export function lerDinheiro(texto: string): number {
  const limpo = String(texto ?? "").replace(/[^\d,.-]/g, "");
  if (!limpo) return 0;
  let normal: string;
  if (limpo.includes(",")) normal = limpo.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) normal = limpo.replace(/\./g, "");
  else normal = limpo;
  const n = Number(normal);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function lerNumero(texto: string): number {
  const n = Number(String(texto ?? "").replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export const pct = (n: number) => nfPct.format(n || 0) + "%";

export const hojeISO = () => isoDe(new Date());

export const isoDe = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const mesAtualISO = () => hojeISO().slice(0, 7);

/** "2026-12-20" -> "20/12/2026" (ou "20 de dez. de 2026") */
export function data(iso?: string | null): string {
  if (!iso) return "—";
  const [a, m, d] = iso.split("-").map(Number);
  if (!a || !m) return iso;
  if (!d) return mes(iso);
  if (formatoData === "extenso") return `${d} de ${MESES[m - 1]}. de ${a}`;
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a}`;
}

/** "2028-06" -> "Jun/2028" */
export function mes(iso?: string | null): string {
  if (!iso) return "—";
  const [a, m] = iso.split("-").map(Number);
  if (!a || !m) return iso;
  return `${MESES_CAP[m - 1]}/${a}`;
}

export const nomeMes = (m: number) => ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][m];

export function saudacao(): string {
  const h = new Date().getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

export function dataHora(d: Date): string {
  return `${data(isoDe(d))}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
