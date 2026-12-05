import { useEffect, useMemo, useState } from "react";
import type { Navegar } from "../App";
import { DadosEmpreendimento, Empreendimento, empreendimentoVazio, excluirEmpreendimento, listarEmpreendimentos, salvarEmpreendimento } from "../lib/db";
import { buscarCEP, mascaraCEP, mascaraTelefone, UFS } from "../lib/documentos";
import { brlCurto, mes } from "../lib/format";
import { useSettings } from "../lib/settings";
import { Escolhas, Icone, Modal, mensagemErro, useFeedback } from "../components/ui";
import { FalhaCarregar } from "../components/telas";

const STATUS = ["Lançamento", "Em obras", "Pronto"];
const corStatus = (s: string) => (s === "Pronto" ? "verde" : s === "Lançamento" ? "ambar" : "escuro");
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Empreendimentos({ navegar }: { navegar: Navegar }) {
  const { cfg } = useSettings();
  const { confirmar, avisar } = useFeedback();
  const [lista, setLista] = useState<Empreendimento[] | null>(null);
  const [editando, setEditando] = useState<DadosEmpreendimento | null>(null);
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("Todos");
  const [erro, setErro] = useState("");

  const carregar = () => listarEmpreendimentos().then(setLista).catch((e) => setErro(String(e)));
  useEffect(() => {
    carregar();
  }, []);

  const filtrados = useMemo(() => {
    const q = normal(busca.trim());
    return (lista ?? []).filter((e) => (status === "Todos" || (e.status || "Em obras") === status) && (!q || normal(`${e.nome} ${e.construtora} ${e.bairro} ${e.cidade}`).includes(q)));
  }, [lista, busca, status]);

  async function salvar() {
    if (!editando?.nome.trim()) return avisar("Informe o nome do empreendimento.", true);
    try {
      await salvarEmpreendimento(editando);
      avisar("Empreendimento salvo");
      setEditando(null);
      carregar();
    } catch (e) {
      const msg = mensagemErro(e);
      avisar(msg.includes("UNIQUE") ? "Já existe um empreendimento com esse nome." : msg, true);
    }
  }

  async function excluir(e: Empreendimento) {
    if (cfg.confirmarExcluir) {
      const ok = await confirmar({
        titulo: `Excluir ${e.nome}?`,
        texto: e.unidades ? `${e.unidades} venda(s) usam esse empreendimento. Elas continuam, só sem o nome dele.` : "Não dá pra desfazer.",
        confirmar: "Excluir",
        perigo: true,
      });
      if (!ok) return;
    }
    await excluirEmpreendimento(e.id);
    avisar("Empreendimento excluído");
    setEditando(null);
    carregar();
  }

  if (erro) return <FalhaCarregar erro={erro} />;
  if (!lista) return null;

  const vgv = lista.reduce((s, e) => s + (e.vgv ?? 0), 0);
  const recebido = lista.reduce((s, e) => s + (e.recebido ?? 0), 0);
  const vendas = lista.reduce((s, e) => s + (e.unidades ?? 0), 0);

  return (
    <div className="pagina larga">
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Empreendimentos</h1>
          <p className="subtitulo">Obras, unidades vendidas e quanto já entrou em cada uma.</p>
        </div>
        <button className="btn btn-destaque" onClick={() => setEditando(empreendimentoVazio())}>
          <Icone nome="mais" tamanho={18} traco={2.4} /> Novo empreendimento
        </button>
      </div>

      <div className="mini-resumo">
        <div><p className="rotulo">Empreendimentos</p><p className="valor">{lista.length}</p></div>
        <div><p className="rotulo">Vendas registradas</p><p className="valor">{vendas}</p></div>
        <div><p className="rotulo">Total vendido</p><p className="valor">{brlCurto(vgv)}</p></div>
        <div><p className="rotulo">Entradas recebidas</p><p className="valor">{brlCurto(recebido)}</p></div>
      </div>

      <div className="linha" style={{ justifyContent: "space-between" }}>
        <label className="busca">
          <Icone nome="busca" tamanho={18} />
          <input type="search" placeholder="Buscar por nome, construtora, bairro ou cidade" aria-label="Buscar empreendimentos" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="pilulas" role="group" aria-label="Filtrar por situação">
          {["Todos", ...STATUS].map((s) => (
            <button key={s} className={status === s ? "pilula ativo" : "pilula"} aria-pressed={status === s} onClick={() => setStatus(s)}>{s}</button>
          ))}
        </div>
      </div>

      {filtrados.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 16 }}>
          {filtrados.map((e) => {
            const st = e.status || "Em obras";
            const pct = Math.max(0, Math.min(100, e.obra_pct || 0));
            const local = [e.bairro, e.cidade && `${e.cidade}${e.uf ? "/" + e.uf : ""}`].filter(Boolean).join(" · ") || e.endereco;
            return (
              <div key={e.id} className="emp-cartao">
                <div className="linha" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "nowrap" }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="serif" style={{ fontSize: "1.35em", lineHeight: 1.2 }}>{e.nome}</div>
                    <div className="mudo pequeno" style={{ marginTop: 4 }}>{e.construtora || "Construtora não informada"}</div>
                  </div>
                  <span className={`chip ${corStatus(st)}`}>{st}</span>
                </div>

                {local && <div className="linha pequeno" style={{ gap: 6, color: "var(--texto2)" }}><Icone nome="predio" tamanho={15} /> {local}</div>}

                <div>
                  <div className="linha pequeno" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <span className="mudo">Andamento da obra</span>
                    <b>{st === "Pronto" ? "100%" : `${pct}%`}</b>
                  </div>
                  <div className="barra clara" aria-hidden="true"><span style={{ width: `${st === "Pronto" ? 100 : pct}%` }} /></div>
                </div>

                <div className="emp-stats">
                  <div><div className="r">Vendidas</div><div className="v">{e.unidades ?? 0}{e.total_unid ? <span className="mudo" style={{ fontSize: "0.75em" }}> / {e.total_unid}</span> : null}</div></div>
                  <div><div className="r">Vendido</div><div className="v">{brlCurto(e.vgv ?? 0)}</div></div>
                  <div><div className="r">Recebido</div><div className="v">{brlCurto(e.recebido ?? 0)}</div></div>
                </div>

                <div className="linha pequeno" style={{ gap: 6, color: "var(--texto2)" }}>
                  <Icone nome="chave" tamanho={15} /> Previsão de entrega: <b>{e.entrega ? mes(e.entrega) : "não informada"}</b>
                </div>
                {(e.tipologias || e.torres > 0 || e.andares > 0) && (
                  <div className="mudo pequeno">
                    {[e.torres ? `${e.torres} torre(s)` : "", e.andares ? `${e.andares} andares` : "", e.tipologias].filter(Boolean).join(" · ")}
                  </div>
                )}

                <div className="linha" style={{ marginTop: "auto", gap: 8 }}>
                  <button className="btn" style={{ flex: 1 }} onClick={() => navegar({ pagina: "pastas", caminho: ["empreendimentos", String(e.id)] })}>
                    <Icone nome="pasta" tamanho={16} /> Abrir pasta
                  </button>
                  <button className="btn" style={{ flex: 1 }} onClick={() => setEditando({ ...e })}>
                    <Icone nome="editarLapis" tamanho={16} /> Editar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="vazio">
          <strong>{lista.length ? "Nada encontrado" : "Nenhum empreendimento ainda"}</strong>
          {lista.length ? "Tente outra busca ou filtro." : "Eles também são criados automaticamente quando você cadastra uma venda."}
        </div>
      )}

      {editando && (
        <FormEmpreendimento
          valor={editando}
          aoMudar={setEditando}
          fechar={() => setEditando(null)}
          salvar={salvar}
          excluir={editando.id ? () => excluir(lista.find((x) => x.id === editando.id)!) : undefined}
        />
      )}
    </div>
  );
}

