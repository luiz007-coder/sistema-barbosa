import { useEffect, useMemo, useState } from "react";
import type { Navegar } from "../App";
import { listarVendas, VendaLista } from "../lib/db";
import { brlCurto, data, mes } from "../lib/format";
import { Icone } from "../components/ui";
import { FalhaCarregar } from "../components/telas";
import { useComprovante } from "../components/comprovante";

type Filtro = "andamento" | "quitadas" | "todas";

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
      if (!q) return true;
      return [v.unidade, v.empreendimento, v.comprador1, v.comprador2].some((s) => s?.toLowerCase().includes(q));
    });
  }, [vendas, busca, filtro]);

  if (erro) return <FalhaCarregar erro={erro} />;
  if (!vendas) return null;

  return (
    <div className="pagina">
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

      <div className="linha" style={{ justifyContent: "space-between" }}>
        <label className="busca">
          <Icone nome="busca" tamanho={18} />
          <input type="search" placeholder="Buscar por unidade, empreendimento ou comprador" aria-label="Buscar vendas" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="pilulas" role="group" aria-label="Filtrar vendas">
          {(["todas", "andamento", "quitadas"] as Filtro[]).map((f) => (
            <button key={f} className={filtro === f ? "pilula ativo" : "pilula"} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
              {{ todas: "Todas", andamento: "Entrada em andamento", quitadas: "Entrada quitada" }[f]}
            </button>
          ))}
        </div>
      </div>

      {lista.length ? (
        <TabelaVendas vendas={lista} navegar={navegar} />
      ) : (
        <div className="vazio">
          <strong>{vendas.length ? "Nada encontrado" : "Nenhuma venda ainda"}</strong>
          {vendas.length ? "Tente outra busca ou filtro." : "Clique em Nova venda para cadastrar a primeira ficha."}
        </div>
      )}
    </div>
  );
}

export function TabelaVendas({ vendas, navegar }: { vendas: VendaLista[]; navegar: Navegar }) {
  const colunas = "minmax(0,1.5fr) minmax(0,1.6fr) 130px 170px 110px";
  return (
    <div className="rolagem-x">
      <div className="tabela" style={{ minWidth: 700 }}>
        <div className="cab" style={{ gridTemplateColumns: colunas }}>
          <span>Unidade</span><span>Compradores</span><span className="direita">Valor</span><span>Entrada paga</span><span>Próximo venc.</span>
        </div>
        {vendas.map((v) => {
          const p = v.plano_entrada ? Math.min(100, Math.round((v.pago_entrada / v.plano_entrada) * 100)) : 0;
          const compradores = [v.comprador1, v.comprador2].filter(Boolean).join(" e ") || "—";
          return (
            <div
              key={v.id}
              className="lin clicavel"
              style={{ gridTemplateColumns: colunas }}
              role="link"
              tabIndex={0}
              onClick={() => navegar({ pagina: "contrato", id: v.id })}
              onKeyDown={(e) => e.key === "Enter" && navegar({ pagina: "contrato", id: v.id })}
            >
              <span>
                <b style={{ fontWeight: 600 }}>{v.unidade}</b>
                <br />
                <span className="mudo pequeno">{v.empreendimento || "Sem empreendimento"} · entrega {mes(v.entrega)}</span>
              </span>
              <span>{compradores}</span>
              <span className="direita num">{brlCurto(v.valor)}</span>
              <span className="linha" style={{ flexWrap: "nowrap" }}>
                <span className="barra clara" style={{ flexGrow: 1 }} aria-hidden="true"><span style={{ width: `${p}%` }} /></span>
                <span className="pequeno num">{p}%</span>
              </span>
              <span className="num">{v.proximo_venc ? data(v.proximo_venc) : <span className="tag tag-pago">Quitada</span>}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
