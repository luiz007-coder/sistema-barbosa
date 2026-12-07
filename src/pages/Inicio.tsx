import { useEffect, useMemo, useState } from "react";
import type { Navegar } from "../App";
import { listarVendas, parcelasEmAberto, ParcelaComVenda, VendaLista } from "../lib/db";
import { brl, brlCurto, data, hojeISO, isoDe, mes, mesAtualISO, nomeMes, saudacaoAleatoria } from "../lib/format";
import { nomeParcela } from "../lib/plano";
import { useSettings } from "../lib/settings";
import { Icone } from "../components/ui";
import { FalhaCarregar } from "../components/telas";
import { TabelaVendas } from "./Vendas";

export default function Inicio({ navegar }: { navegar: Navegar }) {
  const { cfg } = useSettings();
  const [vendas, setVendas] = useState<VendaLista[] | null>(null);
  const [abertas, setAbertas] = useState<ParcelaComVenda[]>([]);

  const [erro, setErro] = useState("");
  const [agora, setAgora] = useState(() => new Date());
  const nomeCurto = cfg.apelido || cfg.nome.split(" ")[0];
  const titulo = useMemo(() => saudacaoAleatoria(nomeCurto), [nomeCurto]);
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    (async () => {
      setVendas(await listarVendas());
      const fimDoMes = new Date();
      fimDoMes.setMonth(fimDoMes.getMonth() + 1, 0);
      const seteDias = new Date();
      seteDias.setDate(seteDias.getDate() + 7);
      const limite = fimDoMes > seteDias ? fimDoMes : seteDias;
      setAbertas(await parcelasEmAberto(isoDe(limite)));
    })().catch((e) => setErro(String(e)));
  }, []);

  if (erro) return <FalhaCarregar erro={erro} />;
  if (!vendas) return null;
  const hoje = hojeISO();
  const mesAtual = mesAtualISO();
  const ativas = vendas.filter((v) => v.pago_entrada < v.plano_entrada);
  const venceNoMes = abertas.filter((p) => p.vencimento.startsWith(mesAtual)).reduce((a, p) => a + p.valor, 0);
  const corretagem = vendas.reduce((a, v) => a + v.corretagem, 0);
  const entregas = vendas.map((v) => v.entrega).filter((e) => e && e >= mesAtual).sort();
  const atrasadas = abertas.filter((p) => p.vencimento < hoje);
  const proximas = abertas.filter((p) => p.vencimento >= hoje).slice(0, 4);

  return (
    <div className="pagina">
      <div className="saudacao">
        <div>
          <div className="linha" style={{ gap: 14 }}>
            <Icone nome={agora.getHours() >= 6 && agora.getHours() < 18 ? "sol" : "lua"} tamanho={32} cor="var(--ambar)" />
            <h1 className="titulo">{titulo}</h1>
          </div>
        </div>
        <div className="relogio" aria-label="Horário">
          <div className="hora">{agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</div>
          <div className="dia">{(() => { const d = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }); return d.charAt(0).toUpperCase() + d.slice(1); })()}</div>
        </div>
      </div>

      <section className="resumo" aria-label="Resumo">
        <div><p className="rotulo">Vendas com entrada em andamento</p><p className="valor">{ativas.length}</p></div>
        <div><p className="rotulo">Vence em {nomeMes(new Date().getMonth())}</p><p className="valor">{brlCurto(venceNoMes)}</p></div>
        <div><p className="rotulo">Comissões previstas</p><p className="valor">{brlCurto(corretagem)}</p></div>
        <div><p className="rotulo">Próxima entrega</p><p className="valor">{entregas[0] ? mes(entregas[0]) : "—"}</p></div>
      </section>

      {atrasadas.length > 0 && (
        <button className="aviso clicavel" style={{ background: "var(--vermelho-bg)", borderColor: "var(--vermelho-borda)", color: "var(--vermelho)" }} onClick={() => navegar({ pagina: "contrato", id: atrasadas[0].venda_id })}>
          <Icone nome="alerta" tamanho={22} />
          <span style={{ flexGrow: 1 }}>
            <b>{atrasadas.length === 1 ? "1 pagamento atrasado" : `${atrasadas.length} pagamentos atrasados`}</b> · {brl(atrasadas.reduce((a, p) => a + p.valor, 0))}
          </span>
          <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>Ver <Icone nome="direita" tamanho={15} traco={2.2} /></span>
        </button>
      )}

      {proximas.length > 0 && (
        <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 className="secao">Próximos pagamentos</h2>
          <div className="tabela">
            {proximas.map((p) => (
              <div key={p.id} className="lin clicavel" style={{ gridTemplateColumns: "110px minmax(0,1fr) auto" }} onClick={() => navegar({ pagina: "contrato", id: p.venda_id })}>
                <span className="mudo num">{data(p.vencimento)}</span>
                <span>
                  <b style={{ fontWeight: 600 }}>{p.unidade}</b>
                  <span className="mudo"> · {nomeParcela(p.tipo, p.numero, p.total)}{p.empreendimento ? ` · ${p.empreendimento}` : ""}</span>
                </span>
                <span className="num" style={{ fontWeight: 500 }}>{brl(p.valor)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="cabecalho" style={{ alignItems: "baseline" }}>
          <h2 className="secao">Vendas recentes</h2>
          {vendas.length > 0 && <button className="btn-link" onClick={() => navegar({ pagina: "vendas" })}>Ver todas</button>}
        </div>
        {vendas.length ? (
          <TabelaVendas vendas={vendas.slice(0, 6)} navegar={navegar} simples />
        ) : (
          <div className="vazio">
            <strong>Nenhuma venda cadastrada ainda</strong>
            Comece pela primeira ficha.
            <div style={{ marginTop: 16 }}>
              <button className="btn btn-destaque" onClick={() => navegar({ pagina: "nova" })}>Cadastrar venda</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
