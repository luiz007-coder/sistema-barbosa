import { useEffect, useMemo, useState } from "react";
import { Cliente, clienteVazio, DadosCliente, excluirCliente, listarClientes, listarVendas, salvarCliente } from "../lib/db";
import { useComprovante } from "../components/comprovante";
import { buscarCEP, cpfValido, ESTADOS_CIVIS, mascaraCEP, mascaraCPF, mascaraTelefone, UFS } from "../lib/documentos";
import { useSettings } from "../lib/settings";
import { Icone, Modal, mensagemErro, useFeedback } from "../components/ui";
import { FalhaCarregar } from "../components/telas";


export default function Clientes() {
  const { cfg } = useSettings();
  const { confirmar, avisar } = useFeedback();
  const [lista, setLista] = useState<Cliente[] | null>(null);
  const [busca, setBusca] = useState("");
  const { gerar, gerando } = useComprovante();
  const [editando, setEditando] = useState<DadosCliente | null>(null);

  const [erro, setErro] = useState("");
  const carregar = () => listarClientes().then(setLista).catch((e) => setErro(String(e)));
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
    if (editando.cpf && !cpfValido(editando.cpf)) {
      avisar("CPF inválido. Confira os números.", true);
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

  if (erro) return <FalhaCarregar erro={erro} />;
  if (!lista) return null;

  return (
    <div className="pagina">
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Clientes</h1>
          <p className="subtitulo">{lista.length === 1 ? "1 cliente" : `${lista.length} clientes`}</p>
        </div>
        <button className="btn btn-destaque" onClick={() => setEditando(clienteVazio())}>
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
              <label className="campo">CPF<input inputMode="numeric" value={editando.cpf} onChange={(e) => setEditando({ ...editando, cpf: mascaraCPF(e.target.value) })} placeholder="000.000.000-00" /></label>
              <label className="campo">RG<input value={editando.rg} onChange={(e) => setEditando({ ...editando, rg: e.target.value })} /></label>
              <label className="campo">Nascimento<input type="date" value={editando.nascimento} onChange={(e) => setEditando({ ...editando, nascimento: e.target.value })} /></label>
              <label className="campo">
                Estado civil
                <select value={editando.estado_civil} onChange={(e) => setEditando({ ...editando, estado_civil: e.target.value })}>
                  <option value="">Selecione</option>
                  {ESTADOS_CIVIS.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
              <label className="campo">Profissão<input value={editando.profissao} onChange={(e) => setEditando({ ...editando, profissao: e.target.value })} /></label>
              <label className="campo">Nacionalidade<input value={editando.nacionalidade} onChange={(e) => setEditando({ ...editando, nacionalidade: e.target.value })} /></label>
              <label className="campo">Telefone<input type="tel" value={editando.telefone} onChange={(e) => setEditando({ ...editando, telefone: mascaraTelefone(e.target.value) })} placeholder="(00) 00000-0000" /></label>
              <label className="campo">E-mail<input type="email" value={editando.email} onChange={(e) => setEditando({ ...editando, email: e.target.value })} /></label>
              <label className="campo">
                CEP
                <input
                  inputMode="numeric"
                  value={editando.cep}
                  placeholder="00000-000"
                  onChange={async (e) => {
                    const cep = mascaraCEP(e.target.value);
                    const base = { ...editando, cep };
                    setEditando(base);
                    const achou = await buscarCEP(cep);
                    if (achou) setEditando({ ...base, endereco: base.endereco || achou.endereco, bairro: achou.bairro || base.bairro, cidade: achou.cidade || base.cidade, uf: achou.uf || base.uf });
                  }}
                />
              </label>
              <label className="campo">Bairro<input value={editando.bairro} onChange={(e) => setEditando({ ...editando, bairro: e.target.value })} /></label>
            </div>
            <label className="campo">Endereço<input value={editando.endereco} onChange={(e) => setEditando({ ...editando, endereco: e.target.value })} placeholder="Rua, número e complemento" /></label>
            <div className="grade">
              <label className="campo">Cidade<input value={editando.cidade} onChange={(e) => setEditando({ ...editando, cidade: e.target.value })} /></label>
              <label className="campo">
                UF
                <select value={editando.uf} onChange={(e) => setEditando({ ...editando, uf: e.target.value })}>
                  <option value="">—</option>
                  {UFS.map((u) => <option key={u}>{u}</option>)}
                </select>
              </label>
            </div>
            <label className="campo">Observações<textarea value={editando.observacoes} onChange={(e) => setEditando({ ...editando, observacoes: e.target.value })} /></label>
            <div className="acoes" style={{ justifyContent: "space-between" }}>
              {editando.id ? (
                <span className="linha">
                  <button type="button" className="btn btn-perigo" onClick={() => excluir(editando as Cliente)}>Excluir</button>
                  <button
                    type="button"
                    className="btn"
                    disabled={gerando}
                    onClick={() => {
                      const c = editando as Cliente;
                      gerar(async () => (await import("../lib/comprovantes")).fichaCliente(c, await listarVendas(c.id)));
                    }}
                  >
                    {gerando ? "Gerando…" : "Ficha em PDF"}
                  </button>
                </span>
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
