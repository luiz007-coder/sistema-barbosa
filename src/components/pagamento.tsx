import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { ajustarParcela, anexar, Anexo, CATEGORIAS_ANEXO, excluirAnexo, Parcela, registrarPagamento, VendaCompleta } from "../lib/db";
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

function ArquivosEscolhidos({ arquivos, aoMudar }: { arquivos: string[]; aoMudar: (a: string[]) => void }) {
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
        <Icone nome="clipe" tamanho={18} /> {arquivos.length ? "Anexar mais arquivos" : "Anexar comprovante (opcional)"}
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

  const outrasAbertas = mesmoTipo(venda.parcelas.filter((p) => !p.pago_em && p.id !== parcela.id && p.tipo !== "financiamento"), parcela.tipo);
  const diferenca = valorPago - parcela.valor;

  async function salvar() {
    if (valorPago <= 0) return avisar("Informe o valor pago.", true);
    setSalvando(true);
    try {
      await registrarPagamento({ parcela, data: dataPg, valorPago, forma, observacao: obs, modo: diferenca ? modo : "nenhum" });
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

        {diferenca !== 0 && (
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
  const outras = mesmoTipo(venda.parcelas.filter((p) => !p.pago_em && p.id !== parcela.id && p.tipo !== "financiamento"), parcela.tipo);
  const diferenca = parcela.valor - valor;

  async function salvar() {
    if (valor <= 0) return avisar("O valor precisa ser maior que zero.", true);
    try {
      await ajustarParcela(parcela, valor, venc, diferenca ? modo : "nenhum");
      avisar("Parcela ajustada");
      aoSalvar();
      fechar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    }
  }

  return (
    <Modal titulo="Editar parcela" subtitulo={`${nomeParcela(parcela.tipo, parcela.numero, parcela.total)} · valor atual ${brl(parcela.valor)}`} aoFechar={fechar} largura={820}>
      <div className="grade-2" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <label className="campo compacto">Novo valor (R$)<CampoDinheiro className="num" valor={valor} aoMudar={setValor} autoFocus /></label>
        <label className="campo compacto">Vencimento<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} /></label>
      </div>
      {diferenca !== 0 && outras.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <p className="pequeno" style={{ margin: 0 }}>
            Esta parcela fica <b>{brl(Math.abs(diferenca))} {diferenca > 0 ? "menor" : "maior"}</b>. Para o total da entrada continuar o mesmo, as outras parcelas em aberto:
          </p>
          <EscolhaRecalculo valor={modo} aoMudar={setModo} abertas={outras.length} />
        </div>
      )}
      <div className="acoes">
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button className="btn btn-primario" onClick={salvar}>Salvar</button>
      </div>
    </Modal>
  );
}

// ---------- Anexar arquivos à venda ----------

export function ModalAnexar({ venda, fechar, aoSalvar }: { venda: VendaCompleta; fechar: () => void; aoSalvar: () => void }) {
  const { avisar } = useFeedback();
  const [categoria, setCategoria] = useState("Contrato");
  const [arquivos, setArquivos] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal titulo="Anexar arquivos" subtitulo={`${venda.unidade}${venda.empreendimento ? ` · ${venda.empreendimento}` : ""}`} aoFechar={fechar} largura={640}>
      <div className="campo">O que é<Escolhas rotulo="Categoria" opcoes={CATEGORIAS_ANEXO} valor={categoria} aoMudar={setCategoria} /></div>
      <ArquivosEscolhidos arquivos={arquivos} aoMudar={setArquivos} />
      <p className="mudo pequeno" style={{ margin: 0 }}>O app guarda uma cópia em Documentos › Sistema Barbosa › Anexos. O arquivo original continua onde está.</p>
      <div className="acoes">
        <button className="btn" onClick={fechar}>Cancelar</button>
        <button
          className="btn btn-destaque"
          disabled={!arquivos.length || salvando}
          onClick={async () => {
            setSalvando(true);
            try {
              for (const a of arquivos) await anexar(venda.id, a, categoria, pastaDaVenda(venda));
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

// ---------- Lista de anexos ----------

export function ListaAnexos({ anexos, parcelas, aoMudar }: { anexos: Anexo[]; parcelas?: Parcela[]; aoMudar: () => void }) {
  const { cfg } = useSettings();
  const { avisar, confirmar } = useFeedback();
  if (!anexos.length) return null;
  return (
    <div className="anexos-lista">
      {anexos.map((a) => {
        const p = a.parcela_id ? parcelas?.find((x) => x.id === a.parcela_id) : undefined;
        return (
          <div key={a.id} className="anexo">
            <span className="icone-caixa"><Icone nome={/\.pdf$/i.test(a.nome) ? "pdf" : "clipe"} tamanho={18} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="nome">{a.nome}</span>
              <span className="mudo pequeno">
                {a.categoria}
                {p ? ` · ${nomeParcela(p.tipo, p.numero, p.total)}` : ""} · {bytes(a.tamanho)} · {data(a.criado_em.slice(0, 10))}
              </span>
            </span>
            <button className="btn" style={{ minHeight: 36 }} onClick={() => openPath(a.caminho).catch((e) => avisar(mensagemErro(e), true))}>Abrir</button>
            <button className="btn-link" onClick={() => revealItemInDir(a.caminho).catch(() => {})}>Na pasta</button>
            <button
              className="btn-fechar"
              aria-label={`Excluir ${a.nome}`}
              onClick={async () => {
                if (cfg.confirmarExcluir && !(await confirmar({ titulo: "Excluir anexo?", texto: `${a.nome} será apagado do app.`, confirmar: "Excluir", perigo: true }))) return;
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
    </div>
  );
}