function FormEmpreendimento({ valor, aoMudar, fechar, salvar, excluir }: {
  valor: DadosEmpreendimento;
  aoMudar: (e: DadosEmpreendimento) => void;
  fechar: () => void;
  salvar: () => void;
  excluir?: () => void;
}) {
  const set = <K extends keyof DadosEmpreendimento>(k: K, v: DadosEmpreendimento[K]) => aoMudar({ ...valor, [k]: v });
  const num = (k: "torres" | "andares" | "total_unid" | "obra_pct", t: string, max = 99999) => set(k, Math.min(max, Math.max(0, parseInt(t.replace(/\D/g, "") || "0", 10))));

  async function mudarCep(texto: string) {
    const cep = mascaraCEP(texto);
    const base = { ...valor, cep };
    aoMudar(base);
    const achou = await buscarCEP(cep);
    if (achou) aoMudar({ ...base, endereco: base.endereco || achou.endereco, bairro: achou.bairro || base.bairro, cidade: achou.cidade || base.cidade, uf: achou.uf || base.uf });
  }

  return (
    <Modal titulo={valor.id ? valor.nome || "Editar empreendimento" : "Novo empreendimento"} subtitulo="Só o nome é obrigatório. O resto ajuda a ter tudo num lugar só." aoFechar={fechar} largura={1000}>
      <form style={{ display: "flex", flexDirection: "column", gap: 14 }} onSubmit={(ev) => { ev.preventDefault(); salvar(); }}>
        <div className="grade-4">
          <label className="campo compacto span-2">Nome<input autoFocus value={valor.nome} onChange={(e) => set("nome", e.target.value)} /></label>
          <label className="campo compacto">Construtora<input value={valor.construtora} onChange={(e) => set("construtora", e.target.value)} /></label>
          <label className="campo compacto">Contato da construtora<input value={valor.contato} onChange={(e) => set("contato", /^[\d\s()+-]*$/.test(e.target.value) ? mascaraTelefone(e.target.value) : e.target.value)} placeholder="Telefone ou nome" /></label>

          <div className="campo compacto span-2">
            Situação
            <Escolhas opcoes={STATUS} valor={valor.status || "Em obras"} aoMudar={(v) => aoMudar({ ...valor, status: v, obra_pct: v === "Pronto" ? 100 : valor.obra_pct })} rotulo="Situação da obra" />
          </div>
          <label className="campo compacto">Andamento da obra (%)<input inputMode="numeric" value={valor.obra_pct || ""} onChange={(e) => num("obra_pct", e.target.value, 100)} placeholder="0" /></label>
          <label className="campo compacto">
            Previsão de entrega
            <input type="month" value={valor.entrega} onChange={(e) => set("entrega", e.target.value)} />
          </label>
        </div>

        <div className="separador" />
        <p className="titulo-grupo">Localização</p>
        <div className="grade-4">
          <label className="campo compacto">CEP<input inputMode="numeric" value={valor.cep} onChange={(e) => mudarCep(e.target.value)} placeholder="00000-000" /></label>
          <label className="campo compacto span-3">Endereço<input value={valor.endereco} onChange={(e) => set("endereco", e.target.value)} placeholder="Rua e número" /></label>
          <label className="campo compacto span-2">Bairro<input value={valor.bairro} onChange={(e) => set("bairro", e.target.value)} /></label>
          <label className="campo compacto">Cidade<input value={valor.cidade} onChange={(e) => set("cidade", e.target.value)} /></label>
          <label className="campo compacto">
            UF
            <select value={valor.uf} onChange={(e) => set("uf", e.target.value)}>
              <option value="">—</option>
              {UFS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </label>
        </div>

        <div className="separador" />
        <p className="titulo-grupo">O prédio</p>
        <div className="grade-4">
          <label className="campo compacto">Torres<input inputMode="numeric" value={valor.torres || ""} onChange={(e) => num("torres", e.target.value)} placeholder="0" /></label>
          <label className="campo compacto">Andares<input inputMode="numeric" value={valor.andares || ""} onChange={(e) => num("andares", e.target.value)} placeholder="0" /></label>
          <label className="campo compacto">Total de unidades<input inputMode="numeric" value={valor.total_unid || ""} onChange={(e) => num("total_unid", e.target.value)} placeholder="0" /></label>
          <label className="campo compacto">Tipologias<input value={valor.tipologias} onChange={(e) => set("tipologias", e.target.value)} placeholder="2 e 3 quartos" /></label>
          <label className="campo compacto span-2">Lazer<input value={valor.lazer} onChange={(e) => set("lazer", e.target.value)} placeholder="Piscina, academia, salão de festas…" /></label>
          <label className="campo compacto span-2">Observações<input value={valor.observacoes} onChange={(e) => set("observacoes", e.target.value)} placeholder="Opcional" /></label>
        </div>

        <div className="acoes" style={{ justifyContent: "space-between", marginTop: 4 }}>
          {excluir ? <button type="button" className="btn btn-perigo" onClick={excluir}><Icone nome="lixo" tamanho={16} /> Excluir</button> : <span />}
          <span className="linha">
            <button type="button" className="btn" onClick={fechar}>Cancelar</button>
            <button type="submit" className="btn btn-primario">Salvar</button>
          </span>
        </div>
      </form>
    </Modal>
  );
}
