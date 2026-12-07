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

// "Olho" de esconder valores (como nos apps de banco). Os PDFs sempre usam brlSempre.
let ocultos = false;
const OCULTO = "R$ •••••";
export const setValoresOcultos = (v: boolean) => { ocultos = v; };

/** 125000 -> "R$ 1.250,00", mesmo com os valores escondidos (para PDFs). */
export const brlSempre = (centavos: number) => "R$ " + nf2.format((centavos || 0) / 100);

/** 125000 -> "R$ 1.250,00" (ou "R$ •••••" com os valores escondidos) */
export const brl = (centavos: number) => (ocultos ? OCULTO : brlSempre(centavos));

/** Versão curta para painéis: sem centavos quando o valor é redondo. */
export const brlCurto = (centavos: number) =>
  ocultos ? OCULTO : centavos % 100 === 0 ? "R$ " + nf0.format(centavos / 100) : brlSempre(centavos);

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
  if (h < 5) return "Boa madrugada";
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

// Saudações do Início, no estilo da tela inicial do Claude. "{n}" vira o nome.
const SAUDACOES: Record<"madrugada" | "manha" | "tarde" | "noite" | "sempre", string[]> = {
  madrugada: ["Acordado ainda, {n}?", "Madrugada produtiva, {n}?", "Boa madrugada, {n}"],
  manha: ["Bom dia, {n}", "Bom dia, {n}. Café já tá pronto?", "Bora começar o dia, {n}?", "Manhã boa pra vender, {n}"],
  tarde: ["Boa tarde, {n}", "Boa tarde, {n}. Como tá o dia?", "E a tarde, {n}? Rendendo?"],
  noite: ["Boa noite, {n}", "Fechando o dia, {n}?", "Boa noite, {n}. Tudo em ordem?"],
  sempre: ["E aí, {n}. Tudo certo?", "Olá, {n}", "Bem-vindo de volta, {n}", "Que bom te ver, {n}", "Bora vender, {n}?", "Tudo tranquilo, {n}?"],
};

// Sorteada uma vez: só muda quando o app abre de novo, quando passa o período do dia ou quando muda o nome.
let saudacaoGuardada: { chave: string; texto: string } | null = null;

/** Saudação aleatória que combina com a hora do dia (a mesma até mudar o período). */
export function saudacaoAleatoria(nome: string): string {
  const h = new Date().getHours();
  const periodo = h < 5 ? "madrugada" : h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
  const chave = `${periodo}|${nome}`;
  if (saudacaoGuardada?.chave === chave) return saudacaoGuardada.texto;
  const texto = sortearSaudacao(nome, periodo);
  saudacaoGuardada = { chave, texto };
  return texto;
}

function sortearSaudacao(nome: string, periodo: "madrugada" | "manha" | "tarde" | "noite"): string {
  const lista = [...SAUDACOES[periodo], ...SAUDACOES.sempre];
  const f = lista[Math.floor(Math.random() * lista.length)];
  // Sem nome cadastrado: tira o ", {n}" e o "{n}" que sobrar.
  return nome ? f.replace("{n}", nome) : f.replace(/,? \{n\}/, "").replace("{n}", "").trim();
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  if (n < 1024 ** 4) return `${(n / 1024 ** 3).toFixed(n < 100 * 1024 ** 3 ? 1 : 0).replace(".", ",")} GB`;
  return `${(n / 1024 ** 4).toFixed(1).replace(".", ",")} TB`;
}

export function dataHora(d: Date): string {
  return `${data(isoDe(d))}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// ---------- Valor por extenso (recibos) ----------

const UNIDADES = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CENTENAS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ate999(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cem";
  const c = Math.floor(n / 100);
  const r = n % 100;
  const partes: string[] = [];
  if (c) partes.push(CENTENAS[c]);
  if (r) {
    if (r < 20) partes.push(UNIDADES[r]);
    else {
      const d = Math.floor(r / 10);
      const u = r % 10;
      partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d]);
    }
  }
  return partes.join(" e ");
}

function inteiroPorExtenso(n: number): string {
  if (n === 0) return "zero";
  const grupos: number[] = [];
  while (n > 0) {
    grupos.push(n % 1000);
    n = Math.floor(n / 1000);
  }
  const nomes: [string, string][] = [["", ""], ["mil", "mil"], ["milhão", "milhões"], ["bilhão", "bilhões"]];
  const partes: string[] = [];
  for (let i = grupos.length - 1; i >= 0; i--) {
    const g = grupos[i];
    if (!g) continue;
    let txt = i === 1 && g === 1 ? "mil" : ate999(g) + (i ? " " + (g === 1 ? nomes[i][0] : nomes[i][1]) : "");
    partes.push(txt);
  }
  // "e" antes do último grupo quando ele é < 100 ou centena redonda (ex.: mil e cinquenta, mil e duzentos)
  if (partes.length > 1) {
    const ultimo = grupos[0];
    if (ultimo && (ultimo < 100 || ultimo % 100 === 0)) {
      const fim = partes.pop()!;
      return partes.join(" ") + " e " + fim;
    }
  }
  return partes.join(" ");
}

/** 125050 -> "mil duzentos e cinquenta reais e cinquenta centavos" */
export function porExtenso(centavos: number): string {
  const reais = Math.floor(Math.abs(centavos) / 100);
  const cents = Math.abs(centavos) % 100;
  const partes: string[] = [];
  if (reais) {
    const txt = inteiroPorExtenso(reais);
    const de = /(milhão|milhões|bilhão|bilhões)$/.test(txt) ? " de" : "";
    partes.push(`${txt}${de} ${reais === 1 ? "real" : "reais"}`);
  }
  if (cents) partes.push(`${inteiroPorExtenso(cents)} ${cents === 1 ? "centavo" : "centavos"}`);
  return partes.length ? partes.join(" e ") : "zero reais";
}

/** "2026-12-04" -> "4 de dezembro de 2026" */
export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${d} de ${nomeMes(m - 1)} de ${a}`;
}

// ---------- Acentos estragados ("VersÃ£o" -> "Versão") ----------

const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

/** Desfaz o estrago de um texto UTF-8 que foi lido como Windows-1252 (até duas vezes). */
export function consertarAcentos(texto: string): string {
  let t = texto;
  for (let i = 0; i < 2 && /Ã|â€|Â/.test(t); i++) {
    const bytes: number[] = [];
    for (const ch of t) {
      const c = ch.codePointAt(0)!;
      if (c < 0x100) bytes.push(c);
      else if (CP1252[c] !== undefined) bytes.push(CP1252[c]);
      else return t;
    }
    try {
      t = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    } catch {
      return t;
    }
  }
  return t;
}

/** "23" ou "Apto 23" → "Apto 23". */
export const apto = (u?: string | null) => {
  const n = (u ?? "").trim().replace(/^ap(to|artamento)?\.?\s*(n[º°o]\.?\s*)?/i, "");
  return n ? `Apto ${n}` : "Apto";
};
