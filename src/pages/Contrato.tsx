import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Navegar } from "../App";
import {
  buscarVenda, Cliente, desfazerPagamento, enderecoCompleto, excluirParcelaAvulsa, excluirVenda, igpmDigitado,
  Parcela, planoDaVenda, salvarIgpmDigitado, salvarPeriodoIncc, sincronizarPosObra, VendaCompleta,
} from "../lib/db";
import { apto, brl, brlCurto, data, hojeISO, lerNumero, mes, pct } from "../lib/format";
import { calcularPosObra, IgpmDoMes, mesAnterior, mesSeguinte, nomeParcela, resumir, vencimentoNoMes } from "../lib/plano";
import { useSettings } from "../lib/settings";
import { AcaoParcela, Icone, Modal, mensagemErro, Switch, useFeedback } from "../components/ui";
import { FalhaCarregar } from "../components/telas";
import { useComprovante } from "../components/comprovante";
import { compradoresDa, ListaAnexos, ModalAjuste, ModalAnexar, ModalNovaParcela, ModalPagamento } from "../components/pagamento";
import { atualizarIndice, mesBaseVenda, Periodo, SERIES, somaDoPeriodo, ultimoMes, valoresDoIndice } from "../lib/indices";

const COLS_POS = "44px 90px 120px 70px minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 170px";

type Aba = "pagamentos" | "correcao" | "posobra" | "compradores" | "anexos" | "detalhes";
type Filtro = "proximas" | "pagas" | "todas";

const efetivo = (p: Parcela) => (p.pago_em ? (p.valor_pago ?? p.valor) : p.valor);
const daEntrada = (p: Parcela) => p.tipo !== "financiamento" && p.tipo !== "posobra";

