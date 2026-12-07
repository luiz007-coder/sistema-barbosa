// Os documentos em PDF do Sistema Barbosa. Cada função devolve a definição pronta para salvarEAbrir().
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import type { Cliente, DadosCliente, FichaVenda, Parcela, VendaCompleta, VendaLista } from "./db";
import { enderecoCompleto, planoDaVenda } from "./db";
import { apto, brlSempre as brl, data, dataPorExtenso, hojeISO, mes, pct, porExtenso } from "./format";
import { gerarParcelas, nomeParcela, PlanoVenda, resumir, TipoParcela } from "./plano";
import { assinaturas, aviso, caixas, COR, dados, documento, paragrafo, secao, situacao, tabela, topo } from "./pdf";

export interface Emissor {
  nome: string;
  telefone?: string;
  email?: string;
}

const pad = (n: number, t = 4) => String(n).padStart(t, "0");

/** Opções dos PDFs, ajustadas pelo app antes de gerar (Configurações). */
export const opcoesPdf = { corretagem: false };

// ---------- Ajudantes ----------

interface ParcelaDoc {
  tipo: TipoParcela;
  numero: number;
  total: number;
  vencimento: string;
  valor: number;
  pago_em?: string | null;
  valor_pago?: number | null;
  forma?: string;
}

/** Venda em formato único, vinda de uma venda salva ou da ficha ainda não salva. */
interface VendaDoc {
  id?: number;
  unidade: string;
  empreendimento: string;
  bloco: string;
  andar: string;
  area: number;
  vagas: number;
  vagasCobertura: string;
  dataVenda: string;
  banco: string;
  corretor: string;
  papeis: string[];
  indice: string;
  entrega: string;
  observacoes: string;
  suite: string;
  assinatura: string;
  compradores: (DadosCliente | Cliente)[];
  plano: PlanoVenda;
  parcelas: ParcelaDoc[];
}

function daVenda(v: VendaCompleta): VendaDoc {
  return {
    id: v.id,
    unidade: v.unidade,
    empreendimento: v.empreendimento ?? "",
    bloco: v.bloco,
    andar: v.andar,
    area: v.area,
    vagas: v.vagas,
    vagasCobertura: v.vagas_cobertura,
    dataVenda: v.data_venda,
    banco: v.banco,
    corretor: v.corretor,
    papeis: [v.papel1, v.papel2].filter((_, i) => !!v.compradores[i]),
    indice: v.indice,
    entrega: v.entrega,
    observacoes: v.observacoes,
    suite: v.suite,
    assinatura: v.assinatura,
    compradores: v.compradores.filter((c): c is Cliente => !!c),
    plano: planoDaVenda(v),
    parcelas: v.parcelas,
  };
}

function daFicha(f: FichaVenda): VendaDoc {
  return {
    unidade: f.unidade || "Unidade",
    empreendimento: f.empreendimento,
    bloco: f.bloco,
    andar: f.andar,
    area: f.area,
    vagas: f.vagas,
    vagasCobertura: f.vagasCobertura,
    dataVenda: f.dataVenda,
    banco: f.banco,
    corretor: f.corretor,
    papeis: [f.papel1, f.papel2].filter((_, i) => !![f.comprador1, f.comprador2][i].nome.trim()),
    indice: f.indice,
    entrega: f.entrega,
    observacoes: f.observacoes,
    suite: f.suite,
    assinatura: f.assinatura,
    compradores: [f.comprador1, f.comprador2].filter((c) => c.nome.trim()),
    plano: f,
    parcelas: gerarParcelas(f),
  };
}

const nomeUnidade = (v: { unidade: string }) => apto(v.unidade);
const valorEfetivo = (p: ParcelaDoc) => (p.pago_em ? (p.valor_pago ?? p.valor) : p.valor);
const vagasTexto = (v: VendaDoc) => (v.vagas ? `${v.vagas}${v.vagasCobertura ? ` (${v.vagasCobertura === "descoberta" ? "sem cobertura" : "com cobertura"})` : ""}` : "");
const nomesCompradores = (v: VendaDoc) => v.compradores.map((c) => c.nome).join(" e ") || "Compradores não informados";

