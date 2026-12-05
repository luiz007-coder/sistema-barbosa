// Regras da venda: cálculo da entrada/financiamento e geração das parcelas.
// Tudo em centavos.

export interface Intermediaria {
  data: string; // 'AAAA-MM' ou 'AAAA-MM-DD'
  valor: number;
}

export interface PlanoVenda {
  valor: number;
  pctEntrada: number;
  sinal: number;
  sinalData: string; // 'AAAA-MM-DD'
  qtdMensais: number;
  mensal: number;
  diaPagamento: number;
  primeiraMensal: string; // 'AAAA-MM'
  intermediarias: Intermediaria[];
  chaves: number; // parcela paga na entrega das chaves (direto à construtora)
  temCorretagem: boolean;
  pctCorretagem: number;
  entrega: string; // 'AAAA-MM'
}

export type TipoParcela = "sinal" | "mensal" | "intermediaria" | "chaves" | "financiamento";

export interface ParcelaGerada {
  tipo: TipoParcela;
  numero: number;
  total: number;
  vencimento: string;
  valor: number;
}

export interface Resumo {
  entrada: number;
  financiamento: number;
  totalMensais: number;
  totalIntermediarias: number;
  chaves: number;
  plano: number;
  diferenca: number; // plano - entrada (positivo = sobra)
  corretagem: number;
  mensalSugerida: number; // valor da mensal que faria o plano fechar
  ajusteUltimaMensal: number; // centavos de arredondamento somados à última mensal
}

export function resumir(p: PlanoVenda): Resumo {
  const pctE = Math.min(100, Math.max(0, p.pctEntrada || 0));
  const entrada = Math.round((p.valor * pctE) / 100);
  const financiamento = p.valor - entrada;
  const qtd = Math.max(0, Math.round(p.qtdMensais));
  const totalIntermediarias = p.intermediarias.reduce((a, i) => a + (i.valor || 0), 0);
  const chaves = Math.max(0, p.chaves || 0);
  let totalMensais = qtd * p.mensal;
  // A última mensal absorve a diferença quando ela é:
  //  - arredondamento (menos de 1 centavo por mensal), ou
  //  - a sobra de uma mensal (ex.: 1.500 × 7 passa da entrada em 300 → a última fica 1.200).
  const bruta = p.sinal + totalMensais + totalIntermediarias + chaves - entrada;
  const ajusteUltimaMensal = bruta !== 0 && qtd > 0 && p.mensal > 0 && (Math.abs(bruta) <= qtd || (bruta > 0 && bruta < p.mensal)) ? -bruta : 0;
  totalMensais += ajusteUltimaMensal;
  const plano = p.sinal + totalMensais + totalIntermediarias + chaves;
  const corretagem = p.temCorretagem ? Math.round((p.valor * (p.pctCorretagem || 0)) / 100) : 0;
  const mensalSugerida = qtd > 0 ? Math.max(0, Math.floor((entrada - p.sinal - totalIntermediarias - chaves) / qtd)) : 0;
  return {
    entrada,
    financiamento,
    totalMensais,
    totalIntermediarias,
    chaves,
    plano,
    diferenca: plano - entrada,
    corretagem,
    mensalSugerida,
    ajusteUltimaMensal,
  };
}

const diasNoMes = (ano: number, mes1a12: number) => new Date(ano, mes1a12, 0).getDate();