export default function Contrato({ navegar, id }: { navegar: Navegar; id: number }) {
  const { cfg, set: setCfg } = useSettings();
  const { confirmar, avisar } = useFeedback();
  const [v, setV] = useState<VendaCompleta | null | undefined>(undefined);
  const [aba, setAba] = useState<Aba>("pagamentos");
  const [filtro, setFiltro] = useState<Filtro>("proximas");
  const [documentos, setDocumentos] = useState(false);
  const [pagar, setPagar] = useState<Parcela | null>(null);
  const [ajustar, setAjustar] = useState<Parcela | null>(null);
  const [novaParcela, setNovaParcela] = useState(false);
  const [anexarAberto, setAnexarAberto] = useState(false);
  const { gerar, gerando } = useComprovante();
  const comp = () => import("../lib/comprovantes");

  const [erro, setErro] = useState("");
  const carregar = useCallback(() => buscarVenda(id).then(setV).catch((e) => setErro(String(e))), [id]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  // ----- Correção do saldo: período escolhido (ou automático) e soma simples dos meses -----
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [periodo, setPeriodo] = useState<Periodo | null>(null);
  const temIndice = !!v && !!SERIES[v.indice];

  const periodoAutomatico = useCallback(async (venda: VendaCompleta) => {
    const inicio = mesSeguinte(mesBaseVenda(venda) || hojeISO().slice(0, 7));
    await atualizarIndice(venda.indice, inicio);
    const ult = (await ultimoMes(venda.indice)) ?? inicio;
    let fim = venda.entrega && venda.entrega < ult ? venda.entrega : ult;
    if (fim < inicio) fim = inicio;
    return { inicio, fim };
  }, []);

  useEffect(() => {
    if (!v || !SERIES[v.indice]) return;
    let vivo = true;
    (async () => {
      const auto = await periodoAutomatico(v);
      if (!vivo) return;
      setDe(v.incc_de || auto.inicio);
      setAte(v.incc_ate || auto.fim);
    })().catch(() => {});
    return () => { vivo = false; };
  }, [v?.id, v?.indice, v?.incc_de, v?.incc_ate, v?.data_venda, v?.entrega, periodoAutomatico]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!v || !temIndice || !de || !ate) return;
    let vivo = true;
    somaDoPeriodo(v.indice, de, ate < de ? de : ate).then((p) => vivo && setPeriodo(p)).catch(() => {});
    return () => { vivo = false; };
  }, [v?.indice, de, ate, temIndice]); // eslint-disable-line react-hooks/exhaustive-deps

  async function mudarPeriodo(novoDe: string, novoAte: string) {
    if (!v) return;
    setDe(novoDe);
    setAte(novoAte);
    await salvarPeriodoIncc(v.id, novoDe, novoAte);
  }
  async function periodoAuto() {
    if (!v) return;
    await salvarPeriodoIncc(v.id, "", "");
    const auto = await periodoAutomatico(v);
    setDe(auto.inicio);
    setAte(auto.fim);
  }

  // ----- Pós-obra: IGP-M do Banco Central (ou digitado) mês a mês -----
  const [igpmBcb, setIgpmBcb] = useState<Map<string, number>>(new Map());
  const [avisoIgpm, setAvisoIgpm] = useState<string | undefined>();
  const posInicio = v ? v.pos_inicio || (v.entrega ? mesSeguinte(v.entrega) : "") : "";
  useEffect(() => {
    if (!v?.pos_obra || !posInicio) return;
    let vivo = true;
    valoresDoIndice("IGP-M", mesAnterior(posInicio), hojeISO().slice(0, 7))
      .then(({ valores, aviso }) => {
        if (!vivo) return;
        setIgpmBcb(valores);
        setAvisoIgpm(aviso);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [v?.id, v?.pos_obra, posInicio]);

  const pos = useMemo(() => {
    if (!v?.pos_obra || !posInicio) return null;
    const r = resumir(planoDaVenda(v));
    const digitado = igpmDigitado(v);
    const igpm = (ref: string): IgpmDoMes | null =>
      digitado[ref] !== undefined ? { valor: digitado[ref], fonte: "digitado" } : igpmBcb.has(ref) ? { valor: igpmBcb.get(ref)!, fonte: "bcb" } : null;
    const pagos = new Map(v.parcelas.filter((p) => p.tipo === "posobra" && !p.avulsa && p.pago_em).map((p) => [p.numero, p.valor_pago ?? p.valor]));
    const fixos = new Map(v.parcelas.filter((p) => p.tipo === "posobra" && !p.avulsa && !p.pago_em && p.ajustada).map((p) => [p.numero, p.valor]));
    // Base: o valor digitado na ficha ou, se vazio, a correção do índice no período (saldo × soma dos meses).
    const automatico = !r.posObra;
    const base = automatico ? (temIndice && periodo ? Math.round((r.saldoRemanescente * periodo.soma) / 100) : 0) : r.posObra;
    if (base <= 0) return { automatico, base, linhas: [], total: 0, diferenca: 0, restoFinal: 0 };
    return { automatico, base, ...calcularPosObra({ base, parcelas: v.pos_parcelas || 12, inicio: posInicio, juros: v.pos_juros ?? 1, igpm, pagos, fixos }) };
  }, [v, igpmBcb, posInicio, periodo, temIndice]);

  // Cria/atualiza as parcelas do pós-obra quando muda o INCC, o IGP-M ou um pagamento.
  const sincronizando = useRef(false);
  useEffect(() => {
    if (!v || !pos || !pos.linhas.length || sincronizando.current) return;
    const dia = v.dia_pagamento || 10;
    const linhas = pos.linhas.map((l) => {
      const [a, m] = l.mes.split("-").map(Number);
      return { numero: l.numero, vencimento: vencimentoNoMes(a, m, dia), valor: l.parcela };
    });
    sincronizando.current = true;
    sincronizarPosObra(v.id, linhas)
      .then((mudou) => { if (mudou) carregar(); })
      .finally(() => { sincronizando.current = false; });
  }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps

  if (erro) return <FalhaCarregar erro={erro} />;
  if (v === undefined) return null;
  if (v === null)
    return (
      <div className="pagina">
        <div className="vazio"><strong>Venda não encontrada</strong>Ela pode ter sido excluída.</div>
        <button className="btn" onClick={() => navegar({ pagina: "vendas" })}>Ir para Vendas</button>
      </div>
    );

  const r = resumir(planoDaVenda(v));
  const entradaParcelas = v.parcelas.filter(daEntrada);
  const pago = entradaParcelas.filter((p) => p.pago_em).reduce((a, p) => a + efetivo(p), 0);
  const plano = entradaParcelas.reduce((a, p) => a + efetivo(p), 0);
  const pctPago = plano ? Math.round((pago / plano) * 100) : 0;
  const hoje = hojeISO();
  const mesAtual = hoje.slice(0, 7);
  const pessoas = compradoresDa(v);
  const compradores = [v.comprador1, v.comprador2].filter(Boolean).join(" e ");
  const atrasadas = v.parcelas.filter((p) => !p.pago_em && p.tipo !== "financiamento" && p.vencimento < hoje).length;

  const abertas = v.parcelas.filter((p) => !p.pago_em && p.tipo !== "financiamento");
  const financiamento = v.parcelas.find((p) => p.tipo === "financiamento");
  let linhas: Parcela[];
  if (filtro === "pagas") linhas = v.parcelas.filter((p) => p.pago_em);
  else if (filtro === "todas") linhas = v.parcelas;
  else linhas = [...abertas.slice(0, 10), ...(financiamento ? [financiamento] : [])];

  const soma = temIndice && periodo ? periodo.soma : 0;
  const saldoCorrigido = Math.round(r.saldoRemanescente * (1 + soma / 100));

  async function desfazer(p: Parcela) {
    const ok = await confirmar({
      titulo: "Desfazer pagamento?",
      texto: `${nomeParcela(p.tipo, p.numero, p.total)} volta a ficar em aberto.`,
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

  async function excluirAvulsa(p: Parcela) {
    if (cfg.confirmarExcluir && !(await confirmar({ titulo: "Excluir esta parcela?", texto: `${nomeParcela(p.tipo, p.numero, p.total)} de ${brl(p.valor)}.`, confirmar: "Excluir", perigo: true }))) return;
    await excluirParcelaAvulsa(p);
    avisar("Parcela excluída");
    carregar();
  }

  async function excluir() {
    if (cfg.confirmarExcluir) {
      const ok = await confirmar({
        titulo: "Excluir esta venda?",
        texto: `${apto(v!.unidade)}, os pagamentos e os anexos serão apagados. Não dá pra desfazer.`,
        confirmar: "Excluir venda",
        perigo: true,
      });
      if (!ok) return;
    }
    await excluirVenda(v!.id);
    avisar("Venda excluída");
    navegar({ pagina: "vendas" });
  }

  async function mudarIgpm(ref: string, texto: string) {
    const atual = igpmDigitado(v!);
    const t = texto.trim();
    if (!t) delete atual[ref];
    else {
      const n = lerNumero(t);
      if (isNaN(n)) return;
      atual[ref] = n;
    }
    await salvarIgpmDigitado(v!.id, atual);
    carregar();
  }

  const abas: { id: Aba; rotulo: string; n?: number }[] = [
    { id: "pagamentos", rotulo: "Pagamentos" },
    ...(temIndice ? [{ id: "correcao" as Aba, rotulo: `Correção ${v.indice}` }] : []),
    ...(v.pos_obra ? [{ id: "posobra" as Aba, rotulo: "Pós-obra" }] : []),
    { id: "compradores", rotulo: "Compradores" },
    { id: "anexos", rotulo: "Anexos", n: v.anexos.length },
    { id: "detalhes", rotulo: "Detalhes" },
  ];

  return (
    <div className="pagina">
      <div className="cabecalho">
        <div>
          <button className="voltar nao-imprimir" onClick={() => navegar({ pagina: "vendas" })}><Icone nome="esquerda" tamanho={15} traco={2.2} /> Vendas</button>
          <p className="sobretitulo">{v.empreendimento || "Sem empreendimento"}</p>
          <h1 className="titulo">{apto(v.unidade)}</h1>
          <div className="linha" style={{ gap: 8, marginTop: 8 }}>
            <span style={{ color: "var(--texto2)" }}>{compradores || "Sem compradores"}</span>
            {v.suite && <span className="chip">{v.suite === "com" ? "Com suíte" : "Sem suíte"}</span>}
            {v.assinatura && <span className="chip">Assinatura {v.assinatura.toLowerCase()}</span>}
            {!!v.pos_obra && <span className="chip ambar">Pós-obra</span>}
            {atrasadas > 0 && <span className="chip vermelho">{atrasadas === 1 ? "1 atrasada" : `${atrasadas} atrasadas`}</span>}
          </div>
        </div>
        <div className="linha nao-imprimir">
          <button className="btn" onClick={() => navegar({ pagina: "nova", id: v.id })}><Icone nome="editar" tamanho={17} /> Editar</button>
          <button className="btn" onClick={() => setAnexarAberto(true)}><Icone nome="clipe" tamanho={17} /> Anexar</button>
          <button className="btn btn-primario" onClick={() => setDocumentos(true)}><Icone nome="pdf" tamanho={17} /> PDFs</button>
        </div>
      </div>

      <section className="resumo" aria-label="Resumo da venda">
        <div><p className="rotulo">Valor do imóvel</p><p className="valor">{brlCurto(v.valor)}</p></div>
        <div><p className="rotulo">Entrada · {pct(v.pct_entrada)}</p><p className="valor">{brlCurto(r.entrada)}</p></div>
        <div>
          <p className="rotulo">Saldo remanescente · {pct(100 - v.pct_entrada)}</p>
          <p className="valor">{brlCurto(r.saldoRemanescente)}</p>
          {soma > 0 && <p className="sub">corrigido {brlCurto(saldoCorrigido)}</p>}
        </div>
        <div>
          <p className="rotulo">Comissão do corretor</p>
          <p className="valor">{v.tem_corretagem ? brlCurto(r.corretagem) : "—"}</p>
          {v.tem_corretagem ? <p className="sub">{pct(v.pct_corretagem)}{v.corretor ? ` · ${v.corretor}` : ""}</p> : null}
        </div>
      </section>

      <section className="progresso-entrada">
        <div className="linha" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <span><span className="serif num" style={{ fontSize: "1.6em" }}>{brl(pago)}</span> <span className="mudo">de {brl(plano)} da entrada</span></span>
          <span className="mudo">
            {pctPago}% pago · falta {brl(Math.max(0, plano - pago))}{v.entrega ? ` · chaves (previsão) ${mes(v.entrega)}` : ""}
          </span>
        </div>
        <div className="barra clara" aria-hidden="true"><span style={{ width: `${pctPago}%` }} /></div>
        {r.diferenca !== 0 && (
          <p className="pequeno" style={{ margin: 0, color: "var(--ambar-escuro)" }}>
            <Icone nome="alerta" tamanho={15} /> O plano {r.diferenca > 0 ? "passa" : "não chega"} na entrada por {brl(Math.abs(r.diferenca))}. Confira em Editar.
          </p>
        )}
      </section>

      <nav className="abas nao-imprimir" aria-label="Partes da venda">
        {abas.map((a) => (
          <button key={a.id} className={aba === a.id ? "ativo" : ""} aria-current={aba === a.id ? "page" : undefined} onClick={() => setAba(a.id)}>
            {a.rotulo}
          </button>
        ))}
      </nav>

      {aba === "pagamentos" && (
        <section className="secao-aba">
          <div className="linha" style={{ justifyContent: "space-between" }}>
            <div className="pilulas" role="group" aria-label="Filtrar pagamentos">
              {(["proximas", "pagas", "todas"] as Filtro[]).map((a) => (
                <button key={a} className={filtro === a ? "pilula ativo" : "pilula"} aria-pressed={filtro === a} onClick={() => setFiltro(a)}>
                  {{ proximas: "Próximas", pagas: "Pagas", todas: "Todas" }[a]}
                </button>
              ))}
            </div>
            <button className="btn" onClick={() => setNovaParcela(true)}><Icone nome="mais" tamanho={17} /> Nova parcela</button>
          </div>
          {linhas.length ? (
            <div className="tabela">
              {linhas.map((p) => {
                const fin = p.tipo === "financiamento";
                const atrasada = !p.pago_em && !fin && p.vencimento < hoje;
                const doMes = !p.pago_em && !fin && p.vencimento.startsWith(mesAtual) && !atrasada;
                const nAnexos = v.anexos.filter((a) => a.parcela_id === p.id).length;
                const tag = fin
                  ? { c: "tag-entrega", t: "Na entrega" }
                  : p.pago_em && p.forma === "Antecipação"
                    ? { c: "tag-pago", t: "Quitada" }
                    : p.pago_em && p.forma === "Sem pagamento"
                      ? { c: "tag-futura", t: "Sem pagamento" }
                    : p.pago_em
                      ? { c: "tag-pago", t: `Pago ${data(p.pago_em)}` }
                      : atrasada
                        ? { c: "tag-atrasada", t: "Atrasada" }
                        : doMes
                          ? { c: "tag-mes", t: `Dia ${Number(p.vencimento.slice(8))}` }
                          : { c: "tag-futura", t: "A vencer" };
                return (
                  <div key={p.id} className="lin" style={{ gridTemplateColumns: "104px minmax(0,1fr) auto 120px 280px" }}>
                    <span className="mudo num">{fin ? mes(p.vencimento) : data(p.vencimento)}</span>
                    <span>
                      {nomeParcela(p.tipo, p.numero, p.total)}
                      {p.avulsa ? <span className="chip" style={{ marginLeft: 8 }}>extra</span> : null}
                      {p.ajustada ? <span className="chip ambar" style={{ marginLeft: 8 }}>ajustada</span> : null}
                      {nAnexos ? <span className="chip" style={{ marginLeft: 8 }} title="Comprovantes anexados"><Icone nome="clipe" tamanho={12} /> {nAnexos}</span> : null}
                    </span>
                    <span className="num direita" style={{ fontWeight: 500 }}>
                      {brl(efetivo(p))}
                      {p.pago_em && p.valor_pago !== null && p.valor_pago !== p.valor && p.forma !== "Antecipação" ? <span className="mudo pequeno" style={{ display: "block", fontWeight: 400 }}>previsto {brl(p.valor)}</span> : null}
                    </span>
                    <span><span className={`tag ${tag.c}`}>{tag.t}</span></span>
                    <span className="nao-imprimir linha" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: 12 }}>
                      {!fin && p.pago_em && (
                        <>
                          {p.forma !== "Antecipação" && p.forma !== "Sem pagamento" && <AcaoParcela icone="recibo" texto="Recibo" disabled={gerando} onClick={() => gerar(async (em) => (await comp()).recibo(v!, p, em))} />}
                          <AcaoParcela icone="desfazer" texto="Desfazer pagamento" onClick={() => desfazer(p)} />
                        </>
                      )}
                      {!fin && !p.pago_em && (
                        <>
                          {p.avulsa ? <AcaoParcela icone="lixo" texto="Excluir parcela" perigo onClick={() => excluirAvulsa(p)} /> : null}
                          <AcaoParcela icone="editarLapis" texto="Editar parcela" onClick={() => setAjustar(p)} />
                          <button className="btn btn-primario btn-mini" onClick={() => setPagar(p)}>Marcar como pago</button>
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="vazio">{filtro === "pagas" ? "Nenhum pagamento marcado ainda." : "Tudo pago por aqui."}</div>
          )}
        </section>
      )}

      {aba === "correcao" && temIndice && (
        <section className="secao-aba">
          <div className="linha" style={{ alignItems: "flex-end", gap: 12 }}>
            <label className="campo compacto">De<input type="month" value={de} onChange={(e) => e.target.value && mudarPeriodo(e.target.value, ate < e.target.value ? e.target.value : ate)} /></label>
            <label className="campo compacto">Até<input type="month" value={ate} onChange={(e) => e.target.value && mudarPeriodo(de, e.target.value)} /></label>
            <button className="btn" onClick={periodoAuto} disabled={!v.incc_de && !v.incc_ate}>Automático</button>
          </div>

          <div className="resumo">
            <div><p className="rotulo">{v.indice} do período</p><p className="valor">{periodo ? `${periodo.soma.toFixed(2).replace(".", ",")}%` : "…"}</p>{periodo && <p className="sub">{periodo.divulgados} de {periodo.meses.length} meses divulgados</p>}</div>
            <div><p className="rotulo">Saldo remanescente</p><p className="valor">{brlCurto(r.saldoRemanescente)}</p></div>
            <div><p className="rotulo">Correção</p><p className="valor">+{brlCurto(saldoCorrigido - r.saldoRemanescente)}</p></div>
            <div><p className="rotulo">Saldo corrigido</p><p className="valor" style={{ color: "var(--ambar-escuro)" }}>{brlCurto(saldoCorrigido)}</p></div>
          </div>
          {periodo?.aviso && <p className="nota">{periodo.aviso}</p>}

          {periodo && periodo.meses.length > 0 && (
            <div className="grade-meses">
              {periodo.meses.map((m) => (
                <div key={m.mes} className={m.valor === null ? "mes vazio-mes" : "mes"}>
                  <span className="mudo pequeno">{mes(m.mes)}</span>
                  <span className="num">{m.valor === null ? "a divulgar" : `${m.valor.toFixed(2).replace(".", ",")}%`}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {aba === "posobra" && (
        <section className="secao-aba">
          {pos && pos.linhas.length ? (
            <>
              <div className="resumo">
                <div><p className="rotulo">{pos.automatico ? `Correção do ${v.indice}` : "Valor do pós-obra"}</p><p className="valor">{brlCurto(pos.base)}</p></div>
                <div><p className="rotulo">Parcelas</p><p className="valor">{v.pos_parcelas}×</p><p className="sub">desde {mes(posInicio)}</p></div>
                <div><p className="rotulo">Saldo corrigido por</p><p className="valor">{pct(v.pos_juros ?? 1)} + IGP-M</p></div>
                <div><p className="rotulo">Total a pagar</p><p className="valor">{brlCurto(pos.total)}</p><p className="sub" style={{ color: "var(--ambar-escuro)" }}>+{brlCurto(pos.diferenca)} de correção</p></div>
              </div>
              {avisoIgpm && <p className="nota">{avisoIgpm}</p>}
              <div className="tabela">
                <div className="lin cab" style={{ gridTemplateColumns: COLS_POS }}>
                  <span>Nº</span><span>Mês</span><span>IGP-M</span><span>Taxa</span><span className="direita">Saldo</span><span className="direita">Parcela</span><span className="direita">Sobra</span><span />
                </div>
                {pos.linhas.map((l) => {
                  const db = v.parcelas.find((x) => x.tipo === "posobra" && !x.avulsa && x.numero === l.numero);
                  return (
                  <div key={l.numero} className="lin" style={{ gridTemplateColumns: COLS_POS }}>
                    <span className="mudo">{l.numero}</span>
                    <span className="num">{mes(l.mes)}</span>
                    <span>
                      {l.numero === 1 ? <span className="mudo">—</span> : (
                        <input
                          className="entrada mini num"
                          aria-label={`IGP-M de ${mes(l.referencia)}`}
                          title={`IGP-M de ${mes(l.referencia)}`}
                          defaultValue={l.fonte === "digitado" && l.igpm !== null ? String(l.igpm).replace(".", ",") : ""}
                          placeholder={l.fonte === "bcb" && l.igpm !== null ? `${String(l.igpm).replace(".", ",")}%` : "—"}
                          onBlur={(e) => {
                            const atual = l.fonte === "digitado" && l.igpm !== null ? String(l.igpm).replace(".", ",") : "";
                            if (e.target.value.trim() !== atual) mudarIgpm(l.referencia, e.target.value);
                          }}
                          disabled={l.pago}
                        />
                      )}
                    </span>
                    <span className="num">{l.numero === 1 ? "—" : `${l.taxa.toFixed(2).replace(".", ",")}%`}</span>
                    <span className="num direita">{brl(l.saldoAntes)}{l.correcao ? <span className="mudo pequeno" style={{ display: "block" }}>+{brl(l.correcao)}</span> : null}</span>
                    <span className="num direita" style={{ fontWeight: 600 }}>
                      {brl(l.parcela)}
                      {l.fixa && <span className="mudo pequeno" style={{ display: "block", fontWeight: 400 }}>escolhida</span>}
                    </span>
                    <span className="num direita mudo">{brl(l.saldoDepois)}</span>
                    <span className="linha" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: 6 }}>
                      {l.pago && db?.forma === "Sem pagamento" ? (
                        <>
                          <span className="tag tag-futura">Sem pagamento</span>
                          <AcaoParcela icone="desfazer" texto="Voltar a cobrar este mês" onClick={() => desfazer(db)} />
                        </>
                      ) : l.pago ? (
                        <span className="tag tag-pago">Paga</span>
                      ) : db && l.parcela > 0 ? (
                        <>
                          <AcaoParcela icone="editarLapis" texto="Escolher o valor desta parcela" onClick={() => setAjustar(db)} />
                          <button className="btn btn-primario btn-mini" onClick={() => setPagar(db)}>Pagar</button>
                        </>
                      ) : (
                        <span className="tag tag-futura">{l.parcela > 0 ? "Estimada" : "Quitada"}</span>
                      )}
                    </span>
                  </div>
                  );
                })}
              </div>
              {pos.restoFinal > 0 && (
                <p className="pequeno" style={{ margin: 0, color: "var(--ambar-escuro)" }}>
                  <Icone nome="alerta" tamanho={15} /> Com os valores escolhidos, sobram {brl(pos.restoFinal)} no fim. Aumente alguma parcela ou volte uma delas ao automático.
                </p>
              )}
              <p className="nota">IGP-M em branco vem do Banco Central; digite para trocar. No lápis você escolhe o valor de uma parcela, e as seguintes dividem o que sobrar.</p>
            </>
          ) : (
            <div className="vazio">
              {pos?.automatico ? `Ainda não há correção do ${v.indice} para parcelar.` : "Defina a previsão das chaves em Editar."}
            </div>
          )}
        </section>
      )}

      {aba === "compradores" && (
        <section className="secao-aba">
          {v.compradores.some(Boolean) ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
              {v.compradores.map((c, i) => c && <FichaComprador key={c.id} c={c} titulo={(i === 0 ? v.papel1 : v.papel2) || (i === 0 ? "Comprador" : "Cônjuge")} abrir={() => navegar({ pagina: "pastas", caminho: ["clientes", String(c.id)] })} />)}
            </div>
          ) : (
            <div className="vazio">Nenhum comprador informado. Use Editar.</div>
          )}
        </section>
      )}

      {aba === "anexos" && (
        <section className="secao-aba">
          <div className="linha" style={{ justifyContent: "flex-end" }}>
            <button className="btn" onClick={() => setAnexarAberto(true)}><Icone nome="clipe" tamanho={17} /> Anexar arquivo</button>
          </div>
          {v.anexos.length ? (
            <ListaAnexos anexos={v.anexos} parcelas={v.parcelas} pessoas={pessoas} aoMudar={carregar} />
          ) : (
            <div className="vazio">Nenhum arquivo. Guarde aqui o contrato assinado, documentos e comprovantes.</div>
          )}
        </section>
      )}

      {aba === "detalhes" && (
        <section className="secao-aba">
          <dl className="ficha-dados" style={{ margin: 0 }}>
            <Dado rotulo="Número apto." valor={v.unidade} />
            <Dado rotulo="Andar" valor={v.andar} />
            <Dado rotulo="Suíte" valor={v.suite === "com" ? "Com suíte" : v.suite === "sem" ? "Sem suíte" : ""} />
            <Dado rotulo="Área privativa" valor={v.area ? `${String(v.area).replace(".", ",")} m²` : ""} />
            <Dado rotulo="Vagas" valor={v.vagas ? `${v.vagas} · ${v.vagas_cobertura === "descoberta" ? "descoberta" : "coberta"}` : ""} />
            <Dado rotulo="Assinatura" valor={v.assinatura} />
            <Dado rotulo="Data da venda" valor={v.data_venda ? data(v.data_venda) : ""} />
            <Dado rotulo="Previsão das chaves" valor={v.entrega ? mes(v.entrega) : ""} />
            <Dado rotulo="Mensais" valor={v.qtd_mensais ? `${v.qtd_mensais}× ${brl(v.mensal)} · dia ${v.dia_pagamento}` : ""} />
            <Dado rotulo="Parcela das chaves" valor={v.chaves ? brl(v.chaves) : ""} />
            <Dado rotulo="Saldo remanescente" valor={brl(r.saldoRemanescente)} />
            <Dado rotulo="Pós-obra" valor={v.pos_obra ? `${r.posObra ? brl(r.posObra) : `correção do ${v.indice}`} em ${v.pos_parcelas}×` : ""} />
            <Dado rotulo="Financiamento" valor={r.financiamento ? brl(r.financiamento) : ""} />
            <Dado rotulo="Banco" valor={v.banco} />
            <Dado rotulo="Correção do saldo" valor={v.indice} />
            <Dado rotulo="Corretor" valor={v.corretor} />
            <Dado rotulo="Comissão do corretor" valor={v.tem_corretagem ? `${brl(r.corretagem)} (${pct(v.pct_corretagem)})` : "Sem corretagem"} />
          </dl>
          {v.observacoes && (
            <div className="cartao">
              <p className="rotulo-pequeno">Observações</p>
              <p style={{ margin: 0, whiteSpace: "pre-wrap", color: "var(--texto2)" }}>{v.observacoes}</p>
            </div>
          )}
          <div className="perigo-box nao-imprimir">
            <span><b style={{ color: "var(--vermelho)" }}>Excluir venda</b><br /><span className="mudo pequeno">Apaga a ficha, os pagamentos e os anexos.</span></span>
            <button className="btn btn-perigo" onClick={excluir}><Icone nome="lixo" tamanho={17} /> Excluir…</button>
          </div>
        </section>
      )}

      {documentos && (
        <Modal titulo="PDFs da venda" aoFechar={() => setDocumentos(false)}>
          {[
            { t: "Espelho da venda", d: "Ficha completa com plano e cronograma, para assinar.", f: () => gerar(async (em) => (await comp()).espelho(v, em)) },
            { t: "Extrato de pagamentos", d: "Pago, em aberto e atrasado, com os totais.", f: () => gerar(async () => (await comp()).extrato(v)) },
            {
              t: "Declaração de quitação da entrada",
              d: pago >= plano && plano > 0 ? "Declara que toda a entrada foi paga." : "Disponível quando a entrada estiver toda paga.",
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
            <span>Mostrar a comissão do corretor nos PDFs</span>
            <Switch rotulo="Mostrar a comissão do corretor nos PDFs" ligado={cfg.corretagemNoPdf} aoMudar={(x) => setCfg("corretagemNoPdf", x)} />
          </label>
          {gerando && <p className="mudo pequeno" style={{ margin: 0 }}>Gerando o PDF…</p>}
        </Modal>
      )}

      {pagar && <ModalPagamento venda={v} parcela={pagar} fechar={() => setPagar(null)} aoSalvar={carregar} />}
      {ajustar && <ModalAjuste venda={v} parcela={ajustar} fechar={() => setAjustar(null)} aoSalvar={carregar} />}
      {novaParcela && <ModalNovaParcela venda={v} fechar={() => setNovaParcela(false)} aoSalvar={carregar} />}
      {anexarAberto && <ModalAnexar venda={v} fechar={() => setAnexarAberto(false)} aoSalvar={carregar} />}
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

function FichaComprador({ c, titulo, abrir }: { c: Cliente; titulo: string; abrir: () => void }) {
  return (
    <div className="cartao" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div className="linha" style={{ justifyContent: "space-between" }}>
        <span className="mudo pequeno">{titulo}</span>
        <button className="btn-link pequeno" onClick={abrir}>Abrir pasta</button>
      </div>
      <span className="serif" style={{ fontSize: "1.25em" }}>{c.nome}</span>
      <dl className="ficha-dados" style={{ margin: "8px 0 0", gridTemplateColumns: "repeat(2, minmax(0,1fr))" }}>
        <Dado rotulo="CPF" valor={c.cpf} />
        <Dado rotulo="RG" valor={c.rg} />
        <Dado rotulo="Telefone" valor={c.telefone} />
        <Dado rotulo="E-mail" valor={c.email} />
        <Dado rotulo="Estado civil" valor={c.estado_civil} />
        <Dado rotulo="Profissão" valor={c.profissao} />
      </dl>
      <dl className="ficha-dados" style={{ margin: 0, gridTemplateColumns: "1fr" }}>
        <Dado rotulo="Endereço" valor={[enderecoCompleto(c), c.cep].filter(Boolean).join(" · ")} />
      </dl>
    </div>
  );
}