function qualificacao(c: DadosCliente | Cliente): string {
  const partes = [c.nome];
  const extras = [c.nacionalidade, c.estado_civil?.toLowerCase(), c.profissao?.toLowerCase(), c.cpf && `CPF ${c.cpf}`, c.rg && `RG ${c.rg}`].filter(Boolean);
  return extras.length ? `${partes[0]} (${extras.join(", ")})` : partes[0];
}

function situacaoParcela(p: ParcelaDoc): Content {
  const hoje = hojeISO();
  if (p.tipo === "financiamento") return situacao("Na entrega", "entrega");
  if (p.pago_em && p.forma === "Antecipação") return situacao("Quitada (antecipação)", "pago");
  if (p.pago_em) return situacao(`Pago em ${data(p.pago_em)}`, "pago");
  if (p.vencimento < hoje) return situacao("Atrasada", "atrasado");
  if (p.vencimento.slice(0, 7) === hoje.slice(0, 7)) return situacao("Vence este mês", "mes");
  return situacao("A vencer", "aberto");
}

function blocoCompradores(v: VendaDoc): Content[] {
  if (!v.compradores.length) return [{ text: "Nenhum comprador informado.", style: "pequeno" }];
  return v.compradores.flatMap((c, i): Content[] => [
    { text: [{ text: c.nome }, { text: `  ·  ${v.papeis[i] ?? (i ? "Cônjuge" : "Comprador")}`, font: "Roboto", fontSize: 9, color: COR.mudo }], font: "Serif", fontSize: 12, color: COR.navy, margin: [0, i ? 12 : 0, 0, 2] },
    dados(
      [
        ["CPF", c.cpf], ["RG", c.rg], ["Nascimento", c.nascimento ? data(c.nascimento) : ""],
        ["Estado civil", c.estado_civil], ["Profissão", c.profissao], ["Nacionalidade", c.nacionalidade],
        ["Telefone", c.telefone], ["E-mail", c.email],
        ["Endereço", [enderecoCompleto(c), c.cep].filter(Boolean).join(" · ")],
      ],
      3
    ),
  ]);
}

function blocoUnidade(v: VendaDoc): Content {
  return dados(
    [
      ["Empreendimento", v.empreendimento], ["Número do apto.", apto(v.unidade).slice(5)],
      ["Andar", v.andar], ["Suíte", v.suite === "com" ? "Com suíte" : v.suite === "sem" ? "Sem suíte" : ""],
      ["Área privativa", v.area ? `${String(v.area).replace(".", ",")} m²` : ""], ["Vagas de garagem", vagasTexto(v)],
      ["Data da venda", v.dataVenda ? data(v.dataVenda) : ""], ["Previsão de entrega das chaves", v.entrega ? mes(v.entrega) : ""],
      ["Assinatura", v.assinatura], ["Corretor", v.corretor],
    ],
    3
  );
}

