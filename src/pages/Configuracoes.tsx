import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion, getTauriVersion } from "@tauri-apps/api/app";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { disable as desligarAutostart, enable as ligarAutostart, isEnabled as autostartLigado } from "@tauri-apps/plugin-autostart";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { relaunch } from "@tauri-apps/plugin-process";
import { contagens, exportarTudo, importarTudo, lancamentosCSV } from "../lib/db";
import { bytes, dataHora, hojeISO } from "../lib/format";
import { Configuracoes as Cfg, ESTILOS_LETRA, EstiloLetra, hashSenha, useSettings } from "../lib/settings";
import { apagarTudo, BackupInfo, fazerBackup, listarBackups, restaurarBackup } from "../lib/servicos";
import { AUTOR, PLANILHA_PROBLEMAS_CHAVE, PLANILHA_PROBLEMAS_URL } from "../config";
import { Icone, Modal, mensagemErro, Opcao, Segmentado, Switch, useFeedback } from "../components/ui";

const SECOES = {
  conta: "Conta",
  aparencia: "Aparência",
  seguranca: "Segurança",
  notificacoes: "Notificações",
  regional: "Idioma e região",
  sistema: "Sistema",
  sobre: "Sobre",
} as const;
type Secao = keyof typeof SECOES;

interface Props {
  secaoInicial?: string;
  abrirNovidades: () => void;
  verificarAtualizacao: () => void;
}

export default function Configuracoes({ secaoInicial, abrirNovidades, verificarAtualizacao }: Props) {
  const [secao, setSecao] = useState<Secao>((secaoInicial as Secao) in SECOES ? (secaoInicial as Secao) : "conta");
  return (
    <div className="pagina larga">
      <h1 className="titulo">Configurações</h1>
      <div className="config">
        <nav className="config-menu" aria-label="Seções">
          {(Object.keys(SECOES) as Secao[]).map((s) => (
            <button key={s} className={secao === s ? "ativo" : ""} aria-current={secao === s ? "page" : undefined} onClick={() => setSecao(s)}>
              {SECOES[s]}
            </button>
          ))}
        </nav>
        <div className="config-corpo">
          <h2 className="secao" style={{ fontSize: "1.6em", marginBottom: -12 }}>{SECOES[secao]}</h2>
          {secao === "conta" && <Conta />}
          {secao === "aparencia" && <Aparencia />}
          {secao === "seguranca" && <Seguranca />}
          {secao === "notificacoes" && <Notificacoes />}
          {secao === "regional" && <Regional />}
          {secao === "sistema" && <Sistema />}
          {secao === "sobre" && <Sobre abrirNovidades={abrirNovidades} verificarAtualizacao={verificarAtualizacao} />}
        </div>
      </div>
    </div>
  );
}

const Grupo = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section style={{ display: "flex", flexDirection: "column" }}>
    <h3 className="grupo">{titulo}</h3>
    {children}
  </section>
);

// ---------------- Conta ----------------

