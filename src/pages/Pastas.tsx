import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";
import type { Navegar } from "../App";
import {
  Anexo, buscarVenda, Cliente, Empreendimento, listarAnexos, listarClientes, listarEmpreendimentos, listarVendas,
  Parcela, parcelasEmAberto, ParcelaComVenda, VendaCompleta, VendaLista, totalUnidades,
} from "../lib/db";
import { apto, brl, brlCurto, data, hojeISO, isoDe, mes, mesAtualISO } from "../lib/format";
import { nomeParcela } from "../lib/plano";
import { Icone, iniciais, mensagemErro, useFeedback } from "../components/ui";
import { FalhaCarregar } from "../components/telas";
import { useComprovante } from "../components/comprovante";
import { compradoresDa, ListaAnexos, ModalAnexar, ModalPagamento } from "../components/pagamento";

// ---------- Ícone de pasta ----------

function IconePasta({ cor = "#F5A524", conteudo }: { cor?: string; conteudo?: string }) {
  return (
    <svg className="icone-pasta" viewBox="0 0 46 38" aria-hidden="true">
      <path d="M3 6a3 3 0 0 1 3-3h11l4 4h19a3 3 0 0 1 3 3v3H3z" fill={cor} opacity="0.55" />
      <rect x="3" y="10" width="40" height="25" rx="4" fill={cor} />
      {conteudo && (
        <text x="23" y="27.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0B1A2E" fontFamily="Inter, sans-serif">{conteudo}</text>
      )}
    </svg>
  );
}

/** Pasta de cor escura usa texto claro. */
const escura = (cor?: string) => !!cor && parseInt(cor.slice(1, 3), 16) * 0.3 + parseInt(cor.slice(3, 5), 16) * 0.59 + parseInt(cor.slice(5, 7), 16) * 0.11 < 110;

interface PastaItem {
  chave: string;
  nome: string;
  info: string;
  cor?: string;
  sigla?: string;
  selo?: React.ReactNode;
  abrir: () => void;
}

