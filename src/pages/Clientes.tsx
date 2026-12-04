import { useEffect, useMemo, useState } from "react";
import { Cliente, excluirCliente, listarClientes, salvarCliente } from "../lib/db";
import { useSettings } from "../lib/settings";
import { Icone, Modal, mensagemErro, useFeedback } from "../components/ui";

const vazio = { nome: "", cpf: "", telefone: "", email: "", observacoes: "" };

export default function Clientes() {
  const { cfg } = useSettings();
  const { confirmar, avisar } = useFeedback();
  const [lista, setLista] = useState<Cliente[] | null>(null);
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<(typeof vazio & { id?: number }) | null>(null);

  const carregar = () => listarClientes().then(setLista);
  useEffect(() => {
    carregar();
  }, []);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (lista ?? []).filter((c) => !q || [c.nome, c.cpf, c.telefone, c.email].some((s) => s.toLowerCase().includes(q)));
  }, [lista, busca]);

  async function salvar() {
    if (!editando?.nome.trim()) {
      avisar("Informe o nome.", true);
      return;
    }
    try {
      await salvarCliente(editando);
      avisar(editando.id ? "Cliente atualizado" : "Cliente cadastrado");
      setEditando(null);
      carregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    }
  }

  async function excluir(c: Cliente) {
    if (cfg.confirmarExcluir) {
      const ok = await confirmar({
        titulo: `Excluir ${c.nome}?`,
        texto: c.vendas ? `Esse cliente aparece em ${c.vendas} venda(s). As vendas continuam, só sem o nome dele.` : "Não dá pra desfazer.",
        confirmar: "Excluir",
        perigo: true,
      });
      if (!ok) return;
    }
    await excluirCliente(c.id);
    avisar("Cliente excluído");
    setEditando(null);
    carregar();
  }

  if (!lista) return null;

  return (
    <div className="pagina">
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Clientes</h1>
          <p className="subtitulo">{lista.length === 1 ? "1 cliente" : `${lista.length} clientes`}</p>
        </div>
        <button className="btn btn-destaque" onClick={() => setEditando({ ...vazio })}>
          <Icone nome="mais" tamanho={18} traco={2.4} /> Novo cliente
        </button>
      </div>

      <label className="busca">
        <Icone nome="busca" tamanho={18} />
        <input type="search" placeholder="Buscar por nome, CPF, telefone ou e-mail" aria-label="Buscar clientes" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>

      {filtrados.length ? (
        <div className="rolagem-x">
          <div className="tabela" style={{ minWidth: 640 }}>
            <div className="cab" style={{ gridTemplateColumns: "minmax(0,2fr) 150px 160px 90px" }}>
              <span>Nome</span><span>CPF</span><span>Telefone</span><span className="direita">Vendas</span>
            </div>
            {filtrados.map((c) => (
              <div
                key={c.id}
                className="lin clicavel"
                role="button"
                tabIndex={0}
                style={{ gridTemplateColumns: "minmax(0,2fr) 150px 160px 90px" }}
                onClick={() => setEditando({ ...c })}
                onKeyDown={(e) => e.key === "Enter" && setEditando({ ...c })}
              >
                <span>
                  <b style={{ fontWeight: 600 }}>{c.nome}</b>
                  {c.email && <><br /><span className="mudo pequeno">{c.email}</span></>}
                </span>
                <span className="num">{c.cpf || "—"}</span>
                <span className="num">{c.telefone || "—"}</span>
                <span className="direita num">{c.vendas ?? 0}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="vazio">
          <strong>{lista.length ? "Nada encontrado" : "Nenhum cliente ainda"}</strong>
          {lista.length ? "Tente outra busca." : "Os compradores das vendas aparecem aqui automaticamente."}
        </div>
      )}

      {editando && (
        <Modal titulo={editando.id ? "Editar cliente" : "Novo cliente"} aoFechar={() => setEditando(null)}>
          <form
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
            onSubmit={(e) => {
              e.preventDefault();
              salvar();
            }}
          >
            <label className="campo">Nome completo<input autoFocus value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} /></label>
            <div className="grade">
              <label className="campo">CPF<input value={editando.cpf} onChange={(e) => setEditando({ ...editando, cpf: e.target.value })} placeholder="000.000.000-00" /></label>
              <label className="campo">Telefone<input type="tel" value={editando.telefone} onChange={(e) => setEditando({ ...editando, telefone: e.target.value })} placeholder="(00) 00000-0000" /></label>
            </div>
            <label className="campo">E-mail<input type="email" value={editando.email} onChange={(e) => setEditando({ ...editando, email: e.target.value })} /></label>
            <label className="campo">Observações<textarea value={editando.observacoes} onChange={(e) => setEditando({ ...editando, observacoes: e.target.value })} /></label>
            <div className="acoes" style={{ justifyContent: "space-between" }}>
              {editando.id ? (
                <button type="button" className="btn btn-perigo" onClick={() => excluir(editando as Cliente)}>Excluir</button>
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