function Conta() {
  const { cfg, set, setVarios } = useSettings();
  const { avisar, confirmar } = useFeedback();
  const [perfil, setPerfil] = useState({ nome: cfg.nome, apelido: cfg.apelido, telefone: cfg.telefone, email: cfg.email });
  const [fazendo, setFazendo] = useState(false);
  const [restaurar, setRestaurar] = useState<BackupInfo[] | null>(null);
  const [exportar, setExportar] = useState(false);
  const [espaco, setEspaco] = useState<{ db_bytes: number; backups_bytes: number; disco_livre?: number; disco_total?: number } | null>(null);

  useEffect(() => {
    invoke<{ db_bytes: number; backups_bytes: number; disco_livre?: number; disco_total?: number }>("storage_info", { backupDir: cfg.backupPasta }).then(setEspaco).catch(() => {});
  }, [cfg.backupPasta, cfg.ultimoBackup]);

  const alterado = perfil.nome !== cfg.nome || perfil.apelido !== cfg.apelido || perfil.telefone !== cfg.telefone || perfil.email !== cfg.email;

  async function backupAgora() {
    setFazendo(true);
    try {
      await fazerBackup(cfg.backupPasta, cfg.backupManter);
      await set("ultimoBackup", new Date().toISOString());
      avisar("Backup feito");
    } catch (e) {
      avisar("Não consegui fazer o backup: " + mensagemErro(e), true);
    }
    setFazendo(false);
  }

  async function escolherPasta() {
    const p = await open({ directory: true, title: "Escolha a pasta dos backups", defaultPath: cfg.backupPasta || undefined });
    if (typeof p === "string") {
      await set("backupPasta", p);
      avisar("Pasta dos backups alterada");
    }
  }

  async function confirmarRestauracao(caminho: string) {
    const ok = await confirmar({
      titulo: "Restaurar este backup?",
      texto: "Os dados atuais serão trocados pelos do backup e o app vai reiniciar. Se quiser garantir, faça um backup agora antes.",
      confirmar: "Restaurar e reiniciar",
      perigo: true,
    });
    if (!ok) return;
    try {
      await restaurarBackup(caminho);
    } catch (e) {
      avisar("Não consegui restaurar: " + mensagemErro(e), true);
    }
  }

  async function exportarComo(tipo: "csv" | "json") {
    setExportar(false);
    const nome = `sistema-barbosa-${hojeISO()}.${tipo}`;
    const destino = await save({
      title: "Salvar exportação",
      defaultPath: nome,
      filters: tipo === "csv" ? [{ name: "Planilha (CSV)", extensions: ["csv"] }] : [{ name: "Arquivo completo (JSON)", extensions: ["json"] }],
    });
    if (!destino) return;
    try {
      const conteudo = tipo === "csv" ? await lancamentosCSV() : JSON.stringify(await exportarTudo(), null, 2);
      await invoke("write_text_file", { path: destino, contents: conteudo });
      avisar("Arquivo exportado");
    } catch (e) {
      avisar(mensagemErro(e), true);
    }
  }

  async function importar() {
    const arq = await open({ title: "Escolha o arquivo exportado", filters: [{ name: "Arquivo do Sistema Barbosa (JSON)", extensions: ["json"] }] });
    if (typeof arq !== "string") return;
    const ok = await confirmar({
      titulo: "Importar este arquivo?",
      texto: "Todos os dados atuais serão substituídos pelos do arquivo. Faça um backup antes se tiver dúvida.",
      confirmar: "Importar",
      perigo: true,
    });
    if (!ok) return;
    try {
      const texto = await invoke<string>("read_text_file", { path: arq });
      await importarTudo(JSON.parse(texto));
      avisar("Dados importados");
      setTimeout(() => window.location.reload(), 800);
    } catch (e) {
      avisar("Não consegui importar: " + mensagemErro(e), true);
    }
  }

  async function apagar() {
    const ok = await confirmar({
      titulo: "Apagar TODOS os dados?",
      texto: "Vendas, clientes, empreendimentos e pagamentos serão apagados deste computador. Os arquivos de backup não são apagados. Não dá pra desfazer.",
      confirmar: "Apagar tudo",
      perigo: true,
    });
    if (!ok) return;
    const certeza = await confirmar({ titulo: "Tem certeza mesmo?", texto: "Última confirmação. O app vai reiniciar vazio.", confirmar: "Sim, apagar", perigo: true });
    if (certeza) await apagarTudo();
  }

  const inicial = (cfg.apelido || cfg.nome || "B").trim()[0]?.toUpperCase();

  return (
    <>
      <div className="cartao linha" style={{ gap: 18 }}>
        <span className="avatar" style={{ width: 64, height: 64, fontSize: 28, fontFamily: "var(--serif)" }} aria-hidden="true">{inicial}</span>
        <span style={{ flexGrow: 1 }}>
          <span style={{ fontWeight: 600, fontSize: "1.1em" }}>{cfg.nome || "Seu nome"}</span>
          {(cfg.telefone || cfg.email) && <><br /><span className="mudo pequeno">{[cfg.telefone, cfg.email].filter(Boolean).join(" · ")}</span></>}
        </span>
      </div>

      <Grupo titulo="Dados pessoais">
        <Opcao titulo="Nome completo"><input type="text" value={perfil.nome} onChange={(e) => setPerfil({ ...perfil, nome: e.target.value })} aria-label="Nome completo" /></Opcao>
        <Opcao titulo="Como quer ser chamado" desc="Aparece na tela inicial"><input type="text" value={perfil.apelido} onChange={(e) => setPerfil({ ...perfil, apelido: e.target.value })} aria-label="Como quer ser chamado" /></Opcao>
        <Opcao titulo="Telefone"><input type="tel" value={perfil.telefone} placeholder="(00) 00000-0000" onChange={(e) => setPerfil({ ...perfil, telefone: e.target.value })} aria-label="Telefone" /></Opcao>
        <Opcao titulo="E-mail"><input type="email" value={perfil.email} placeholder="nome@email.com" onChange={(e) => setPerfil({ ...perfil, email: e.target.value })} aria-label="E-mail" /></Opcao>
        <div style={{ paddingTop: 16 }}>
          <button
            className="btn btn-primario"
            disabled={!alterado}
            onClick={async () => {
              await setVarios(perfil);
              avisar("Dados salvos");
            }}
          >
            Salvar alterações
          </button>
        </div>
      </Grupo>

      <Grupo titulo="Backups">
        <Opcao titulo="Backup automático" desc="Guarda uma cópia sem você precisar lembrar">
          <Switch rotulo="Backup automático" ligado={cfg.backupAuto} aoMudar={(v) => set("backupAuto", v)} />
        </Opcao>
        <Opcao titulo="Frequência">
          <select value={cfg.backupFrequencia} onChange={(e) => set("backupFrequencia", e.target.value as Cfg["backupFrequencia"])} disabled={!cfg.backupAuto} aria-label="Frequência">
            <option value="diario">Todo dia</option>
            <option value="semanal">Toda semana</option>
            <option value="mensal">Todo mês</option>
          </select>
        </Opcao>
        <Opcao titulo="Manter os últimos" desc="Os mais antigos são apagados sozinhos">
          <select value={cfg.backupManter} onChange={(e) => set("backupManter", Number(e.target.value))} aria-label="Quantidade de backups">
            <option value={7}>7 backups</option>
            <option value={15}>15 backups</option>
            <option value={30}>30 backups</option>
          </select>
        </Opcao>
        <Opcao titulo="Pasta dos backups" desc={<span style={{ wordBreak: "break-all" }}>{cfg.backupPasta || "Não definida"}</span>}>
          <button className="btn" onClick={escolherPasta}>Alterar pasta</button>
        </Opcao>
        <Opcao titulo="Último backup" desc={cfg.ultimoBackup ? dataHora(new Date(cfg.ultimoBackup)) : "Nenhum backup feito ainda"}>
          <button className="btn btn-primario" disabled={fazendo || !cfg.backupPasta} onClick={backupAgora}>{fazendo ? "Fazendo…" : "Fazer backup agora"}</button>
        </Opcao>
        <Opcao titulo="Restaurar um backup" desc="Volta os dados para uma data anterior">
          <button className="btn" onClick={async () => setRestaurar(await listarBackups(cfg.backupPasta).catch(() => []))}>Escolher backup…</button>
        </Opcao>
      </Grupo>

      <Grupo titulo="Seus dados">
        <Opcao titulo="Exportar dados" desc="Planilha (CSV) ou arquivo completo (JSON)"><button className="btn" onClick={() => setExportar(true)}>Exportar</button></Opcao>
        <Opcao titulo="Importar dados" desc="Traz os dados de um arquivo completo (JSON) exportado antes"><button className="btn" onClick={importar}>Importar</button></Opcao>
        <Opcao titulo="Comprovantes em PDF" desc="Recibos, espelhos, extratos e declarações gerados pelo app">
          <button
            className="btn"
            onClick={async () => {
              try {
                const pasta = await invoke<string>("caminho_comprovantes");
                await openPath(pasta);
              } catch (e) {
                avisar(mensagemErro(e), true);
              }
            }}
          >
            Abrir pasta
          </button>
        </Opcao>
        <Opcao titulo="Corretagem nos PDFs" desc="Mostra o valor da corretagem no espelho, na proposta e na relação de vendas">
          <Switch rotulo="Corretagem nos PDFs" ligado={cfg.corretagemNoPdf} aoMudar={(v) => set("corretagemNoPdf", v)} />
        </Opcao>
        <Opcao titulo="Espaço usado" desc="Banco de dados e backups">
          <span style={{ color: "var(--texto2)", fontWeight: 500 }}>{espaco ? `${bytes(espaco.db_bytes)} + ${bytes(espaco.backups_bytes)} em backups` : "—"}</span>
        </Opcao>
        {!!espaco?.disco_total && (
          <Opcao titulo="Espaço no computador" desc={`${bytes(espaco.disco_livre ?? 0)} livres de ${bytes(espaco.disco_total)}`}>
            <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 220 }}>
              <span className="barra clara" style={{ flex: 1 }} aria-hidden="true">
                <span style={{ width: `${Math.round((1 - (espaco.disco_livre ?? 0) / espaco.disco_total) * 100)}%`, background: (espaco.disco_livre ?? 0) / espaco.disco_total < 0.1 ? "var(--vermelho)" : undefined }} />
              </span>
              <span className="num pequeno" style={{ color: "var(--texto2)", fontWeight: 500, whiteSpace: "nowrap" }}>{Math.round((1 - (espaco.disco_livre ?? 0) / espaco.disco_total) * 100)}% usado</span>
            </span>
          </Opcao>
        )}
        <div className="perigo-box" style={{ marginTop: 16 }}>
          <span><b style={{ color: "var(--vermelho)" }}>Apagar todos os dados</b><br /><span className="mudo pequeno">Não dá pra desfazer. Faça um backup antes.</span></span>
          <button className="btn btn-perigo" onClick={apagar}>Apagar tudo…</button>
        </div>
      </Grupo>

      {exportar && (
        <Modal titulo="Exportar dados" aoFechar={() => setExportar(false)}>
          <button className="cartao" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => exportarComo("csv")}>
            <b>Planilha (CSV)</b><br /><span className="mudo pequeno">Todos os pagamentos, abre no Excel ou Google Planilhas.</span>
          </button>
          <button className="cartao" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => exportarComo("json")}>
            <b>Arquivo completo (JSON)</b><br /><span className="mudo pequeno">Tudo do app. Serve para importar em outro computador.</span>
          </button>
          <div className="acoes"><button className="btn" onClick={() => setExportar(false)}>Cancelar</button></div>
        </Modal>
      )}

      {restaurar && (
        <Modal titulo="Restaurar backup" aoFechar={() => setRestaurar(null)}>
          {restaurar.length ? (
            <div className="tabela">
              {restaurar.map((b) => (
                <div key={b.path} className="lin" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
                  <span>{dataHora(new Date(b.modified * 1000))}<br /><span className="mudo pequeno">{bytes(b.size)}</span></span>
                  <button className="btn" onClick={() => confirmarRestauracao(b.path)}>Restaurar</button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mudo" style={{ margin: 0 }}>Nenhum backup encontrado na pasta escolhida.</p>
          )}
          <div className="acoes" style={{ justifyContent: "space-between" }}>
            <button
              className="btn-link"
              onClick={async () => {
                const arq = await open({ title: "Escolha um arquivo de backup", filters: [{ name: "Backup do Sistema Barbosa", extensions: ["db"] }] });
                if (typeof arq === "string") confirmarRestauracao(arq);
              }}
            >
              Escolher outro arquivo…
            </button>
            <button className="btn" onClick={() => setRestaurar(null)}>Fechar</button>
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------------- Aparência ----------------

function Aparencia() {
  const { cfg, set } = useSettings();
  return (
    <>
      <Grupo titulo="Leitura">
        <Opcao titulo="Tamanho da letra" desc="Muda o app inteiro na hora">
          <Segmentado
            rotulo="Tamanho da letra"
            valor={cfg.tamanhoLetra}
            opcoes={[{ valor: "normal", rotulo: "Normal" }, { valor: "grande", rotulo: "Grande" }, { valor: "extra", rotulo: "Extra grande" }]}
            aoMudar={(v) => set("tamanhoLetra", v)}
          />
        </Opcao>
      </Grupo>
      <Grupo titulo="Estilo da letra">
        <div className="estilos-letra" role="radiogroup" aria-label="Estilo da letra">
          {(Object.keys(ESTILOS_LETRA) as EstiloLetra[]).map((k) => {
            const e = ESTILOS_LETRA[k];
            return (
              <button key={k} type="button" role="radio" aria-checked={cfg.fonte === k} className={cfg.fonte === k ? "estilo ativo" : "estilo"} onClick={() => set("fonte", k)}>
                <span className="amostra" style={{ fontFamily: e.titulo }}>Aa</span>
                <span style={{ fontFamily: e.texto, minWidth: 0 }}>
                  <b style={{ fontFamily: e.titulo, fontWeight: 500 }}>{e.nome}</b>
                  <span className="mudo pequeno" style={{ display: "block" }}>{e.desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Grupo>
      <Grupo titulo="Botões das parcelas">
        <Opcao titulo="Editar, recibo e desfazer" desc="Como aparecem na lista de pagamentos">
          <Segmentado
            rotulo="Botões das parcelas"
            valor={cfg.acoesParcela}
            opcoes={[{ valor: "icones", rotulo: "Ícones" }, { valor: "texto", rotulo: "Texto" }]}
            aoMudar={(v) => set("acoesParcela", v)}
          />
        </Opcao>
      </Grupo>
      <Grupo titulo="Conforto">
        <Opcao titulo="Alto contraste" desc="Cores mais fortes, mais fácil de ler">
          <Switch rotulo="Alto contraste" ligado={cfg.altoContraste} aoMudar={(v) => set("altoContraste", v)} />
        </Opcao>
        <Opcao titulo="Reduzir animações">
          <Switch rotulo="Reduzir animações" ligado={cfg.reduzirAnimacoes} aoMudar={(v) => set("reduzirAnimacoes", v)} />
        </Opcao>
      </Grupo>
      <Grupo titulo="Tema">
        <Opcao titulo="Aparência">
          <Segmentado
            rotulo="Tema"
            valor={cfg.tema}
            opcoes={[{ valor: "claro", rotulo: "Claro" }, { valor: "escuro", rotulo: "Escuro" }, { valor: "sistema", rotulo: "Igual ao Windows" }]}
            aoMudar={(v) => set("tema", v)}
          />
        </Opcao>
      </Grupo>
    </>
  );
}

// ---------------- Segurança ----------------

function Seguranca() {
  const { cfg, set, setVarios } = useSettings();
  const { avisar, confirmar } = useFeedback();
  const [modal, setModal] = useState<null | "criar" | "trocar" | "dica">(null);

  async function desligarSenha() {
    const ok = await confirmar({ titulo: "Desligar a senha?", texto: "O app vai abrir direto, sem pedir senha.", confirmar: "Desligar" });
    if (ok) {
      await setVarios({ senhaAtiva: false, senhaHash: "", senhaDica: "" });
      avisar("Senha desligada");
    }
  }

  return (
    <>
      <Grupo titulo="Acesso">
        <Opcao titulo="Pedir senha ao abrir">
          <Switch rotulo="Pedir senha ao abrir" ligado={cfg.senhaAtiva} aoMudar={(v) => (v ? setModal("criar") : desligarSenha())} />
        </Opcao>
        <Opcao titulo="Bloquear quando parado" desc="Pede a senha de novo depois de um tempo sem mexer">
          <select value={cfg.bloqueioMinutos} disabled={!cfg.senhaAtiva} onChange={(e) => set("bloqueioMinutos", Number(e.target.value))} aria-label="Bloquear quando parado">
            <option value={10}>Após 10 minutos</option>
            <option value={30}>Após 30 minutos</option>
            <option value={0}>Nunca</option>
          </select>
        </Opcao>
        <Opcao titulo="Senha"><button className="btn" disabled={!cfg.senhaAtiva} onClick={() => setModal("trocar")}>Trocar senha</button></Opcao>
        <Opcao titulo="Dica de senha" desc={cfg.senhaDica ? "Dica cadastrada" : "Aparece se você esquecer a senha"}>
          <button className="btn" disabled={!cfg.senhaAtiva} onClick={() => setModal("dica")}>{cfg.senhaDica ? "Alterar dica" : "Criar dica"}</button>
        </Opcao>
      </Grupo>
      <Grupo titulo="Proteção">
        <Opcao titulo="Confirmar antes de excluir" desc="Evita apagar algo sem querer">
          <Switch rotulo="Confirmar antes de excluir" ligado={cfg.confirmarExcluir} aoMudar={(v) => set("confirmarExcluir", v)} />
        </Opcao>
      </Grupo>
      {modal && <ModalSenha modo={modal} fechar={() => setModal(null)} />}
    </>
  );
}

function ModalSenha({ modo, fechar }: { modo: "criar" | "trocar" | "dica"; fechar: () => void }) {
  const { cfg, setVarios } = useSettings();
  const { avisar } = useFeedback();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [repetir, setRepetir] = useState("");
  const [dica, setDica] = useState(cfg.senhaDica);
  const [erro, setErro] = useState("");

  async function salvar() {
    if (modo === "dica") {
      await setVarios({ senhaDica: dica.trim() });
      avisar("Dica salva");
      return fechar();
    }
    if (modo === "trocar" && (await hashSenha(atual)) !== cfg.senhaHash) return setErro("A senha atual está errada.");
    if (nova.length < 4) return setErro("Use pelo menos 4 caracteres.");
    if (nova !== repetir) return setErro("As duas senhas não são iguais.");
    await setVarios({ senhaAtiva: true, senhaHash: await hashSenha(nova), ...(modo === "criar" ? { senhaDica: dica.trim(), bloqueioMinutos: cfg.bloqueioMinutos || 10 } : {}) });
    avisar(modo === "criar" ? "Senha criada" : "Senha trocada");
    fechar();
  }

  const titulo = { criar: "Criar senha", trocar: "Trocar senha", dica: "Dica de senha" }[modo];
  return (
    <Modal titulo={titulo} aoFechar={fechar}>
      <form
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        {modo === "trocar" && <label className="campo">Senha atual<input type="password" autoFocus value={atual} onChange={(e) => setAtual(e.target.value)} /></label>}
        {modo !== "dica" && (
          <>
            <label className="campo">Nova senha<input type="password" autoFocus={modo === "criar"} value={nova} onChange={(e) => setNova(e.target.value)} /></label>
            <label className="campo">Repita a nova senha<input type="password" value={repetir} onChange={(e) => setRepetir(e.target.value)} /></label>
          </>
        )}
        {modo !== "trocar" && (
          <label className="campo">
            Dica (opcional)
            <input value={dica} autoFocus={modo === "dica"} onChange={(e) => setDica(e.target.value)} placeholder="Algo que só você entende" />
          </label>
        )}
        {erro && <span style={{ color: "var(--vermelho)" }}>{erro}</span>}
        {modo === "criar" && <p className="mudo pequeno" style={{ margin: 0 }}>Se esquecer a senha, a dica aparece na tela de entrada.</p>}
        <div className="acoes">
          <button type="button" className="btn" onClick={fechar}>Cancelar</button>
          <button type="submit" className="btn btn-primario">Salvar</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------- Notificações ----------------

function Notificacoes() {
  const { cfg, set } = useSettings();
  const { avisar } = useFeedback();
  return (
    <>
      <Grupo titulo="Pagamentos">
        <Opcao titulo="Avisar parcelas a vencer" desc="O aviso aparece quando você abre o app">
          <select value={cfg.avisoDiasAntes} onChange={(e) => set("avisoDiasAntes", Number(e.target.value))} aria-label="Avisar parcelas a vencer">
            <option value={7}>7 dias antes</option>
            <option value={3}>3 dias antes</option>
            <option value={1}>1 dia antes</option>
            <option value={0}>No dia</option>
            <option value={-1}>Não avisar</option>
          </select>
        </Opcao>
        <Opcao titulo="Avisar parcelas atrasadas">
          <Switch rotulo="Avisar parcelas atrasadas" ligado={cfg.avisarAtrasadas} aoMudar={(v) => set("avisarAtrasadas", v)} />
        </Opcao>
      </Grupo>
      <Grupo titulo="Avisos">
        <Opcao titulo="Tocar som nos avisos">
          <Switch rotulo="Tocar som nos avisos" ligado={cfg.somAvisos} aoMudar={(v) => set("somAvisos", v)} />
        </Opcao>
        <Opcao titulo="Testar aviso" desc="Mostra um aviso de exemplo agora">
          <button
            className="btn"
            onClick={async () => {
              let ok = await isPermissionGranted();
              if (!ok) ok = (await requestPermission()) === "granted";
              if (!ok) return avisar("O Windows bloqueou os avisos do app. Libere em Configurações do Windows › Notificações.", true);
              sendNotification({ title: "Sistema Barbosa", body: "Assim vão aparecer os avisos de pagamento.", ...(cfg.somAvisos ? { sound: "default" } : {}) });
            }}
          >
            Testar
          </button>
        </Opcao>
      </Grupo>
    </>
  );
}

// ---------------- Idioma e região ----------------

function Regional() {
  const { cfg, set } = useSettings();
  return (
    <Grupo titulo="Formato">
      <Opcao titulo="Idioma"><select disabled aria-label="Idioma"><option>Português (Brasil)</option></select></Opcao>
      <Opcao titulo="Moeda"><select disabled aria-label="Moeda"><option>Real (R$ 1.234,56)</option></select></Opcao>
      <Opcao titulo="Formato de data">
        <select value={cfg.formatoData} onChange={(e) => set("formatoData", e.target.value as Cfg["formatoData"])} aria-label="Formato de data">
          <option value="curto">04/12/2026</option>
          <option value="extenso">4 de dez. de 2026</option>
        </select>
      </Opcao>
    </Grupo>
  );
}

// ---------------- Sistema ----------------

function Sistema() {
  const { cfg, set } = useSettings();
  const { avisar } = useFeedback();
  const [autostart, setAutostart] = useState(cfg.abrirComWindows);
  const [formulario, setFormulario] = useState(false);

  useEffect(() => {
    autostartLigado().then(setAutostart).catch(() => {});
  }, []);

  async function mudarAutostart(v: boolean) {
    try {
      if (v) await ligarAutostart();
      else await desligarAutostart();
      setAutostart(v);
      await set("abrirComWindows", v);
    } catch (e) {
      avisar(mensagemErro(e), true);
    }
  }

  return (
    <>
      <Grupo titulo="Inicialização">
        <Opcao titulo="Abrir junto com o Windows"><Switch rotulo="Abrir junto com o Windows" ligado={autostart} aoMudar={mudarAutostart} /></Opcao>
        <Opcao titulo="Ao fechar a janela" desc="Perto do relógio, o app continua avisando dos pagamentos">
          <select value={cfg.aoFechar} onChange={(e) => set("aoFechar", e.target.value as Cfg["aoFechar"])} aria-label="Ao fechar a janela">
            <option value="fechar">Fechar o app</option>
            <option value="bandeja">Deixar perto do relógio</option>
          </select>
        </Opcao>
      </Grupo>
      <Grupo titulo="Ajuda">
        <Opcao titulo="Algo deu errado?" desc="Conte o que aconteceu e a mensagem chega direto pro suporte">
          <button className="btn btn-primario" onClick={() => setFormulario(true)}>Reportar problema</button>
        </Opcao>
        <Opcao titulo="Pasta de dados do app" desc="Onde fica o banco de dados">
          <button
            className="btn"
            onClick={async () => {
              const info = await invoke<{ db_path: string }>("storage_info", { backupDir: cfg.backupPasta });
              revealItemInDir(info.db_path).catch((e) => avisar(mensagemErro(e), true));
            }}
          >
            Abrir pasta
          </button>
        </Opcao>
        <Opcao titulo="Reiniciar o app"><button className="btn" onClick={() => relaunch()}>Reiniciar</button></Opcao>
      </Grupo>
      {formulario && <FormularioProblema fechar={() => setFormulario(false)} />}
    </>
  );
}

// ---------------- Reportar problema ----------------

const TIPOS = ["Erro ou travamento", "Cálculo errado", "Sugestão", "Dúvida", "Outro"];
const TELAS = ["Início", "Nova venda", "Vendas", "Clientes", "Empreendimentos", "Configurações", "Atualização", "Outra"];
const GRAVIDADES = ["Baixa", "Média", "Alta"];

function Escolhas({ rotulo, opcoes, valor, aoMudar }: { rotulo: string; opcoes: string[]; valor: string; aoMudar: (v: string) => void }) {
  return (
    <div className="campo">
      {rotulo}
      <div className="escolhas" role="radiogroup" aria-label={rotulo}>
        {opcoes.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={valor === o} className={valor === o ? "ativo" : ""} onClick={() => aoMudar(o)}>{o}</button>
        ))}
      </div>
    </div>
  );
}

async function infoTecnica(backupPasta: string) {
  const info = await invoke<{ data_dir: string; db_bytes: number }>("storage_info", { backupDir: backupPasta }).catch(() => null);
  const c = await contagens().catch(() => null);
  return [
    `Tauri ${await getTauriVersion().catch(() => "?")}`,
    `Banco: ${info ? bytes(info.db_bytes) : "?"}`,
    c ? `${c.vendas} vendas, ${c.clientes} clientes, ${c.empreendimentos} empreendimentos, ${c.parcelas} parcelas` : "",
    `Tela: ${window.innerWidth}x${window.innerHeight}`,
  ].filter(Boolean).join(" · ");
}

function FormularioProblema({ fechar }: { fechar: () => void }) {
  const { cfg } = useSettings();
  const { avisar } = useFeedback();
  const [f, setF] = useState({
    nome: cfg.nome,
    contato: cfg.telefone || cfg.email,
    tipo: TIPOS[0],
    tela: TELAS[0],
    gravidade: "Média",
    descricao: "",
    tecnico: true,
  });
  const [estado, setEstado] = useState<"editando" | "enviando" | "enviado" | "falhou">("editando");
  const [erro, setErro] = useState("");

  async function montar() {
    return {
      chave: PLANILHA_PROBLEMAS_CHAVE,
      nome: f.nome.trim(),
      contato: f.contato.trim(),
      tipo: f.tipo,
      tela: f.tela,
      gravidade: f.gravidade,
      descricao: f.descricao.trim(),
      versao: await getVersion().catch(() => "?"),
      sistema: f.tecnico ? navigator.userAgent : "",
      tecnico: f.tecnico ? await infoTecnica(cfg.backupPasta) : "",
    };
  }

  async function salvarArquivo() {
    const d = await montar();
    const texto = [
      "Sistema Barbosa · problema reportado",
      `Data: ${new Date().toLocaleString("pt-BR")}`,
      `Nome: ${d.nome}`, `Contato: ${d.contato}`, `Tipo: ${d.tipo}`, `Onde: ${d.tela}`, `Gravidade: ${d.gravidade}`,
      "", "O que aconteceu:", d.descricao, "", `Versão: ${d.versao}`, d.sistema, d.tecnico,
    ].join("\n");
    const destino = await save({ title: "Salvar relatório", defaultPath: `problema-sistema-barbosa-${hojeISO()}.txt`, filters: [{ name: "Texto", extensions: ["txt"] }] });
    if (!destino) return;
    await invoke("write_text_file", { path: destino, contents: texto });
    avisar("Relatório salvo. É só mandar esse arquivo no WhatsApp.");
    revealItemInDir(destino).catch(() => {});
    fechar();
  }

  async function enviar() {
    if (f.descricao.trim().length < 5) return setErro("Conte com algumas palavras o que aconteceu.");
    setErro("");
    if (!PLANILHA_PROBLEMAS_URL) return salvarArquivo();
    setEstado("enviando");
    try {
      // text/plain evita a checagem extra (CORS) do Google; a resposta não é lida.
      await fetch(PLANILHA_PROBLEMAS_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(await montar()) });
      setEstado("enviado");
    } catch {
      setEstado("falhou");
    }
  }

  if (estado === "enviado")
    return (
      <Modal titulo="Recebido, obrigado!" aoFechar={fechar}>
        <div className="ok"><Icone nome="check" tamanho={20} traco={2.4} /> Sua mensagem foi enviada pro suporte.</div>
        <p className="mudo" style={{ margin: 0 }}>Se precisar de mais detalhes, entramos em contato{f.contato ? ` pelo ${f.contato}` : ""}.</p>
        <div className="acoes"><button className="btn btn-primario" onClick={fechar}>Fechar</button></div>
      </Modal>
    );

  return (
    <Modal titulo="Reportar problema" aoFechar={fechar}>
      <form
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          enviar();
        }}
      >
        <div className="grade">
          <label className="campo">Seu nome<input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
          <label className="campo">Telefone ou e-mail<input value={f.contato} onChange={(e) => setF({ ...f, contato: e.target.value })} placeholder="Pra gente te responder" /></label>
        </div>
        <Escolhas rotulo="O que é?" opcoes={TIPOS} valor={f.tipo} aoMudar={(v) => setF({ ...f, tipo: v })} />
        <label className="campo">
          Onde aconteceu?
          <select value={f.tela} onChange={(e) => setF({ ...f, tela: e.target.value })}>{TELAS.map((t) => <option key={t}>{t}</option>)}</select>
        </label>
        <Escolhas rotulo="Quanto atrapalha?" opcoes={GRAVIDADES} valor={f.gravidade} aoMudar={(v) => setF({ ...f, gravidade: v })} />
        <label className="campo">
          O que aconteceu?
          <textarea autoFocus value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: cliquei em Salvar venda e apareceu uma mensagem de erro…" style={{ minHeight: 120 }} />
          {erro && <span className="erro">{erro}</span>}
        </label>
        <label className="caixa-marcar">
          <input type="checkbox" checked={f.tecnico} onChange={(e) => setF({ ...f, tecnico: e.target.checked })} />
          <span>Enviar informações técnicas (versão do app, sistema e quantidade de registros). Nenhum dado de cliente é enviado.</span>
        </label>
        {estado === "falhou" && (
          <div className="aviso">
            <span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={22} traco={2} /></span>
            <span>Não consegui enviar. O computador está sem internet? Você pode tentar de novo ou salvar como arquivo e mandar no WhatsApp.</span>
          </div>
        )}
        <div className="acoes" style={{ justifyContent: "space-between" }}>
          <button type="button" className="btn-link" onClick={salvarArquivo}>Salvar como arquivo</button>
          <span className="linha">
            <button type="button" className="btn" onClick={fechar}>Cancelar</button>
            <button type="submit" className="btn btn-destaque" disabled={estado === "enviando"}>{estado === "enviando" ? "Enviando…" : "Enviar"}</button>
          </span>
        </div>
      </form>
    </Modal>
  );
}

// ---------------- Sobre ----------------

const LICENCAS = [
  ["Tauri", "MIT / Apache-2.0"],
  ["React", "MIT"],
  ["SQLite", "Domínio público"],
  ["Vite", "MIT"],
  ["Inter (fonte)", "SIL Open Font License 1.1"],
  ["Source Serif 4 (fonte)", "SIL Open Font License 1.1"],
  ["Mrs Saint Delafield (fonte)", "SIL Open Font License 1.1"],
];

function Sobre({ abrirNovidades, verificarAtualizacao }: { abrirNovidades: () => void; verificarAtualizacao: () => void }) {
  const { cfg, set } = useSettings();
  const [versao, setVersao] = useState("");
  const [licencas, setLicencas] = useState(false);

  useEffect(() => {
    getVersion().then(setVersao).catch(() => {});
  }, []);

  return (
    <>
      <section className="painel-versao" aria-label="Versão instalada">
        <span className="logo" aria-hidden="true">B</span>
        <span style={{ minWidth: 0, position: "relative", zIndex: 1 }}>
          <span className="pequeno" style={{ color: "#9fb0c6", letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>Sistema Barbosa</span>
          <span className="numero" style={{ display: "block", marginTop: 6 }}>Versão {versao || "…"}</span>
          <span className="status">
            <span className="ponto" style={cfg.modoAtualizacao === "nunca" ? { background: "#e0b252", boxShadow: "0 0 0 4px rgba(224,178,82,0.18)" } : undefined} />
            {cfg.modoAtualizacao === "nunca"
              ? "Verificação automática desligada"
              : cfg.ultimaVerificacao
                ? `Verificado em ${dataHora(new Date(cfg.ultimaVerificacao))}`
                : "Ainda não procurou atualizações"}
          </span>
          <span className="status" style={{ marginTop: 4, display: "flex" }}>
            {{ perguntar: "Pergunta antes de instalar versões novas", automatico: "Instala as versões novas sozinho", nunca: "Você procura manualmente" }[cfg.modoAtualizacao]}
          </span>
        </span>
        <span className="acoes-v">
          <button className="btn btn-destaque" onClick={verificarAtualizacao}>Procurar atualização</button>
          <button className="btn btn-fantasma" onClick={abrirNovidades}>O que há de novo</button>
        </span>
      </section>

      <Grupo titulo="Atualizações">
        <Opcao titulo="Quando sair uma versão nova">
          <select value={cfg.modoAtualizacao} onChange={(e) => set("modoAtualizacao", e.target.value as Cfg["modoAtualizacao"])} aria-label="Quando sair uma versão nova">
            <option value="perguntar">Perguntar antes de instalar</option>
            <option value="automatico">Instalar sozinho</option>
            <option value="nunca">Não verificar</option>
          </select>
        </Opcao>
        <Opcao titulo="Mostrar novidades depois de atualizar">
          <Switch rotulo="Mostrar novidades depois de atualizar" ligado={cfg.mostrarNovidades} aoMudar={(v) => set("mostrarNovidades", v)} />
        </Opcao>
        <Opcao titulo="Procurar atualização" desc="Procura a versão mais nova">
          <button className="btn btn-primario" onClick={verificarAtualizacao}>Procurar agora</button>
        </Opcao>
      </Grupo>

      <Grupo titulo="Informações">
        <Opcao titulo="Novidades desta versão"><button className="btn" onClick={abrirNovidades}>Ver</button></Opcao>
        <Opcao titulo="Licenças de código aberto"><button className="btn" onClick={() => setLicencas(true)}>Ver</button></Opcao>
      </Grupo>

      <div className="assinatura" aria-label={`Feito por ${AUTOR}`}>
        <span className="by">By</span>
        <span className="nome-assinado" aria-hidden="true">{AUTOR}</span>
        <span className="linha-assinatura" aria-hidden="true" />
      </div>

      {licencas && (
        <Modal titulo="Licenças de código aberto" aoFechar={() => setLicencas(false)}>
          <div className="tabela">
            {LICENCAS.map(([n, l]) => (
              <div key={n} className="lin" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}><span>{n}</span><span className="mudo">{l}</span></div>
            ))}
          </div>
          <div className="acoes"><button className="btn btn-primario" onClick={() => setLicencas(false)}>Fechar</button></div>
        </Modal>
      )}
    </>
  );
}
