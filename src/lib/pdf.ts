// Motor dos comprovantes em PDF: fontes, cabeçalho, rodapé com a marca "Sistema Barbosa" e blocos visuais.
import pdfMake from "pdfmake/build/pdfmake";
import vfsRoboto from "pdfmake/build/vfs_fonts";
import type { Content, TDocumentDefinitions, TableCell } from "pdfmake/interfaces";
import { invoke } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";
import serifRegularUrl from "../assets/pdf/SourceSerif4-Regular.ttf?url";
import serifSemiUrl from "../assets/pdf/SourceSerif4-Semibold.ttf?url";
import { dataHora } from "./format";

export const COR = {
  navy: "#0B1A2E",
  texto: "#1F2C3F",
  mudo: "#5A6577",
  claro: "#8E9AAD",
  borda: "#DFE3EA",
  fundo: "#F4F6F9",
  ambar: "#F5A524",
  ambarFundo: "#FFF4DC",
  verde: "#2F6B45",
  verdeFundo: "#EAF2EC",
  vermelho: "#A8402B",
  vermelhoFundo: "#FDECEA",
  marca: "#D5DBE4",
};

// ---------- Fontes ----------

let pronto: Promise<void> | null = null;
let VFS: Record<string, string> = {};
const FONTES = {
  Roboto: { normal: "Roboto-Regular.ttf", bold: "Roboto-Medium.ttf", italics: "Roboto-Italic.ttf", bolditalics: "Roboto-MediumItalic.ttf" },
  Serif: { normal: "Serif-Regular.ttf", bold: "Serif-Semibold.ttf", italics: "Serif-Regular.ttf", bolditalics: "Serif-Semibold.ttf" },
};

async function base64DeUrl(url: string): Promise<string> {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

function carregarFontes() {
  return (pronto ??= (async () => {
    const [r, s] = await Promise.all([base64DeUrl(serifRegularUrl), base64DeUrl(serifSemiUrl)]);
    const vfs = (vfsRoboto as unknown as { pdfMake?: { vfs: Record<string, string> } }).pdfMake?.vfs ?? (vfsRoboto as unknown as Record<string, string>);
    VFS = { ...vfs, "Serif-Regular.ttf": r, "Serif-Semibold.ttf": s };
  })());
}

// ---------- Documento base ----------

export interface Cabecalho {
  tipo: string; // ex.: "Recibo de pagamento"
  codigo?: string; // ex.: "Nº R-0001-012"
}

export function documento(cab: Cabecalho, conteudo: Content[], opcoes: { titulo?: string } = {}): TDocumentDefinitions {
  const geradoEm = dataHora(new Date());
  return {
    pageSize: "A4",
    pageMargins: [48, 92, 48, 96],
    info: { title: opcoes.titulo ?? cab.tipo, author: "Sistema Barbosa", creator: "Sistema Barbosa" },
    defaultStyle: { font: "Roboto", fontSize: 10, color: COR.texto, lineHeight: 1.25 },
    styles: {
      kicker: { fontSize: 8, bold: true, color: COR.ambar, characterSpacing: 1.4 },
      titulo: { font: "Serif", fontSize: 24, color: COR.navy, lineHeight: 1.05 },
      subtitulo: { fontSize: 10.5, color: COR.mudo },
      secao: { font: "Serif", fontSize: 13.5, bold: true, color: COR.navy },
      rotulo: { fontSize: 7.5, color: COR.mudo, characterSpacing: 0.3 },
      valor: { fontSize: 10, color: COR.texto },
      cabTabela: { fontSize: 8, bold: true, color: COR.mudo },
      pequeno: { fontSize: 8.5, color: COR.mudo },
    },
    header: () => ({
      margin: [48, 30, 48, 0],
      stack: [
        {
          columns: [
            {
              width: 30,
              stack: [
                { canvas: [{ type: "rect", x: 0, y: 0, w: 24, h: 24, r: 6, color: COR.ambar }] },
                { text: "B", font: "Serif", bold: true, fontSize: 16, color: COR.navy, absolutePosition: { x: 55.5, y: 32.5 } },
              ],
            },
            { text: "Sistema Barbosa", font: "Serif", fontSize: 12.5, color: COR.navy, margin: [0, 4, 0, 0] },
            {
              width: "auto",
              alignment: "right",
              stack: [
                { text: cab.tipo.toUpperCase(), fontSize: 7.5, bold: true, color: COR.mudo, characterSpacing: 1.2 },
                cab.codigo ? { text: cab.codigo, fontSize: 8, color: COR.claro, margin: [0, 2, 0, 0] } : "",
              ],
            },
          ],
        },
        { canvas: [{ type: "line", x1: 0, y1: 10, x2: 499, y2: 10, lineWidth: 0.8, lineColor: COR.borda }] },
      ],
    }),
    footer: (pagina: number, total: number) => ({
      margin: [48, 18, 48, 0],
      stack: [
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: 499, y2: 0, lineWidth: 0.8, lineColor: COR.borda }] },
        { text: "Sistema Barbosa", font: "Serif", bold: true, fontSize: 22, color: COR.marca, alignment: "center", margin: [0, 10, 0, 0] },
        { text: `Página ${pagina} de ${total}  ·  Gerado em ${geradoEm}`, fontSize: 7, color: COR.claro, alignment: "center", margin: [0, 2, 0, 0] },
      ],
    }),
    content: conteudo,
  };
}

