import Database from "@tauri-apps/plugin-sql";
import { gerarParcelas, PlanoVenda, TipoParcela } from "./plano";
import { hojeISO } from "./format";

let dbPromise: Promise<Database> | null = null;

export function getDb(): Promise<Database> {
  if (!dbPromise) dbPromise = Database.load("sqlite:barbosa.db");
  return dbPromise;
}

export async function closeDb() {
  if (!dbPromise) return;
  const db = await dbPromise;
  await db.close();
  dbPromise = null;
}

export interface Empreendimento {
  id: number;
  nome: string;
  construtora: string;
  endereco: string;
  entrega: string;
  unidades?: number;
}

export interface Cliente {
  id: number;
  nome: string;
  cpf: string;
  telefone: string;
  email: string;
  observacoes: string;
  vendas?: number;
}

export interface Parcela {
  id: number;
  venda_id: number;
  tipo: TipoParcela;
  numero: number;
  total: number;
  vencimento: string;
  valor: number;
  pago_em: string | null;
}

export interface VendaLista {
  id: number;
  unidade: string;
  empreendimento: string | null;
  comprador1: string | null;
  comprador2: string | null;
  valor: number;
  entrega: string;
  plano_entrada: number;
  pago_entrada: number;
  corretagem: number;
  proximo_venc: string | null;
}

export interface VendaCompleta {
  id: number;
  unidade: string;
  empreendimento_id: number | null;
  empreendimento: string | null;
  comprador1_id: number | null;
  comprador2_id: number | null;
  comprador1: string | null;
  comprador2: string | null;
  valor: number;
  pct_entrada: number;
  sinal: number;
  sinal_data: string;
  qtd_mensais: number;
  mensal: number;
  dia_pagamento: number;
  primeira_mensal: string;
  tem_corretagem: number;
  pct_corretagem: number;
  indice: string;
  entrega: string;
  observacoes: string;
  intermediarias: { id: number; data: string; valor: number }[];
  parcelas: Parcela[];
}

export interface FichaVenda extends PlanoVenda {
  empreendimento: string;
  unidade: string;
  comprador1: string;
  comprador2: string;
  indice: string;
  observacoes: string;
}

export async function listarEmpreendimentos(): Promise<Empreendimento[]> {
  const db = await getDb();
  return db.select<Empreendimento[]>(
    `SELECT e.*, (SELECT COUNT(*) FROM vendas v WHERE v.empreendimento_id = e.id) AS unidades
       FROM empreendimentos e ORDER BY e.nome COLLATE NOCASE`
  );
}

export async function salvarEmpreendimento(e: Omit<Empreendimento, "id"> & { id?: number }) {
  const db = await getDb();
  if (e.id) {
    await db.execute(
      `UPDATE empreendimentos SET nome=$1, construtora=$2, endereco=$3, entrega=$4 WHERE id=$5`,
      [e.nome.trim(), e.construtora.trim(), e.endereco.trim(), e.entrega, e.id]
    );
    return e.id;
  }
  const r = await db.execute(
    `INSERT INTO empreendimentos (nome, construtora, endereco, entrega) VALUES ($1,$2,$3,$4)`,
    [e.nome.trim(), e.construtora.trim(), e.endereco.trim(), e.entrega]
  );
  return Number(r.lastInsertId);
}

export async function excluirEmpreendimento(id: number) {
  const db = await getDb();
  await db.execute(`UPDATE vendas SET empreendimento_id = NULL WHERE empreendimento_id = $1`, [id]);
  await db.execute(`DELETE FROM empreendimentos WHERE id = $1`, [id]);
}

async function acharOuCriarEmpreendimento(nome: string, entrega: string): Promise<number | null> {
  const n = nome.trim();
  if (!n) return null;
  const db = await getDb();
  const achou = await db.select<{ id: number }[]>(`SELECT id FROM empreendimentos WHERE nome = $1 COLLATE NOCASE`, [n]);
  if (achou.length) return achou[0].id;
  return salvarEmpreendimento({ nome: n, construtora: "", endereco: "", entrega });
}

