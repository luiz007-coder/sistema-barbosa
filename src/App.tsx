import { setValoresOcultos } from "./lib/format";
import { useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { hashSenha, useSettings } from "./lib/settings";
import { getDb } from "./lib/db";
import { consertarAcentos } from "./lib/format";
import { avisarVencimentos, backupAutomaticoSePreciso, procurarAtualizacao } from "./lib/servicos";
import { EstadoAtualizacao, Splash, TelaAtualizacao } from "./components/telas";
import { Icone, Modal, mensagemErro, useFeedback } from "./components/ui";
import Inicio from "./pages/Inicio";
import NovaVenda from "./pages/NovaVenda";
import Vendas from "./pages/Vendas";
import Contrato from "./pages/Contrato";
import Clientes from "./pages/Clientes";
import Empreendimentos from "./pages/Empreendimentos";
import Configuracoes from "./pages/Configuracoes";
import Pastas from "./pages/Pastas";
import { BuscaGlobal } from "./components/busca";
import changelog from "../CHANGELOG.md?raw";

export type Pagina = "inicio" | "nova" | "vendas" | "contrato" | "clientes" | "empreendimentos" | "pastas" | "config";
export interface Rota {
  pagina: Pagina;
  id?: number;
  secao?: string;
  caminho?: string[];
}
export type Navegar = (r: Rota) => void;

export default function App() {
  const { cfg, pronto, setVarios } = useSettings();
  setValoresOcultos(cfg.ocultarValores);
  const { avisar } = useFeedback();
  const [rota, setRota] = useState<Rota>({ pagina: "inicio" });
  const [bloqueado, setBloqueado] = useState<boolean | null>(null);
  const [novidades, setNovidades] = useState(false);
  const [atualizacao, setAtualizacao] = useState<EstadoAtualizacao | null>(null);
  const [versao, setVersao] = useState("");
  const [splash, setSplash] = useState<"visivel" | "saindo" | "fim">("visivel");
  const [erroBanco, setErroBanco] = useState<string | null>(null);

  async function abrirBanco() {
    try {
      await getDb();
      setErroBanco(null);
    } catch (e) {
      setErroBanco(mensagemErro(e));
    }
  }
  useEffect(() => {
    abrirBanco();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const abertoEm = useRef(Date.now());
  const iniciou = useRef(false);
  const ultimaAtividade = useRef(Date.now());

  // Loading curtinho: fica no mínimo 0,9 s e some suave.
  useEffect(() => {
    if (!pronto) return;
    const resta = Math.max(0, 900 - (Date.now() - abertoEm.current));
    const t1 = setTimeout(() => setSplash("saindo"), resta);
    const t2 = setTimeout(() => setSplash("fim"), resta + 260);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [pronto]);

  async function verificarAtualizacao() {
    setAtualizacao({ estado: "verificando" });
    try {
      const [up] = await Promise.all([procurarAtualizacao(), new Promise((r) => setTimeout(r, 700))]);
      setVarios({ ultimaVerificacao: new Date().toISOString() });
      setAtualizacao(up ? { estado: "disponivel", update: up } : { estado: "atualizado" });
    } catch (e) {
      setAtualizacao({ estado: "erro", mensagem: mensagemErro(e) });
    }
  }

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
      const v = await getVersion().catch(() => "");
      setVersao(v);
      if (v && cfg.ultimaVersaoVista !== v) {
        if (cfg.ultimaVersaoVista && cfg.mostrarNovidades) setNovidades(true);
        setVarios({ ultimaVersaoVista: v });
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
          if (up) setAtualizacao({ estado: "disponivel", update: up, autoIniciar: cfg.modoAtualizacao === "automatico" });
        } catch {
          /* sem internet ou sem release ainda: tenta de novo na próxima abertura */
        }
      }
    })();
  }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ctrl+K abre a busca de qualquer tela.
  const [busca, setBusca] = useState(false);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBusca((b) => !b);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);

  // Com o app aberto (ou perto do relógio) por muito tempo: avisos e backup continuam rodando.
  const cfgAtual = useRef(cfg);
  cfgAtual.current = cfg;
  useEffect(() => {
    if (!pronto) return;
    const t = setInterval(async () => {
      const c = cfgAtual.current;
      try {
        const quando = await backupAutomaticoSePreciso(c);
        if (quando) setVarios({ ultimoBackup: quando });
      } catch {
        /* tenta de novo na próxima rodada */
      }
      try {
        if (await avisarVencimentos(c)) setVarios({ ultimoAviso: new Date().toISOString().slice(0, 10) });
      } catch {
        /* opcional */
      }
    }, 60 * 60 * 1000);
    return () => clearInterval(t);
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

  if (!pronto || bloqueado === null) return <Splash saindo={false} />;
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
    if (erroBanco && rota.pagina !== "config")
      return (
        <div className="pagina">
          <h1 className="titulo">Não consegui abrir os dados</h1>
          <div className="aviso">
            <span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={22} traco={2} /></span>
            <span>
              Seus dados não foram apagados. Tente de novo. Se continuar, restaure um backup em Configurações › Conta ou use "Reportar problema" em Configurações › Sistema.
              <br />
              <span className="pequeno" style={{ opacity: 0.8, wordBreak: "break-word" }}>Detalhe técnico: {erroBanco}</span>
            </span>
          </div>
          <div className="linha">
            <button className="btn btn-destaque" onClick={abrirBanco}>Tentar de novo</button>
            <button className="btn" onClick={() => navegar({ pagina: "config", secao: "conta" })}>Ir para Configurações</button>
          </div>
        </div>
      );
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
        return <Clientes navegar={navegar} />;
      case "empreendimentos":
        return <Empreendimentos navegar={navegar} />;
      case "pastas":
        return <Pastas navegar={navegar} caminho={rota.caminho ?? []} />;
      case "config":
        return <Configuracoes secaoInicial={rota.secao} abrirNovidades={() => setNovidades(true)} verificarAtualizacao={verificarAtualizacao} />;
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
          <button
            className="btn-olho"
            title={cfg.ocultarValores ? "Mostrar valores" : "Esconder valores"}
            aria-label={cfg.ocultarValores ? "Mostrar valores" : "Esconder valores"}
            aria-pressed={cfg.ocultarValores}
            onClick={() => setVarios({ ocultarValores: !cfg.ocultarValores })}
          >
            <Icone nome={cfg.ocultarValores ? "olhoFechado" : "olho"} tamanho={18} />
          </button>
        </div>
        <button className="busca-menu" onClick={() => setBusca(true)}>
          <Icone nome="busca" tamanho={17} />
          Buscar…
          <span className="tecla">Ctrl K</span>
        </button>
        <button className={rota.pagina === "nova" && !rota.id ? "nav-nova ativo" : "nav-nova"} onClick={() => navegar({ pagina: "nova" })}>
          <span className="mais" aria-hidden="true"><Icone nome="mais" tamanho={14} traco={3} /></span>
          Nova venda
        </button>
        {item("inicio", "Início", "inicio")}
        {item("vendas", "Vendas", "vendas")}
        {item("clientes", "Clientes", "clientes")}
        {item("empreendimentos", "Empreendimentos", "predio")}
        {item("pastas", "Pastas", "pasta")}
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

      <main className="conteudo" key={cfg.ocultarValores ? "ocultos" : "visiveis"}>{pagina}</main>

      <BuscaGlobal aberta={busca} fechar={() => setBusca(false)} navegar={navegar} />

      {novidades && (
        <Modal titulo="O que há de novo" aoFechar={() => setNovidades(false)}>
          <pre className="texto-novidades">{consertarAcentos(changelog)}</pre>
          <div className="acoes"><button className="btn btn-primario" onClick={() => setNovidades(false)}>Entendi</button></div>
        </Modal>
      )}

      {atualizacao && (
        <TelaAtualizacao info={atualizacao} versaoAtual={versao} aoFechar={() => setAtualizacao(null)} aoTentarDeNovo={verificarAtualizacao} />
      )}

      {splash !== "fim" && <Splash saindo={splash === "saindo"} />}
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
