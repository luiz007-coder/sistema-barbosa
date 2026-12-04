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
  temCorretagem: boolean;
  pctCorretagem: number;
  entrega: string; // 'AAAA-MM'
}

export type TipoParcela = "sinal" | "mensal" | "intermediaria" | "financiamento";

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
  let totalMensais = qtd * p.mensal;
  // Diferença de poucos centavos (menos de 1 centavo por mensal) é arredondamento:
  // a última mensal absorve, e o plano fecha certinho com a entrada.
  const bruta = p.sinal + totalMensais + totalIntermediarias - entrada;
  const ajusteUltimaMensal = bruta !== 0 && qtd > 0 && p.mensal > 0 && Math.abs(bruta) <= qtd ? -bruta : 0;
  totalMensais += ajusteUltimaMensal;
  const plano = p.sinal + totalMensais + totalIntermediarias;
  const corretagem = p.temCorretagem ? Math.round((p.valor * (p.pctCorretagem || 0)) / 100) : 0;
  const mensalSugerida = qtd > 0 ? Math.floor((entrada - p.sinal - totalIntermediarias) / qtd) : 0;
  return {
    entrada,
    financiamento,
    totalMensais,
    totalIntermediarias,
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
  if (r.financiamento > 0 && /^\d{4}-\d{2}/.test(p.entrega)) {
    out.push({ tipo: "financiamento", numero: 1, total: 1, vencimento: p.entrega.slice(0, 7) + "-01", valor: r.financiamento });
  }
  const ordem: Record<TipoParcela, number> = { sinal: 0, mensal: 1, intermediaria: 2, financiamento: 3 };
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
    case "financiamento":
      return "Financiamento (entrega das chaves)";
  }
}

function hoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