export async function listarClientes(): Promise<Cliente[]> {
  const db = await getDb();
  return db.select<Cliente[]>(
    `SELECT c.*, (SELECT COUNT(*) FROM vendas v WHERE v.comprador1_id = c.id OR v.comprador2_id = c.id) AS vendas
       FROM clientes c ORDER BY c.nome COLLATE NOCASE`
  );
}

export async function salvarCliente(c: Omit<Cliente, "id"> & { id?: number }) {
  const db = await getDb();
  const vals = [c.nome.trim(), c.cpf.trim(), c.telefone.trim(), c.email.trim(), c.observacoes.trim()];
  if (c.id) {
    await db.execute(`UPDATE clientes SET nome=$1, cpf=$2, telefone=$3, email=$4, observacoes=$5 WHERE id=$6`, [...vals, c.id]);
    return c.id;
  }
  const r = await db.execute(`INSERT INTO clientes (nome, cpf, telefone, email, observacoes) VALUES ($1,$2,$3,$4,$5)`, vals);
  return Number(r.lastInsertId);
}

export async function excluirCliente(id: number) {
  const db = await getDb();
  await db.execute(`UPDATE vendas SET comprador1_id = NULL WHERE comprador1_id = $1`, [id]);
  await db.execute(`UPDATE vendas SET comprador2_id = NULL WHERE comprador2_id = $1`, [id]);
  await db.execute(`DELETE FROM clientes WHERE id = $1`, [id]);
}

async function acharOuCriarCliente(nome: string): Promise<number | null> {
  const n = nome.trim();
  if (!n) return null;
  const db = await getDb();
  const achou = await db.select<{ id: number }[]>(`SELECT id FROM clientes WHERE nome = $1 COLLATE NOCASE`, [n]);
  if (achou.length) return achou[0].id;
  return salvarCliente({ nome: n, cpf: "", telefone: "", email: "", observacoes: "" });
}

export async function listarVendas(): Promise<VendaLista[]> {
  const db = await getDb();
  return db.select<VendaLista[]>(
    `SELECT v.id, v.unidade, v.valor, v.entrega,
            e.nome AS empreendimento, c1.nome AS comprador1, c2.nome AS comprador2,
            CASE WHEN v.tem_corretagem = 1 THEN CAST(ROUND(v.valor * v.pct_corretagem / 100.0) AS INTEGER) ELSE 0 END AS corretagem,
            COALESCE((SELECT SUM(p.valor) FROM parcelas p WHERE p.venda_id = v.id AND p.tipo <> 'financiamento'), 0) AS plano_entrada,
            COALESCE((SELECT SUM(p.valor) FROM parcelas p WHERE p.venda_id = v.id AND p.tipo <> 'financiamento' AND p.pago_em IS NOT NULL), 0) AS pago_entrada,
            (SELECT MIN(p.vencimento) FROM parcelas p WHERE p.venda_id = v.id AND p.tipo <> 'financiamento' AND p.pago_em IS NULL) AS proximo_venc
       FROM vendas v
       LEFT JOIN empreendimentos e ON e.id = v.empreendimento_id
       LEFT JOIN clientes c1 ON c1.id = v.comprador1_id
       LEFT JOIN clientes c2 ON c2.id = v.comprador2_id
      ORDER BY v.criado_em DESC, v.id DESC`
  );
}

