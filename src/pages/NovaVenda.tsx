import { useEffect, useMemo, useState } from "react";
import type { Navegar } from "../App";
import { ASSINATURAS, buscarVenda, Cliente, clienteVazio, DadosCliente, Empreendimento, FichaVenda, listarClientes, listarEmpreendimentos, PAPEIS, salvarVenda } from "../lib/db";
import { buscarCEP, cpfValido, ESTADOS_CIVIS, mascaraCEP, mascaraCPF, mascaraTelefone, UFS } from "../lib/documentos";
import { apto, brl, hojeISO, lerNumero, mes, pct } from "../lib/format";
import { mesSeguinte, resumir, somarMeses } from "../lib/plano";
import { Autocomplete, CampoDinheiro, Icone, mensagemErro, Segmentado, useFeedback } from "../components/ui";
import { useComprovante } from "../components/comprovante";

const proximoMes = () => {
  const { ano, mes: m } = somarMeses(hojeISO().slice(0, 7), 1);
  return `${ano}-${String(m).padStart(2, "0")}`;
};

const fichaVazia = (): FichaVenda => ({
  empreendimento: "",
  unidade: "",
  bloco: "",
  andar: "",
  area: 0,
  vagas: 0,
  vagasCobertura: "coberta",
  dataVenda: hojeISO(),
  banco: "",
  corretor: "",
  comprador1: { ...clienteVazio(), estado_civil: "Casado(a)" },
  comprador2: { ...clienteVazio(), estado_civil: "Casado(a)" },
  papel1: "Comprador",
  papel2: "Cônjuge",
  valor: 0,
  pctEntrada: 20,
  sinal: 0,
  sinalData: hojeISO(),
  qtdMensais: 24,
  mensal: 0,
  diaPagamento: 10,
  primeiraMensal: proximoMes(),
  intermediarias: [],
  chaves: 0,
  temCorretagem: true,
  pctCorretagem: 4,
  indice: "INCC",
  entrega: "",
  observacoes: "",
  suite: "",
  assinatura: "",
  posObra: false,
  posValor: 0,
  posParcelas: 12,
  posInicio: "",
  posJuros: 1,
});

