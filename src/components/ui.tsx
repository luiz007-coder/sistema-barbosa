import { useSettings } from "../lib/settings";
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { centavosParaCampo, lerDinheiro } from "../lib/format";

// ---------- Ícones (traço simples) ----------

const CAMINHOS: Record<string, string> = {
  inicio: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  vendas: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  clientes: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  predio: "M3 21h18M5 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M16 9h3a2 2 0 0 1 2 2v10M9 7h2M9 11h2M9 15h2",
  mais: "M12 5v14M5 12h14",
  busca: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3",
  fechar: "M18 6L6 18M6 6l12 12",
  check: "M5 12l5 5L20 7",
  alerta: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  calendario: "M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18",
  sol: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  lua: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  monitor: "M3 4h18v12H3zM8 20h8M12 16v4",
  olho: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  olhoFechado: "M3 3l18 18M10.6 6.1A10.6 10.6 0 0 1 12 6c6.4 0 10 6 10 6a17.6 17.6 0 0 1-3.1 3.8M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.7-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2",
  lixo: "M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
  editar: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  cadeado: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  pasta: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  clipe: "M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5",
  arquivo: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6",
  pdf: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h2a1.5 1.5 0 0 1 0 3H8v-5M8 18v-2",
  direita: "M9 18l6-6-6-6",
  esquerda: "M15 18l-6-6 6-6",
  desfazer: "M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  recibo: "M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4",
  baixo: "M6 9l6 6 6-6",
  ordenar: "M7 15l5 5 5-5M7 9l5-5 5 5",
  dinheiro: "M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  relogio: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2",
  chave: "M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7zM16 10h.01",
  telefone: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z",
  atualizar: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5",
  estrela: "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1z",
  grade: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  usuario: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  editarLapis: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  enviar: "M22 2L11 13M22 2l-7 20-4-9-9-4z",
};

export function Icone({ nome, tamanho = 20, traco = 1.8, cor = "currentColor" }: { nome: keyof typeof CAMINHOS | string; tamanho?: number; traco?: number; cor?: string }) {
  return (
    <svg aria-hidden="true" width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth={traco} strokeLinecap="round" strokeLinejoin="round">
      <path d={CAMINHOS[nome] ?? ""} />
    </svg>
  );
}

// ---------- Controles ----------

export function Switch({ ligado, aoMudar, rotulo }: { ligado: boolean; aoMudar: (v: boolean) => void; rotulo: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} className="switch" onClick={() => aoMudar(!ligado)}>
      <span />
    </button>
  );
}

