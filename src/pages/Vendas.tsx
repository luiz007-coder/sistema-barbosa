import { useEffect, useMemo, useState } from "react";
import type { Navegar } from "../App";
import { listarVendas, VendaLista } from "../lib/db";
import { apto, brlCurto, data } from "../lib/format";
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

  const soma = (f: (v: VendaLista) => number) => lista.reduce((s, v) => s + f(v), 0);

  return (
    <div className="pagina">
      <div className="cabecalho">
        <h1 className="titulo">Vendas <span className="contagem-titulo">{vendas.length}</span></h1>
        <div className="linha">
          {vendas.length > 0 && (
            <button className="btn" disabled={gerando} onClick={() => gerar(async () => (await import("../lib/comprovantes")).relacaoVendas(lista))}>
              <Icone nome="pdf" tamanho={17} /> {gerando ? "Gerando…" : "Relação"}
            </button>
          )}
          <button className="btn btn-destaque" onClick={() => navegar({ pagina: "nova" })}>
            <Icone nome="mais" tamanho={18} traco={2.4} /> Nova venda
          </button>
        </div>
      </div>

      {vendas.length > 0 && (
        <div className="resumo">
          <div><p className="rotulo">Vendido</p><p className="valor">{brlCurto(soma((v) => v.valor))}</p></div>
          <div><p className="rotulo">Entradas recebidas</p><p className="valor">{brlCurto(soma((v) => v.pago_entrada))}</p></div>
          <div><p className="rotulo">A receber de entrada</p><p className="valor">{brlCurto(soma((v) => Math.max(0, v.plano_entrada - v.pago_entrada)))}</p></div>
          <div><p className="rotulo">Comissões</p><p className="valor">{brlCurto(soma((v) => v.corretagem))}</p></div>
        </div>
      )}

      <div className="barra-filtros">
        <label className="busca">
          <Icone nome="busca" tamanho={18} />
          <input type="search" placeholder="Buscar apto, empreendimento ou comprador" aria-label="Buscar vendas" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="pilulas" role="group" aria-label="Filtrar vendas">
          {(["todas", "andamento", "quitadas", "atraso"] as Filtro[]).map((f) => (
            <button key={f} className={filtro === f ? "pilula ativo" : "pilula"} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
              {{ todas: "Todas", andamento: "Em andamento", quitadas: "Entrada quitada", atraso: "Com atraso" }[f]}
            </button>
          ))}
        </div>
      </div>

      {lista.length ? (
        <TabelaVendas vendas={lista} navegar={navegar} />
      ) : (
        <div className="vazio">
          <strong>{vendas.length ? "Nada encontrado" : "Nenhuma venda ainda"}</strong>
          {vendas.length ? "Tente outra busca ou filtro." : "Clique em Nova venda para cadastrar a primeira."}
        </div>
      )}
    </div>
  );
}

type Ordem = "recentes" | "unidade" | "valor" | "comissao" | "entrada" | "vencimento";

export function TabelaVendas({ vendas, navegar, simples }: { vendas: VendaLista[]; navegar: Navegar; simples?: boolean }) {
  const [ordem, setOrdem] = useState<Ordem>("recentes");
  const hoje = new Date().toISOString().slice(0, 10);
  const pctDe = (v: VendaLista) => (v.plano_entrada ? Math.min(100, Math.round((v.pago_entrada / v.plano_entrada) * 100)) : 0);
  const ordenadas = useMemo(() => {
    const l = [...vendas];
    if (ordem === "unidade") l.sort((a, b) => a.unidade.localeCompare(b.unidade, "pt-BR", { numeric: true }));
    if (ordem === "valor") l.sort((a, b) => b.valor - a.valor);
    if (ordem === "comissao") l.sort((a, b) => b.corretagem - a.corretagem);
    if (ordem === "entrada") l.sort((a, b) => pctDe(b) - pctDe(a));
    if (ordem === "vencimento") l.sort((a, b) => (a.proximo_venc ?? "9999").localeCompare(b.proximo_venc ?? "9999"));
    return l;
  }, [vendas, ordem]);
  const colunas = simples ? "minmax(160px,1.2fr) minmax(180px,1.5fr) 120px 170px 130px" : "minmax(160px,1.2fr) minmax(180px,1.5fr) 120px 110px 170px 130px";
  const cab = (o: Ordem, rotulo: string, direita?: boolean) => (
    <button className={ordem === o ? "ativo" : ""} style={direita ? { justifyContent: "flex-end" } : undefined} onClick={() => setOrdem(ordem === o ? "recentes" : o)}>
      {rotulo} {ordem === o && <Icone nome="baixo" tamanho={12} traco={2.4} />}
    </button>
  );

  return (
    <div className="rolagem-x">
      <div className="tabela2" style={{ minWidth: simples ? 780 : 900 }}>
        <div className="cab" style={{ gridTemplateColumns: colunas }}>
          {cab("unidade", "Unidade")}
          <span>Compradores</span>
          {cab("valor", "Valor", true)}
          {!simples && cab("comissao", "Comissão", true)}
          {cab("entrada", "Entrada")}
          {cab("vencimento", "Próximo")}
        </div>
        {ordenadas.map((v) => {
          const p = pctDe(v);
          const nomes = [v.comprador1, v.comprador2].filter(Boolean) as string[];
          const detalhes = [v.empreendimento || "Sem empreendimento", v.suite === "com" ? "com suíte" : v.suite === "sem" ? "sem suíte" : "", v.assinatura ? `assin. ${v.assinatura.toLowerCase()}` : ""].filter(Boolean).join(" · ");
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
              <span style={{ minWidth: 0 }}>
                <span className="nome">{apto(v.unidade)}{v.pos_obra ? <span className="chip ambar" style={{ marginLeft: 8 }}>pós-obra</span> : null}</span>
                <span className="sub">{detalhes}</span>
              </span>
              <span className="pessoa">
                {nomes.length ? (
                  <>
                    <span className="linha" style={{ gap: 0, flexWrap: "nowrap" }}>
                      {nomes.map((n, i) => <span key={i} className="iniciais" style={{ boxShadow: "0 0 0 2px var(--superficie)", position: "relative", zIndex: 2 - i, marginLeft: i ? -10 : 0 }}>{iniciais(n)}</span>)}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="nome" style={{ fontWeight: 500 }}>{nomes[0]}</span>
                      <span className="sub">{nomes[1] ? `e ${nomes[1]}` : v.telefone1 || " "}</span>
                    </span>
                  </>
                ) : <span className="mudo">—</span>}
              </span>
              <span className="num" style={{ textAlign: "right", fontWeight: 600 }}>{brlCurto(v.valor)}</span>
              {!simples && <span className="num mudo" style={{ textAlign: "right" }}>{v.corretagem ? brlCurto(v.corretagem) : "—"}</span>}
              <span className="progresso">
                <span className="barra clara" aria-hidden="true"><span style={{ width: `${p}%` }} /></span>
                <span className="pequeno num" style={{ width: 38, textAlign: "right" }}>{p}%</span>
              </span>
              <span>
                {v.atrasadas > 0 ? (
                  <span className="chip vermelho">{v.atrasadas === 1 ? "1 atrasada" : `${v.atrasadas} atrasadas`}</span>
                ) : v.proximo_venc ? (
                  <span className={v.proximo_venc.slice(0, 7) === hoje.slice(0, 7) ? "chip ambar" : "num mudo"}>{data(v.proximo_venc)}</span>
                ) : (
                  <span className="chip verde">Quitada</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