function blocoPlano(v: VendaDoc): Content[] {
  const r = resumir(v.plano);
  const qtdInter = v.plano.intermediarias.filter((i) => i.valor > 0).length;
  const linhas: Content[][] = [
    ["Sinal", v.plano.sinalData ? data(v.plano.sinalData) : "—", brl(v.plano.sinal)],
    [`Mensais (${v.plano.qtdMensais}× ${brl(v.plano.mensal)})`, v.plano.primeiraMensal ? `a partir de ${mes(v.plano.primeiraMensal)}, todo dia ${v.plano.diaPagamento}` : "—", brl(r.totalMensais)],
    [`Intermediárias (${qtdInter})`, v.plano.intermediarias.filter((i) => i.valor > 0).map((i) => mes(i.data)).join(", ") || "—", brl(r.totalIntermediarias)],
  ];
  if (r.chaves > 0) linhas.push(["Parcela das chaves", v.entrega ? `na entrega (previsão ${mes(v.entrega)})` : "na entrega", brl(r.chaves)]);
  const out: Content[] = [
    tabela([{ titulo: "Composição", largura: "*" }, { titulo: "Quando", largura: "*" }, { titulo: "Valor", largura: 90, alinhar: "right" }], linhas, ["Total da entrada", "", brl(r.plano)]),
    {
      margin: [0, 10, 0, 0],
      columns: [
        { width: "auto", text: [{ text: "Saldo remanescente: ", color: COR.mudo }, { text: brl(r.saldoRemanescente), bold: true, color: COR.navy }, ...(v.plano.posObra ? [{ text: `  + pós-obra ${r.posObra ? brl(r.posObra) : `(correção do ${v.indice})`} em ${v.plano.posParcelas}×`, color: COR.mudo }] : [])], fontSize: 9.5 },
        { width: "*", text: [{ text: "Correção do saldo: ", color: COR.mudo }, { text: v.indice, bold: true, color: COR.navy }], fontSize: 9.5, alignment: "center" },
        { width: "auto", text: [{ text: "Banco: ", color: COR.mudo }, { text: v.banco || "a definir", bold: true, color: COR.navy }], fontSize: 9.5, alignment: "right" },
      ],
    },
  ];
  if (r.diferenca !== 0)
    out.push(aviso(`Atenção: as parcelas somam ${brl(r.plano)}, mas a entrada de ${pct(v.plano.pctEntrada)} é ${brl(r.entrada)} (${r.diferenca > 0 ? "sobram" : "faltam"} ${brl(Math.abs(r.diferenca))}).`));
  return out;
}

function blocoCronograma(v: VendaDoc, mostrarSituacao: boolean): Content {
  const linhas = v.parcelas.map((p) => {
    const l: Content[] = [p.tipo === "financiamento" ? mes(p.vencimento) : data(p.vencimento), nomeParcela(p.tipo, p.numero, p.total), brl(valorEfetivo(p))];
    if (mostrarSituacao) l.push(situacaoParcela(p));
    return l;
  });
  const cols = [
    { titulo: "Vencimento", largura: 74 },
    { titulo: "Parcela", largura: "*" },
    { titulo: "Valor", largura: 86, alinhar: "right" as const },
    ...(mostrarSituacao ? [{ titulo: "Situação", largura: 100 }] : []),
  ];
  return tabela(cols, linhas);
}

function resumoValores(v: VendaDoc): Content {
  const r = resumir(v.plano);
  return caixas(
    [
      ["Valor do imóvel", brl(v.plano.valor)],
      [`Entrada · ${pct(v.plano.pctEntrada)}`, brl(r.entrada)],
      [`Saldo remanescente · ${pct(100 - v.plano.pctEntrada)}`, brl(r.saldoRemanescente)],
      ...(opcoesPdf.corretagem
        ? ([[`Comissão do corretor${v.plano.temCorretagem ? ` · ${pct(v.plano.pctCorretagem)}` : ""}`, v.plano.temCorretagem ? brl(r.corretagem) : "—"]] as [string, string][])
        : []),
    ],
    0
  );
}

const assinaturasVenda = (v: VendaDoc, emissor: Emissor) =>
  assinaturas([
    ...v.compradores.map((c, i) => ({ nome: c.nome, papel: v.papeis[i] ?? (i === 0 ? "Comprador" : "Cônjuge") })),
    { nome: v.corretor || emissor.nome, papel: "Corretor / vendedor" },
  ]);

// ---------- 1. Recibo de pagamento ----------