// ---------- Blocos ----------

export function topo(kicker: string, titulo: string, subtitulo?: string): Content {
  return {
    margin: [0, 6, 0, 18],
    stack: [
      { text: kicker.toUpperCase(), style: "kicker" },
      { text: titulo, style: "titulo", margin: [0, 6, 0, 0] },
      subtitulo ? { text: subtitulo, style: "subtitulo", margin: [0, 5, 0, 0] } : "",
    ],
  };
}

export function secao(titulo: string): Content {
  return {
    margin: [0, 18, 0, 8],
    columns: [
      { width: 8, canvas: [{ type: "rect", x: 0, y: 2.5, w: 3.5, h: 13, r: 1.5, color: COR.ambar }] },
      { text: titulo, style: "secao" },
    ],
  };
}

/** Faixa de caixas com rótulo pequeno e valor grande. O índice `destaque` fica em azul-marinho. */
export function caixas(itens: [string, string][], destaque = -1): Content {
  const cel = ([rot, val]: [string, string], i: number): TableCell => {
    const escuro = i === destaque;
    return {
      fillColor: escuro ? COR.navy : COR.fundo,
      margin: [10, 9, 10, 10],
      stack: [
        { text: rot, fontSize: 7.5, color: escuro ? "#AEB8C7" : COR.mudo },
        { text: val, font: "Serif", fontSize: 14.5, color: escuro ? COR.ambar : COR.navy, margin: [0, 3, 0, 0] },
      ],
    };
  };
  return {
    table: { widths: itens.map(() => "*"), body: [itens.map(cel)] },
    layout: { hLineWidth: () => 0, vLineWidth: () => 3, vLineColor: () => "#FFFFFF", paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 },
  };
}

/** Pares rótulo/valor em grade (2 ou 3 colunas). Valores vazios viram "—". */
export function dados(pares: [string, string | number | null | undefined][], colunas = 2): Content {
  const celulas: TableCell[] = pares.map(([r, v]) => ({
    stack: [
      { text: r, style: "rotulo" },
      { text: v === null || v === undefined || v === "" ? "—" : String(v), style: "valor", margin: [0, 1.5, 0, 0] },
    ],
    margin: [0, 5, 10, 5],
  }));
  while (celulas.length % colunas) celulas.push({ text: "" });
  const linhas: TableCell[][] = [];
  for (let i = 0; i < celulas.length; i += colunas) linhas.push(celulas.slice(i, i + colunas));
  return {
    table: { widths: Array(colunas).fill("*"), body: linhas, dontBreakRows: true },
    layout: {
      hLineWidth: (i: number, node: { table: { body: unknown[] } }) => (i === 0 || i === node.table.body.length ? 0 : 0.6),
      vLineWidth: () => 0,
      hLineColor: () => COR.borda,
      paddingLeft: () => 0,
      paddingRight: () => 0,
    },
  };
}

export interface ColunaTabela {
  titulo: string;
  largura: string | number;
  alinhar?: "left" | "right" | "center";
}

