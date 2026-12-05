import { useEffect, useMemo, useState } from "react";
import type { Navegar } from "../App";
import { listarVendas, VendaLista } from "../lib/db";
import { apto, brlCurto, data, mes } from "../lib/format";
import { Icone, iniciais } from "../components/ui";
import { FalhaCarregar } from "../components/telas";
import { useComprovante } from "../components/comprovante";

type Filtro = "andamento" | "quitadas" | "atraso" | "todas";

export default function Vendas({ navegar }: { navegar: Navegar }) {
  const [vendas, setVendas] = useState<VendaLista[] | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const { gerar, gerando } = useComprovante();

  const [erro, setErro] = useState("");
  useEffect(() => {
    listarVendas().then(setVendas).catch((e) => setErro(String(e)));
  }, []);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (vendas ?? []).filter((v) => {
      const quitada = v.plano_entrada > 0 && v.pago_entrada >= v.plano_entrada;
      if (filtro === "andamento" && quitada) return false;
      if (filtro === "quitadas" && !quitada) return false;
      if (filtro === "atraso" && !v.atrasadas) return false;
      if (!q) return true;
      return [v.unidade, v.empreendimento, v.comprador1, v.comprador2].some((s) => s?.toLowerCase().includes(q));
    });
  }, [vendas, busca, filtro]);

  if (erro) return <FalhaCarregar erro={erro} />;
  if (!vendas) return null;

  return (
    <div className="pagina larga">
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Vendas</h1>
          <p className="subtitulo">{vendas.length === 1 ? "1 venda cadastrada" : `${vendas.length} vendas cadastradas`}</p>
        </div>
        <div className="linha">
          {vendas.length > 0 && (
            <button className="btn" disabled={gerando} onClick={() => gerar(async () => (await import("../lib/comprovantes")).relacaoVendas(lista))}>
              {gerando ? "Gerando…" : "Relação em PDF"}
            </button>
          )}
          <button className="btn btn-destaque" onClick={() => navegar({ pagina: "nova" })}>
            <Icone nome="mais" tamanho={18} traco={2.4} /> Nova venda
          </button>
        </div>
      </div>

      {vendas.length > 0 && (
        <div className="mini-resumo">
          <div><p className="rotulo">Total vendido</p><p className="valor">{brlCurto(vendas.reduce((s, v) => s + v.valor, 0))}</p></div>
          <div><p className="rotulo">Entradas recebidas</p><p className="valor">{brlCurto(vendas.reduce((s, v) => s + v.pago_entrada, 0))}</p></div>
          <div><p className="rotulo">A receber de entrada</p><p className="valor">{brlCurto(vendas.reduce((s, v) => s + Math.max(0, v.plano_entrada - v.pago_entrada), 0))}</p></div>
          <div><p className="rotulo">Com parcela atrasada</p><p className="valor" style={vendas.some((v) => v.atrasadas) ? { color: "var(--vermelho)" } : undefined}>{vendas.filter((v) => v.atrasadas).length}</p></div>
        </div>
      )}

      <div className="linha" style={{ justifyContent: "space-between" }}>
        <label className="busca">
          <Icone nome="busca" tamanho={18} />
          <input type="search" placeholder="Buscar por apto, empreendimento ou comprador" aria-label="Buscar vendas" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="pilulas" role="group" aria-label="Filtrar vendas">
          {(["todas", "andamento", "quitadas", "atraso"] as Filtro[]).map((f) => (
            <button key={f} className={filtro === f ? "pilula ativo" : "pilula"} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
              {{ todas: "Todas", andamento: "Entrada em andamento", quitadas: "Entrada quitada", atraso: "Com atraso" }[f]}
            </button>
          ))}
        </div>
      </div>

      {lista.length ? (
        <TabelaVendas vendas={lista} navegar={navegar} completa />
      ) : (
        <div className="vazio">
          <strong>{vendas.length ? "Nada encontrado" : "Nenhuma venda ainda"}</strong>
          {vendas.length ? "Tente outra busca ou filtro." : "Clique em Nova venda para cadastrar a primeira ficha."}
        </div>
      )}
    </div>
  );
}

type Ordem = "recentes" | "unidade" | "valor" | "entrada" | "vencimento";

