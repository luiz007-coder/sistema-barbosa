import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { ajustarParcela, liberarParcela, anexar, Anexo, CATEGORIAS_ANEXO, criarParcela, editarAnexo, excluirAnexo, Parcela, registrarPagamento, VendaCompleta } from "../lib/db";
import { apto, brl, bytes, data, hojeISO } from "../lib/format";
import { ModoRecalculo, MODOS_RECALCULO, nomeParcela } from "../lib/plano";
import { useSettings } from "../lib/settings";
import { CampoDinheiro, Escolhas, Icone, Modal, mensagemErro, useFeedback } from "./ui";

export const FORMAS = ["Pix", "Boleto", "Transferência", "Dinheiro", "Cartão", "Cheque"];

export const pastaDaVenda = (v: { id: number; unidade: string }) => `Venda ${String(v.id).padStart(4, "0")} - ${apto(v.unidade)}`;
/** Mesma regra do banco: a diferença vai para as parcelas do mesmo tipo; se não houver, para todas. */
const mesmoTipo = <T extends { tipo: string }>(l: T[], tipo: string) => (l.some((p) => p.tipo === tipo) ? l.filter((p) => p.tipo === tipo) : l);
const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).pop() ?? caminho;

function EscolhaRecalculo({ valor, aoMudar, abertas }: { valor: ModoRecalculo; aoMudar: (m: ModoRecalculo) => void; abertas: number }) {
  return (
    <div className="cartoes-escolha" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }} role="radiogroup" aria-label="Recalcular as outras parcelas">
      {MODOS_RECALCULO.map((m) => (
        <button key={m.valor} type="button" role="radio" aria-checked={valor === m.valor} className={valor === m.valor ? "cartao-escolha ativo" : "cartao-escolha"} onClick={() => aoMudar(m.valor)}>
          <span className="bolinha" aria-hidden="true" />
          <span>
            <b style={{ fontWeight: 600 }}>{m.titulo}</b>
            <span className="mudo pequeno" style={{ display: "block", marginTop: 2 }}>{m.valor === "proximas" ? `${m.desc} (${abertas} em aberto)` : m.desc}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function ArquivosEscolhidos({ arquivos, aoMudar, rotulo = "Anexar comprovante (opcional)" }: { arquivos: string[]; aoMudar: (a: string[]) => void; rotulo?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {arquivos.map((a) => (
        <div key={a} className="anexo" style={{ padding: "8px 10px" }}>
          <span className="icone-caixa" style={{ width: 32, height: 32 }}><Icone nome="clipe" tamanho={16} /></span>
          <span className="nome" style={{ flex: 1, minWidth: 0 }}>{nomeDoArquivo(a)}</span>
          <button type="button" className="btn-fechar" aria-label={`Tirar ${nomeDoArquivo(a)}`} onClick={() => aoMudar(arquivos.filter((x) => x !== a))}><Icone nome="fechar" tamanho={16} traco={2} /></button>
        </div>
      ))}
      <button
        type="button"
        className="soltar"
        onClick={async () => {
          const r = await open({ multiple: true, title: "Escolha os arquivos" });
          const novos = Array.isArray(r) ? r : typeof r === "string" ? [r] : [];
          aoMudar([...arquivos, ...novos.filter((n) => !arquivos.includes(n))]);
        }}
      >
        <Icone nome="clipe" tamanho={18} /> {arquivos.length ? "Escolher mais arquivos" : rotulo}
      </button>
    </div>
  );
}

// ---------- Registrar pagamento ----------

export function ModalPagamento({ venda, parcela, fechar, aoSalvar }: { venda: VendaCompleta; parcela: Parcela; fechar: () => void; aoSalvar: () => void }) {
  const { avisar } = useFeedback();
  const [dataPg, setDataPg] = useState(hojeISO());
  const [valorPago, setValorPago] = useState(parcela.valor);
  const [forma, setForma] = useState("Pix");
  const [obs, setObs] = useState("");
  const [arquivos, setArquivos] = useState<string[]>([]);
  const [modo, setModo] = useState<ModoRecalculo>("proximas");
  const [salvando, setSalvando] = useState(false);

  const posObra = parcela.tipo === "posobra";
  const outrasAbertas = posObra ? [] : mesmoTipo(venda.parcelas.filter((p) => !p.pago_em && p.id !== parcela.id && p.tipo !== "financiamento"), parcela.tipo);
  const diferenca = valorPago - parcela.valor;

  async function salvar() {
    if (valorPago <= 0) return avisar("Informe o valor pago.", true);
    setSalvando(true);
    try {
      await registrarPagamento({ parcela, data: dataPg, valorPago, forma, observacao: obs, modo: diferenca && !posObra ? modo : "nenhum" });
      for (const a of arquivos) await anexar(venda.id, a, "Comprovante", pastaDaVenda(venda), parcela.id);
      avisar(diferenca && modo !== "nenhum" ? "Pagamento registrado e parcelas recalculadas" : "Pagamento registrado");
      aoSalvar();
      fechar();
    } catch (e) {
      avisar("Não consegui registrar: " + mensagemErro(e), true);
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Registrar pagamento" subtitulo={`${nomeParcela(parcela.tipo, parcela.numero, parcela.total)} · vence em ${data(parcela.vencimento)} · ${brl(parcela.valor)}`} aoFechar={fechar} largura={860}>
      <form
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1fr)", gap: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="grade-2" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="campo compacto">Data do pagamento<input type="date" value={dataPg} onChange={(e) => setDataPg(e.target.value)} /></label>
              <label className="campo compacto">
                Valor pago (R$)
                <CampoDinheiro className="num" valor={valorPago} aoMudar={setValorPago} autoFocus />
              </label>
            </div>
            <div className="campo">Forma de pagamento<Escolhas rotulo="Forma de pagamento" opcoes={FORMAS} valor={forma} aoMudar={setForma} /></div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <ArquivosEscolhidos arquivos={arquivos} aoMudar={setArquivos} />
            <label className="campo compacto">Observação<textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Opcional" style={{ minHeight: 56 }} /></label>
          </div>
        </div>

        {diferenca !== 0 && posObra && (
          <p className="nota">Pagou {brl(Math.abs(diferenca))} {diferenca > 0 ? "a mais" : "a menos"}. O saldo do pós-obra é corrigido e redividido nas próximas parcelas.</p>
        )}
        {diferenca !== 0 && !posObra && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="aviso" style={{ padding: "10px 14px" }}>
              <Icone nome="dinheiro" tamanho={20} />
              <span className="pequeno">
                Pagou <b>{brl(Math.abs(diferenca))} {diferenca > 0 ? "a mais" : "a menos"}</b> que o valor da parcela. O que fazer com a diferença?
              </span>
            </div>
            {outrasAbertas.length ? (
              <EscolhaRecalculo valor={modo} aoMudar={setModo} abertas={outrasAbertas.length} />
            ) : (
              <p className="mudo pequeno" style={{ margin: 0 }}>Não há outras parcelas em aberto para recalcular.</p>
            )}
          </div>
        )}

        <div className="acoes">
          <button type="button" className="btn" onClick={fechar}>Cancelar</button>
          <button type="submit" className="btn btn-destaque" disabled={salvando}>{salvando ? "Salvando…" : "Confirmar pagamento"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Ajustar parcela em aberto ----------

export function ModalAjuste({ venda, parcela, fechar, aoSalvar }: { venda: VendaCompleta; parcela: Parcela; fechar: () => void; aoSalvar: () => void }) {
  const { avisar } = useFeedback();
  const [valor, setValor] = useState(parcela.valor);
  const [venc, setVenc] = useState(parcela.vencimento);
  const [modo, setModo] = useState<ModoRecalculo>("proximas");
  const posObra = parcela.tipo === "posobra";
  const outras = posObra ? [] : mesmoTipo(venda.parcelas.filter((p) => !p.pago_em && p.id !== parcela.id && p.tipo !== "financiamento"), parcela.tipo);
  const diferenca = parcela.valor - valor;

  async function salvar() {
    if (valor < 0 || (valor === 0 && !posObra)) return avisar("O valor precisa ser maior que zero.", true);
    try {
      await ajustarParcela(parcela, valor, venc, diferenca && !posObra ? modo : "nenhum");
      avisar("Parcela ajustada");
      aoSalvar();
      fechar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    }
  }

  return (
    <Modal titulo={posObra ? "Valor da parcela" : "Editar parcela"} subtitulo={`${nomeParcela(parcela.tipo, parcela.numero, parcela.total)} · valor atual ${brl(parcela.valor)}`} aoFechar={fechar} largura={posObra ? 640 : 820}>
      <div className="grade-2" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <label className="campo compacto">Novo valor (R$)<CampoDinheiro className="num" valor={valor} aoMudar={setValor} autoFocus /></label>
        <label className="campo compacto">Vencimento<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} /></label>
      </div>
      {posObra && <p className="nota">As parcelas seguintes dividem o saldo que sobrar, já com 1% + IGP-M.</p>}
      {diferenca !== 0 && outras.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p className="pequeno" style={{ margin: 0 }}>
            Esta parcela fica <b>{brl(Math.abs(diferenca))} {diferenca > 0 ? "menor" : "maior"}</b>. Para o total da entrada continuar o mesmo, as outras parcelas em aberto:
          </p>
          <EscolhaRecalculo valor={modo} aoMudar={setModo} abertas={outras.length} />
        </div>
      )}
      <div className="acoes">
        {posObra && parcela.ajustada ? (
          <button className="btn" style={{ marginRight: "auto" }} onClick={async () => { await liberarParcela(parcela.id); aoSalvar(); fechar(); }}>Voltar ao automático</button>
        ) : null}
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={salvar}>Salvar</button>
      </div>
    </Modal>
  );
}

// ---------- Nova parcela (criada à mão) ----------

export function ModalNovaParcela({ venda, fechar, aoSalvar }: { venda: VendaCompleta; fechar: () => void; aoSalvar: () => void }) {
  const { avisar } = useFeedback();
  const [tipo, setTipo] = useState<"mensal" | "intermediaria">("mensal");
  const [valor, setValor] = useState(0);
  const ultima = [...venda.parcelas].filter((p) => p.tipo === "mensal").sort((a, b) => b.vencimento.localeCompare(a.vencimento))[0];
  const [venc, setVenc] = useState(() => {
    if (!ultima) return hojeISO();
    const d = new Date(ultima.vencimento + "T12:00:00");
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [modo, setModo] = useState<ModoRecalculo>("nenhum");
  const [salvando, setSalvando] = useState(false);
  const outras = mesmoTipo(venda.parcelas.filter((p) => !p.pago_em && p.tipo !== "financiamento" && p.tipo !== "posobra"), tipo);

  async function salvar() {
    if (valor <= 0) return avisar("Informe o valor da parcela.", true);
    if (!venc) return avisar("Informe o vencimento.", true);
    setSalvando(true);
    try {
      await criarParcela(venda.id, tipo, valor, venc, modo);
      avisar("Parcela criada");
      aoSalvar();
      fechar();
    } catch (e) {
      avisar(mensagemErro(e), true);
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Nova parcela" aoFechar={fechar} largura={820}>
      <div className="grade-3">
        <div className="campo">
          Tipo
          <Escolhas rotulo="Tipo da parcela" opcoes={["Mensal", "Intermediária"]} valor={tipo === "mensal" ? "Mensal" : "Intermediária"} aoMudar={(v) => setTipo(v === "Mensal" ? "mensal" : "intermediaria")} />
        </div>
        <label className="campo compacto">Valor (R$)<CampoDinheiro className="num" valor={valor} aoMudar={setValor} autoFocus /></label>
        <label className="campo compacto">Vencimento<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} /></label>
      </div>
      {valor > 0 && outras.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p className="pequeno" style={{ margin: 0 }}>Para o total da entrada continuar o mesmo, abater {brl(valor)} das outras parcelas?</p>
          <EscolhaRecalculo valor={modo} aoMudar={setModo} abertas={outras.length} />
        </div>
      )}
      <div className="acoes">
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn btn-destaque" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Criar parcela"}</button>
      </div>
    </Modal>
  );
}

// ---------- Anexar arquivos à venda ----------

/** Compradores da venda, para escolher de quem é o arquivo. */
const compradoresDa = (v: VendaCompleta) => v.compradores.filter((c): c is NonNullable<typeof c> => !!c).map((c) => ({ id: c.id, nome: c.nome }));

export function ModalAnexar({ venda, fechar, aoSalvar }: { venda: VendaCompleta; fechar: () => void; aoSalvar: () => void }) {
  const { avisar } = useFeedback();
  const [categoria, setCategoria] = useState("Contrato");
  const [arquivos, setArquivos] = useState<string[]>([]);
  const [titulo, setTitulo] = useState("");
  const [obs, setObs] = useState("");
  const [cliente, setCliente] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const pessoas = compradoresDa(venda);
  return (
    <Modal titulo="Anexar arquivos" subtitulo={`${apto(venda.unidade)}${venda.empreendimento ? ` · ${venda.empreendimento}` : ""}`} aoFechar={fechar} largura={820}>
      <div className="grade-2" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label className="campo compacto">Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={arquivos.length === 1 ? nomeDoArquivo(arquivos[0]) : "Ex.: Contrato assinado"} autoFocus /></label>
          <div className="campo">Categoria<Escolhas rotulo="Categoria" opcoes={CATEGORIAS_ANEXO} valor={categoria} aoMudar={setCategoria} /></div>
          {pessoas.length > 0 && (
            <div className="campo">
              De quem é
              <Escolhas
                rotulo="De quem é"
                opcoes={["Da venda", ...pessoas.map((p) => p.nome)]}
                valor={pessoas.find((p) => p.id === cliente)?.nome ?? "Da venda"}
                aoMudar={(n) => setCliente(pessoas.find((p) => p.nome === n)?.id ?? null)}
              />
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <ArquivosEscolhidos arquivos={arquivos} aoMudar={setArquivos} rotulo="Escolher arquivos" />
          <label className="campo compacto">Observação<textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Opcional" style={{ minHeight: 64 }} /></label>
        </div>
      </div>
      <div className="acoes">
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button
          className="btn btn-destaque"
          disabled={!arquivos.length || salvando}
          onClick={async () => {
            setSalvando(true);
            try {
              for (const a of arquivos) {
                const t = titulo.trim() ? (arquivos.length > 1 ? `${titulo.trim()} (${nomeDoArquivo(a)})` : titulo.trim()) : "";
                await anexar(venda.id, a, categoria, pastaDaVenda(venda), undefined, { titulo: t, observacao: obs, clienteId: cliente });
              }
              avisar(arquivos.length === 1 ? "Arquivo anexado" : `${arquivos.length} arquivos anexados`);
              aoSalvar();
              fechar();
            } catch (e) {
              avisar("Não consegui anexar: " + mensagemErro(e), true);
              setSalvando(false);
            }
          }}
        >
          Anexar
        </button>
      </div>
    </Modal>
  );
}

function ModalEditarAnexo({ anexo, pessoas, fechar, aoSalvar }: { anexo: Anexo; pessoas: { id: number; nome: string }[]; fechar: () => void; aoSalvar: () => void }) {
  const { avisar } = useFeedback();
  const [titulo, setTitulo] = useState(anexo.titulo || "");
  const [obs, setObs] = useState(anexo.observacao || "");
  const [categoria, setCategoria] = useState(CATEGORIAS_ANEXO.includes(anexo.categoria) ? anexo.categoria : "Outro");
  const [cliente, setCliente] = useState<number | null>(anexo.cliente_id);
  return (
    <Modal titulo="Editar anexo" subtitulo={anexo.nome} aoFechar={fechar} largura={720}>
      <label className="campo compacto">Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={anexo.nome} autoFocus /></label>
      <div className="campo">Categoria<Escolhas rotulo="Categoria" opcoes={CATEGORIAS_ANEXO} valor={categoria} aoMudar={setCategoria} /></div>
      {pessoas.length > 0 && (
        <div className="campo">
          De quem é
          <Escolhas
            rotulo="De quem é"
            opcoes={["Da venda", ...pessoas.map((p) => p.nome)]}
            valor={pessoas.find((p) => p.id === cliente)?.nome ?? "Da venda"}
            aoMudar={(n) => setCliente(pessoas.find((p) => p.nome === n)?.id ?? null)}
          />
        </div>
      )}
      <label className="campo compacto">Observação<textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Opcional" style={{ minHeight: 64 }} /></label>
      <div className="acoes">
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button
          className="btn btn-primario"
          onClick={async () => {
            try {
              await editarAnexo(anexo.id, { titulo, observacao: obs, categoria, clienteId: cliente });
              avisar("Anexo atualizado");
              aoSalvar();
              fechar();
            } catch (e) {
              avisar(mensagemErro(e), true);
            }
          }}
        >
          Salvar
        </button>
      </div>
    </Modal>
  );
}

// ---------- Lista de anexos ----------

export function ListaAnexos({ anexos, parcelas, pessoas = [], aoMudar }: { anexos: Anexo[]; parcelas?: Parcela[]; pessoas?: { id: number; nome: string }[]; aoMudar: () => void }) {
  const { cfg } = useSettings();
  const { avisar, confirmar } = useFeedback();
  const [editando, setEditando] = useState<Anexo | null>(null);
  if (!anexos.length) return null;
  return (
    <div className="anexos-lista">
      {anexos.map((a) => {
        const p = a.parcela_id ? parcelas?.find((x) => x.id === a.parcela_id) : undefined;
        const dono = a.cliente_id ? pessoas.find((x) => x.id === a.cliente_id)?.nome : undefined;
        return (
          <div key={a.id} className="anexo">
            <span className="icone-caixa"><Icone nome={/\.pdf$/i.test(a.nome) ? "pdf" : "clipe"} tamanho={18} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="nome">{a.titulo || a.nome}</span>
              <span className="mudo pequeno">
                {[a.categoria, dono, p ? nomeParcela(p.tipo, p.numero, p.total) : "", bytes(a.tamanho), data(a.criado_em.slice(0, 10))].filter(Boolean).join(" · ")}
              </span>
              {a.observacao && <span className="pequeno" style={{ display: "block", color: "var(--texto2)", marginTop: 2 }}>{a.observacao}</span>}
            </span>
            <button className="btn btn-mini" onClick={() => openPath(a.caminho).catch((e) => avisar(mensagemErro(e), true))}>Abrir</button>
            <button className="btn-link" onClick={() => setEditando(a)}>Editar</button>
            <button className="btn-link" onClick={() => revealItemInDir(a.caminho).catch(() => {})}>Na pasta</button>
            <button
              className="btn-fechar"
              aria-label={`Excluir ${a.titulo || a.nome}`}
              onClick={async () => {
                if (cfg.confirmarExcluir && !(await confirmar({ titulo: "Excluir anexo?", texto: `${a.titulo || a.nome} será apagado do app.`, confirmar: "Excluir", perigo: true }))) return;
                await excluirAnexo(a);
                avisar("Anexo excluído");
                aoMudar();
              }}
            >
              <Icone nome="lixo" tamanho={16} />
            </button>
          </div>
        );
      })}
      {editando && <ModalEditarAnexo anexo={editando} pessoas={pessoas} fechar={() => setEditando(null)} aoSalvar={aoMudar} />}
    </div>
  );
}

export { compradoresDa };
