import { useEffect, useState } from "react";
import { Empreendimento, excluirEmpreendimento, listarEmpreendimentos, salvarEmpreendimento } from "../lib/db";
import { mes } from "../lib/format";
import { useSettings } from "../lib/settings";
import { Icone, Modal, mensagemErro, useFeedback } from "../components/ui";
import { FalhaCarregar } from "../components/telas";

const vazio = { nome: "", construtora: "", endereco: "", entrega: "" };

export default function Empreendimentos() {
  const { cfg } = useSettings();
  const { confirmar, avisar } = useFeedback();
  const [lista, setLista] = useState<Empreendimento[] | null>(null);
  const [editando, setEditando] = useState<(typeof vazio & { id?: number }) | null>(null);

  const [erro, setErro] = useState("");
  const carregar = () => listarEmpreendimentos().then(setLista).catch((e) => setErro(String(e)));
  useEffect(() => {
    carregar();
  }, []);

  async function salvar() {
    if (!editando?.nome.trim()) {
      avisar("Informe o nome do empreendimento.", true);
      return;
    }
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

  return (
    <div className="pagina">
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Empreendimentos</h1>
          <p className="subtitulo">{lista.length === 1 ? "1 empreendimento" : `${lista.length} empreendimentos`}</p>
        </div>
        <button className="btn btn-destaque" onClick={() => setEditando({ ...vazio })}>
          <Icone nome="mais" tamanho={18} traco={2.4} /> Novo empreendimento
        </button>
      </div>

      {lista.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
          {lista.map((e) => (
            <button
              key={e.id}
              className="cartao"
              style={{ textAlign: "left", display: "flex", flexDirection: "column", gap: 10, cursor: "pointer" }}
              onClick={() => setEditando({ id: e.id, nome: e.nome, construtora: e.construtora, endereco: e.endereco, entrega: e.entrega })}
            >
              <span className="linha" style={{ justifyContent: "space-between", width: "100%" }}>
                <Icone nome="predio" tamanho={24} cor="var(--ambar)" />
                <span className="tag tag-futura">{e.unidades === 1 ? "1 venda" : `${e.unidades ?? 0} vendas`}</span>
              </span>
              <span className="serif" style={{ fontSize: "1.3em" }}>{e.nome}</span>
              <span className="mudo pequeno">
                {e.construtora || "Construtora não informada"}
                {e.endereco && <><br />{e.endereco}</>}
              </span>
              <span className="pequeno" style={{ color: "var(--texto2)" }}>Entrega: <b>{mes(e.entrega)}</b></span>
            </button>
          ))}
        </div>
      ) : (
        <div className="vazio">
          <strong>Nenhum empreendimento ainda</strong>
          Eles também são criados automaticamente quando você cadastra uma venda.
        </div>
      )}

      {editando && (
        <Modal titulo={editando.id ? "Editar empreendimento" : "Novo empreendimento"} aoFechar={() => setEditando(null)}>
          <form
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
            onSubmit={(ev) => {
              ev.preventDefault();
              salvar();
            }}
          >
            <label className="campo">Nome<input autoFocus value={editando.nome} onChange={(ev) => setEditando({ ...editando, nome: ev.target.value })} /></label>
            <label className="campo">Construtora<input value={editando.construtora} onChange={(ev) => setEditando({ ...editando, construtora: ev.target.value })} /></label>
            <label className="campo">Endereço<input value={editando.endereco} onChange={(ev) => setEditando({ ...editando, endereco: ev.target.value })} /></label>
            <label className="campo">Entrega prevista<input type="month" value={editando.entrega} onChange={(ev) => setEditando({ ...editando, entrega: ev.target.value })} /></label>
            <div className="acoes" style={{ justifyContent: "space-between" }}>
              {editando.id ? (
                <button type="button" className="btn btn-perigo" onClick={() => excluir(lista.find((x) => x.id === editando.id)!)}>Excluir</button>
              ) : <span />}
              <span className="linha">
                <button type="button" className="btn" onClick={() => setEditando(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primario">Salvar</button>
              </span>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
