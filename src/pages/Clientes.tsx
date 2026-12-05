import { useEffect, useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Navegar } from "../App";
import { Cliente, clienteVazio, DadosCliente, excluirCliente, listarClientes, listarVendas, salvarCliente } from "../lib/db";
import { buscarCEP, cpfValido, ESTADOS_CIVIS, mascaraCEP, mascaraCPF, mascaraTelefone, UFS } from "../lib/documentos";
import { data } from "../lib/format";
import { useSettings } from "../lib/settings";
import { Icone, iniciais, Modal, mensagemErro, useFeedback } from "../components/ui";
import { FalhaCarregar } from "../components/telas";
import { useComprovante } from "../components/comprovante";

type Ordem = "nome" | "vendas" | "recentes";
type Filtro = "todos" | "com" | "sem";

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Clientes({ navegar }: { navegar: Navegar }) {
  const { cfg } = useSettings();
  const { confirmar, avisar } = useFeedback();
  const { gerar, gerando } = useComprovante();
  const [lista, setLista] = useState<Cliente[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("nome");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [editando, setEditando] = useState<DadosCliente | null>(null);
  const [erroCpf, setErroCpf] = useState("");

  const carregar = () => listarClientes().then(setLista).catch((e) => setErro(String(e)));
  useEffect(() => {
    carregar();
  }, []);

  const filtrados = useMemo(() => {
    const q = normal(busca.trim());
    const dig = busca.replace(/\D/g, "");
    const l = (lista ?? []).filter((c) => {
      if (filtro === "com" && !c.vendas) return false;
      if (filtro === "sem" && c.vendas) return false;
      if (!q) return true;
      return normal(`${c.nome} ${c.email} ${c.cidade}`).includes(q) || (dig.length >= 3 && `${c.cpf}${c.telefone}`.replace(/\D/g, "").includes(dig));
    });
    return l.sort((a, b) => (ordem === "vendas" ? (b.vendas ?? 0) - (a.vendas ?? 0) : ordem === "recentes" ? b.id - a.id : a.nome.localeCompare(b.nome, "pt-BR")));
  }, [lista, busca, ordem, filtro]);

  async function salvar() {
    if (!editando?.nome.trim()) return avisar("Informe o nome.", true);
    if (editando.cpf && !cpfValido(editando.cpf)) return setErroCpf("CPF inválido. Confira os números.");
    try {
      await salvarCliente(editando);
      avisar(editando.id ? "Cliente atualizado" : "Cliente cadastrado");
      setEditando(null);
      carregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    }
  }

  async function excluir(c: DadosCliente & { id: number }, vendas: number) {
    if (cfg.confirmarExcluir) {
      const ok = await confirmar({
        titulo: `Excluir ${c.nome}?`,
        texto: vendas ? `Esse cliente aparece em ${vendas} venda(s). As vendas continuam, só sem o nome dele.` : "Não dá pra desfazer.",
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

  const comVendas = lista.filter((c) => c.vendas).length;
  const semCpf = lista.filter((c) => !c.cpf).length;
  const colunas = "minmax(0, 2fr) 140px 200px minmax(0, 1fr) 70px 100px";
  const cab = (o: Ordem, rotulo: string) => (
    <button className={ordem === o ? "ativo" : ""} onClick={() => setOrdem(o)}>
      {rotulo} {ordem === o && <Icone nome="baixo" tamanho={12} traco={2.4} />}
    </button>
  );

  return (
    <div className="pagina larga">
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Clientes</h1>
          <p className="subtitulo">Todos os compradores, com os documentos e as vendas de cada um.</p>
        </div>
        <button className="btn btn-destaque" onClick={() => { setErroCpf(""); setEditando(clienteVazio()); }}>
          <Icone nome="mais" tamanho={18} traco={2.4} /> Novo cliente
        </button>
      </div>

      <div className="mini-resumo">
        <div><p className="rotulo">Clientes</p><p className="valor">{lista.length}</p></div>
        <div><p className="rotulo">Com vendas</p><p className="valor">{comVendas}</p></div>
        <div><p className="rotulo">Sem CPF cadastrado</p><p className="valor">{semCpf}</p></div>
      </div>

      <div className="linha" style={{ justifyContent: "space-between" }}>
        <label className="busca">
          <Icone nome="busca" tamanho={18} />
          <input type="search" placeholder="Buscar por nome, CPF, telefone, e-mail ou cidade" aria-label="Buscar clientes" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="pilulas" role="group" aria-label="Filtrar clientes">
          {(["todos", "com", "sem"] as Filtro[]).map((f) => (
            <button key={f} className={filtro === f ? "pilula ativo" : "pilula"} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
              {{ todos: "Todos", com: "Com vendas", sem: "Sem vendas" }[f]}
            </button>
          ))}
        </div>
      </div>

      {filtrados.length ? (
        <div className="rolagem-x">
          <div className="tabela2" style={{ minWidth: 860 }}>
            <div className="cab" style={{ gridTemplateColumns: colunas }}>
              {cab("nome", "Cliente")}
              <span>CPF</span>
              <span>Telefone</span>
              <span>Cidade</span>
              {cab("vendas", "Vendas")}
              <span />
            </div>
            {filtrados.map((c) => (
              <div
                key={c.id}
                className="lin"
                style={{ gridTemplateColumns: colunas }}
                role="button"
                tabIndex={0}
                onClick={() => { setErroCpf(""); setEditando({ ...c }); }}
                onKeyDown={(e) => e.key === "Enter" && setEditando({ ...c })}
              >
                <span className="pessoa">
                  <span className="iniciais">{iniciais(c.nome)}</span>
                  <span style={{ minWidth: 0 }}>
                    <span className="nome">{c.nome}</span>
                    <span className="sub">{c.email || [c.profissao, c.estado_civil].filter(Boolean).join(" · ") || "—"}</span>
                  </span>
                </span>
                <span className="num" style={{ whiteSpace: "nowrap" }}>{c.cpf || <span className="chip ambar">sem CPF</span>}</span>
                <span className="linha" style={{ gap: 6, flexWrap: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                  <span className="num" style={{ whiteSpace: "nowrap" }}>{c.telefone || "—"}</span>
                  {c.telefone.replace(/\D/g, "").length >= 10 && (
                    <button className="btn-fechar" title="Abrir no WhatsApp" aria-label={`WhatsApp de ${c.nome}`} onClick={() => openUrl(`https://wa.me/55${c.telefone.replace(/\D/g, "")}`).catch(() => {})}>
                      <Icone nome="telefone" tamanho={16} />
                    </button>
                  )}
                </span>
                <span className="mudo">{[c.cidade, c.uf].filter(Boolean).join("/") || "—"}</span>
                <span>{c.vendas ? <span className="chip escuro">{c.vendas}</span> : <span className="mudo">—</span>}</span>
                <span onClick={(e) => e.stopPropagation()} style={{ textAlign: "right" }}>
                  <button className="btn" style={{ minHeight: 36 }} onClick={() => navegar({ pagina: "pastas", caminho: ["clientes", String(c.id)] })}>
                    <Icone nome="pasta" tamanho={16} /> Pasta
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="vazio">
          <strong>{lista.length ? "Nada encontrado" : "Nenhum cliente ainda"}</strong>
          {lista.length ? "Tente outra busca ou filtro." : "Os compradores das vendas aparecem aqui automaticamente."}
        </div>
      )}

      {editando && (
        <FormCliente
          valor={editando}
          aoMudar={setEditando}
          erroCpf={erroCpf}
          fechar={() => setEditando(null)}
          salvar={salvar}
          excluir={editando.id ? () => excluir(editando as DadosCliente & { id: number }, lista.find((x) => x.id === editando.id)?.vendas ?? 0) : undefined}
          pdf={editando.id ? () => { const c = editando as Cliente; gerar(async () => (await import("../lib/comprovantes")).fichaCliente(c, await listarVendas(c.id))); } : undefined}
          pasta={editando.id ? () => navegar({ pagina: "pastas", caminho: ["clientes", String(editando.id)] }) : undefined}
          gerando={gerando}
        />
      )}
    </div>
  );
}

/** Formulário de cliente em quatro colunas: cabe na tela sem rolar. */
function FormCliente({ valor, aoMudar, erroCpf, fechar, salvar, excluir, pdf, pasta, gerando }: {
  valor: DadosCliente;
  aoMudar: (c: DadosCliente) => void;
  erroCpf: string;
  fechar: () => void;
  salvar: () => void;
  excluir?: () => void;
  pdf?: () => void;
  pasta?: () => void;
  gerando: boolean;
}) {
  const set = <K extends keyof DadosCliente>(k: K, v: DadosCliente[K]) => aoMudar({ ...valor, [k]: v });
  const cpfOk = valor.cpf.replace(/\D/g, "").length === 11 && cpfValido(valor.cpf);

  async function mudarCep(texto: string) {
    const cep = mascaraCEP(texto);
    const base = { ...valor, cep };
    aoMudar(base);
    const achou = await buscarCEP(cep);
    if (achou) aoMudar({ ...base, endereco: base.endereco || achou.endereco, bairro: achou.bairro || base.bairro, cidade: achou.cidade || base.cidade, uf: achou.uf || base.uf });
  }

  return (
    <Modal titulo={valor.id ? valor.nome || "Editar cliente" : "Novo cliente"} subtitulo={valor.id ? "Dados pessoais, contato e endereço" : "Preencha o que tiver. Só o nome é obrigatório."} aoFechar={fechar} largura={980}>
      <form
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        <p className="titulo-grupo">Dados pessoais</p>
        <div className="grade-4">
          <label className="campo compacto span-2">Nome completo<input autoFocus value={valor.nome} onChange={(e) => set("nome", e.target.value)} /></label>
          <label className="campo compacto">
            CPF
            <input inputMode="numeric" value={valor.cpf} onChange={(e) => set("cpf", mascaraCPF(e.target.value))} placeholder="000.000.000-00" aria-invalid={!!erroCpf} />
            {erroCpf ? <span className="erro">{erroCpf}</span> : cpfOk && <span className="pequeno" style={{ color: "var(--verde)", fontWeight: 400 }}>CPF válido</span>}
          </label>
          <label className="campo compacto">RG<input value={valor.rg} onChange={(e) => set("rg", e.target.value)} /></label>
          <label className="campo compacto">Nascimento<input type="date" value={valor.nascimento} onChange={(e) => set("nascimento", e.target.value)} /></label>
          <label className="campo compacto">
            Estado civil
            <select value={valor.estado_civil} onChange={(e) => set("estado_civil", e.target.value)}>
              <option value="">Selecione</option>
              {ESTADOS_CIVIS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className="campo compacto">Profissão<input value={valor.profissao} onChange={(e) => set("profissao", e.target.value)} /></label>
          <label className="campo compacto">Nacionalidade<input value={valor.nacionalidade} onChange={(e) => set("nacionalidade", e.target.value)} /></label>
        </div>

        <div className="separador" />
        <p className="titulo-grupo">Contato e endereço</p>
        <div className="grade-4">
          <label className="campo compacto">Telefone / WhatsApp<input type="tel" value={valor.telefone} onChange={(e) => set("telefone", mascaraTelefone(e.target.value))} placeholder="(00) 00000-0000" /></label>
          <label className="campo compacto span-2">E-mail<input type="email" value={valor.email} onChange={(e) => set("email", e.target.value)} /></label>
          <label className="campo compacto">CEP<input inputMode="numeric" value={valor.cep} onChange={(e) => mudarCep(e.target.value)} placeholder="00000-000" /></label>
          <label className="campo compacto span-2">Endereço<input value={valor.endereco} onChange={(e) => set("endereco", e.target.value)} placeholder="Rua, número e complemento" /></label>
          <label className="campo compacto">Bairro<input value={valor.bairro} onChange={(e) => set("bairro", e.target.value)} /></label>
          <div className="grade-2" style={{ gridTemplateColumns: "minmax(0, 1fr) 76px", gap: 10 }}>
            <label className="campo compacto">Cidade<input value={valor.cidade} onChange={(e) => set("cidade", e.target.value)} /></label>
            <label className="campo compacto">
              UF
              <select value={valor.uf} onChange={(e) => set("uf", e.target.value)}>
                <option value="">—</option>
                {UFS.map((u) => <option key={u}>{u}</option>)}
              </select>
            </label>
          </div>
          <label className="campo compacto" style={{ gridColumn: "1 / -1" }}>Observações<textarea value={valor.observacoes} onChange={(e) => set("observacoes", e.target.value)} placeholder="Opcional" /></label>
        </div>

        <div className="acoes" style={{ justifyContent: "space-between", marginTop: 4 }}>
          <span className="linha">
            {excluir && <button type="button" className="btn btn-perigo" onClick={excluir}><Icone nome="lixo" tamanho={16} /> Excluir</button>}
            {pdf && <button type="button" className="btn" disabled={gerando} onClick={pdf}><Icone nome="pdf" tamanho={16} /> {gerando ? "Gerando…" : "Ficha em PDF"}</button>}
            {pasta && <button type="button" className="btn" onClick={pasta}><Icone nome="pasta" tamanho={16} /> Abrir pasta</button>}
          </span>
          <span className="linha">
            <button type="button" className="btn" onClick={fechar}>Cancelar</button>
            <button type="submit" className="btn btn-primario">Salvar</button>
          </span>
        </div>
        {valor.id && "criado_em" in valor && <span className="mudo pequeno">Cadastrado em {data(String((valor as unknown as { criado_em: string }).criado_em).slice(0, 10))}</span>}
      </form>
    </Modal>
  );
}