/** Monta 'AAAA-MM-DD' respeitando meses mais curtos (dia 31 em fevereiro vira 28/29). */
export function vencimentoNoMes(ano: number, mes1a12: number, dia: number): string {
  const d = Math.min(Math.max(1, dia || 1), diasNoMes(ano, mes1a12));
  return `${ano}-${String(mes1a12).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function somarMeses(anoMes: string, n: number): { ano: number; mes: number } {
  const [a, m] = anoMes.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
}

export function gerarParcelas(p: PlanoVenda): ParcelaGerada[] {
  const out: ParcelaGerada[] = [];
  if (p.sinal > 0) {
    out.push({ tipo: "sinal", numero: 1, total: 1, vencimento: p.sinalData || hoje(), valor: p.sinal });
  }
  const qtd = Math.max(0, Math.round(p.qtdMensais));
  const r = resumir(p);
  if (qtd > 0 && p.mensal > 0 && /^\d{4}-\d{2}/.test(p.primeiraMensal)) {
    for (let i = 0; i < qtd; i++) {
      const { ano, mes } = somarMeses(p.primeiraMensal.slice(0, 7), i);
      const valor = p.mensal + (i === qtd - 1 ? r.ajusteUltimaMensal : 0);
      out.push({ tipo: "mensal", numero: i + 1, total: qtd, vencimento: vencimentoNoMes(ano, mes, p.diaPagamento), valor });
    }
  }
  const inters = p.intermediarias.filter((i) => i.valor > 0 && /^\d{4}-\d{2}/.test(i.data));
  inters
    .slice()
    .sort((a, b) => a.data.localeCompare(b.data))
    .forEach((it, idx) => {
      const [a, m, d] = it.data.split("-").map(Number);
      out.push({
        tipo: "intermediaria",
        numero: idx + 1,
        total: inters.length,
        vencimento: vencimentoNoMes(a, m, d || p.diaPagamento),
        valor: it.valor,
      });
    });
  if (r.chaves > 0 && /^\d{4}-\d{2}/.test(p.entrega)) {
    const [a, m] = p.entrega.split("-").map(Number);
    out.push({ tipo: "chaves", numero: 1, total: 1, vencimento: vencimentoNoMes(a, m, p.diaPagamento), valor: r.chaves });
  }
  if (r.financiamento > 0 && /^\d{4}-\d{2}/.test(p.entrega)) {
    const [a, m] = p.entrega.split("-").map(Number);
    out.push({ tipo: "financiamento", numero: 1, total: 1, vencimento: vencimentoNoMes(a, m, p.diaPagamento), valor: r.financiamento });
  }
  const ordem: Record<TipoParcela, number> = { sinal: 0, mensal: 1, intermediaria: 2, chaves: 3, financiamento: 4 };
  return out.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || ordem[a.tipo] - ordem[b.tipo]);
}

export function nomeParcela(tipo: TipoParcela, numero: number, total: number): string {
  switch (tipo) {
    case "sinal":
      return "Sinal";
    case "mensal":
      return `Mensal ${numero} de ${total}`;
    case "intermediaria":
      return `Intermediária ${numero} de ${total}`;
    case "chaves":
      return "Parcela das chaves";
    case "financiamento":
      return "Financiamento (entrega das chaves)";
  }
}

function hoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---------- Recálculo quando alguém paga a mais/menos ou muda o valor de uma parcela ----------

export type ModoRecalculo = "proximas" | "ultimas" | "nenhum";

export const MODOS_RECALCULO: { valor: ModoRecalculo; titulo: string; desc: string }[] = [
  { valor: "proximas", titulo: "Dividir entre as próximas parcelas", desc: "A diferença é dividida por igual entre as parcelas em aberto do mesmo tipo (ex.: as mensais)." },
  { valor: "ultimas", titulo: "Abater das últimas parcelas", desc: "Quem pagou a mais quita as últimas parcelas primeiro, de trás pra frente." },
  { valor: "nenhum", titulo: "Não recalcular", desc: "As outras parcelas continuam com o mesmo valor." },
];

/**
 * Espalha `diferenca` (centavos) nas parcelas em aberto. Positivo = pagou a mais (as outras diminuem);
 * negativo = pagou a menos (as outras aumentam). Devolve o novo valor de cada parcela alterada.
 * Nenhuma parcela fica negativa; as que chegam a zero ficam quitadas.
 */
export function redistribuir(abertas: { id: number; valor: number }[], diferenca: number, modo: ModoRecalculo): Map<number, number> {
  const novos = new Map<number, number>();
  if (!abertas.length || !diferenca || modo === "nenhum") return novos;
  if (modo === "ultimas") {
    if (diferenca < 0) {
      const ult = abertas[abertas.length - 1];
      novos.set(ult.id, ult.valor - diferenca);
      return novos;
    }
    let resta = diferenca;
    for (let i = abertas.length - 1; i >= 0 && resta > 0; i--) {
      const tira = Math.min(abertas[i].valor, resta);
      novos.set(abertas[i].id, abertas[i].valor - tira);
      resta -= tira;
    }
    return novos;
  }
  // "proximas": cada parcela em aberto recebe a mesma parte da diferença.
  // Se uma parcela não aguenta a sua parte, ela zera e o resto se divide nas demais.
  let fila = abertas.slice();
  let resta = diferenca;
  while (fila.length && resta) {
    const parte = Math.trunc(resta / fila.length);
    const zeram = resta > 0 ? fila.filter((p) => p.valor <= parte) : [];
    if (zeram.length) {
      zeram.forEach((p) => { novos.set(p.id, 0); resta -= p.valor; });
      fila = fila.filter((p) => !zeram.includes(p));
      continue;
    }
    const sobra = resta - parte * fila.length; // centavos que não dividem certo
    fila.forEach((p, i) => novos.set(p.id, p.valor - parte - (i === fila.length - 1 ? sobra : 0)));
    break;
  }
  return novos;
}