export async function buscarVenda(id: number): Promise<VendaCompleta | null> {
  const db = await getDb();
  const linhas = await db.select<Omit<VendaCompleta, "intermediarias" | "parcelas">[]>(
    `SELECT v.*, e.nome AS empreendimento, c1.nome AS comprador1, c2.nome AS comprador2
       FROM vendas v
       LEFT JOIN empreendimentos e ON e.id = v.empreendimento_id
       LEFT JOIN clientes c1 ON c1.id = v.comprador1_id
       LEFT JOIN clientes c2 ON c2.id = v.comprador2_id
      WHERE v.id = $1`,
    [id]
  );
  if (!linhas.length) return null;
  const intermediarias = await db.select<{ id: number; data: string; valor: number }[]>(
    `SELECT id, data, valor FROM intermediarias WHERE venda_id = $1 ORDER BY data`,
    [id]
  );
  const parcelas = await db.select<Parcela[]>(
    `SELECT * FROM parcelas WHERE venda_id = $1
      ORDER BY vencimento, CASE tipo WHEN 'sinal' THEN 0 WHEN 'mensal' THEN 1 WHEN 'intermediaria' THEN 2 ELSE 3 END, numero`,
    [id]
  );
  return { ...linhas[0], intermediarias, parcelas };
}

export async function salvarVenda(f: FichaVenda, id?: number): Promise<number> {
  const db = await getDb();
  const empId = await acharOuCriarEmpreendimento(f.empreendimento, f.entrega);
  const c1 = await acharOuCriarCliente(f.comprador1);
  const c2 = await acharOuCriarCliente(f.comprador2);
  const campos = [
    empId, f.unidade.trim(), c1, c2, f.valor, f.pctEntrada, f.sinal, f.sinalData, Math.round(f.qtdMensais),
    f.mensal, Math.round(f.diaPagamento), f.primeiraMensal, f.temCorretagem ? 1 : 0, f.pctCorretagem,
    f.indice, f.entrega, f.observacoes,
  ];
  let vendaId = id;
  if (vendaId) {
    await db.execute(
      `UPDATE vendas SET empreendimento_id=$1, unidade=$2, comprador1_id=$3, comprador2_id=$4, valor=$5, pct_entrada=$6,
              sinal=$7, sinal_data=$8, qtd_mensais=$9, mensal=$10, dia_pagamento=$11, primeira_mensal=$12,
              tem_corretagem=$13, pct_corretagem=$14, indice=$15, entrega=$16, observacoes=$17
        WHERE id=$18`,
      [...campos, vendaId]
    );
  } else {
    const r = await db.execute(
      `INSERT INTO vendas (empreendimento_id, unidade, comprador1_id, comprador2_id, valor, pct_entrada, sinal, sinal_data,
              qtd_mensais, mensal, dia_pagamento, primeira_mensal, tem_corretagem, pct_corretagem, indice, entrega, observacoes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      campos
    );
    vendaId = Number(r.lastInsertId);
  }

  const antigas = await db.select<{ tipo: string; numero: number; pago_em: string | null }[]>(
    `SELECT tipo, numero, pago_em FROM parcelas WHERE venda_id = $1 AND pago_em IS NOT NULL`,
    [vendaId]
  );
  const pagos = new Map(antigas.map((p) => [`${p.tipo}:${p.numero}`, p.pago_em]));

  await db.execute(`DELETE FROM intermediarias WHERE venda_id = $1`, [vendaId]);
  for (const it of f.intermediarias.filter((i) => i.valor > 0 && i.data)) {
    await db.execute(`INSERT INTO intermediarias (venda_id, data, valor) VALUES ($1,$2,$3)`, [vendaId, it.data, it.valor]);
  }
  await db.execute(`DELETE FROM parcelas WHERE venda_id = $1`, [vendaId]);
  for (const p of gerarParcelas(f)) {
    await db.execute(
      `INSERT INTO parcelas (venda_id, tipo, numero, total, vencimento, valor, pago_em) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [vendaId, p.tipo, p.numero, p.total, p.vencimento, p.valor, pagos.get(`${p.tipo}:${p.numero}`) ?? null]
    );
  }
  return vendaId;
}

export async function excluirVenda(id: number) {
  const db = await getDb();
  await db.execute(`DELETE FROM parcelas WHERE venda_id = $1`, [id]);
  await db.execute(`DELETE FROM intermediarias WHERE venda_id = $1`, [id]);
  await db.execute(`DELETE FROM vendas WHERE id = $1`, [id]);
}

