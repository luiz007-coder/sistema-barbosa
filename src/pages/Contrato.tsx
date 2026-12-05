import { useCallback, useEffect, useState } from "react";
import type { Navegar } from "../App";
import { buscarVenda, Cliente, desfazerPagamento, excluirVenda, Parcela, VendaCompleta } from "../lib/db";
import { apto, brl, brlCurto, data, hojeISO, mes, pct } from "../lib/format";
import { nomeParcela, resumir } from "../lib/plano";
import { useSettings } from "../lib/settings";
import { Icone, mensagemErro, Switch, useFeedback } from "../components/ui";
import { FalhaCarregar } from "../components/telas";
import { useComprovante } from "../components/comprovante";
import { Modal } from "../components/ui";
import { ListaAnexos, ModalAjuste, ModalAnexar, ModalPagamento } from "../components/pagamento";
import { Correcao, correcaoDesde, mesBaseVenda, SERIES } from "../lib/indices";

type Aba = "proximas" | "pagas" | "todas";

export default function Contrato({ navegar, id }: { navegar: Navegar; id: number }) {
  const { cfg, set: setCfg } = useSettings();
  const { confirmar, avisar } = useFeedback();
  const [v, setV] = useState<VendaCompleta | null | undefined>(undefined);
  const [aba, setAba] = useState<Aba>("proximas");
  const [documentos, setDocumentos] = useState(false);
  const [pagar, setPagar] = useState<Parcela | null>(null);
  const [ajustar, setAjustar] = useState<Parcela | null>(null);
  const [anexarAberto, setAnexarAberto] = useState(false);
  const { gerar, gerando } = useComprovante();
  const comp = () => import("../lib/comprovantes");

  const [erro, setErro] = useState("");
  const carregar = useCallback(() => buscarVenda(id).then(setV).catch((e) => setErro(String(e))), [id]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  // Correção do saldo pelo índice da venda (INCC, IPCA ou IGP-M), desde o mês da venda.
  const [corr, setCorr] = useState<Correcao | null>(null);
  useEffect(() => {
    setCorr(null);
    if (!v || !SERIES[v.indice]) return;
    let vivo = true;
    correcaoDesde(v.indice, mesBaseVenda(v)).then((c) => vivo && setCorr(c)).catch(() => {});
    return () => { vivo = false; };
  }, [v?.id, v?.indice, v?.data_venda, v?.sinal_data]);

  if (erro) return <FalhaCarregar erro={erro} />;
  if (v === undefined) return null;
  if (v === null)
    return (
      <div className="pagina">
        <div className="vazio"><strong>Venda não encontrada</strong>Ela pode ter sido excluída.</div>
        <button className="btn" onClick={() => navegar({ pagina: "vendas" })}>Ir para Vendas</button>
      </div>
    );

  const r = resumir({
    valor: v.valor, pctEntrada: v.pct_entrada, sinal: v.sinal, sinalData: v.sinal_data, qtdMensais: v.qtd_mensais,
    mensal: v.mensal, diaPagamento: v.dia_pagamento, primeiraMensal: v.primeira_mensal,
    intermediarias: v.intermediarias, chaves: v.chaves, temCorretagem: !!v.tem_corretagem, pctCorretagem: v.pct_corretagem, entrega: v.entrega,
  });
  const entradaParcelas = v.parcelas.filter((p) => p.tipo !== "financiamento");
  const financiamento = v.parcelas.find((p) => p.tipo === "financiamento");
  const efetivo = (p: Parcela) => (p.pago_em ? (p.valor_pago ?? p.valor) : p.valor);
  const pago = entradaParcelas.filter((p) => p.pago_em).reduce((a, p) => a + efetivo(p), 0);
  const plano = entradaParcelas.reduce((a, p) => a + efetivo(p), 0);
  const pctPago = plano ? Math.round((pago / plano) * 100) : 0;
  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);

  let linhas: Parcela[];
  if (aba === "pagas") linhas = entradaParcelas.filter((p) => p.pago_em);
  else if (aba === "todas") linhas = v.parcelas;
  else linhas = [...entradaParcelas.filter((p) => !p.pago_em).slice(0, 8), ...(financiamento ? [financiamento] : [])];

  const compradores = [v.comprador1, v.comprador2].filter(Boolean).join(" e ");

  async function desfazer(p: Parcela) {
    const ok = await confirmar({
      titulo: "Desfazer pagamento?",
      texto: `${nomeParcela(p.tipo, p.numero, p.total)} volta a ficar em aberto. Se esse pagamento recalculou outras parcelas, elas continuam com os valores novos: ajuste com "Editar" se precisar.`,
      confirmar: "Desfazer",
    });
    if (!ok) return;
    try {
      await desfazerPagamento(p.id);
      avisar("Pagamento desfeito");
      carregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    }
  }
  const anexosDa = (pid: number) => v.anexos.filter((a) => a.parcela_id === pid).length;

  async function excluir() {
    if (cfg.confirmarExcluir) {
      const ok = await confirmar({
        titulo: "Excluir esta venda?",
        texto: `A venda ${v!.unidade} e todos os pagamentos dela serão apagados. Não dá pra desfazer.`,
        confirmar: "Excluir venda",
        perigo: true,
      });
      if (!ok) return;
    }
    await excluirVenda(v!.id);
    avisar("Venda excluída");
    navegar({ pagina: "vendas" });
  }

  return (
    <div className="pagina">
      <button className="voltar nao-imprimir" onClick={() => navegar({ pagina: "vendas" })}>← Vendas</button>
      <div className="cabecalho" style={{ marginTop: -12 }}>
        <div>
          <p className="mudo" style={{ margin: 0 }}>{v.empreendimento || "Sem empreendimento"}</p>
          <h1 className="titulo" style={{ marginTop: 4 }}>{apto(v.unidade)}</h1>
          <p style={{ margin: "8px 0 0", color: "var(--texto2)" }}>{compradores || "Compradores não informados"}</p>
        </div>
        <div className="linha nao-imprimir">
          <button className="btn" onClick={() => navegar({ pagina: "nova", id: v.id })}><Icone nome="editar" tamanho={18} /> Editar ficha</button>
          <button className="btn" onClick={() => setAnexarAberto(true)}><Icone nome="clipe" tamanho={18} /> Anexar</button>
          <button className="btn btn-primario" onClick={() => setDocumentos(true)}>Comprovantes em PDF</button>
        </div>
      </div>

      <section className="resumo" aria-label="Resumo do contrato">
        <div><p className="rotulo">Valor do imóvel</p><p className="valor">{brlCurto(v.valor)}</p></div>
        <div><p className="rotulo">Entrada · {pct(v.pct_entrada)}</p><p className="valor">{brlCurto(r.entrada)}</p></div>
        <div>
          <p className="rotulo">Financiamento · {pct(100 - v.pct_entrada)}</p>
          <p className="valor">{brlCurto(r.financiamento)}</p>
          {corr && corr.meses > 0 && <p className="mudo pequeno" style={{ margin: "4px 0 0" }}>Corrigido: <b style={{ color: "var(--texto)" }}>{brlCurto(Math.round(r.financiamento * corr.fator))}</b></p>}
        </div>
        <div><p className="rotulo">Corretagem{v.tem_corretagem ? ` · ${pct(v.pct_corretagem)}` : ""}</p><p className="valor">{v.tem_corretagem ? brlCurto(r.corretagem) : "—"}</p></div>
      </section>

      <section className="cartao-escuro" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 24 }}>
        <div style={{ flex: "1 1 320px", display: "flex", flexDirection: "column", gap: 12 }}>
          <p className="mudo pequeno" style={{ margin: 0 }}>Entrada paga até hoje</p>
          <p className="serif num" style={{ margin: 0, fontSize: "2em" }}>
            {brl(pago)} <span className="mudo" style={{ fontSize: "0.5em" }}>de {brl(plano)} · {pctPago}%</span>
          </p>
          <div className="barra" aria-hidden="true"><span style={{ width: `${pctPago}%` }} /></div>
        </div>
        <div className="linha" style={{ gap: 28 }}>
          <div><p className="mudo pequeno" style={{ margin: 0 }}>Falta da entrada</p><p className="num" style={{ margin: "4px 0 0", fontWeight: 600 }}>{brl(plano - pago)}</p></div>
          <div><p className="mudo pequeno" style={{ margin: 0 }}>Correção do saldo</p><p style={{ margin: "4px 0 0", fontWeight: 600 }}>{v.indice}{corr && corr.meses > 0 ? ` +${pct(corr.pct)}` : ""}</p></div>
          <div><p className="mudo pequeno" style={{ margin: 0 }}>Previsão de entrega</p><p style={{ margin: "4px 0 0", fontWeight: 600, color: "var(--ambar)" }}>{mes(v.entrega)}</p></div>
        </div>
      </section>

      {r.diferenca !== 0 && (
        <section className="aviso" role="status">
          <span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={22} traco={2} /></span>
          <span className="pequeno">
            <b>O plano não fecha com a entrada.</b> As parcelas somam {brl(r.plano)} e a entrada de {pct(v.pct_entrada)} é {brl(r.entrada)} (
            {r.diferenca > 0 ? "sobram" : "faltam"} {brl(Math.abs(r.diferenca))}). Confira em <b>Editar ficha</b>.
          </span>
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 className="secao">Compradores</h2>
        {v.compradores.some(Boolean) ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
            {v.compradores.map((c, i) => c && <FichaComprador key={c.id} c={c} titulo={(i === 0 ? v.papel1 : v.papel2) || (i === 0 ? "Comprador" : "Cônjuge")} />)}
          </div>
        ) : (
          <div className="vazio">Nenhum comprador informado. Use <b>Editar ficha</b>.</div>
        )}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 className="secao">Unidade e negociação</h2>
        <dl className="ficha-dados" style={{ margin: 0 }}>
          <Dado rotulo="Número apto." valor={v.unidade} />
          <Dado rotulo="Andar" valor={v.andar} />
          <Dado rotulo="Área privativa" valor={v.area ? `${String(v.area).replace(".", ",")} m²` : ""} />
          <Dado rotulo="Vagas de garagem" valor={v.vagas ? `${v.vagas} · ${v.vagas_cobertura === "descoberta" ? "sem cobertura" : "com cobertura"}` : ""} />
          <Dado rotulo="Data da venda" valor={v.data_venda ? data(v.data_venda) : ""} />
          <Dado rotulo="Banco do financiamento" valor={v.banco} />
          <Dado rotulo="Corretor" valor={v.corretor} />
          <Dado rotulo="Mensais" valor={v.qtd_mensais ? `${v.qtd_mensais}× ${brl(v.mensal)} · todo dia ${v.dia_pagamento}` : ""} />
          <Dado rotulo="Parcela das chaves" valor={v.chaves ? brl(v.chaves) : ""} />
          <Dado rotulo="Previsão de entrega das chaves" valor={v.entrega ? mes(v.entrega) : ""} />
        </dl>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="cabecalho" style={{ alignItems: "center" }}>
          <h2 className="secao">Pagamentos</h2>
          <div className="pilulas nao-imprimir" role="group" aria-label="Filtrar pagamentos">
            {(["proximas", "pagas", "todas"] as Aba[]).map((a) => (
              <button key={a} className={aba === a ? "pilula ativo" : "pilula"} aria-pressed={aba === a} onClick={() => setAba(a)}>
                {{ proximas: "Próximas", pagas: "Pagas", todas: "Todas" }[a]}
              </button>
            ))}
          </div>
        </div>
        {linhas.length ? (
          <div className="tabela">
            {linhas.map((p) => {
              const fin = p.tipo === "financiamento";
              const atrasada = !p.pago_em && !fin && p.vencimento < hoje;
              const doMes = !p.pago_em && !fin && p.vencimento.startsWith(mesAtual) && !atrasada;
              const tag = fin
                ? { c: "tag-entrega", t: "Na entrega" }
                : p.pago_em && p.forma === "Antecipação"
                  ? { c: "tag-pago", t: "Quitada (antecipação)" }
                  : p.pago_em
                  ? { c: "tag-pago", t: `Pago em ${data(p.pago_em)}` }
                  : atrasada
                    ? { c: "tag-atrasada", t: "Atrasada" }
                    : doMes
                      ? { c: "tag-mes", t: `Vence dia ${Number(p.vencimento.slice(8))}` }
                      : { c: "tag-futura", t: "A vencer" };
              return (
                <div key={p.id} className="lin" style={{ gridTemplateColumns: "110px minmax(0,1fr) auto auto auto" }}>
                  <span className="mudo num">{fin ? mes(p.vencimento) : data(p.vencimento)}</span>
                  <span>
                    {nomeParcela(p.tipo, p.numero, p.total)}
                    {p.ajustada ? <span className="chip ambar" style={{ marginLeft: 8 }}>ajustada</span> : null}
                    {anexosDa(p.id) ? <span className="chip" style={{ marginLeft: 8 }} title="Comprovantes anexados"><Icone nome="clipe" tamanho={12} /> {anexosDa(p.id)}</span> : null}
                    {p.pago_em && p.forma && p.forma !== "Antecipação" ? <span className="mudo pequeno"> · {p.forma}</span> : null}
                  </span>
                  <span className="num direita" style={{ fontWeight: 500 }}>
                    {brl(efetivo(p))}
                    {p.pago_em && p.valor_pago !== null && p.valor_pago !== p.valor && p.forma !== "Antecipação" ? <span className="mudo pequeno" style={{ display: "block", fontWeight: 400 }}>previsto {brl(p.valor)}</span> : null}
                  </span>
                  <span className={`tag ${tag.c}`}>{tag.t}</span>
                  <span className="nao-imprimir" style={{ minWidth: 200, textAlign: "right" }}>
                    {!fin && p.pago_em && (
                      <span className="linha" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: 12 }}>
                        {p.forma !== "Antecipação" && <button className="btn" style={{ minHeight: 38 }} disabled={gerando} onClick={() => gerar(async (em) => (await comp()).recibo(v!, p, em))}>Recibo</button>}
                        <button className="btn-link" onClick={() => desfazer(p)}>Desfazer</button>
                      </span>
                    )}
                    {!fin && !p.pago_em && (
                      <span className="linha" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: 12 }}>
                        <button className="btn-link" onClick={() => setAjustar(p)}>Editar</button>
                        <button className="btn btn-primario btn-mini" onClick={() => setPagar(p)}>Marcar como pago</button>
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="vazio">{aba === "pagas" ? "Nenhum pagamento marcado ainda." : "Tudo pago por aqui."}</div>
        )}
        {financiamento && (
          <p className="mudo pequeno" style={{ margin: 0 }}>
            O saldo de {brl(financiamento.valor)} é financiado na entrega
            {v.indice !== "Sem correção" ? ` e corrigido pelo ${v.indice} até lá` : ""}.
            {corr && corr.meses > 0 && (
              <>
                {" "}Com o {corr.indice} de {mes(corr.de)} a {mes(corr.ate)} (+{pct(corr.pct)}), hoje ele está em <b style={{ color: "var(--texto)" }}>{brl(Math.round(financiamento.valor * corr.fator))}</b>.
              </>
            )}
            {corr && corr.meses === 0 && !corr.aviso && <> O {corr.indice} dos meses depois da venda ainda não foi divulgado.</>}
            {corr?.aviso && <> {corr.aviso}</>}
          </p>
        )}
        <div className="cabecalho" style={{ alignItems: "center", marginTop: 12 }}>
          <h2 className="secao">Anexos</h2>
          <button className="btn nao-imprimir" onClick={() => setAnexarAberto(true)}><Icone nome="clipe" tamanho={18} /> Anexar arquivo</button>
        </div>
        {v.anexos.length ? (
          <ListaAnexos anexos={v.anexos} parcelas={v.parcelas} aoMudar={carregar} />
        ) : (
          <div className="vazio" style={{ padding: 22 }}>Nenhum arquivo anexado. Se quiser, guarde aqui o contrato assinado, documentos e comprovantes.</div>
        )}
        {v.observacoes && (
          <div className="cartao">
            <h3 className="grupo">Observações</h3>
            <p style={{ margin: 0, whiteSpace: "pre-wrap", color: "var(--texto2)" }}>{v.observacoes}</p>
          </div>
        )}
      </section>

      {documentos && (
        <Modal titulo="Comprovantes em PDF" aoFechar={() => setDocumentos(false)}>
          <p className="mudo" style={{ margin: 0 }}>Os arquivos ficam em Documentos › Sistema Barbosa › Comprovantes e abrem sozinhos. O recibo de cada parcela paga está na lista de pagamentos.</p>
          {[
            { t: "Espelho da venda", d: "Ficha completa: compradores, unidade, valores, plano da entrada e cronograma, com espaço para assinaturas.", f: () => gerar(async (em) => (await comp()).espelho(v, em)) },
            { t: "Extrato de pagamentos", d: "O que foi pago, o que está em aberto e o que está atrasado, com os totais.", f: () => gerar(async () => (await comp()).extrato(v)) },
            {
              t: "Declaração de quitação da entrada",
              d: pago >= plano && plano > 0 ? "Declara que toda a entrada foi paga e informa o saldo a financiar." : "Fica disponível quando todas as parcelas da entrada estiverem pagas.",
              f: () => gerar(async (em) => (await comp()).quitacao(v, em)),
              off: !(pago >= plano && plano > 0),
            },
          ].map((doc) => (
            <button key={doc.t} className="cartao" disabled={doc.off || gerando} style={{ textAlign: "left", cursor: doc.off ? "default" : "pointer", opacity: doc.off ? 0.55 : 1 }} onClick={doc.f}>
              <b>{doc.t}</b>
              <br />
              <span className="mudo pequeno">{doc.d}</span>
            </button>
          ))}
          <label className="linha" style={{ gap: 10, justifyContent: "space-between", padding: "4px 2px" }}>
            <span>Mostrar a corretagem nos PDFs</span>
            <Switch rotulo="Mostrar a corretagem nos PDFs" ligado={cfg.corretagemNoPdf} aoMudar={(x) => setCfg("corretagemNoPdf", x)} />
          </label>
          {gerando && <p className="mudo pequeno" style={{ margin: 0 }}>Gerando o PDF…</p>}
          <div className="acoes"><button className="btn" onClick={() => setDocumentos(false)}>Fechar</button></div>
        </Modal>
      )}

      {pagar && <ModalPagamento venda={v} parcela={pagar} fechar={() => setPagar(null)} aoSalvar={carregar} />}
      {ajustar && <ModalAjuste venda={v} parcela={ajustar} fechar={() => setAjustar(null)} aoSalvar={carregar} />}
      {anexarAberto && <ModalAnexar venda={v} fechar={() => setAnexarAberto(false)} aoSalvar={carregar} />}

      <div className="perigo-box nao-imprimir">
        <span><b style={{ color: "var(--vermelho)" }}>Excluir venda</b><br /><span className="mudo pequeno">Apaga a ficha, os pagamentos e os anexos.</span></span>
        <button className="btn btn-perigo" onClick={excluir}><Icone nome="lixo" tamanho={18} /> Excluir…</button>
      </div>
    </div>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor?: string | null }) {
  return (
    <div>
      <dt>{rotulo}</dt>
      <dd>{valor || "—"}</dd>
    </div>
  );
}

function FichaComprador({ c, titulo }: { c: Cliente; titulo: string }) {
  const endereco = [c.endereco, c.bairro, [c.cidade, c.uf].filter(Boolean).join("/"), c.cep].filter(Boolean).join(" · ");
  return (
    <div className="cartao" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span className="mudo pequeno">{titulo}</span>
      <span className="serif" style={{ fontSize: "1.25em" }}>{c.nome}</span>
      <dl className="ficha-dados" style={{ margin: "8px 0 0", gridTemplateColumns: "repeat(2, minmax(0,1fr))" }}>
        <Dado rotulo="CPF" valor={c.cpf} />
        <Dado rotulo="RG" valor={c.rg} />
        <Dado rotulo="Nascimento" valor={c.nascimento ? data(c.nascimento) : ""} />
        <Dado rotulo="Estado civil" valor={c.estado_civil} />
        <Dado rotulo="Profissão" valor={c.profissao} />
        <Dado rotulo="Nacionalidade" valor={c.nacionalidade} />
        <Dado rotulo="Telefone" valor={c.telefone} />
        <Dado rotulo="E-mail" valor={c.email} />
      </dl>
      <dl className="ficha-dados" style={{ margin: 0, gridTemplateColumns: "1fr" }}>
        <Dado rotulo="Endereço" valor={endereco} />
      </dl>
    </div>
  );
}