export function Segmentado<T extends string>({ valor, opcoes, aoMudar, rotulo }: { valor: T; opcoes: { valor: T; rotulo: string }[]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div className="segmentado" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.valor} type="button" className={o.valor === valor ? "ativo" : ""} aria-pressed={o.valor === valor} onClick={() => aoMudar(o.valor)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/** Campo de dinheiro: aceita "250000", "250.000" ou "250.000,00" e formata ao sair do campo. */
export function CampoDinheiro({ valor, aoMudar, className, ...resto }: { valor: number; aoMudar: (centavos: number) => void; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [texto, setTexto] = useState(centavosParaCampo(valor));
  const [focado, setFocado] = useState(false);
  useEffect(() => {
    if (!focado) setTexto(centavosParaCampo(valor));
  }, [valor, focado]);
  return (
    <input
      {...resto}
      type="text"
      inputMode="decimal"
      className={className}
      value={texto}
      placeholder={resto.placeholder ?? "0,00"}
      onFocus={() => setFocado(true)}
      onBlur={() => {
        setFocado(false);
        setTexto(centavosParaCampo(lerDinheiro(texto)));
      }}
      onChange={(e) => {
        setTexto(e.target.value);
        aoMudar(lerDinheiro(e.target.value));
      }}
    />
  );
}

export function Opcao({ titulo, desc, children, perigo }: { titulo: string; desc?: ReactNode; children?: ReactNode; perigo?: boolean }) {
  return (
    <div className="opcao">
      <span className="texto">
        <span style={perigo ? { color: "var(--vermelho)" } : undefined}>{titulo}</span>
        {desc && <span className="desc">{desc}</span>}
      </span>
      {children}
    </div>
  );
}

// ---------- Modal ----------

// ---------- Seleção com menu personalizado (no lugar do <select> do sistema) ----------

export interface OpcaoSelecao {
  valor: string;
  rotulo: string;
  sub?: string;
  estilo?: React.CSSProperties; // ex.: a fonte de cada estilo de letra
}

/** Lista suspensa própria do app: abre um menu com a cara do app, funciona com teclado e não fica presa dentro de janelas. */
export function Selecao({ valor, opcoes, aoMudar, rotulo, placeholder = "Selecione", disabled, className, style, compacto }: {
  valor: string;
  opcoes: (OpcaoSelecao | string)[];
  aoMudar: (v: string) => void;
  rotulo: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  compacto?: boolean;
}) {
  const lista: OpcaoSelecao[] = opcoes.map((o) => (typeof o === "string" ? { valor: o, rotulo: o } : o));
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; acima: boolean; max: number }>({ left: 0, top: 0, width: 0, acima: false, max: 300 });
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const idLista = useRef(`sel-${Math.random().toString(36).slice(2, 9)}`).current;
  const atual = lista.find((o) => o.valor === valor);

  const abrir = () => {
    if (disabled || !botao.current) return;
    const r = botao.current.getBoundingClientRect();
    const abaixo = window.innerHeight - r.bottom - 12;
    const acimaEsp = r.top - 12;
    const alturaIdeal = Math.min(320, lista.length * 42 + 12);
    const acima = abaixo < alturaIdeal && acimaEsp > abaixo;
    setPos({ left: r.left, top: acima ? r.top - 6 : r.bottom + 6, width: Math.max(r.width, 180), acima, max: Math.max(140, Math.min(320, acima ? acimaEsp : abaixo)) });
    setAtivo(Math.max(0, lista.findIndex((o) => o.valor === valor)));
    setAberto(true);
  };
  const fechar = (foco = true) => {
    setAberto(false);
    if (foco) botao.current?.focus();
  };
  const escolher = (i: number) => {
    const o = lista[i];
    if (o) aoMudar(o.valor);
    fechar();
  };

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) fechar(false);
    };
    const rolou = (e: Event) => {
      if (!menu.current?.contains(e.target as Node)) fechar(false);
    };
    document.addEventListener("mousedown", fora);
    window.addEventListener("scroll", rolou, true);
    window.addEventListener("resize", () => fechar(false), { once: true });
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("scroll", rolou, true);
    };
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (aberto) menu.current?.querySelector<HTMLElement>(`[data-i="${ativo}"]`)?.scrollIntoView({ block: "nearest" });
  }, [ativo, aberto]);

  const teclado = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!aberto && ["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      abrir();
      return;
    }
    if (!aberto) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((i) => Math.min(lista.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => Math.max(0, i - 1)); }
    else if (e.key === "Home") { e.preventDefault(); setAtivo(0); }
    else if (e.key === "End") { e.preventDefault(); setAtivo(lista.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); escolher(ativo); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(); }
    else if (e.key === "Tab") fechar(false);
    else if (e.key.length === 1) {
      const i = lista.findIndex((o) => o.rotulo.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i >= 0) setAtivo(i);
    }
  };

  return (
    <>
      <button
        ref={botao}
        type="button"
        className={`selecao${compacto ? " compacto" : ""}${className ? " " + className : ""}`}
        style={style}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? idLista : undefined}
        aria-label={`${rotulo}: ${atual?.rotulo ?? placeholder}`}
        onClick={() => (aberto ? fechar() : abrir())}
        onKeyDown={teclado}
      >
        <span className={atual ? "selecao-valor" : "selecao-valor vazio"} style={atual?.estilo}>{atual?.rotulo ?? placeholder}</span>
        <Icone nome="baixo" tamanho={16} traco={2.2} />
      </button>
      {aberto && (
        <div
          ref={menu}
          id={idLista}
          role="listbox"
          aria-label={rotulo}
          className="selecao-menu"
          style={{ left: pos.left, width: pos.width, maxHeight: pos.max, ...(pos.acima ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          onKeyDown={teclado}
        >
          {lista.map((o, i) => (
            <div
              key={o.valor}
              data-i={i}
              role="option"
              aria-selected={o.valor === valor}
              className={`selecao-opcao${i === ativo ? " ativo" : ""}${o.valor === valor ? " escolhida" : ""}`}
              onMouseEnter={() => setAtivo(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(i)}
            >
              <span style={{ minWidth: 0 }}>
                <span style={o.estilo}>{o.rotulo}</span>
                {o.sub && <span className="sub">{o.sub}</span>}
              </span>
              {o.valor === valor && <Icone nome="check" tamanho={16} traco={2.4} />}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Ação de uma parcela: ícone (padrão) ou texto, conforme Configurações › Aparência. */
export function AcaoParcela({ icone, texto, onClick, disabled, perigo }: { icone: string; texto: string; onClick: () => void; disabled?: boolean; perigo?: boolean }) {
  const { cfg } = useSettings();
  if (cfg.acoesParcela === "texto")
    return <button type="button" className="btn-link" disabled={disabled} onClick={onClick} style={perigo ? { color: "var(--vermelho)" } : undefined}>{texto}</button>;
  return (
    <button type="button" className={perigo ? "btn-acao perigo" : "btn-acao"} disabled={disabled} onClick={onClick} title={texto} aria-label={texto}>
      <Icone nome={icone} tamanho={17} />
    </button>
  );
}

export function Modal({ titulo, children, aoFechar, largura, subtitulo }: { titulo: string; children: ReactNode; aoFechar: () => void; largura?: number; subtitulo?: ReactNode }) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [aoFechar]);
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo} style={largura ? { width: `min(${largura}px, 100%)` } : undefined}>
        <div className="modal-topo">
          <div>
            <h2>{titulo}</h2>
            {subtitulo && <p className="mudo pequeno" style={{ margin: "4px 0 0" }}>{subtitulo}</p>}
          </div>
          <button type="button" className="btn-fechar" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar" tamanho={18} traco={2} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- Confirmação e avisos rápidos (contexto global) ----------

interface Pedido {
  titulo: string;
  texto: string;
  confirmar: string;
  perigo?: boolean;
  resolver: (ok: boolean) => void;
}
interface Toast {
  id: number;
  texto: string;
  erro?: boolean;
}
interface FeedbackCtx {
  confirmar: (o: { titulo: string; texto: string; confirmar?: string; perigo?: boolean }) => Promise<boolean>;
  avisar: (texto: string, erro?: boolean) => void;
}
const Ctx = createContext<FeedbackCtx | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const confirmar = useCallback<FeedbackCtx["confirmar"]>(
    (o) => new Promise((resolver) => setPedido({ confirmar: "Confirmar", ...o, resolver })),
    []
  );
  const avisar = useCallback((texto: string, erro?: boolean) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, texto, erro }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), erro ? 6000 : 3000);
  }, []);

  const fechar = (ok: boolean) => {
    pedido?.resolver(ok);
    setPedido(null);
  };

  return (
    <Ctx.Provider value={{ confirmar, avisar }}>
      {children}
      {pedido && (
        <Modal titulo={pedido.titulo} aoFechar={() => fechar(false)}>
          <p style={{ margin: 0, color: "var(--texto2)" }}>{pedido.texto}</p>
          <div className="acoes">
            <button className="btn" onClick={() => fechar(false)}>Cancelar</button>
            <button className={pedido.perigo ? "btn btn-perigo-cheio" : "btn btn-primario"} onClick={() => fechar(true)} autoFocus>
              {pedido.confirmar}
            </button>
          </div>
        </Modal>
      )}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={t.erro ? "toast erro" : "toast"}>
            <Icone nome={t.erro ? "alerta" : "check"} tamanho={18} traco={2.4} />
            {t.texto}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useFeedback() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useFeedback fora do FeedbackProvider");
  return c;
}

export const mensagemErro = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------- Autocomplete (substitui a setinha do navegador) ----------

export interface OpcaoBusca {
  id: number | string;
  titulo: string;
  sub?: string;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Campo de texto com lista de sugestões própria. Digitar algo novo também vale. */
export function Autocomplete({
  valor,
  aoMudar,
  opcoes,
  aoEscolher,
  placeholder,
  rotuloNovo = "Novo cadastro",
  invalido,
  autoFocus,
}: {
  valor: string;
  aoMudar: (texto: string) => void;
  opcoes: OpcaoBusca[];
  aoEscolher: (o: OpcaoBusca) => void;
  placeholder?: string;
  rotuloNovo?: string;
  invalido?: boolean;
  autoFocus?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const q = semAcento(valor.trim());
  const filtradas = (q ? opcoes.filter((o) => semAcento(`${o.titulo} ${o.sub ?? ""}`).includes(q)) : opcoes).slice(0, 7);
  const exato = opcoes.some((o) => semAcento(o.titulo) === q);
  const mostrar = aberto && (filtradas.length > 0 || (q && !exato));

  function escolher(o: OpcaoBusca) {
    aoEscolher(o);
    setAberto(false);
  }

  return (
    <div className="autocomplete">
      <input
        value={valor}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-invalid={invalido}
        aria-autocomplete="list"
        aria-expanded={!!mostrar}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onChange={(e) => {
          aoMudar(e.target.value);
          setAberto(true);
          setAtivo(0);
        }}
        onKeyDown={(e) => {
          if (!mostrar) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setAtivo((a) => Math.min(a + 1, filtradas.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAtivo((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && filtradas[ativo]) {
            e.preventDefault();
            escolher(filtradas[ativo]);
          } else if (e.key === "Escape") setAberto(false);
        }}
      />
      {mostrar && (
        <div className="autocomplete-lista" role="listbox">
          {filtradas.map((o, i) => (
            <button
              type="button"
              key={o.id}
              role="option"
              aria-selected={i === ativo}
              className={i === ativo ? "ativo" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setAtivo(i)}
              onClick={() => escolher(o)}
            >
              <span className="iniciais" aria-hidden="true">{iniciais(o.titulo)}</span>
              <span style={{ minWidth: 0 }}>
                <span className="titulo">{o.titulo}</span>
                {o.sub && <span className="sub">{o.sub}</span>}
              </span>
            </button>
          ))}
          {q && !exato && (
            <div className="autocomplete-novo"><Icone nome="mais" tamanho={14} traco={2.4} /> {rotuloNovo}: <b>{valor.trim()}</b></div>
          )}
        </div>
      )}
    </div>
  );
}

export function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase() || "?";
}

/** Botões de escolha única com cara de "pílula" (Pix, Boleto, …). */
export function Escolhas({ opcoes, valor, aoMudar, rotulo }: { opcoes: string[]; valor: string; aoMudar: (v: string) => void; rotulo: string }) {
  return (
    <div className="escolhas" role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={valor === o} className={valor === o ? "ativo" : ""} onClick={() => aoMudar(o)}>{o}</button>
      ))}
    </div>
  );
}