export async function marcarPagamento(parcelaId: number, pago: boolean) {
  const db = await getDb();
  await db.execute(`UPDATE parcelas SET pago_em = $1 WHERE id = $2`, [pago ? hojeISO() : null, parcelaId]);
}

export interface ParcelaComVenda extends Parcela {
  unidade: string;
  empreendimento: string | null;
}

export async function parcelasEmAberto(ate: string): Promise<ParcelaComVenda[]> {
  const db = await getDb();
  return db.select<ParcelaComVenda[]>(
    `SELECT p.*, v.unidade, e.nome AS empreendimento
       FROM parcelas p
       JOIN vendas v ON v.id = p.venda_id
       LEFT JOIN empreendimentos e ON e.id = v.empreendimento_id
      WHERE p.pago_em IS NULL AND p.tipo <> 'financiamento' AND p.vencimento <= $1
      ORDER BY p.vencimento`,
    [ate]
  );
}

const TABELAS = ["empreendimentos", "clientes", "vendas", "intermediarias", "parcelas"] as const;

export async function exportarTudo() {
  const db = await getDb();
  const dados: Record<string, unknown[]> = {};
  for (const t of TABELAS) dados[t] = await db.select<unknown[]>(`SELECT * FROM ${t}`);
  return { app: "Sistema Barbosa", formato: 1, exportado_em: new Date().toISOString(), dados };
}

export async function importarTudo(json: { formato?: number; dados?: Record<string, Record<string, unknown>[]> }) {
  if (!json?.dados) throw new Error("Arquivo não reconhecido. Use um arquivo exportado pelo Sistema Barbosa.");
  const db = await getDb();
  for (const t of [...TABELAS].reverse()) await db.execute(`DELETE FROM ${t}`);
  for (const t of TABELAS) {
    for (const linha of json.dados[t] ?? []) {
      const cols = Object.keys(linha);
      if (!cols.length) continue;
      const ph = cols.map((_, i) => `$${i + 1}`).join(",");
      await db.execute(`INSERT INTO ${t} (${cols.join(",")}) VALUES (${ph})`, cols.map((c) => linha[c]));
    }
  }
}

export async function lancamentosCSV(): Promise<string> {
  const db = await getDb();
  const linhas = await db.select<Record<string, string | number | null>[]>(
    `SELECT e.nome AS empreendimento, v.unidade, c1.nome AS comprador1, c2.nome AS comprador2,
            p.tipo, p.numero, p.total, p.vencimento, p.valor, p.pago_em
       FROM parcelas p JOIN vendas v ON v.id = p.venda_id
       LEFT JOIN empreendimentos e ON e.id = v.empreendimento_id
       LEFT JOIN clientes c1 ON c1.id = v.comprador1_id
       LEFT JOIN clientes c2 ON c2.id = v.comprador2_id
      ORDER BY e.nome, v.unidade, p.vencimento`
  );
  const cab = ["Empreendimento", "Unidade", "Comprador 1", "Comprador 2", "Tipo", "Parcela", "Vencimento", "Valor (R$)", "Pago em"];
  const esc = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const corpo = linhas.map((l) =>
    [l.empreendimento, l.unidade, l.comprador1, l.comprador2, l.tipo, `${l.numero}/${l.total}`, l.vencimento,
      (Number(l.valor) / 100).toFixed(2).replace(".", ","), l.pago_em ?? ""].map(esc).join(";")
  );
  return "﻿" + [cab.map(esc).join(";"), ...corpo].join("\r\n");
}

export async function copiarBancoPara(caminho: string) {
  const db = await getDb();
  await db.execute(`VACUUM INTO $1`, [caminho]);
}

export async function contagens() {
  const db = await getDb();
  const r = await db.select<{ vendas: number; clientes: number; empreendimentos: number; parcelas: number }[]>(
    `SELECT (SELECT COUNT(*) FROM vendas) AS vendas, (SELECT COUNT(*) FROM clientes) AS clientes,
            (SELECT COUNT(*) FROM empreendimentos) AS empreendimentos, (SELECT COUNT(*) FROM parcelas) AS parcelas`
  );
  return r[0];
}
