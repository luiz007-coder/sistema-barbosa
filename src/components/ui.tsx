import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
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
  lixo: "M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
  editar: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  cadeado: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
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

export function Modal({ titulo, children, aoFechar }: { titulo: string; children: ReactNode; aoFechar: () => void }) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [aoFechar]);
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo}>
        <h2>{titulo}</h2>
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
