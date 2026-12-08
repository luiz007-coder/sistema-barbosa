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
  // Pós-obra: a correção do INCC (ou do índice da venda) paga à construtora depois das chaves.
  // O saldo que sobra é corrigido todo mês por um % fixo (ex.: 1%) + IGP-M do mês.
  posObra: boolean;
  posValor: number; // centavos digitados; 0 = automático (a correção do índice)
  posParcelas: number;
  posInicio: string; // 'AAAA-MM' da 1ª parcela
  posJuros: number; // % ao mês
}

export type TipoParcela = "sinal" | "mensal" | "intermediaria" | "chaves" | "posobra" | "financiamento";

export interface ParcelaGerada {
  tipo: TipoParcela;
  numero: number;
  total: number;
  vencimento: string;
  valor: number;
}

export interface Resumo {
  entrada: number;
  saldoRemanescente: number; // o que sobra depois da entrada (ex.: 80%)
  posObra: number; // valor digitado do pós-obra (0 = automático, vem da correção do índice)
  financiamento: number; // saldo financiado no banco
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
  const saldoRemanescente = p.valor - entrada;
  const posObra = p.posObra ? Math.max(0, p.posValor || 0) : 0;
  const financiamento = saldoRemanescente;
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
    saldoRemanescente,
    posObra,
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
  const ordem: Record<TipoParcela, number> = { sinal: 0, mensal: 1, intermediaria: 2, chaves: 3, financiamento: 4, posobra: 5 };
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
    case "posobra":
      return `Pós-obra ${numero} de ${total}`;
    case "financiamento":
      return "Financiamento (entrega das chaves)";
  }
}

export const mesSeguinte = (anoMes: string) => {
  const { ano, mes } = somarMeses(anoMes.slice(0, 7), 1);
  return `${ano}-${String(mes).padStart(2, "0")}`;
};
export const mesAnterior = (anoMes: string) => {
  const { ano, mes } = somarMeses(anoMes.slice(0, 7), -1);
  return `${ano}-${String(mes).padStart(2, "0")}`;
};

// ---------- Pós-obra: correção mensal de juros + IGP-M ----------

export interface IgpmDoMes {
  valor: number; // % do mês
  fonte: "bcb" | "digitado";
}

export interface LinhaPosObra {
  numero: number;
  mes: string; // 'AAAA-MM' do vencimento
  referencia: string; // mês do IGP-M usado (o anterior ao vencimento, o último divulgado)
  igpm: number | null; // null = ainda não divulgado (conta 0 até sair)
  fonte: "bcb" | "digitado" | "a divulgar";
  fixa: boolean; // valor escolhido à mão (não é redividido)
  taxa: number; // juros + IGP-M (IGP-M negativo conta como 0)
  saldoAntes: number;
  correcao: number;
  parcela: number;
  pago: boolean;
  saldoDepois: number;
}

/**
 * Pós-obra: no 1º mês paga a parcela sobre o valor-base. Do 2º mês em diante, o saldo que sobrou
 * é corrigido por um % fixo (ex.: 1%) + IGP-M do mês anterior (IGP-M negativo conta zero), e a parcela
 * é esse saldo dividido pelas parcelas que faltam. Parcelas já pagas entram pelo valor pago.
 * Ex.: base 10.000, pagou 1.600 → sobram 8.400, que no mês seguinte viram 8.400 + 1% + IGP-M.
 */
export function calcularPosObra(o: {
  base: number;
  parcelas: number;
  inicio: string; // 'AAAA-MM'
  juros: number;
  igpm: (mesReferencia: string) => IgpmDoMes | null;
  pagos?: Map<number, number>; // numero -> valor pago
  fixos?: Map<number, number>; // numero -> valor escolhido para uma parcela em aberto
}) {
  const linhas: LinhaPosObra[] = [];
  let saldo = Math.max(0, Math.round(o.base));
  const n = Math.max(0, Math.round(o.parcelas));
  // Igual à planilha: o que sobra de um mês é corrigido pela taxa (1% + IGP-M do mês anterior) e vira o saldo do mês seguinte.
  // O valor de cada parcela é livre: pago ou escolhido à mão; as outras dividem o saldo que sobrar.
  for (let k = 1; k <= n; k++) {
    const { ano, mes } = somarMeses(o.inicio, k - 1);
    const mesStr = `${ano}-${String(mes).padStart(2, "0")}`;
    const referencia = mesAnterior(mesStr);
    const ig = k > 1 ? o.igpm(referencia) : null;
    const taxa = k > 1 ? (o.juros || 0) + Math.max(0, ig?.valor ?? 0) : 0;
    const correcao = Math.round((saldo * taxa) / 100);
    const saldoAntes = saldo + correcao;
    const pagoValor = o.pagos?.get(k);
    const fixo = pagoValor === undefined ? o.fixos?.get(k) : undefined;
    const automatico = k === n ? saldoAntes : Math.round(saldoAntes / (n - k + 1));
    const parcela = pagoValor ?? (fixo !== undefined ? Math.min(fixo, saldoAntes) : automatico);
    const saldoDepois = Math.max(0, saldoAntes - parcela);
    linhas.push({
      numero: k, mes: mesStr, referencia, igpm: ig ? ig.valor : null, fonte: k === 1 ? "bcb" : ig ? ig.fonte : "a divulgar",
      fixa: fixo !== undefined, taxa, saldoAntes, correcao, parcela, pago: pagoValor !== undefined, saldoDepois,
    });
    saldo = saldoDepois;
  }
  const total = linhas.reduce((a, l) => a + l.parcela, 0);
  // Sobra no fim: só acontece se a última parcela foi fixada (ou paga) abaixo do saldo.
  const restoFinal = linhas.length ? linhas[linhas.length - 1].saldoDepois : 0;
  return { linhas, total, restoFinal, diferenca: total - Math.max(0, Math.round(o.base)) };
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