/** Tabela com cabeçalho claro, linhas alternadas e, opcionalmente, linha de total em destaque. */
export function tabela(colunas: ColunaTabela[], linhas: Content[][], total?: Content[]): Content {
  const cab: TableCell[] = colunas.map((c) => ({ text: c.titulo.toUpperCase(), style: "cabTabela", alignment: c.alinhar ?? "left", characterSpacing: 0.4 }));
  const corpo: TableCell[][] = linhas.map((l) => l.map((cel, i) => ({ ...(typeof cel === "object" ? cel : { text: cel }), alignment: colunas[i].alinhar ?? "left" }) as TableCell));
  if (total)
    corpo.push(
      total.map((cel, i) => ({ ...(typeof cel === "object" ? cel : { text: cel }), bold: true, color: COR.navy, alignment: colunas[i].alinhar ?? "left" }) as TableCell)
    );
  const n = corpo.length;
  return {
    table: { headerRows: 1, dontBreakRows: true, widths: colunas.map((c) => c.largura), body: [cab, ...corpo] },
    layout: {
      fillColor: (i: number) => (i === 0 ? COR.fundo : total && i === n ? COR.ambarFundo : i % 2 === 0 ? "#FAFBFC" : null),
      hLineWidth: (i: number) => (i === 0 ? 0 : 0.6),
      vLineWidth: () => 0,
      hLineColor: () => COR.borda,
      paddingTop: () => 6,
      paddingBottom: () => 6,
      paddingLeft: () => 8,
      paddingRight: () => 8,
    },
  };
}

export function situacao(texto: string, tipo: "pago" | "aberto" | "atrasado" | "mes" | "entrega"): Content {
  const cor = { pago: COR.verde, aberto: COR.mudo, atrasado: COR.vermelho, mes: "#8A5A00", entrega: COR.navy }[tipo];
  return { text: texto, color: cor, bold: tipo !== "aberto", fontSize: 8.5 };
}

export function paragrafo(texto: Content, margem: [number, number, number, number] = [0, 0, 0, 10]): Content {
  return { text: texto, fontSize: 10.5, lineHeight: 1.45, margin: margem, alignment: "justify" };
}

export function aviso(texto: string): Content {
  return {
    margin: [0, 10, 0, 0],
    table: { widths: ["*"], body: [[{ text: texto, fontSize: 9, color: "#4A3200", margin: [10, 8, 10, 8], fillColor: COR.ambarFundo }]] },
    layout: "noBorders",
  };
}

/** Linhas de assinatura lado a lado. */
export function assinaturas(pessoas: { nome: string; papel: string }[]): Content {
  const cols: Content[] = pessoas.map((p) => ({
    stack: [
      { canvas: [{ type: "line" as const, x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.8, lineColor: COR.texto }] },
      { text: p.nome || " ", fontSize: 9.5, color: COR.texto, margin: [0, 5, 0, 0] },
      { text: p.papel, fontSize: 7.5, color: COR.mudo },
    ],
    width: "*",
  }));
  const linhas: Content[] = [];
  for (let i = 0; i < cols.length; i += 2) linhas.push({ columns: cols.slice(i, i + 2) as never, columnGap: 40, margin: [0, 42, 0, 0] });
  return { stack: linhas, unbreakable: true };
}

// ---------- Gerar, salvar e abrir ----------

export async function gerarBytes(def: TDocumentDefinitions): Promise<Uint8Array> {
  await carregarFontes();
  return new Promise((ok, falha) => {
    try {
      pdfMake.createPdf(def, undefined, FONTES, VFS).getBuffer((buf: ArrayBuffer | Uint8Array) => ok(buf instanceof Uint8Array ? buf : new Uint8Array(buf)));
    } catch (e) {
      falha(e);
    }
  });
}

/** Salva em Documentos/Sistema Barbosa/Comprovantes e abre o PDF. Devolve o caminho. */
export async function salvarEAbrir(nome: string, def: TDocumentDefinitions): Promise<string> {
  const bytes = await gerarBytes(def);
  const caminho = await invoke<string>("salvar_pdf", { nome, bytes: Array.from(bytes) });
  openPath(caminho).catch(() => {});
  return caminho;
}
