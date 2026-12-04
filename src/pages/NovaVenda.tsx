import { useEffect, useMemo, useState } from "react";
import type { Navegar } from "../App";
import { buscarVenda, Cliente, clienteVazio, DadosCliente, Empreendimento, FichaVenda, listarClientes, listarEmpreendimentos, salvarVenda } from "../lib/db";
import { buscarCEP, cpfValido, ESTADOS_CIVIS, mascaraCEP, mascaraCPF, mascaraTelefone, UFS } from "../lib/documentos";
import { brl, hojeISO, lerNumero, mes, pct } from "../lib/format";
import { resumir, somarMeses } from "../lib/plano";
import { CampoDinheiro, Icone, mensagemErro, Segmentado, useFeedback } from "../components/ui";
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
  dataVenda: hojeISO(),
  banco: "",
  corretor: "",
  comprador1: { ...clienteVazio(), estado_civil: "Casado(a)" },
  comprador2: { ...clienteVazio(), estado_civil: "Casado(a)" },
  valor: 0,
  pctEntrada: 20,
  sinal: 0,
  sinalData: hojeISO(),
  qtdMensais: 24,
  mensal: 0,
  diaPagamento: 10,
  primeiraMensal: proximoMes(),
  intermediarias: [],
  temCorretagem: true,
  pctCorretagem: 4,
  indice: "INCC",
  entrega: "",
  observacoes: "",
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
      setF({
        empreendimento: v.empreendimento ?? "",
        unidade: v.unidade,
        bloco: v.bloco ?? "",
        andar: v.andar ?? "",
        area: v.area ?? 0,
        vagas: v.vagas ?? 0,
        dataVenda: v.data_venda ?? "",
        banco: v.banco ?? "",
        corretor: v.corretor ?? "",
        comprador1: paraFicha(c1),
        comprador2: paraFicha(c2),
        valor: v.valor,
        pctEntrada: v.pct_entrada,
        sinal: v.sinal,
        sinalData: v.sinal_data,
        qtdMensais: v.qtd_mensais,
        mensal: v.mensal,
        diaPagamento: v.dia_pagamento,
        primeiraMensal: v.primeira_mensal,
        intermediarias: v.intermediarias.map((i) => ({ data: i.data.slice(0, 7), valor: i.valor })),
        temCorretagem: !!v.tem_corretagem,
        pctCorretagem: v.pct_corretagem,
        indice: v.indice,
        entrega: v.entrega,
        observacoes: v.observacoes,
      });
      setCarregado(true);
    });
  }, [id]);

  const r = useMemo(() => resumir(f), [f]);
  const set = <K extends keyof FichaVenda>(k: K, v: FichaVenda[K]) => setF((a) => ({ ...a, [k]: v }));

  const escolherEmpreendimento = (nome: string) => {
    const e = emps.find((x) => x.nome.toLowerCase() === nome.trim().toLowerCase());
    setF((a) => ({ ...a, empreendimento: nome, entrega: e?.entrega && !a.entrega ? e.entrega : a.entrega }));
  };

  async function salvar() {
    const e: Record<string, string> = {};
    if (!f.unidade.trim()) e.unidade = "Informe a unidade (ex.: Apto 23).";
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
      const c1 = f.comprador1;
      const ficha = mesmoEndereco && f.comprador2.nome.trim()
        ? { ...f, comprador2: { ...f.comprador2, cep: c1.cep, endereco: c1.endereco, bairro: c1.bairro, cidade: c1.cidade, uf: c1.uf } }
        : f;
      const novoId = await salvarVenda(ficha, id);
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

  return (
    <div className="pagina larga">
      {id && <button className="voltar" onClick={() => navegar({ pagina: "contrato", id })}>← Voltar ao contrato</button>}
      <div>
        <h1 className="titulo">{id ? "Editar venda" : "Nova venda"}</h1>
        <p className="subtitulo">Preencha a ficha. Os valores ao lado são calculados na hora.</p>
      </div>

      <datalist id="lista-empreendimentos">{emps.map((e) => <option key={e.id} value={e.nome} />)}</datalist>
      <datalist id="lista-clientes">{clientes.map((c) => <option key={c.id} value={c.nome} />)}</datalist>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 32, alignItems: "flex-start" }}>
        <form
          aria-label="Ficha da venda"
          style={{ flex: "999 1 460px", minWidth: 0, display: "flex", flexDirection: "column", gap: 32 }}
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 className="secao">Imóvel</h2>
            <div className="grade">
              <label className="campo inteiro">
                Nome do empreendimento
                <input list="lista-empreendimentos" value={f.empreendimento} onChange={(e) => escolherEmpreendimento(e.target.value)} placeholder="Ex.: Residencial Jardim das Flores" />
              </label>
              <label className="campo">
                Unidade
                <input value={f.unidade} onChange={(e) => set("unidade", e.target.value)} placeholder="Ex.: Apto 23" aria-invalid={!!erros.unidade} />
                {erros.unidade && <span className="erro">{erros.unidade}</span>}
              </label>
              <label className="campo">
                Torre / bloco
                <input value={f.bloco} onChange={(e) => set("bloco", e.target.value)} placeholder="Opcional" />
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
                Vagas de garagem
                <CampoNumero valor={f.vagas} aoMudar={(v) => set("vagas", Math.round(v))} />
              </label>
              <label className="campo">
                Entrega das chaves
                <input type="month" value={f.entrega} onChange={(e) => set("entrega", e.target.value)} />
              </label>
              <label className="campo">
                Data da venda
                <input type="date" value={f.dataVenda} onChange={(e) => set("dataVenda", e.target.value)} />
              </label>
            </div>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 className="secao">Compradores</h2>
            <p className="mudo pequeno" style={{ margin: 0 }}>Escolha um cliente já cadastrado pelo nome para preencher tudo sozinho. Quem é novo entra em Clientes ao salvar.</p>
            <Comprador titulo="Comprador (marido)" valor={f.comprador1} clientes={clientes} aoMudar={(c) => set("comprador1", c)} erroNome={erros.nome1} erroCPF={erros.cpf1} comEndereco />
            <Comprador titulo="Cônjuge (esposa)" valor={f.comprador2} clientes={clientes} aoMudar={(c) => set("comprador2", c)} erroCPF={erros.cpf2} comEndereco={!mesmoEndereco}>
              <label className="caixa-marcar">
                <input type="checkbox" checked={mesmoEndereco} onChange={(e) => setMesmoEndereco(e.target.checked)} />
                Mora no mesmo endereço do comprador
              </label>
            </Comprador>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 className="secao">Valores</h2>
            <div className="grade">
              <label className="campo">
                Valor do imóvel (R$)
                <CampoDinheiro className="grande num" valor={f.valor} aoMudar={(v) => set("valor", v)} aria-invalid={!!erros.valor} />
                {erros.valor && <span className="erro">{erros.valor}</span>}
              </label>
              <label className="campo">
                Entrada (%)
                <CampoNumero className="grande" valor={f.pctEntrada} aoMudar={(v) => set("pctEntrada", v)} />
              </label>
            </div>
            <p className="mudo pequeno" style={{ margin: 0 }}>O restante ({pct(pctFin)}) vai para o financiamento na entrega das chaves.</p>
          </section>

          <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 className="secao">Como a entrada será paga</h2>
            <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
              <label className="campo">
                Sinal (R$)
                <CampoDinheiro className="num" valor={f.sinal} aoMudar={(v) => set("sinal", v)} />
              </label>
              <label className="campo">
                Data do sinal
                <input type="date" value={f.sinalData} onChange={(e) => set("sinalData", e.target.value)} />
              </label>
              <label className="campo">
                Nº de mensais
                <CampoNumero valor={f.qtdMensais} aoMudar={(v) => set("qtdMensais", Math.round(v))} />
              </label>
              <label className="campo">
                Valor da mensal (R$)
                <CampoDinheiro className="num" valor={f.mensal} aoMudar={(v) => set("mensal", v)} />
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

            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
              <span className="campo" style={{ gap: 0 }}>Intermediárias (parcelas extras)</span>
              {f.intermediarias.map((it, i) => (
                <div key={i} className="linha">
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
              <button
                type="button"
                className="btn"
                style={{ alignSelf: "flex-start", borderStyle: "dashed" }}
                onClick={() => set("intermediarias", [...f.intermediarias, { data: "", valor: 0 }])}
              >
                + Adicionar intermediária
              </button>
            </div>
          </section>

          <section style={{ display: "flex", flexDirection: "column" }}>
            <h2 className="secao" style={{ marginBottom: 6 }}>Condições</h2>
            <div className="opcao">
              <span className="texto">Tem corretagem?</span>
              <div className="linha">
                <Segmentado
                  rotulo="Tem corretagem?"
                  valor={f.temCorretagem ? "sim" : "nao"}
                  opcoes={[{ valor: "sim", rotulo: "Sim" }, { valor: "nao", rotulo: "Não" }]}
                  aoMudar={(v) => set("temCorretagem", v === "sim")}
                />
                {f.temCorretagem && (
                  <label className="linha" style={{ gap: 6 }}>
                    <CampoNumero className="entrada" style={{ width: 80, textAlign: "right" }} aria-label="Percentual da corretagem" valor={f.pctCorretagem} aoMudar={(v) => set("pctCorretagem", v)} />%
                  </label>
                )}
              </div>
            </div>
            <div className="opcao">
              <span className="texto">
                Correção do saldo
                <span className="desc">Índice que reajusta o que falta pagar até a entrega</span>
              </span>
              <select value={f.indice} onChange={(e) => set("indice", e.target.value)} aria-label="Correção do saldo">
                <option>INCC</option>
                <option>IPCA</option>
                <option>IGP-M</option>
                <option>Sem correção</option>
              </select>
            </div>
            <div className="opcao">
              <span className="texto">Banco do financiamento<span className="desc">Pode deixar em branco se ainda não sabe</span></span>
              <input type="text" value={f.banco} onChange={(e) => set("banco", e.target.value)} placeholder="Ex.: Caixa" aria-label="Banco do financiamento" />
            </div>
            <div className="opcao">
              <span className="texto">Corretor responsável</span>
              <input type="text" value={f.corretor} onChange={(e) => set("corretor", e.target.value)} aria-label="Corretor responsável" />
            </div>
            <label className="campo" style={{ marginTop: 18 }}>
              Observações
              <textarea value={f.observacoes} onChange={(e) => set("observacoes", e.target.value)} placeholder="Anotações sobre a negociação (opcional)" />
            </label>
          </section>
        </form>

        <aside aria-label="Resumo da venda" style={{ flex: "1 1 320px", maxWidth: 400, display: "flex", flexDirection: "column", gap: 14, position: "sticky", top: 24 }}>
          <section className="cartao-escuro" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div>
              <p className="mudo pequeno" style={{ margin: 0 }}>{(f.unidade || "Unidade") + (f.bloco ? ` · ${f.bloco}` : "") + (f.empreendimento ? ` · ${f.empreendimento}` : "")}</p>
              <p className="serif num" style={{ margin: "6px 0 0", fontSize: "2em" }}>{brl(f.valor)}</p>
            </div>
            <div className="barra" aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, f.pctEntrada))}%` }} /></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                <span className="mudo">Entrada · {pct(f.pctEntrada)}</span>
                <span className="num" style={{ fontWeight: 600, color: "var(--ambar)", whiteSpace: "nowrap" }}>{brl(r.entrada)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                <span className="mudo">Financiamento · {pct(pctFin)}</span>
                <span className="num" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{brl(r.financiamento)}</span>
              </div>
            </div>
            <Linhas
              itens={[
                ["Sinal", brl(f.sinal)],
                [`Mensais (${f.qtdMensais}× ${brl(f.mensal).replace("R$ ", "")})`, brl(r.totalMensais)],
                ...(r.ajusteUltimaMensal ? ([["Última mensal (ajuste de centavos)", brl(f.mensal + r.ajusteUltimaMensal)]] as [string, string][]) : []),
                [`Intermediárias (${f.intermediarias.filter((i) => i.valor > 0).length})`, brl(r.totalIntermediarias)],
              ]}
              total={["Plano da entrada", brl(r.plano)]}
            />
            <Linhas
              itens={[
                ["Corretagem", f.temCorretagem ? `${brl(r.corretagem)} (${pct(f.pctCorretagem)})` : "Sem corretagem"],
                ["Correção do saldo", f.indice],
                ["Entrega", f.entrega ? mes(f.entrega) : "—"],
              ]}
            />
          </section>

          {temDiferenca ? (
            <section role="status" className="aviso">
              <span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={22} traco={2} /></span>
              <span className="pequeno">
                <b>O plano não fecha com a entrada.</b> Soma {brl(r.plano)}, mas a entrada de {pct(f.pctEntrada)} é {brl(r.entrada)} (
                {r.diferenca > 0 ? "sobram" : "faltam"} {brl(Math.abs(r.diferenca))}).
                {r.mensalSugerida > 0 && f.qtdMensais > 0 && (
                  <>
                    {" "}Para fechar, cada mensal seria {brl(r.mensalSugerida)}.{" "}
                    <button type="button" className="btn-link" style={{ color: "inherit", textDecoration: "underline" }} onClick={() => set("mensal", r.mensalSugerida)}>
                      Usar esse valor
                    </button>
                  </>
                )}
              </span>
            </section>
          ) : (
            f.valor > 0 && (
              <section role="status" className="ok">
                <Icone nome="check" tamanho={20} traco={2.4} /> Plano da entrada confere
              </section>
            )
          )}

          <button className="btn btn-destaque btn-grande" disabled={salvando} onClick={salvar}>
            {salvando ? "Salvando…" : id ? "Salvar alterações" : "Salvar venda"}
          </button>
          <button
            className="btn"
            disabled={gerando || f.valor <= 0}
            onClick={() => {
              const c1 = f.comprador1;
              const ficha = mesmoEndereco && f.comprador2.nome.trim() ? { ...f, comprador2: { ...f.comprador2, cep: c1.cep, endereco: c1.endereco, bairro: c1.bairro, cidade: c1.cidade, uf: c1.uf } } : f;
              gerar(async (em) => (await import("../lib/comprovantes")).proposta(ficha, em));
            }}
          >
            {gerando ? "Gerando…" : "PDF da proposta"}
          </button>
          {!id && (
            <button className="btn" onClick={() => setF(fichaVazia())}>Limpar ficha</button>
          )}
        </aside>
      </div>
    </div>
  );
}

function Linhas({ itens, total }: { itens: [string, string][]; total?: [string, string] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 14, borderTop: "1px solid var(--escuro2)", fontSize: "0.92em" }}>
      {itens.map(([a, b]) => (
        <div key={a} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <span style={{ color: "#c9d2de" }}>{a}</span>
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

function Comprador({ titulo, valor, aoMudar, clientes, erroNome, erroCPF, comEndereco, children }: {
  titulo: string;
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
    if (achou && achou.id !== valor.id) return aoMudar({ ...clienteVazio(), ...achou, nome });
    aoMudar({ ...valor, nome, id: achou ? valor.id : undefined });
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
      <h3>{titulo}{valor.id && <span className="tag tag-pago">Cliente cadastrado</span>}</h3>
      <div className="grade">
        <label className="campo inteiro">
          Nome completo
          <input list="lista-clientes" value={valor.nome} onChange={(e) => mudarNome(e.target.value)} placeholder="Nome e sobrenome" aria-invalid={!!erroNome} />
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
        <label className="campo">E-mail<input type="email" value={valor.email} onChange={(e) => set("email", e.target.value)} /></label>
      </div>
      {children}
      {comEndereco && (
        <div className="grade">
          <label className="campo">
            CEP
            <input inputMode="numeric" value={valor.cep} onChange={(e) => mudarCep(e.target.value)} placeholder="00000-000" />
            {buscandoCep && <span className="pequeno mudo" style={{ fontWeight: 400 }}>Buscando endereço…</span>}
          </label>
          <label className="campo" style={{ gridColumn: "1 / -1" }}>Endereço (rua, número e complemento)<input value={valor.endereco} onChange={(e) => set("endereco", e.target.value)} /></label>
          <label className="campo">Bairro<input value={valor.bairro} onChange={(e) => set("bairro", e.target.value)} /></label>
          <label className="campo">Cidade<input value={valor.cidade} onChange={(e) => set("cidade", e.target.value)} /></label>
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
