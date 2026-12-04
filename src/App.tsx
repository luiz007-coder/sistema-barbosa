import { useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import type { Update } from "@tauri-apps/plugin-updater";
import { hashSenha, useSettings } from "./lib/settings";
import { avisarVencimentos, backupAutomaticoSePreciso, instalarAtualizacao, procurarAtualizacao } from "./lib/servicos";
import { Icone, Modal, mensagemErro, useFeedback } from "./components/ui";
import Inicio from "./pages/Inicio";
import NovaVenda from "./pages/NovaVenda";
import Vendas from "./pages/Vendas";
import Contrato from "./pages/Contrato";
import Clientes from "./pages/Clientes";
import Empreendimentos from "./pages/Empreendimentos";
import Configuracoes from "./pages/Configuracoes";
import changelog from "../CHANGELOG.md?raw";

export type Pagina = "inicio" | "nova" | "vendas" | "contrato" | "clientes" | "empreendimentos" | "config";
export interface Rota {
  pagina: Pagina;
  id?: number;
  secao?: string;
}
export type Navegar = (r: Rota) => void;

export default function App() {
  const { cfg, pronto, setVarios } = useSettings();
  const { avisar } = useFeedback();
  const [rota, setRota] = useState<Rota>({ pagina: "inicio" });
  const [bloqueado, setBloqueado] = useState<boolean | null>(null);
  const [novidades, setNovidades] = useState(false);
  const [atualizacao, setAtualizacao] = useState<Update | null>(null);
  const [progresso, setProgresso] = useState<number | null>(null);
  const iniciou = useRef(false);
  const ultimaAtividade = useRef(Date.now());

  const navegar: Navegar = (r) => {
    setRota(r);
    document.querySelector(".conteudo")?.scrollTo(0, 0);
  };

  // Tarefas de abertura: senha, novidades, backup, avisos e atualização.
  useEffect(() => {
    if (!pronto || iniciou.current) return;
    iniciou.current = true;
    setBloqueado(cfg.senhaAtiva && !!cfg.senhaHash);
    (async () => {
      const versao = await getVersion().catch(() => "");
      if (versao && cfg.ultimaVersaoVista !== versao) {
        if (cfg.ultimaVersaoVista && cfg.mostrarNovidades) setNovidades(true);
        setVarios({ ultimaVersaoVista: versao });
      }
      try {
        const quando = await backupAutomaticoSePreciso(cfg);
        if (quando) setVarios({ ultimoBackup: quando });
      } catch (e) {
        avisar("Não consegui fazer o backup automático: " + mensagemErro(e), true);
      }
      try {
        if (await avisarVencimentos(cfg)) setVarios({ ultimoAviso: new Date().toISOString().slice(0, 10) });
      } catch {
        /* notificação é opcional */
      }
      if (cfg.modoAtualizacao !== "nunca") {
        try {
          const up = await procurarAtualizacao();
          setVarios({ ultimaVerificacao: new Date().toISOString() });
          if (up) {
            if (cfg.modoAtualizacao === "automatico") {
              avisar(`Instalando a versão ${up.version}…`);
              await instalarAtualizacao(up);
            } else setAtualizacao(up);
          }
        } catch {
          /* sem internet ou sem release ainda: tenta de novo na próxima abertura */
        }
      }
    })();
  }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bloqueio por tempo parado.
  useEffect(() => {
    if (!cfg.senhaAtiva || !cfg.senhaHash || !cfg.bloqueioMinutos) return;
    const mexeu = () => (ultimaAtividade.current = Date.now());
    const eventos = ["mousemove", "keydown", "mousedown", "wheel"];
    eventos.forEach((e) => window.addEventListener(e, mexeu, { passive: true }));
    const t = setInterval(() => {
      if (Date.now() - ultimaAtividade.current > cfg.bloqueioMinutos * 60_000) setBloqueado(true);
    }, 15_000);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, mexeu));
      clearInterval(t);
    };
  }, [cfg.senhaAtiva, cfg.senhaHash, cfg.bloqueioMinutos]);

  if (!pronto || bloqueado === null) return null;
  if (bloqueado)
    return (
      <TelaSenha
        dica={cfg.senhaDica}
        nome={cfg.apelido || cfg.nome}
        aoEntrar={async (s) => {
          if ((await hashSenha(s)) === cfg.senhaHash) {
            ultimaAtividade.current = Date.now();
            setBloqueado(false);
            return true;
          }
          return false;
        }}
      />
    );

  const pagina = (() => {
    switch (rota.pagina) {
      case "inicio":
        return <Inicio navegar={navegar} />;
      case "nova":
        return <NovaVenda navegar={navegar} id={rota.id} />;
      case "vendas":
        return <Vendas navegar={navegar} />;
      case "contrato":
        return rota.id ? <Contrato navegar={navegar} id={rota.id} /> : <Vendas navegar={navegar} />;
      case "clientes":
        return <Clientes />;
      case "empreendimentos":
        return <Empreendimentos />;
      case "config":
        return <Configuracoes secaoInicial={rota.secao} abrirNovidades={() => setNovidades(true)} />;
    }
  })();

  const item = (p: Pagina, rotulo: string, icone: string) => {
    const ativo = rota.pagina === p || (p === "vendas" && rota.pagina === "contrato");
    return (
      <button className={ativo ? "nav-item ativo" : "nav-item"} aria-current={ativo ? "page" : undefined} onClick={() => navegar({ pagina: p })}>
        <Icone nome={icone} />
        {rotulo}
      </button>
    );
  };

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Menu principal">
        <div className="marca">
          <div className="marca-icone" aria-hidden="true">B</div>
          <span className="marca-nome">Sistema Barbosa</span>
        </div>
        <button className={rota.pagina === "nova" && !rota.id ? "nav-nova ativo" : "nav-nova"} onClick={() => navegar({ pagina: "nova" })}>
          <span className="mais" aria-hidden="true"><Icone nome="mais" tamanho={14} traco={3} /></span>
          Nova venda
        </button>
        {item("inicio", "Início", "inicio")}
        {item("vendas", "Vendas", "vendas")}
        {item("clientes", "Clientes", "clientes")}
        {item("empreendimentos", "Empreendimentos", "predio")}
        <div style={{ flexGrow: 1 }} />
        <button className={rota.pagina === "config" ? "perfil ativo" : "perfil"} onClick={() => navegar({ pagina: "config" })}>
          <span className="avatar" aria-hidden="true">{(cfg.apelido || cfg.nome || "B").trim()[0]?.toUpperCase()}</span>
          <span style={{ lineHeight: 1.2, minWidth: 0 }}>
            <span style={{ fontWeight: 500, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {cfg.apelido || cfg.nome || "Seu perfil"}
            </span>
            <span className="mudo" style={{ fontSize: "0.8em" }}>Configurações</span>
          </span>
        </button>
      </nav>

      <main className="conteudo">{pagina}</main>

      {novidades && (
        <Modal titulo="O que há de novo" aoFechar={() => setNovidades(false)}>
          <pre className="texto-novidades">{changelog}</pre>
          <div className="acoes"><button className="btn btn-primario" onClick={() => setNovidades(false)}>Entendi</button></div>
        </Modal>
      )}

      {atualizacao && (
        <Modal titulo={`Versão ${atualizacao.version} disponível`} aoFechar={() => progresso === null && setAtualizacao(null)}>
          <p style={{ margin: 0, color: "var(--texto2)" }}>
            Tem uma versão nova do Sistema Barbosa. A atualização leva menos de um minuto e o app reinicia sozinho. Seus dados continuam os mesmos.
          </p>
          {atualizacao.body && <pre className="texto-novidades">{atualizacao.body}</pre>}
          {progresso !== null && (
            <div className="barra clara" aria-label={`Baixando ${progresso}%`}><span style={{ width: `${progresso}%` }} /></div>
          )}
          <div className="acoes">
            <button className="btn" disabled={progresso !== null} onClick={() => setAtualizacao(null)}>Depois</button>
            <button
              className="btn btn-destaque"
              disabled={progresso !== null}
              onClick={async () => {
                setProgresso(0);
                try {
                  await instalarAtualizacao(atualizacao, setProgresso);
                } catch (e) {
                  setProgresso(null);
                  avisar("Não foi possível atualizar: " + mensagemErro(e), true);
                }
              }}
            >
              {progresso === null ? "Atualizar agora" : `Baixando… ${progresso}%`}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function TelaSenha({ aoEntrar, dica, nome }: { aoEntrar: (s: string) => Promise<boolean>; dica: string; nome: string }) {
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState(false);
  const [verDica, setVerDica] = useState(false);
  return (
    <div className="bloqueio">
      <form
        className="caixa"
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await aoEntrar(senha);
          setErro(!ok);
          if (!ok) setSenha("");
        }}
      >
        <div className="marca-icone" aria-hidden="true">B</div>
        <h1 className="titulo" style={{ fontSize: "1.8em" }}>{nome ? `Olá, ${nome}` : "Sistema Barbosa"}</h1>
        <label className="campo" style={{ width: "100%", textAlign: "left" }}>
          Senha
          <input type="password" autoFocus value={senha} onChange={(e) => setSenha(e.target.value)} />
          {erro && <span className="erro">Senha errada. Tente de novo.</span>}
        </label>
        <button className="btn btn-destaque btn-grande" style={{ width: "100%" }} type="submit">Entrar</button>
        {dica && (
          verDica ? <p className="mudo" style={{ margin: 0 }}>Dica: {dica}</p> : <button type="button" className="btn-link" onClick={() => setVerDica(true)}>Esqueci a senha</button>
        )}
      </form>
    </div>
  );
}