export function recibo(venda: VendaCompleta, p: Parcela, emissor: Emissor): { nome: string; def: TDocumentDefinitions } {
  const v = daVenda(venda);
  const codigo = `R-${pad(venda.id)}-${pad(p.id, 5)}`;
  const pagoEm = p.pago_em ?? hojeISO();
  const valor = p.valor_pago ?? p.valor;
  const pagadores = v.compradores.length ? v.compradores.map((c) => (c.cpf ? `${c.nome} (CPF ${c.cpf})` : c.nome)).join(" e ") : "o(s) comprador(es)";
  const def = documento({ tipo: "Recibo de pagamento", codigo: `Nº ${codigo}` }, [
    topo("Recibo de pagamento", brl(valor)),
    paragrafo([
      "Recebi de ",
      { text: pagadores, bold: true },
      " a importância de ",
      { text: `${brl(valor)} (${porExtenso(valor)})`, bold: true },
      ", referente à ",
      { text: nomeParcela(p.tipo, p.numero, p.total).toLowerCase(), bold: true },
      ` da compra da unidade ${nomeUnidade(v)}${v.empreendimento ? ` do empreendimento ${v.empreendimento}` : ""}, com vencimento em ${data(p.vencimento)}.`,
    ]),
    paragrafo("Pelo que dou plena e geral quitação do valor acima."),
    secao("Detalhes"),
    dados(
      [
        ["Data do pagamento", data(pagoEm)], ["Forma de pagamento", p.forma],
        ...(valor !== p.valor ? ([["Valor previsto da parcela", brl(p.valor)]] as [string, string][]) : []),
        ["Observação", p.observacao],
      ],
      3
    ),
    { text: dataPorExtenso(pagoEm), alignment: "right", margin: [0, 26, 0, 0], color: COR.mudo },
    assinaturas([{ nome: emissor.nome || "Recebedor", papel: "Recebedor" }]),
  ]);
  return { nome: `Recibo - ${nomeUnidade(v)} - ${nomeParcela(p.tipo, p.numero, p.total)}`, def };
}

// ---------- 2. Espelho da venda ----------

export function espelho(venda: VendaCompleta, emissor: Emissor) {
  const v = daVenda(venda);
  const def = documento({ tipo: "Espelho da venda" }, [
    topo("Espelho da venda", nomeUnidade(v), v.empreendimento || undefined),
    resumoValores(v),
    secao("Compradores"),
    ...blocoCompradores(v),
    secao("Unidade e negociação"),
    blocoUnidade(v),
    secao("Plano da entrada"),
    ...blocoPlano(v),
    secao("Cronograma de pagamentos"),
    blocoCronograma(v, true),
    ...(v.observacoes ? [secao("Observações"), paragrafo(v.observacoes)] : []),
    assinaturasVenda(v, emissor),
  ]);
  return { nome: `Espelho da venda - ${nomeUnidade(v)}`, def };
}

// ---------- 3. Proposta (ficha ainda não salva) ----------

export function proposta(f: FichaVenda, emissor: Emissor) {
  const v = daFicha(f);
  const def = documento({ tipo: "Proposta de compra" }, [
    topo("Proposta de compra", nomeUnidade(v), [v.empreendimento, `emitida em ${data(hojeISO())}`].filter(Boolean).join("  ·  ")),
    resumoValores(v),
    secao("Proponentes"),
    ...blocoCompradores(v),
    secao("Unidade"),
    blocoUnidade(v),
    secao("Condições de pagamento"),
    ...blocoPlano(v),
    secao("Simulação das parcelas"),
    blocoCronograma(v, false),
    paragrafo(
      `Proposta sujeita à aprovação da construtora e do agente financeiro. O saldo a financiar é reajustado pelo ${v.indice === "Sem correção" ? "índice previsto em contrato" : v.indice} até a entrega das chaves.`,
      [0, 14, 0, 0]
    ),
    ...(v.observacoes ? [secao("Observações"), paragrafo(v.observacoes)] : []),
    assinaturasVenda(v, emissor),
  ]);
  return { nome: `Proposta - ${nomeUnidade(v)}`, def };
}

// ---------- 4. Extrato de pagamentos ----------