function GradePastas({ itens, filtro }: { itens: PastaItem[]; filtro: string }) {
  const f = filtro.trim().toLowerCase();
  const lista = f ? itens.filter((i) => `${i.nome} ${i.info}`.toLowerCase().includes(f)) : itens;
  if (!lista.length) return <div className="vazio">{itens.length ? "Nenhuma pasta com esse nome." : "Pasta vazia."}</div>;
  return (
    <div className="pastas">
      {lista.map((p) => (
        <button
          key={p.chave}
          className={escura(p.cor) ? "pasta escura" : "pasta"}
          style={{ "--cor": p.cor ?? "#F5A524" } as React.CSSProperties}
          onClick={p.abrir}
          onDoubleClick={p.abrir}
        >
          <span className="fundo" aria-hidden="true" />
          <span className="folha" aria-hidden="true" />
          <span className="frente">
            {p.sigla && <span className="numero">{p.sigla}</span>}
            <span className="nome">{p.nome}</span>
            <span className="info">{p.info}</span>
            {p.selo && <span className="selo">{p.selo}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

interface ArquivoItem {
  chave: string;
  icone: string;
  nome: string;
  sub?: string;
  direita?: React.ReactNode;
  acao?: React.ReactNode;
  abrir?: () => void;
  corIcone?: string;
}

function ListaArquivos({ itens, vazio }: { itens: ArquivoItem[]; vazio: string }) {
  if (!itens.length) return <div className="vazio">{vazio}</div>;
  return (
    <div className="arquivos">
      {itens.map((a) => (
        <div key={a.chave} className="arquivo-lin" role={a.abrir ? "button" : undefined} tabIndex={a.abrir ? 0 : undefined} onClick={a.abrir} onKeyDown={(e) => e.key === "Enter" && a.abrir?.()} style={{ cursor: a.abrir ? "pointer" : "default" }}>
          <span className="icone-caixa" style={a.corIcone ? { background: a.corIcone } : undefined}><Icone nome={a.icone} tamanho={18} /></span>
          <span style={{ minWidth: 0 }}>
            <span style={{ fontWeight: 500, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.nome}</span>
            {a.sub && <span className="mudo pequeno">{a.sub}</span>}
          </span>
          <span className="num" style={{ textAlign: "right" }}>{a.direita}</span>
          <span onClick={(e) => e.stopPropagation()}>{a.acao}</span>
        </div>
      ))}
    </div>
  );
}

// ---------- Página ----------

interface Base {
  vendas: VendaLista[];
  clientes: Cliente[];
  emps: Empreendimento[];
  anexos: Anexo[];
  abertas: ParcelaComVenda[];
}

export default function Pastas({ navegar, caminho }: { navegar: Navegar; caminho: string[] }) {
  const { avisar } = useFeedback();
  const { gerar, gerando } = useComprovante();
  const [base, setBase] = useState<Base | null>(null);
  const [venda, setVenda] = useState<VendaCompleta | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("");
  const [pagar, setPagar] = useState<Parcela | null>(null);
  const [anexarAberto, setAnexarAberto] = useState(false);

  const iV = caminho.indexOf("v");
  const vendaId = iV >= 0 ? Number(caminho[iV + 1]) : null;
  const sub = iV >= 0 ? caminho[iV + 2] : undefined;

  const carregar = useCallback(async () => {
    try {
      const fim = new Date();
      fim.setMonth(fim.getMonth() + 1, 0);
      const [vendas, clientes, emps, anexos, abertas] = await Promise.all([listarVendas(), listarClientes(), listarEmpreendimentos(), listarAnexos(), parcelasEmAberto(isoDe(fim))]);
      setBase({ vendas, clientes, emps, anexos, abertas });
      setVenda(vendaId ? await buscarVenda(vendaId) : null);
    } catch (e) {
      setErro(String(e));
    }
  }, [vendaId]);

  useEffect(() => {
    carregar();
  }, [carregar]);
  useEffect(() => setFiltro(""), [caminho.join("/")]); // eslint-disable-line react-hooks/exhaustive-deps

  const ir = (c: string[]) => navegar({ pagina: "pastas", caminho: c });
  const comp = () => import("../lib/comprovantes");

  // Nomes legíveis para a trilha
  const trilha = useMemo(() => {
    if (!base) return [] as { nome: string; caminho: string[] }[];
    const nomes: Record<string, string> = { clientes: "Clientes", empreendimentos: "Empreendimentos", vendas: "Vendas", atrasadas: "Atrasadas", mes: "Vencem este mês", anexos: "Todos os anexos" };
    const subs: Record<string, string> = { pagas: "Parcelas pagas", abertas: "Parcelas em aberto", atrasadas: "Atrasadas", anexos: "Anexos", comprovantes: "Comprovantes em PDF" };
    const out: { nome: string; caminho: string[] }[] = [{ nome: "Pastas", caminho: [] }];
    caminho.forEach((seg, i) => {
      const ant = caminho[i - 1];
      let nome = nomes[seg];
      if (ant === "clientes") nome = base.clientes.find((c) => String(c.id) === seg)?.nome ?? "Cliente";
      else if (ant === "empreendimentos") nome = base.emps.find((e) => String(e.id) === seg)?.nome ?? "Empreendimento";
      else if (ant === "v") nome = base.vendas.find((v) => String(v.id) === seg)?.unidade ?? "Venda";
      else if (seg === "v") return;
      else if (i === iV + 2 && iV >= 0) nome = subs[seg] ?? seg;
      out.push({ nome: nome ?? seg, caminho: caminho.slice(0, i + 1) });
    });
    return out;
  }, [base, caminho, iV]);

  if (erro) return <FalhaCarregar erro={erro} />;
  if (!base) return null;

  const hoje = hojeISO();
  const atrasadas = base.abertas.filter((p) => p.vencimento < hoje);
  const doMes = base.abertas.filter((p) => p.vencimento >= hoje && p.vencimento.startsWith(mesAtualISO()));
  const pastaVenda = (v: VendaLista, prefixo: string[]): PastaItem => {
    const pct = v.plano_entrada ? Math.round((v.pago_entrada / v.plano_entrada) * 100) : 0;
    return {
      chave: `v${v.id}`,
      nome: `${apto(v.unidade)}${v.empreendimento ? ` · ${v.empreendimento}` : ""}`,
      info: `${[v.comprador1, v.comprador2].filter(Boolean).join(" e ") || "Sem comprador"} · ${pct}% da entrada`,
      sigla: "",
      selo: v.atrasadas ? <span className="chip vermelho">{v.atrasadas} atrasada(s)</span> : pct >= 100 ? <span className="chip verde">Quitada</span> : undefined,
      abrir: () => ir([...prefixo, "v", String(v.id)]),
    };
  };

  // ---------- Conteúdo conforme o caminho ----------
  let conteudo: React.ReactNode;
  let cabecalho: React.ReactNode = null;

  if (vendaId && venda) {
    const prefixo = caminho.slice(0, iV + 2);
    const entrada = venda.parcelas.filter((p) => p.tipo !== "financiamento");
    const pagas = entrada.filter((p) => p.pago_em);
    const abertas = entrada.filter((p) => !p.pago_em);
    const atrasadasV = abertas.filter((p) => p.vencimento < hoje);
    const anexosDe = (pid: number) => venda.anexos.filter((a) => a.parcela_id === pid).length;
    const totalPago = pagas.reduce((a, p) => a + (p.valor_pago ?? p.valor), 0);
    const totalAberto = abertas.reduce((a, p) => a + p.valor, 0);
    cabecalho = (
      <div className="cartao linha" style={{ gap: 16, justifyContent: "space-between" }}>
        <span className="linha" style={{ gap: 14 }}>
          <IconePasta />
          <span>
            <span className="serif" style={{ fontSize: "1.3em" }}>{venda.unidade}</span>
            <span className="mudo" style={{ display: "block" }}>{[venda.empreendimento, [venda.comprador1, venda.comprador2].filter(Boolean).join(" e ")].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
        <span className="linha">
          <span className="chip verde">Pago {brlCurto(totalPago)}</span>
          <span className="chip">Em aberto {brlCurto(totalAberto)}</span>
          <button className="btn btn-primario" onClick={() => navegar({ pagina: "contrato", id: venda.id })}>Abrir venda</button>
        </span>
      </div>
    );

    if (!sub) {
      conteudo = (
        <GradePastas
          filtro={filtro}
          itens={[
            { chave: "pagas", nome: "Parcelas pagas", info: `${pagas.length} parcela(s) · ${brlCurto(totalPago)}`, cor: "#7FD3A0", sigla: String(pagas.length), abrir: () => ir([...prefixo, "pagas"]) },
            { chave: "abertas", nome: "Parcelas em aberto", info: `${abertas.length} parcela(s) · ${brlCurto(totalAberto)}`, sigla: String(abertas.length), abrir: () => ir([...prefixo, "abertas"]) },
            ...(atrasadasV.length ? [{ chave: "atrasadas", nome: "Atrasadas", info: `${atrasadasV.length} parcela(s)`, cor: "#F29A86", sigla: String(atrasadasV.length), abrir: () => ir([...prefixo, "atrasadas"]) }] : []),
            { chave: "anexos", nome: "Anexos", info: `${venda.anexos.length} arquivo(s): contrato, comprovantes…`, cor: "#9DB4D3", sigla: String(venda.anexos.length), abrir: () => ir([...prefixo, "anexos"]) },
            { chave: "comprovantes", nome: "Comprovantes em PDF", info: "Espelho, extrato, recibos e declaração", cor: "#0B1A2E", abrir: () => ir([...prefixo, "comprovantes"]) },
          ]}
        />
      );
    } else if (sub === "pagas") {
      conteudo = (
        <ListaArquivos
          vazio="Nenhuma parcela paga ainda."
          itens={pagas.map((p) => ({
            chave: String(p.id),
            icone: "check",
            corIcone: "var(--verde-bg)",
            nome: nomeParcela(p.tipo, p.numero, p.total),
            sub: `Pago em ${data(p.pago_em)}${p.forma ? ` · ${p.forma}` : ""}${anexosDe(p.id) ? ` · ${anexosDe(p.id)} anexo(s)` : ""}`,
            direita: brl(p.valor_pago ?? p.valor),
            acao: <button className="btn" style={{ minHeight: 36 }} disabled={gerando} onClick={() => gerar(async (em) => (await comp()).recibo(venda, p, em))}>Recibo</button>,
          }))}
        />
      );
    } else if (sub === "abertas" || sub === "atrasadas") {
      const lista = sub === "atrasadas" ? atrasadasV : abertas;
      conteudo = (
        <ListaArquivos
          vazio="Nada em aberto aqui."
          itens={lista.map((p) => ({
            chave: String(p.id),
            icone: p.vencimento < hoje ? "alerta" : "relogio",
            corIcone: p.vencimento < hoje ? "var(--vermelho-bg)" : undefined,
            nome: nomeParcela(p.tipo, p.numero, p.total),
            sub: `${p.vencimento < hoje ? "Venceu" : "Vence"} em ${data(p.vencimento)}${p.ajustada ? " · valor ajustado" : ""}`,
            direita: brl(p.valor),
            acao: <button className="btn btn-primario btn-mini" onClick={() => setPagar(p)}>Marcar como pago</button>,
          }))}
        />
      );
    } else if (sub === "anexos") {
      conteudo = (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div><button className="btn btn-destaque" onClick={() => setAnexarAberto(true)}><Icone nome="clipe" tamanho={18} /> Anexar arquivo</button></div>
          {venda.anexos.length ? <ListaAnexos anexos={venda.anexos} parcelas={venda.parcelas} pessoas={compradoresDa(venda)} aoMudar={carregar} /> : <div className="vazio">Nenhum arquivo anexado. Se quiser, anexe aqui o contrato assinado, documentos e comprovantes.</div>}
        </div>
      );
    } else if (sub === "comprovantes") {
      const quitada = abertas.length === 0 && entrada.length > 0;
      conteudo = (
        <ListaArquivos
          vazio=""
          itens={[
            { chave: "esp", icone: "pdf", nome: "Espelho da venda", sub: "Ficha completa com compradores, plano e cronograma", abrir: () => gerar(async (em) => (await comp()).espelho(venda, em)) },
            { chave: "ext", icone: "pdf", nome: "Extrato de pagamentos", sub: "Pago, em aberto e atrasado", abrir: () => gerar(async () => (await comp()).extrato(venda)) },
            ...(quitada ? [{ chave: "qui", icone: "pdf", nome: "Declaração de quitação da entrada", sub: "Toda a entrada foi paga", abrir: () => gerar(async (em) => (await comp()).quitacao(venda, em)) }] : []),
            ...pagas.map((p) => ({ chave: `r${p.id}`, icone: "pdf", nome: `Recibo · ${nomeParcela(p.tipo, p.numero, p.total)}`, sub: `Pago em ${data(p.pago_em)}`, direita: brl(p.valor_pago ?? p.valor), abrir: () => gerar(async (em) => (await comp()).recibo(venda, p, em)) })),
          ]}
        />
      );
    }
  } else if (caminho.length === 0) {
    conteudo = (
      <>
        <GradePastas
          filtro={filtro}
          itens={[
            { chave: "c", nome: "Clientes", info: `${base.clientes.length} pasta(s)`, sigla: String(base.clientes.length), abrir: () => ir(["clientes"]) },
            { chave: "e", nome: "Empreendimentos", info: `${base.emps.length} pasta(s)`, sigla: String(base.emps.length), abrir: () => ir(["empreendimentos"]) },
            { chave: "v", nome: "Vendas", info: `${base.vendas.length} venda(s)`, sigla: String(base.vendas.length), abrir: () => ir(["vendas"]) },
            { chave: "a", nome: "Atrasadas", info: `${atrasadas.length} parcela(s) · ${brlCurto(atrasadas.reduce((s, p) => s + p.valor, 0))}`, cor: "#F29A86", sigla: String(atrasadas.length), abrir: () => ir(["atrasadas"]) },
            { chave: "m", nome: "Vencem este mês", info: `${doMes.length} parcela(s) · ${brlCurto(doMes.reduce((s, p) => s + p.valor, 0))}`, cor: "#F7C873", sigla: String(doMes.length), abrir: () => ir(["mes"]) },
            { chave: "x", nome: "Todos os anexos", info: `${base.anexos.length} arquivo(s)`, cor: "#9DB4D3", sigla: String(base.anexos.length), abrir: () => ir(["anexos"]) },
            {
              chave: "p",
              nome: "PDFs gerados",
              info: "Abre a pasta no Windows",
              cor: "#0B1A2E",
              abrir: async () => {
                try {
                  await openPath(await invoke<string>("caminho_comprovantes"));
                } catch (e) {
                  avisar(mensagemErro(e), true);
                }
              },
            },
          ]}
        />
      </>
    );
  } else if (caminho[0] === "clientes" && caminho.length === 1) {
    conteudo = (
      <GradePastas
        filtro={filtro}
        itens={base.clientes.map((c) => ({
          chave: String(c.id),
          nome: c.nome,
          info: `${c.vendas ?? 0} venda(s)${c.cpf ? ` · CPF ${c.cpf}` : ""}`,
          sigla: iniciais(c.nome),
          abrir: () => ir(["clientes", String(c.id)]),
        }))}
      />
    );
  } else if (caminho[0] === "clientes" && caminho.length === 2) {
    const c = base.clientes.find((x) => String(x.id) === caminho[1]);
    const vs = base.vendas.filter((v) => String(v.comprador1_id) === caminho[1] || String(v.comprador2_id) === caminho[1]);
    cabecalho = c && (
      <div className="cartao linha" style={{ gap: 16, justifyContent: "space-between" }}>
        <span className="linha" style={{ gap: 14 }}>
          <span className="iniciais" style={{ width: 52, height: 52, fontSize: "1.05rem" }}>{iniciais(c.nome)}</span>
          <span>
            <span className="serif" style={{ fontSize: "1.3em" }}>{c.nome}</span>
            <span className="mudo" style={{ display: "block" }}>{[c.cpf && `CPF ${c.cpf}`, c.telefone, c.email].filter(Boolean).join(" · ") || "Sem dados de contato"}</span>
          </span>
        </span>
        <button className="btn" disabled={gerando} onClick={() => gerar(async () => (await comp()).fichaCliente(c, vs))}><Icone nome="pdf" tamanho={18} /> Ficha em PDF</button>
      </div>
    );
    const docs = base.anexos.filter((a) => String(a.cliente_id) === caminho[1]);
    conteudo = (
      <>
        <GradePastas filtro={filtro} itens={vs.map((v) => pastaVenda(v, caminho))} />
        {docs.length > 0 && (
          <>
            <h2 className="bloco-titulo" style={{ marginTop: 8 }}>Arquivos de {c?.nome.split(" ")[0] ?? "cliente"}</h2>
            <ListaArquivos
              vazio=""
              itens={docs.map((a) => {
                const v = base.vendas.find((x) => x.id === a.venda_id);
                return {
                  chave: String(a.id),
                  icone: /\.pdf$/i.test(a.nome) ? "pdf" : "clipe",
                  corIcone: "var(--aviso-bg)",
                  nome: a.titulo || a.nome,
                  sub: [a.categoria, v ? apto(v.unidade) : "", a.observacao].filter(Boolean).join(" · "),
                  direita: data(a.criado_em.slice(0, 10)),
                  abrir: () => openPath(a.caminho).catch((e) => avisar(mensagemErro(e), true)),
                };
              })}
            />
          </>
        )}
      </>
    );
  } else if (caminho[0] === "empreendimentos" && caminho.length === 1) {
    conteudo = (
      <GradePastas
        filtro={filtro}
        itens={base.emps.map((e) => ({
          chave: String(e.id),
          nome: e.nome,
          info: `${e.unidades ?? 0} venda(s)${totalUnidades(e) ? ` de ${totalUnidades(e)}` : ""}${e.entrega ? ` · chaves ${mes(e.entrega)}` : ""}`,
          cor: "#9DB4D3",
          sigla: String(e.unidades ?? 0),
          abrir: () => ir(["empreendimentos", String(e.id)]),
        }))}
      />
    );
  } else if (caminho[0] === "empreendimentos" && caminho.length === 2) {
    const e = base.emps.find((x) => String(x.id) === caminho[1]);
    const vs = base.vendas.filter((v) => String(v.empreendimento_id) === caminho[1]);
    cabecalho = e && (
      <div className="cartao linha" style={{ gap: 16, justifyContent: "space-between" }}>
        <span className="linha" style={{ gap: 14 }}>
          <IconePasta cor="#9DB4D3" />
          <span>
            <span className="serif" style={{ fontSize: "1.3em" }}>{e.nome}</span>
            <span className="mudo" style={{ display: "block" }}>{[e.construtora, e.cidade && `${e.cidade}${e.uf ? `/${e.uf}` : ""}`, `previsão de entrega ${mes(e.entrega)}`].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
        <span className="linha">
          <span className="chip">{e.status}</span>
          <span className="chip ambar">VGV vendido {brlCurto(e.vgv ?? 0)}</span>
        </span>
      </div>
    );
    conteudo = <GradePastas filtro={filtro} itens={vs.map((v) => pastaVenda(v, caminho))} />;
  } else if (caminho[0] === "vendas") {
    conteudo = <GradePastas filtro={filtro} itens={base.vendas.map((v) => pastaVenda(v, ["vendas"]))} />;
  } else if (caminho[0] === "atrasadas" || caminho[0] === "mes") {
    const lista = caminho[0] === "atrasadas" ? atrasadas : doMes;
    conteudo = (
      <ListaArquivos
        vazio={caminho[0] === "atrasadas" ? "Nenhuma parcela atrasada." : "Nada vence este mês."}
        itens={lista.map((p) => ({
          chave: String(p.id),
          icone: p.vencimento < hoje ? "alerta" : "relogio",
          corIcone: p.vencimento < hoje ? "var(--vermelho-bg)" : "var(--aviso-bg)",
          nome: `${p.unidade} · ${nomeParcela(p.tipo, p.numero, p.total)}`,
          sub: `${p.empreendimento ?? "Sem empreendimento"} · ${p.vencimento < hoje ? "venceu" : "vence"} em ${data(p.vencimento)}`,
          direita: brl(p.valor),
          abrir: () => ir(["vendas", "v", String(p.venda_id), p.vencimento < hoje ? "atrasadas" : "abertas"]),
        }))}
      />
    );
  } else if (caminho[0] === "anexos") {
    conteudo = (
      <ListaArquivos
        vazio="Nenhum arquivo anexado ainda."
        itens={base.anexos.map((a) => {
          const v = base.vendas.find((x) => x.id === a.venda_id);
          return {
            chave: String(a.id),
            icone: /\.pdf$/i.test(a.nome) ? "pdf" : "clipe",
            corIcone: "var(--aviso-bg)",
            nome: a.titulo || a.nome,
            sub: [a.categoria, v ? `${apto(v.unidade)}${v.empreendimento ? ` · ${v.empreendimento}` : ""}` : "Venda excluída", a.observacao].filter(Boolean).join(" · "),
            direita: data(a.criado_em.slice(0, 10)),
            abrir: () => openPath(a.caminho).catch((e) => avisar(mensagemErro(e), true)),
            acao: v ? <button className="btn-link" onClick={() => ir(["vendas", "v", String(v.id), "anexos"])}>Ver venda</button> : undefined,
          };
        })}
      />
    );
  }

  const mostraFiltro = !sub && !["atrasadas", "mes", "anexos"].includes(caminho[0] ?? "");

  return (
    <div className="pagina larga">
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Pastas</h1>
          {trilha.length > 1 && (
            <nav className="trilha" aria-label="Caminho" style={{ marginTop: 8, marginLeft: -10 }}>
              {trilha.map((t, i) => (
                <span key={t.caminho.join("/") || "raiz"} className="linha" style={{ gap: 2 }}>
                  {i > 0 && <Icone nome="direita" tamanho={14} cor="var(--mudo)" />}
                  <button className={i === trilha.length - 1 ? "atual" : ""} onClick={() => ir(t.caminho)} aria-current={i === trilha.length - 1 ? "page" : undefined}>{t.nome}</button>
                </span>
              ))}
            </nav>
          )}
        </div>
        {mostraFiltro && (
          <label className="busca" style={{ flex: "0 1 320px" }}>
            <Icone nome="busca" tamanho={18} />
            <input type="search" placeholder="Filtrar nesta pasta" aria-label="Filtrar nesta pasta" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
          </label>
        )}
      </div>

      {cabecalho}
      {conteudo}

      {pagar && venda && <ModalPagamento venda={venda} parcela={pagar} fechar={() => setPagar(null)} aoSalvar={carregar} />}
      {anexarAberto && venda && <ModalAnexar venda={venda} fechar={() => setAnexarAberto(false)} aoSalvar={carregar} />}
    </div>
  );
}
