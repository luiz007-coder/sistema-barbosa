import { useEffect, useMemo, useRef, useState } from "react";
import type { Navegar } from "../App";
import { Cliente, Empreendimento, listarClientes, listarEmpreendimentos, listarVendas, VendaLista } from "../lib/db";
import { apto, brlCurto } from "../lib/format";
import { Icone } from "./ui";

interface Item {
  chave: string;
  grupo: string;
  titulo: string;
  sub?: string;
  icone: string;
  ir: () => void;
  texto: string; // onde a busca procura
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const digitos = (s: string) => s.replace(/\D/g, "");

/** Busca em tudo (Ctrl+K): vendas, clientes, empreendimentos e atalhos. */
export function BuscaGlobal({ aberta, fechar, navegar }: { aberta: boolean; fechar: () => void; navegar: Navegar }) {
  const [q, setQ] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [dados, setDados] = useState<{ vendas: VendaLista[]; clientes: Cliente[]; emps: Empreendimento[] } | null>(null);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberta) return;
    setQ("");
    setAtivo(0);
    Promise.all([listarVendas(), listarClientes(), listarEmpreendimentos()])
      .then(([vendas, clientes, emps]) => setDados({ vendas, clientes, emps }))
      .catch(() => setDados({ vendas: [], clientes: [], emps: [] }));
  }, [aberta]);

  const itens = useMemo<Item[]>(() => {
    const ir = (f: () => void) => () => {
      fechar();
      f();
    };
    const atalhos: Item[] = [
      { chave: "a-nova", grupo: "Atalhos", titulo: "Nova venda", icone: "mais", texto: "nova venda cadastrar ficha", ir: ir(() => navegar({ pagina: "nova" })) },
      { chave: "a-pastas", grupo: "Atalhos", titulo: "Pastas", icone: "pasta", texto: "pastas arquivos documentos", ir: ir(() => navegar({ pagina: "pastas" })) },
      { chave: "a-vendas", grupo: "Atalhos", titulo: "Vendas", icone: "vendas", texto: "vendas lista", ir: ir(() => navegar({ pagina: "vendas" })) },
      { chave: "a-clientes", grupo: "Atalhos", titulo: "Clientes", icone: "clientes", texto: "clientes compradores", ir: ir(() => navegar({ pagina: "clientes" })) },
      { chave: "a-emp", grupo: "Atalhos", titulo: "Empreendimentos", icone: "predio", texto: "empreendimentos obras", ir: ir(() => navegar({ pagina: "empreendimentos" })) },
      { chave: "a-config", grupo: "Atalhos", titulo: "Configurações", icone: "usuario", texto: "configuracoes ajustes backup senha atualizacao", ir: ir(() => navegar({ pagina: "config" })) },
    ];
    if (!dados) return atalhos;
    const vendas: Item[] = dados.vendas.map((v) => ({
      chave: `v-${v.id}`,
      grupo: "Vendas",
      titulo: `${apto(v.unidade)}${v.empreendimento ? ` · ${v.empreendimento}` : ""}`,
      sub: `${[v.comprador1, v.comprador2].filter(Boolean).join(" e ") || "Sem comprador"} · ${brlCurto(v.valor)}`,
      icone: "vendas",
      texto: normal(`${v.unidade} ${v.bloco} ${v.empreendimento ?? ""} ${v.comprador1 ?? ""} ${v.comprador2 ?? ""}`),
      ir: ir(() => navegar({ pagina: "contrato", id: v.id })),
    }));
    const clientes: Item[] = dados.clientes.map((c) => ({
      chave: `c-${c.id}`,
      grupo: "Clientes",
      titulo: c.nome,
      sub: [c.cpf && `CPF ${c.cpf}`, c.telefone].filter(Boolean).join(" · ") || "Sem CPF cadastrado",
      icone: "usuario",
      texto: normal(`${c.nome} ${c.email}`) + " " + digitos(`${c.cpf} ${c.telefone}`),
      ir: ir(() => navegar({ pagina: "pastas", caminho: ["clientes", String(c.id)] })),
    }));
    const emps: Item[] = dados.emps.map((e) => ({
      chave: `e-${e.id}`,
      grupo: "Empreendimentos",
      titulo: e.nome,
      sub: [e.construtora, e.cidade].filter(Boolean).join(" · ") || `${e.unidades ?? 0} venda(s)`,
      icone: "predio",
      texto: normal(`${e.nome} ${e.construtora} ${e.cidade} ${e.bairro}`),
      ir: ir(() => navegar({ pagina: "pastas", caminho: ["empreendimentos", String(e.id)] })),
    }));
    const termo = normal(q.trim());
    const num = digitos(q);
    const casa = (i: Item) => !termo || normal(i.titulo).includes(termo) || i.texto.includes(termo) || (num.length >= 3 && i.texto.includes(num));
    if (!termo) return [...atalhos.slice(0, 3), ...vendas.slice(0, 4), ...clientes.slice(0, 4)];
    return [...vendas.filter(casa).slice(0, 6), ...clientes.filter(casa).slice(0, 6), ...emps.filter(casa).slice(0, 4), ...atalhos.filter(casa)];
  }, [dados, q, fechar, navegar]);

  useEffect(() => {
    lista.current?.querySelector(".paleta-item.ativo")?.scrollIntoView({ block: "nearest" });
  }, [ativo]);

  if (!aberta) return null;

  let grupoAnterior = "";
  return (
    <div className="paleta-fundo" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className="paleta" role="dialog" aria-modal="true" aria-label="Buscar">
        <label className="paleta-campo">
          <Icone nome="busca" tamanho={20} />
          <input
            autoFocus
            value={q}
            placeholder="Buscar venda, cliente, CPF, telefone, empreendimento…"
            onChange={(e) => {
              setQ(e.target.value);
              setAtivo(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setAtivo((a) => Math.min(a + 1, itens.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setAtivo((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                itens[ativo]?.ir();
              } else if (e.key === "Escape") fechar();
            }}
          />
          <span className="tecla" style={{ fontSize: "0.72em", border: "1px solid var(--borda)", borderRadius: 6, padding: "2px 6px" }}>Esc</span>
        </label>
        <div className="paleta-resultados" ref={lista}>
          {itens.length === 0 && <p className="mudo" style={{ padding: "18px 10px", margin: 0 }}>Nada encontrado para "{q}".</p>}
          {itens.map((it, i) => {
            const titulo = it.grupo !== grupoAnterior ? it.grupo : null;
            grupoAnterior = it.grupo;
            return (
              <div key={it.chave}>
                {titulo && <div className="paleta-grupo">{titulo}</div>}
                <button className={i === ativo ? "paleta-item ativo" : "paleta-item"} onMouseEnter={() => setAtivo(i)} onClick={it.ir}>
                  <span className="icone-caixa"><Icone nome={it.icone} tamanho={18} /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ fontWeight: 500 }}>{it.titulo}</span>
                    {it.sub && <span className="sub">{it.sub}</span>}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
        <div className="paleta-rodape"><span>↑↓ navegar</span><span>Enter abrir</span><span>Esc fechar</span></div>
      </div>
    </div>
  );
}