export function extrato(venda: VendaCompleta) {
  const v = daVenda(venda);
  const hoje = hojeISO();
  const entrada = v.parcelas.filter((p) => p.tipo !== "financiamento" && p.tipo !== "posobra");
  const soma = (l: ParcelaDoc[]) => l.reduce((a, p) => a + valorEfetivo(p), 0);
  const pagas = entrada.filter((p) => p.pago_em);
  const atrasadas = entrada.filter((p) => !p.pago_em && p.vencimento < hoje);
  const abertas = entrada.filter((p) => !p.pago_em);
  const def = documento({ tipo: "Extrato de pagamentos" }, [
    topo("Extrato de pagamentos", nomeUnidade(v), `${[v.empreendimento, nomesCompradores(v)].filter(Boolean).join("  ·  ")}  ·  posição em ${data(hoje)}`),
    caixas(
      [
        ["Entrada (plano)", brl(soma(entrada))],
        [`Pago · ${pagas.length} parcela(s)`, brl(soma(pagas))],
        [`Em aberto · ${abertas.length}`, brl(soma(abertas))],
        [`Atrasado · ${atrasadas.length}`, brl(soma(atrasadas))],
      ],
      1
    ),
    secao("Parcelas"),
    tabela(
      [{ titulo: "Vencimento", largura: 70 }, { titulo: "Parcela", largura: "*" }, { titulo: "Valor", largura: 82, alinhar: "right" }, { titulo: "Situação", largura: 104 }],
      v.parcelas.map((p) => [p.tipo === "financiamento" ? mes(p.vencimento) : data(p.vencimento), nomeParcela(p.tipo, p.numero, p.total), brl(valorEfetivo(p)), situacaoParcela(p)]),
      ["", "Total pago", brl(soma(pagas)), ""]
    ),
  ]);
  return { nome: `Extrato - ${nomeUnidade(v)} - ${hoje}`, def };
}

// ---------- 5. Declaração de quitação da entrada ----------

export function entradaQuitada(venda: VendaCompleta) {
  const entrada = venda.parcelas.filter((p) => p.tipo !== "financiamento" && p.tipo !== "posobra");
  return entrada.length > 0 && entrada.every((p) => p.pago_em);
}

export function quitacao(venda: VendaCompleta, emissor: Emissor) {
  const v = daVenda(venda);
  const entrada = v.parcelas.filter((p) => p.tipo !== "financiamento" && p.tipo !== "posobra");
  const total = entrada.reduce((a, p) => a + valorEfetivo(p), 0);
  const ultimo = entrada.map((p) => p.pago_em ?? "").sort().pop() || hojeISO();
  const fin = v.parcelas.find((p) => p.tipo === "financiamento");
  const qtd = (t: TipoParcela) => entrada.filter((p) => p.tipo === t).length;
  const def = documento({ tipo: "Declaração de quitação" }, [
    topo("Declaração", "Quitação da entrada", [nomeUnidade(v), v.empreendimento].filter(Boolean).join("  ·  ")),
    paragrafo([
      "Declaramos, para os devidos fins, que ",
      { text: v.compradores.map(qualificacao).join(" e ") || "o(s) comprador(es)", bold: true },
      `, adquirente(s) da unidade ${nomeUnidade(v)}${v.empreendimento ? ` do empreendimento ${v.empreendimento}` : ""}, quitou(aram) integralmente a entrada no valor total de `,
      { text: `${brl(total)} (${porExtenso(total)})`, bold: true },
      `, composta por ${[qtd("sinal") && "sinal", qtd("mensal") && `${qtd("mensal")} mensais`, qtd("intermediaria") && `${qtd("intermediaria")} intermediária(s)`, qtd("chaves") && "parcela das chaves"].filter(Boolean).join(", ")}, sendo o último pagamento em ${data(ultimo)}.`,
    ]),
    fin
      ? paragrafo(`Permanece o saldo de ${brl(fin.valor)} (${porExtenso(fin.valor)}), a ser pago por meio de financiamento na entrega das chaves, com previsão para ${mes(v.entrega)}${v.indice !== "Sem correção" ? `, reajustado pelo ${v.indice}` : ""}.`)
      : "",
    (() => {
      const r = resumir(v.plano);
      return v.plano.posObra
        ? paragrafo(`Fica ainda o pós-obra${r.posObra ? ` de ${brl(r.posObra)} (${porExtenso(r.posObra)})` : `, referente à correção do ${v.indice}`}, em ${v.plano.posParcelas} parcelas mensais, com o saldo corrigido por ${pct(v.plano.posJuros)} ao mês mais o IGP-M.`)
        : "";
    })(),
    { text: dataPorExtenso(hojeISO()), alignment: "right", margin: [0, 30, 0, 0], color: COR.mudo },
    assinaturas([{ nome: emissor.nome || "Responsável", papel: "Responsável" }]),
  ]);
  return { nome: `Declaração de quitação - ${nomeUnidade(v)}`, def };
}