function CampoNumero({ valor, aoMudar, ...resto }: { valor: number; aoMudar: (n: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [texto, setTexto] = useState(String(valor).replace(".", ","));
  useEffect(() => {
    if (lerNumero(texto) !== valor) setTexto(String(valor).replace(".", ","));
  }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      {...resto}
      type="text"
      inputMode="decimal"
      value={texto}
      onChange={(e) => {
        setTexto(e.target.value);
        aoMudar(lerNumero(e.target.value));
      }}
    />
  );
}

export default function NovaVenda({ navegar, id }: { navegar: Navegar; id?: number }) {
  const { avisar } = useFeedback();
  const [f, setF] = useState<FichaVenda>(fichaVazia);
  const [carregado, setCarregado] = useState(!id);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [emps, setEmps] = useState<Empreendimento[]>([]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [mesmoEndereco, setMesmoEndereco] = useState(true);
  const [temSegundo, setTemSegundo] = useState(false);
  const [suiteOriginal, setSuiteOriginal] = useState("");
  const { gerar, gerando } = useComprovante();

  useEffect(() => {
    listarClientes().then(setClientes);
    listarEmpreendimentos().then(setEmps);
    if (!id) {
      setF(fichaVazia());
      setCarregado(true);
      return;
    }
    buscarVenda(id).then((v) => {
      if (!v) return;
      const paraFicha = (c: Cliente | null): DadosCliente => (c ? { ...clienteVazio(), ...c } : clienteVazio());
      const [c1, c2] = v.compradores;
      setMesmoEndereco(!c2 || !c2.endereco || (c2.endereco === c1?.endereco && c2.cep === c1?.cep));
      setTemSegundo(!!c2);
      setF({
        empreendimento: v.empreendimento ?? "",
        unidade: v.unidade,
        bloco: v.bloco ?? "",
        andar: v.andar ?? "",
        area: v.area ?? 0,
        vagas: v.vagas ?? 0,
        vagasCobertura: v.vagas_cobertura || "coberta",
        dataVenda: v.data_venda ?? "",
        banco: v.banco ?? "",
        corretor: v.corretor ?? "",
        comprador1: paraFicha(c1),
        comprador2: paraFicha(c2),
        papel1: v.papel1 || "Comprador",
        papel2: v.papel2 || "Cônjuge",
        valor: v.valor,
        pctEntrada: v.pct_entrada,
        sinal: v.sinal,
        sinalData: v.sinal_data,
        qtdMensais: v.qtd_mensais,
        mensal: v.mensal,
        diaPagamento: v.dia_pagamento,
        primeiraMensal: v.primeira_mensal,
        intermediarias: v.intermediarias.map((i) => ({ data: i.data.slice(0, 7), valor: i.valor })),
        chaves: v.chaves ?? 0,
        temCorretagem: !!v.tem_corretagem,
        pctCorretagem: v.pct_corretagem,
        indice: v.indice,
        entrega: v.entrega,
        observacoes: v.observacoes,
        suite: v.suite ?? "",
        assinatura: v.assinatura ?? "",
        posObra: !!v.pos_obra,
        posValor: v.pos_valor ?? 0,
        posParcelas: v.pos_parcelas || 12,
        posInicio: v.pos_inicio ?? "",
        posJuros: v.pos_juros ?? 1,
      });
      setSuiteOriginal(v.suite ?? "");
      setCarregado(true);
    });
  }, [id]);

  const r = useMemo(() => resumir(f), [f]);

  // Mensais automáticas: quem a pessoa digitou por último manda, o outro é calculado.
  // "mensal" = calcula o valor da mensal a partir do nº de mensais; "qtd" = calcula o nº a partir do valor.
  // Numa venda já salva, só recalcula depois que mexerem em algum valor do plano.
  const [calcula, setCalcula] = useState<"mensal" | "qtd" | null>(id ? null : "mensal");
  const restoMensais = r.entrada - f.sinal - r.totalIntermediarias - Math.max(0, f.chaves || 0);
  useEffect(() => {
    if (!calcula) return;
    if (calcula === "mensal") {
      const alvo = f.qtdMensais > 0 && restoMensais > 0 ? Math.floor(restoMensais / f.qtdMensais) : 0;
      if (alvo !== f.mensal) setF((a) => ({ ...a, mensal: alvo }));
    } else {
      const alvo = f.mensal > 0 && restoMensais > 0 ? Math.ceil(restoMensais / f.mensal) : 0;
      if (alvo !== f.qtdMensais) setF((a) => ({ ...a, qtdMensais: alvo }));
    }
  }, [calcula, restoMensais, f.qtdMensais, f.mensal]);

  const CAMPOS_PLANO: (keyof FichaVenda)[] = ["valor", "pctEntrada", "sinal", "intermediarias", "chaves"];

  const set = <K extends keyof FichaVenda>(k: K, v: FichaVenda[K]) => {
    if (CAMPOS_PLANO.includes(k)) setCalcula((c) => c ?? "mensal");
    setF((a) => ({ ...a, [k]: v }));
  };

  const escolherEmpreendimento = (nome: string) => {
    const e = emps.find((x) => x.nome.toLowerCase() === nome.trim().toLowerCase());
    setF((a) => ({ ...a, empreendimento: nome, entrega: e?.entrega && !a.entrega ? e.entrega : a.entrega }));
  };

  /** O 2º comprador herda o endereço do 1º quando "mesmo endereço" está marcado. */
  function fichaParaSalvar(): FichaVenda {
    const c1 = f.comprador1;
    if (!temSegundo) return { ...f, comprador2: clienteVazio() };
    return mesmoEndereco && f.comprador2.nome.trim()
      ? { ...f, comprador2: { ...f.comprador2, cep: c1.cep, endereco: c1.endereco, numero: c1.numero, bairro: c1.bairro, cidade: c1.cidade, uf: c1.uf } }
      : f;
  }

  async function salvar() {
    const e: Record<string, string> = {};
    if (!f.unidade.trim()) e.unidade = "Informe o número do apto.";
    if (f.valor <= 0) e.valor = "Informe o valor do imóvel.";
    if (f.qtdMensais > 0 && f.mensal > 0 && !f.primeiraMensal) e.primeiraMensal = "Informe o mês da 1ª mensal.";
    if (f.diaPagamento < 1 || f.diaPagamento > 31) e.dia = "Dia entre 1 e 31.";
    if (f.comprador1.cpf && !cpfValido(f.comprador1.cpf)) e.cpf1 = "CPF inválido. Confira os números.";
    if (f.comprador2.cpf && !cpfValido(f.comprador2.cpf)) e.cpf2 = "CPF inválido. Confira os números.";
    if (!f.comprador1.nome.trim()) e.nome1 = "Informe o nome do comprador.";
    setErros(e);
    if (Object.keys(e).length) {
      avisar("Confira os campos destacados.", true);
      return;
    }
    setSalvando(true);
    try {
      const novoId = await salvarVenda(fichaParaSalvar(), id);
      avisar(id ? "Venda atualizada" : "Venda cadastrada");
      navegar({ pagina: "contrato", id: novoId });
    } catch (err) {
      avisar("Não consegui salvar: " + mensagemErro(err), true);
      setSalvando(false);
    }
  }

  if (!carregado) return null;
  const pctFin = 100 - Math.min(100, Math.max(0, f.pctEntrada));
  const temDiferenca = f.valor > 0 && r.diferenca !== 0;
  const emp = emps.find((x) => x.nome.toLowerCase() === f.empreendimento.trim().toLowerCase());
  // Unidades com/sem suíte que ainda sobram no empreendimento (sem contar esta venda, se já era desse tipo).
  const sobra = (tipo: "com" | "sem") => {
    if (!emp) return null;
    const total = tipo === "com" ? emp.unid_suite : emp.unid_sem_suite;
    if (!total) return null;
    const vendidas = (tipo === "com" ? emp.vendidas_suite : emp.vendidas_sem_suite) ?? 0;
    const desta = id && suiteOriginal === tipo ? 1 : 0;
    return { total, ocupadas: vendidas - desta + (f.suite === tipo ? 1 : 0) };
  };

  return (
    <div className="pagina">
      <div className="cabecalho">
        <div>
          {id && <button className="voltar" onClick={() => navegar({ pagina: "contrato", id })}><Icone nome="esquerda" tamanho={15} traco={2.2} /> Voltar à venda</button>}
          <h1 className="titulo">{id ? "Editar venda" : "Nova venda"}</h1>
        </div>
      </div>
      {id && <p className="nota">As parcelas pagas ficam como estão. As em aberto são refeitas com os valores desta ficha.</p>}

      <div className="ficha-layout">
        <form
          aria-label="Ficha da venda"
          className="ficha"
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <section className="bloco">
            <h2 className="bloco-titulo">Imóvel</h2>
            <div className="grade-auto">
              <label className="campo span-2">
                Empreendimento
                <Autocomplete
                  valor={f.empreendimento}
                  aoMudar={escolherEmpreendimento}
                  aoEscolher={(o) => escolherEmpreendimento(o.titulo)}
                  opcoes={emps.map((e) => ({ id: e.id, titulo: e.nome, sub: [e.construtora, e.cidade, e.entrega && `entrega ${mes(e.entrega)}`].filter(Boolean).join(" · ") }))}
                  placeholder="Nome do empreendimento"
                  rotuloNovo="Novo empreendimento"
                />
              </label>
              <label className="campo">
                Número apto.
                <input value={f.unidade} onChange={(e) => set("unidade", e.target.value)} placeholder="Ex.: 23" aria-invalid={!!erros.unidade} />
                {erros.unidade && <span className="erro">{erros.unidade}</span>}
              </label>
              <label className="campo">
                Andar
                <input value={f.andar} onChange={(e) => set("andar", e.target.value)} placeholder="Ex.: 2º" />
              </label>
              <label className="campo">
                Área privativa (m²)
                <CampoNumero valor={f.area} aoMudar={(v) => set("area", v)} />
              </label>
              <label className="campo">
                Data da venda
                <input type="date" value={f.dataVenda} onChange={(e) => set("dataVenda", e.target.value)} />
              </label>
              <label className="campo">
                Previsão das chaves
                <input type="month" value={f.entrega} onChange={(e) => set("entrega", e.target.value)} />
              </label>
            </div>
            <div className="linha-escolhas">
              <div className="campo">
                Suíte
                <Segmentado
                  rotulo="Suíte"
                  valor={f.suite || "nenhum"}
                  opcoes={[{ valor: "com", rotulo: "Com suíte" }, { valor: "sem", rotulo: "Sem suíte" }]}
                  aoMudar={(v) => set("suite", f.suite === v ? "" : v)}
                />
                {f.suite && (() => {
                  const s = sobra(f.suite as "com" | "sem");
                  return s ? (
                    <span className={s.ocupadas > s.total ? "dica erro" : "dica"}>
                      {s.ocupadas} de {s.total} ocupadas · {s.ocupadas > s.total ? "passou do total" : `sobram ${s.total - s.ocupadas}`}
                    </span>
                  ) : null;
                })()}
              </div>
              <div className="campo">
                Vagas
                <div className="vaga-campo">
                  <CampoNumero aria-label="Quantidade de vagas" style={{ width: 56, flexShrink: 0 }} valor={f.vagas} aoMudar={(v) => set("vagas", Math.round(v))} />
                  <Segmentado
                    rotulo="Cobertura da vaga"
                    valor={f.vagasCobertura === "descoberta" ? "descoberta" : "coberta"}
                    opcoes={[{ valor: "coberta", rotulo: "Coberta" }, { valor: "descoberta", rotulo: "Descoberta" }]}
                    aoMudar={(v) => set("vagasCobertura", v)}
                  />
                </div>
              </div>
              <div className="campo">
                Assinatura
                <Segmentado
                  rotulo="Assinatura"
                  valor={f.assinatura || "nenhum"}
                  opcoes={ASSINATURAS.map((a) => ({ valor: a, rotulo: a }))}
                  aoMudar={(v) => set("assinatura", f.assinatura === v ? "" : v)}
                />
              </div>
            </div>
          </section>

          <section className="bloco">
            <Comprador titulo={temSegundo ? "1º comprador" : "Comprador"} papel={f.papel1} aoMudarPapel={(p) => set("papel1", p)} valor={f.comprador1} clientes={clientes} aoMudar={(c) => set("comprador1", c)} erroNome={erros.nome1} erroCPF={erros.cpf1} comEndereco />
          </section>

          {temSegundo ? (
            <section className="bloco">
              <Comprador
                titulo="2º comprador"
                extra={<button type="button" className="btn-link" onClick={() => { setTemSegundo(false); set("comprador2", { ...clienteVazio(), estado_civil: "Casado(a)" }); }}>Remover</button>} papel={f.papel2} aoMudarPapel={(p) => set("papel2", p)} valor={f.comprador2} clientes={clientes} aoMudar={(c) => set("comprador2", c)} erroCPF={erros.cpf2} comEndereco={!mesmoEndereco}>
                <label className="caixa-marcar">
                  <input type="checkbox" checked={mesmoEndereco} onChange={(e) => setMesmoEndereco(e.target.checked)} />
                  Mesmo endereço do 1º comprador
                </label>
              </Comprador>
            </section>
          ) : (
            <button type="button" className="btn-adicionar" onClick={() => setTemSegundo(true)}>
              <Icone nome="mais" tamanho={18} traco={2.2} /> Adicionar comprador
            </button>
          )}

          <section className="bloco">
            <h2 className="bloco-titulo">Valores</h2>
            <div className="grade-auto largo">
              <label className="campo">
                Valor do imóvel (R$)
                <CampoDinheiro className="grande num" valor={f.valor} aoMudar={(v) => set("valor", v)} aria-invalid={!!erros.valor} />
                {erros.valor && <span className="erro">{erros.valor}</span>}
              </label>
              <label className="campo">
                Entrada (%)
                <CampoNumero className="grande" valor={f.pctEntrada} aoMudar={(v) => set("pctEntrada", v)} />
              </label>
              <div className="campo">
                Saldo remanescente
                <div className="valor-fixo num">{brl(r.saldoRemanescente)}<span className="mudo">{pct(pctFin)}</span></div>
              </div>
              <label className="campo">
                Banco do financiamento
                <input type="text" value={f.banco} onChange={(e) => set("banco", e.target.value)} placeholder="Opcional" />
              </label>
            </div>
          </section>

          <section className="bloco">
            <h2 className="bloco-titulo">Como a entrada será paga</h2>
            <div className="subgrupo">
              <span className="subgrupo-titulo">Sinal</span>
              <div className="grade-auto">
                <label className="campo">
                  Valor (R$)
                  <CampoDinheiro className="num" valor={f.sinal} aoMudar={(v) => set("sinal", v)} />
                </label>
                <label className="campo">
                  Data
                  <input type="date" value={f.sinalData} onChange={(e) => set("sinalData", e.target.value)} />
                </label>
              </div>
            </div>
            <div className="subgrupo">
              <span className="subgrupo-titulo">Mensais</span>
              <div className="grade-auto">
                <label className="campo">
                  Quantidade
                  <CampoNumero valor={f.qtdMensais} aoMudar={(v) => { setCalcula("mensal"); set("qtdMensais", Math.round(v)); }} />
                  {calcula === "qtd" && <span className="dica">calculado</span>}
                </label>
                <label className="campo">
                  Valor (R$)
                  <CampoDinheiro className="num" valor={f.mensal} aoMudar={(v) => { setCalcula("qtd"); set("mensal", v); }} />
                  {calcula === "mensal" && f.mensal > 0 && <span className="dica">calculado</span>}
                </label>
                <label className="campo">
                  1ª mensal em
                  <input type="month" value={f.primeiraMensal} onChange={(e) => set("primeiraMensal", e.target.value)} aria-invalid={!!erros.primeiraMensal} />
                  {erros.primeiraMensal && <span className="erro">{erros.primeiraMensal}</span>}
                </label>
                <label className="campo">
                  Dia do pagamento
                  <CampoNumero valor={f.diaPagamento} aoMudar={(v) => set("diaPagamento", Math.round(v))} aria-invalid={!!erros.dia} />
                  {erros.dia && <span className="erro">{erros.dia}</span>}
                </label>
              </div>
            </div>
            <div className="subgrupo">
              <span className="subgrupo-titulo">Intermediárias e chaves</span>
              <div className="intermediarias">
                {f.intermediarias.map((it, i) => (
                  <div key={i} className="linha" style={{ flexWrap: "nowrap" }}>
                    <input
                      type="month"
                      className="entrada"
                      style={{ flex: "1 1 160px", width: "auto" }}
                      aria-label={`Mês da intermediária ${i + 1}`}
                      value={it.data}
                      onChange={(e) => set("intermediarias", f.intermediarias.map((x, j) => (j === i ? { ...x, data: e.target.value } : x)))}
                    />
                    <CampoDinheiro
                      className="entrada num"
                      style={{ flex: "1 1 160px", width: "auto" }}
                      aria-label={`Valor da intermediária ${i + 1}`}
                      valor={it.valor}
                      aoMudar={(v) => set("intermediarias", f.intermediarias.map((x, j) => (j === i ? { ...x, valor: v } : x)))}
                    />
                    <button type="button" className="btn btn-icone" aria-label={`Remover intermediária ${i + 1}`} onClick={() => set("intermediarias", f.intermediarias.filter((_, j) => j !== i))}>
                      <Icone nome="fechar" tamanho={18} traco={2} />
                    </button>
                  </div>
                ))}
                <button type="button" className="btn-link" onClick={() => set("intermediarias", [...f.intermediarias, { data: "", valor: 0 }])}>
                  + Intermediária
                </button>
              </div>
              <div className="grade-auto">
                <label className="campo">
                  Parcela das chaves (R$)
                  <CampoDinheiro className="num" valor={f.chaves} aoMudar={(v) => set("chaves", v)} placeholder="Opcional" />
                </label>
              </div>
            </div>
          </section>

          <section className="bloco">
            <h2 className="bloco-titulo">Correção do saldo</h2>
            <div className="grade-auto">
              <label className="campo">
                Índice
                <select value={f.indice} onChange={(e) => set("indice", e.target.value)}>
                  <option>INCC</option>
                  <option>IPCA</option>
                  <option>IGP-M</option>
                  <option>Sem correção</option>
                </select>
              </label>
              <div className="campo">
                Pós-obra
                <Segmentado
                  rotulo="Tem pós-obra?"
                  valor={f.posObra ? "sim" : "nao"}
                  opcoes={[{ valor: "nao", rotulo: "Não" }, { valor: "sim", rotulo: "Sim" }]}
                  aoMudar={(v) => {
                    const liga = v === "sim";
                    setF((a) => ({ ...a, posObra: liga, posInicio: liga && !a.posInicio && a.entrega ? mesSeguinte(a.entrega) : a.posInicio }));
                  }}
                />
              </div>
            </div>
            {f.posObra && (
              <div className="subgrupo">
                <span className="subgrupo-titulo">Pós-obra</span>
                <div className="grade-auto">
                  <label className="campo">
                    Nº de parcelas
                    <CampoNumero valor={f.posParcelas} aoMudar={(v) => set("posParcelas", Math.max(1, Math.round(v)))} />
                  </label>
                  <label className="campo">
                    1ª parcela em
                    <input type="month" value={f.posInicio} onChange={(e) => set("posInicio", e.target.value)} />
                  </label>
                  <label className="campo">
                    Correção mensal (%)
                    <CampoNumero valor={f.posJuros} aoMudar={(v) => set("posJuros", v)} />
                    <span className="dica">+ IGP-M do mês</span>
                  </label>
                  <label className="campo">
                    Valor (R$)
                    <CampoDinheiro className="num" valor={f.posValor} aoMudar={(v) => set("posValor", v)} placeholder="Automático" />
                    <span className="dica">{f.posValor ? "digitado" : `vazio = correção do ${f.indice === "Sem correção" ? "índice" : f.indice}`}</span>
                  </label>
                </div>
              </div>
            )}
          </section>

          <section className="bloco">
            <h2 className="bloco-titulo">Corretagem</h2>
            <div className="grade-auto">
              <div className="campo">
                Tem corretagem?
                <div className="linha" style={{ gap: 8, flexWrap: "nowrap" }}>
                  <Segmentado
                    rotulo="Tem corretagem?"
                    valor={f.temCorretagem ? "sim" : "nao"}
                    opcoes={[{ valor: "sim", rotulo: "Sim" }, { valor: "nao", rotulo: "Não" }]}
                    aoMudar={(v) => set("temCorretagem", v === "sim")}
                  />
                </div>
              </div>
              {f.temCorretagem && (
                <label className="campo">
                  Percentual (%)
                  <CampoNumero valor={f.pctCorretagem} aoMudar={(v) => set("pctCorretagem", v)} />
                  <span className="dica">{brl(r.corretagem)}</span>
                </label>
              )}
              <label className="campo">
                Corretor
                <input type="text" value={f.corretor} onChange={(e) => set("corretor", e.target.value)} placeholder="Opcional" />
              </label>
            </div>
          </section>

          <section className="bloco">
            <h2 className="bloco-titulo">Observações</h2>
            <textarea className="entrada" value={f.observacoes} onChange={(e) => set("observacoes", e.target.value)} placeholder="Opcional" style={{ minHeight: 70, padding: "10px 12px" }} aria-label="Observações" />
          </section>
        </form>

        <aside aria-label="Resumo da venda" className="ficha-resumo">
          <section className="cartao-escuro" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <p className="mudo pequeno" style={{ margin: 0 }}>{apto(f.unidade) + (f.empreendimento ? ` · ${f.empreendimento}` : "")}</p>
              <p className="serif num" style={{ margin: "6px 0 0", fontSize: "2em" }}>{brl(f.valor)}</p>
            </div>
            <div className="barra" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, f.pctEntrada))}%` }} /></div>
            <Linhas
              semBorda
              itens={[
                [`Entrada · ${pct(f.pctEntrada)}`, brl(r.entrada)],
                ["Saldo remanescente", brl(r.saldoRemanescente)],
                ...(f.posObra ? ([["  Pós-obra", r.posObra ? brl(r.posObra) : `correção do ${f.indice}`]] as [string, string][]) : []),
              ]}
            />
            <Linhas
              itens={[
                ["Sinal", brl(f.sinal)],
                [`${f.qtdMensais}× mensal`, brl(r.totalMensais)],
                ...(r.ajusteUltimaMensal ? ([["Última mensal", brl(f.mensal + r.ajusteUltimaMensal)]] as [string, string][]) : []),
                ...(r.totalIntermediarias ? ([[`Intermediárias (${f.intermediarias.filter((i) => i.valor > 0).length})`, brl(r.totalIntermediarias)]] as [string, string][]) : []),
                ...(r.chaves ? ([["Parcela das chaves", brl(r.chaves)]] as [string, string][]) : []),
              ]}
              total={["Plano da entrada", brl(r.plano)]}
            />
            <Linhas
              itens={[
                ["Corretagem", f.temCorretagem ? brl(r.corretagem) : "—"],
                ["Correção", f.indice],
                ["Chaves", f.entrega ? mes(f.entrega) : "—"],
              ]}
            />
          </section>

          {temDiferenca ? (
            <section role="status" className="aviso">
              <span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={20} traco={2} /></span>
              <span className="pequeno">
                <b>{r.diferenca > 0 ? "Sobram" : "Faltam"} {brl(Math.abs(r.diferenca))}</b> para fechar a entrada.
                {r.mensalSugerida > 0 && f.qtdMensais > 0 && (
                  <>
                    {" "}
                    <button type="button" className="btn-link" style={{ color: "inherit", textDecoration: "underline" }} onClick={() => set("mensal", r.mensalSugerida)}>
                      Usar mensal de {brl(r.mensalSugerida)}
                    </button>
                  </>
                )}
              </span>
            </section>
          ) : (
            f.valor > 0 && (
              <section role="status" className="ok">
                <Icone nome="check" tamanho={18} traco={2.4} /> Entrada fechada
              </section>
            )
          )}

          <button className="btn btn-destaque btn-grande" disabled={salvando} onClick={salvar}>
            {salvando ? "Salvando…" : id ? "Salvar alterações" : "Salvar venda"}
          </button>
          <div className="linha" style={{ gap: 8 }}>
            <button
              className="btn"
              style={{ flex: 1 }}
              disabled={gerando || f.valor <= 0}
              onClick={() => gerar(async (em) => (await import("../lib/comprovantes")).proposta(fichaParaSalvar(), em))}
            >
              <Icone nome="pdf" tamanho={16} /> {gerando ? "Gerando…" : "Proposta"}
            </button>
            {!id && (
              <button className="btn" style={{ flex: 1 }} onClick={() => { setF(fichaVazia()); setCalcula("mensal"); }}>Limpar</button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Linhas({ itens, total, semBorda }: { itens: [string, string][]; total?: [string, string]; semBorda?: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: semBorda ? 0 : 14, borderTop: semBorda ? 0 : "1px solid var(--escuro2)", fontSize: "0.92em" }}>
      {itens.map(([a, b]) => (
        <div key={a} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <span style={{ color: a.startsWith("  ") ? "#93a2b6" : "#c9d2de", paddingLeft: a.startsWith("  ") ? 12 : 0 }}>{a.trim()}</span>
          <span className="num" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{b}</span>
        </div>
      ))}
      {total && (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, paddingTop: 8, borderTop: "1px solid var(--escuro2)", fontWeight: 600 }}>
          <span>{total[0]}</span>
          <span className="num">{total[1]}</span>
        </div>
      )}
    </div>
  );
}

function Comprador({ titulo, extra, opcional, papel, aoMudarPapel, valor, aoMudar, clientes, erroNome, erroCPF, comEndereco, children }: {
  titulo: string;
  extra?: React.ReactNode;
  opcional?: boolean;
  papel: string;
  aoMudarPapel: (p: string) => void;
  valor: DadosCliente;
  aoMudar: (c: DadosCliente) => void;
  clientes: Cliente[];
  erroNome?: string;
  erroCPF?: string;
  comEndereco?: boolean;
  children?: React.ReactNode;
}) {
  const [buscandoCep, setBuscandoCep] = useState(false);
  const set = <K extends keyof DadosCliente>(k: K, v: DadosCliente[K]) => aoMudar({ ...valor, [k]: v });

  function mudarNome(nome: string) {
    const achou = clientes.find((c) => c.nome.toLowerCase() === nome.trim().toLowerCase());
    aoMudar({ ...valor, nome, id: achou && achou.id === valor.id ? valor.id : undefined });
  }

  function escolherCliente(id: number | string) {
    const c = clientes.find((x) => x.id === id);
    if (c) aoMudar({ ...clienteVazio(), ...c });
  }

  async function mudarCep(texto: string) {
    const cep = mascaraCEP(texto);
    const novo = { ...valor, cep };
    aoMudar(novo);
    if (cep.replace(/\D/g, "").length !== 8) return;
    setBuscandoCep(true);
    const achou = await buscarCEP(cep);
    if (achou) aoMudar({ ...novo, endereco: novo.endereco || achou.endereco, bairro: achou.bairro || novo.bairro, cidade: achou.cidade || novo.cidade, uf: achou.uf || novo.uf });
    setBuscandoCep(false);
  }

  const cpfOk = valor.cpf.replace(/\D/g, "").length === 11 && cpfValido(valor.cpf);

  return (
    <div className="comprador">
      <div className="comprador-topo">
        <h2 className="bloco-titulo" style={{ marginRight: "auto" }}>{titulo}{opcional && " · opcional"}</h2>
        {extra}
        <select className="entrada" aria-label={`Papel do ${titulo}`} style={{ width: "auto", minHeight: 36 }} value={papel} onChange={(e) => aoMudarPapel(e.target.value)}>
          {PAPEIS.map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>
      <div className="grade-auto">
        <label className="campo span-2">
          Nome completo
          <Autocomplete
            valor={valor.nome}
            aoMudar={mudarNome}
            aoEscolher={(o) => escolherCliente(o.id)}
            opcoes={clientes.map((c) => ({ id: c.id, titulo: c.nome, sub: [c.cpf && `CPF ${c.cpf}`, c.telefone].filter(Boolean).join(" · ") || undefined }))}
            placeholder="Digite o nome ou escolha um cliente já cadastrado"
            rotuloNovo="Novo cliente"
            invalido={!!erroNome}
          />
          {erroNome && <span className="erro">{erroNome}</span>}
        </label>
        <label className="campo">
          CPF
          <input inputMode="numeric" value={valor.cpf} onChange={(e) => set("cpf", mascaraCPF(e.target.value))} placeholder="000.000.000-00" aria-invalid={!!erroCPF} />
          {erroCPF ? <span className="erro">{erroCPF}</span> : cpfOk && <span className="pequeno" style={{ color: "var(--verde)", fontWeight: 400 }}>CPF válido</span>}
        </label>
        <label className="campo">RG<input value={valor.rg} onChange={(e) => set("rg", e.target.value)} /></label>
        <label className="campo">Data de nascimento<input type="date" value={valor.nascimento} onChange={(e) => set("nascimento", e.target.value)} /></label>
        <label className="campo">
          Estado civil
          <select value={valor.estado_civil} onChange={(e) => set("estado_civil", e.target.value)}>
            <option value="">Selecione</option>
            {ESTADOS_CIVIS.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className="campo">Profissão<input value={valor.profissao} onChange={(e) => set("profissao", e.target.value)} /></label>
        <label className="campo">Nacionalidade<input value={valor.nacionalidade} onChange={(e) => set("nacionalidade", e.target.value)} /></label>
        <label className="campo">Telefone / WhatsApp<input type="tel" value={valor.telefone} onChange={(e) => set("telefone", mascaraTelefone(e.target.value))} placeholder="(00) 00000-0000" /></label>
        <label className="campo span-2">E-mail<input type="email" value={valor.email} onChange={(e) => set("email", e.target.value)} /></label>
      </div>
      {children}
      {comEndereco && (
        <div className="grade-auto">
          <label className="campo">
            CEP
            <input inputMode="numeric" value={valor.cep} onChange={(e) => mudarCep(e.target.value)} placeholder="00000-000" />
            {buscandoCep && <span className="pequeno mudo" style={{ fontWeight: 400 }}>Buscando endereço…</span>}
          </label>
          <label className="campo span-2">Endereço<input value={valor.endereco} onChange={(e) => set("endereco", e.target.value)} placeholder="Rua, avenida…" /></label>
          <label className="campo">Número<input value={valor.numero} onChange={(e) => set("numero", e.target.value)} placeholder="Nº e complemento" /></label>
          <label className="campo">Bairro<input value={valor.bairro} onChange={(e) => set("bairro", e.target.value)} /></label>
          <label className="campo span-2">Cidade<input value={valor.cidade} onChange={(e) => set("cidade", e.target.value)} /></label>
          <label className="campo">
            UF
            <select value={valor.uf} onChange={(e) => set("uf", e.target.value)}>
              <option value="">—</option>
              {UFS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