export function TabelaVendas({ vendas, navegar, completa }: { vendas: VendaLista[]; navegar: Navegar; completa?: boolean }) {
  const [ordem, setOrdem] = useState<Ordem>("recentes");
  const hoje = new Date().toISOString().slice(0, 10);
  const pctDe = (v: VendaLista) => (v.plano_entrada ? Math.min(100, Math.round((v.pago_entrada / v.plano_entrada) * 100)) : 0);
  const ordenadas = useMemo(() => {
    const l = [...vendas];
    if (ordem === "unidade") l.sort((a, b) => a.unidade.localeCompare(b.unidade, "pt-BR", { numeric: true }));
    if (ordem === "valor") l.sort((a, b) => b.valor - a.valor);
    if (ordem === "entrada") l.sort((a, b) => pctDe(b) - pctDe(a));
    if (ordem === "vencimento") l.sort((a, b) => (a.proximo_venc ?? "9999").localeCompare(b.proximo_venc ?? "9999"));
    return l;
  }, [vendas, ordem]);
  const colunas = "minmax(150px,1.1fr) minmax(190px,1.6fr) 120px 200px 130px 32px";
  const cab = (o: Ordem, rotulo: string, direita?: boolean) => (
    <button className={ordem === o ? "ativo" : ""} style={direita ? { justifyContent: "flex-end" } : undefined} onClick={() => setOrdem(ordem === o ? "recentes" : o)}>
      {rotulo} {ordem === o && <Icone nome="baixo" tamanho={12} traco={2.4} />}
    </button>
  );
  const total = vendas.reduce((s, v) => s + v.valor, 0);
  const plano = vendas.reduce((s, v) => s + v.plano_entrada, 0);
  const pago = vendas.reduce((s, v) => s + v.pago_entrada, 0);

  return (
    <div className="rolagem-x">
      <div className="tabela2" style={{ minWidth: 900 }}>
        <div className="cab" style={{ gridTemplateColumns: colunas }}>
          {cab("unidade", "Unidade")}
          <span>Compradores</span>
          {cab("valor", "Valor", true)}
          {cab("entrada", "Entrada paga")}
          {cab("vencimento", "Próx. vencimento")}
          <span />
        </div>
        {ordenadas.map((v) => {
          const p = pctDe(v);
          const nomes = [v.comprador1, v.comprador2].filter(Boolean) as string[];
          const vencido = v.proximo_venc && v.proximo_venc < hoje;
          return (
            <div
              key={v.id}
              className="lin"
              style={{ gridTemplateColumns: colunas }}
              role="link"
              tabIndex={0}
              onClick={() => navegar({ pagina: "contrato", id: v.id })}
              onKeyDown={(e) => e.key === "Enter" && navegar({ pagina: "contrato", id: v.id })}
            >
              <span className="pessoa">
                <span className="iniciais" style={{ background: "var(--escuro)", color: "#fff" }}><Icone nome="predio" tamanho={17} /></span>
                <span style={{ minWidth: 0 }}>
                  <span className="nome">{apto(v.unidade)}</span>
                  <span className="sub">{v.empreendimento || "Sem empreendimento"}{v.entrega ? ` · previsão ${mes(v.entrega)}` : ""}</span>
                </span>
              </span>
              <span className="pessoa">
                {nomes.length ? (
                  <>
                    <span className="linha" style={{ gap: 0, flexWrap: "nowrap" }}>
                      {nomes.map((n, i) => <span key={i} className="iniciais" style={{ boxShadow: "0 0 0 2px var(--superficie)", position: "relative", zIndex: 2 - i, marginLeft: i ? -10 : 0 }}>{iniciais(n)}</span>)}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="nome" style={{ fontWeight: 500 }}>{nomes[0]}</span>
                      <span className="sub">{nomes[1] ? `e ${nomes[1]}` : v.telefone1 || "\u00a0"}</span>
                    </span>
                  </>
                ) : <span className="mudo">—</span>}
              </span>
              <span className="num" style={{ textAlign: "right", fontWeight: 600 }}>{brlCurto(v.valor)}</span>
              <span>
                <span className="progresso">
                  <span className="barra clara" aria-hidden="true"><span style={{ width: `${p}%` }} /></span>
                  <span className="pequeno num" style={{ width: 36, textAlign: "right" }}>{p}%</span>
                </span>
                <span className="mudo num" style={{ fontSize: "0.8em", whiteSpace: "nowrap" }}>{brlCurto(v.pago_entrada)} de {brlCurto(v.plano_entrada)}</span>
              </span>
              <span>
                {v.atrasadas > 0 ? (
                  <span className="chip vermelho">{v.atrasadas === 1 ? "1 atrasada" : `${v.atrasadas} atrasadas`}</span>
                ) : v.proximo_venc ? (
                  <span className={vencido ? "chip vermelho" : v.proximo_venc.slice(0, 7) === hoje.slice(0, 7) ? "chip ambar" : "num"}>{data(v.proximo_venc)}</span>
                ) : (
                  <span className="chip verde">Entrada quitada</span>
                )}
              </span>
              <span className="mudo" title={v.anexos ? `${v.anexos} anexo(s)` : undefined} style={{ textAlign: "right" }}>
                {v.anexos > 0 && <span className="linha" style={{ gap: 2, justifyContent: "flex-end" }}><Icone nome="clipe" tamanho={15} /><span className="pequeno">{v.anexos}</span></span>}
              </span>
            </div>
          );
        })}
        {completa && vendas.length > 1 && (
          <div className="rodape" style={{ gridTemplateColumns: colunas }}>
            <span>{vendas.length} vendas</span>
            <span />
            <span className="num" style={{ textAlign: "right" }}>{brlCurto(total)}</span>
            <span className="num" style={{ fontSize: "0.8em", whiteSpace: "nowrap" }}>{brlCurto(pago)} de {brlCurto(plano)}</span>
            <span />
            <span />
          </div>
        )}
      </div>
    </div>
  );
}
