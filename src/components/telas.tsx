import { useEffect, useRef, useState } from "react";
import type { Update } from "@tauri-apps/plugin-updater";
import { instalarAtualizacao, ProgressoDownload } from "../lib/servicos";
import { bytes, consertarAcentos } from "../lib/format";
import { Icone, mensagemErro } from "./ui";

// ---------- Abertura (loading curtinho) ----------

export function Splash({ saindo }: { saindo: boolean }) {
  return (
    <div className={saindo ? "splash saindo" : "splash"} aria-label="Carregando" role="status">
      <div className="marca-icone" aria-hidden="true">B</div>
      <div className="nome">Sistema Barbosa</div>
      <div className="trilho" aria-hidden="true"><span /></div>
    </div>
  );
}

// ---------- Tela de atualização ----------

export type EstadoAtualizacao =
  | { estado: "verificando" }
  | { estado: "disponivel"; update: Update; autoIniciar?: boolean }
  | { estado: "atualizado" }
  | { estado: "erro"; mensagem: string };

export function TelaAtualizacao({ info, versaoAtual, aoFechar, aoTentarDeNovo }: { info: EstadoAtualizacao; versaoAtual: string; aoFechar: () => void; aoTentarDeNovo: () => void }) {
  const [progresso, setProgresso] = useState<ProgressoDownload | null>(null);
  const [falha, setFalha] = useState("");
  const iniciou = useRef(false);

  async function instalar(update: Update) {
    if (iniciou.current) return;
    iniciou.current = true;
    setFalha("");
    setProgresso({ fase: "baixando", baixado: 0, total: 0 });
    try {
      await instalarAtualizacao(update, setProgresso);
    } catch (e) {
      iniciou.current = false;
      setProgresso(null);
      setFalha(mensagemErro(e));
    }
  }

  useEffect(() => {
    if (info.estado === "disponivel" && info.autoIniciar) instalar(info.update);
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps

  const ocupado = progresso !== null;
  const pct = progresso && progresso.total ? Math.min(100, Math.round((progresso.baixado / progresso.total) * 100)) : null;

  return (
    <div className="tela-cheia" role="dialog" aria-modal="true" aria-label="Atualização do Sistema Barbosa">
      <div className="atualizacao">
        <div className="topo">
          <div className="marca-icone" aria-hidden="true">B</div>
          <div>
            <h1 className="titulo" style={{ fontSize: "1.9em" }}>
              {info.estado === "verificando" && "Procurando atualização…"}
              {info.estado === "disponivel" && (progresso?.fase === "instalando" ? "Instalando…" : ocupado ? "Baixando a nova versão" : "Atualização disponível")}
              {info.estado === "atualizado" && "Tudo em dia"}
              {info.estado === "erro" && "Não deu pra verificar"}
            </h1>
            <p className="subtitulo" style={{ marginTop: 4 }}>Sistema Barbosa</p>
          </div>
        </div>

        {info.estado === "verificando" && <div className="barra-grande indeterminada" aria-hidden="true"><span /></div>}

        {info.estado === "atualizado" && (
          <div className="ok"><Icone nome="check" tamanho={20} traco={2.4} /> Você já está na versão mais nova ({versaoAtual}).</div>
        )}

        {info.estado === "erro" && (
          <div className="aviso">
            <span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={22} traco={2} /></span>
            <span>Confira se o computador está conectado à internet e tente de novo.<br /><span className="pequeno" style={{ opacity: 0.8 }}>{info.mensagem}</span></span>
          </div>
        )}

        {info.estado === "disponivel" && (
          <>
            <div className="versoes">
              <span className="versao">{versaoAtual || "atual"}</span>
              <span aria-hidden="true" className="mudo"><Icone nome="direita" tamanho={15} traco={2.2} /></span>
              <span className="versao nova">{info.update.version}</span>
            </div>
            {info.update.body && (
              <div className="notas">
                <h2 className="grupo" style={{ marginBottom: 8 }}>O que muda</h2>
                <pre className="texto-novidades">{consertarAcentos(info.update.body)}</pre>
              </div>
            )}
            {ocupado ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className={pct === null || progresso?.fase === "instalando" ? "barra-grande indeterminada" : "barra-grande"} aria-hidden="true">
                  <span style={pct !== null && progresso?.fase !== "instalando" ? { width: `${pct}%` } : undefined} />
                </div>
                <p className="mudo pequeno num" style={{ margin: 0 }} aria-live="polite">
                  {progresso?.fase === "instalando"
                    ? "Instalando. O app vai fechar e abrir sozinho em instantes."
                    : progresso && progresso.total
                      ? `${bytes(progresso.baixado)} de ${bytes(progresso.total)} · ${pct}%`
                      : `${bytes(progresso?.baixado ?? 0)} baixados…`}
                </p>
              </div>
            ) : (
              <p className="mudo" style={{ margin: 0 }}>Leva menos de um minuto. Seus dados continuam todos aqui.</p>
            )}
            {falha && (
              <div className="aviso"><span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={22} traco={2} /></span><span>Não foi possível atualizar agora.<br /><span className="pequeno">{falha}</span></span></div>
            )}
          </>
        )}

        <div className="acoes">
          {info.estado === "disponivel" ? (
            <>
              <button className="btn" disabled={ocupado} onClick={aoFechar}>Depois</button>
              <button className="btn btn-destaque btn-grande" disabled={ocupado} onClick={() => instalar(info.update)}>
                {falha ? "Tentar de novo" : "Atualizar agora"}
              </button>
            </>
          ) : info.estado === "erro" ? (
            <>
              <button className="btn" onClick={aoFechar}>Fechar</button>
              <button className="btn btn-primario" onClick={aoTentarDeNovo}>Tentar de novo</button>
            </>
          ) : (
            <>
              <button className="btn" disabled={info.estado === "verificando"} onClick={aoTentarDeNovo}>
                <Icone nome="atualizar" tamanho={17} /> {info.estado === "verificando" ? "Buscando…" : "Buscar novamente"}
              </button>
              <button className="btn btn-primario" disabled={info.estado === "verificando"} onClick={aoFechar}>Voltar ao app</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- Erro ao carregar uma tela (em vez de ficar em branco) ----------

export function FalhaCarregar({ erro }: { erro: string }) {
  return (
    <div className="pagina">
      <h1 className="titulo">Algo deu errado aqui</h1>
      <div className="aviso">
        <span style={{ flexShrink: 0 }}><Icone nome="alerta" tamanho={22} traco={2} /></span>
        <span>
          Não consegui carregar esta tela. Seus dados não foram apagados. Feche e abra o app de novo. Se continuar, use "Reportar problema" em Configurações › Sistema.
          <br />
          <span className="pequeno" style={{ opacity: 0.8, wordBreak: "break-word" }}>Detalhe técnico: {erro}</span>
        </span>
      </div>
      <div><button className="btn btn-destaque" onClick={() => window.location.reload()}>Recarregar</button></div>
    </div>
  );
}