// ---------- 6. Ficha do cliente ----------

export function fichaCliente(c: Cliente, vendas: VendaLista[]) {
  const doc = documento({ tipo: "Ficha do cliente" }, [
    topo("Ficha do cliente", c.nome, [c.cpf && `CPF ${c.cpf}`, c.telefone].filter(Boolean).join("  ·  ")),
    secao("Dados pessoais"),
    dados(
      [
        ["Nome completo", c.nome], ["CPF", c.cpf], ["RG", c.rg],
        ["Nascimento", c.nascimento ? data(c.nascimento) : ""], ["Estado civil", c.estado_civil], ["Profissão", c.profissao],
        ["Nacionalidade", c.nacionalidade], ["Telefone", c.telefone], ["E-mail", c.email],
      ],
      3
    ),
    secao("Endereço"),
    dados([["Endereço", [c.endereco, c.numero].filter(Boolean).join(", ")], ["Bairro", c.bairro], ["CEP", c.cep], ["Cidade", c.cidade], ["UF", c.uf]], 3),
    secao("Vendas"),
    vendas.length
      ? tabela(
          [{ titulo: "Unidade", largura: "*" }, { titulo: "Empreendimento", largura: "*" }, { titulo: "Valor", largura: 90, alinhar: "right" }, { titulo: "Entrada paga", largura: 70, alinhar: "right" }],
          vendas.map((v) => [v.unidade, v.empreendimento ?? "—", brl(v.valor), v.plano_entrada ? `${Math.round((v.pago_entrada / v.plano_entrada) * 100)}%` : "—"])
        )
      : { text: "Nenhuma venda vinculada.", style: "pequeno" },
    ...(c.observacoes ? [secao("Observações"), paragrafo(c.observacoes)] : []),
  ]);
  return { nome: `Ficha do cliente - ${c.nome}`, def: doc };
}

// ---------- 7. Relação de vendas ----------

export function relacaoVendas(vendas: VendaLista[]) {
  const total = vendas.reduce((a, v) => a + v.valor, 0);
  const corretagem = vendas.reduce((a, v) => a + v.corretagem, 0);
  const pago = vendas.reduce((a, v) => a + v.pago_entrada, 0);
  const def = documento({ tipo: "Relação de vendas" }, [
    topo("Relação de vendas", `${vendas.length} ${vendas.length === 1 ? "venda" : "vendas"}`, `Posição em ${dataPorExtenso(hojeISO())}`),
    caixas([["Valor total vendido", brl(total)], ["Entradas recebidas", brl(pago)], ...(opcoesPdf.corretagem ? ([["Comissões", brl(corretagem)]] as [string, string][]) : [])], 0),
    secao("Vendas"),
    tabela(
      [
        { titulo: "Unidade", largura: "*" },
        { titulo: "Compradores", largura: "*" },
        { titulo: "Valor", largura: 78, alinhar: "right" },
        { titulo: "Entrada", largura: 46, alinhar: "right" },
        { titulo: "Próx. venc.", largura: 62 },
      ],
      vendas.map((v) => [
        { stack: [{ text: v.unidade, bold: true }, { text: [v.empreendimento, v.entrega && `entrega ${mes(v.entrega)}`].filter(Boolean).join(" · "), style: "pequeno" }] },
        [v.comprador1, v.comprador2].filter(Boolean).join(" e ") || "—",
        brl(v.valor),
        v.plano_entrada ? `${Math.round((v.pago_entrada / v.plano_entrada) * 100)}%` : "—",
        v.proximo_venc ? data(v.proximo_venc) : situacao("Quitada", "pago"),
      ]),
      ["Total", "", brl(total), "", ""]
    ),
  ]);
  return { nome: `Relação de vendas - ${hojeISO()}`, def };
}
