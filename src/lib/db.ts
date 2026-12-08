import Database from "@tauri-apps/plugin-sql";
import { invoke } from "@tauri-apps/api/core";
import { gerarParcelas, ModoRecalculo, PlanoVenda, redistribuir, TipoParcela } from "./plano";
export type { PlanoVenda } from "./plano";
import { hojeISO } from "./format";

let dbPromise: Promise<Database> | null = null;

export function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      // Corrige a "impressão digital" das migrações antes de abrir (ver preparar_banco no lib.rs).
      await invoke("preparar_banco").catch(() => 0);
      return Database.load("sqlite:barbosa.db");
    })();
    // Se falhar, permite tentar de novo depois.
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

export async function closeDb() {
  if (!dbPromise) return;
  const db = await dbPromise;
  await db.close();
  dbPromise = null;
}

// ---------- Tipos ----------

export interface Empreendimento {
  id: number;
  nome: string;
  construtora: string;
  endereco: string;
  cep: string;
  bairro: string;
  cidade: string;
  uf: string;
  entrega: string;
  status: string;
  obra_pct: number;
  torres: number;
  andares: number;
  total_unid: number;
  tipologias: string;
  lazer: string;
  contato: string;
  observacoes: string;
  numero: string;
  unid_suite: number;
  unid_sem_suite: number;
  valor_suite: number; // valor médio da unidade com suíte (centavos)
  valor_sem_suite: number;
  // calculados
  unidades?: number; // vendas registradas
  vgv?: number; // soma dos valores vendidos
  recebido?: number; // entradas recebidas
  vendidas_suite?: number;
  vendidas_sem_suite?: number;
  corretagem?: number;
}

/** VGV: valor de todas as unidades (com suíte × valor médio + sem suíte × valor médio). */
export const vgvEmpreendimento = (e: Pick<Empreendimento, "unid_suite" | "unid_sem_suite" | "valor_suite" | "valor_sem_suite">) =>
  (e.unid_suite || 0) * (e.valor_suite || 0) + (e.unid_sem_suite || 0) * (e.valor_sem_suite || 0);

/** Total de unidades: as com/sem suíte, se informadas; senão o total digitado. */
export const totalUnidades = (e: Pick<Empreendimento, "unid_suite" | "unid_sem_suite" | "total_unid">) =>
  (e.unid_suite || 0) + (e.unid_sem_suite || 0) || e.total_unid || 0;

export type DadosEmpreendimento = Omit<Empreendimento, "id" | "unidades" | "vgv" | "recebido" | "vendidas_suite" | "vendidas_sem_suite" | "corretagem"> & { id?: number };

export const empreendimentoVazio = (): DadosEmpreendimento => ({
  nome: "", construtora: "", endereco: "", cep: "", bairro: "", cidade: "", uf: "", entrega: "", status: "Em obras",
  obra_pct: 0, torres: 0, andares: 0, total_unid: 0, tipologias: "", lazer: "", contato: "", observacoes: "",
  numero: "", unid_suite: 0, unid_sem_suite: 0, valor_suite: 0, valor_sem_suite: 0,
});

const CAMPOS_EMP = ["nome", "construtora", "endereco", "cep", "bairro", "cidade", "uf", "entrega", "status", "obra_pct", "torres", "andares", "total_unid", "tipologias", "lazer", "contato", "observacoes", "numero", "unid_suite", "unid_sem_suite", "valor_suite", "valor_sem_suite"] as const;

export interface Cliente {
  id: number;
  nome: string;
  cpf: string;
  rg: string;
  nascimento: string;
  estado_civil: string;
  profissao: string;
  nacionalidade: string;
  telefone: string;
  email: string;
  cep: string;
  endereco: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: string;
  observacoes: string;
  vendas?: number;
}

export type DadosCliente = Omit<Cliente, "id" | "vendas"> & { id?: number };

export const clienteVazio = (): DadosCliente => ({
  nome: "", cpf: "", rg: "", nascimento: "", estado_civil: "", profissao: "", nacionalidade: "Brasileira",
  telefone: "", email: "", cep: "", endereco: "", numero: "", bairro: "", cidade: "", uf: "", observacoes: "",
});

/** "Rua X, 120 · Bairro · Cidade/UF" */
export const enderecoCompleto = (c: { endereco?: string; numero?: string; bairro?: string; cidade?: string; uf?: string }) =>
  [[c.endereco, c.numero].filter(Boolean).join(", "), c.bairro, [c.cidade, c.uf].filter(Boolean).join("/")].filter(Boolean).join(" · ");

const CAMPOS_CLIENTE = ["nome", "cpf", "rg", "nascimento", "estado_civil", "profissao", "nacionalidade", "telefone", "email", "cep", "endereco", "numero", "bairro", "cidade", "uf", "observacoes"] as const;

export interface Parcela {
  id: number;
  venda_id: number;
  tipo: TipoParcela;
  numero: number;
  total: number;
  vencimento: string;
  valor: number;
  pago_em: string | null;
  valor_pago: number | null;
  forma: string;
  observacao: string;
  ajustada: number;
  avulsa: number;
}

export interface Anexo {
  id: number;
  venda_id: number;
  parcela_id: number | null;
  categoria: string;
  nome: string;
  caminho: string;
  tamanho: number;
  criado_em: string;
  titulo: string;
  observacao: string;
  cliente_id: number | null;
}

export const CATEGORIAS_ANEXO = ["Contrato", "Comprovante", "Documento pessoal", "Outro"];

export interface VendaLista {
  id: number;
  unidade: string;
  bloco: string;
  empreendimento_id: number | null;
  comprador1_id: number | null;
  comprador2_id: number | null;
  telefone1: string | null;
  atrasadas: number;
  anexos: number;
  empreendimento: string | null;
  comprador1: string | null;
  comprador2: string | null;
  valor: number;
  entrega: string;
  plano_entrada: number;
  pago_entrada: number;
  corretagem: number;
  proximo_venc: string | null;
  suite: string;
  assinatura: string;
  pos_obra: number;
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
  compradores: (Cliente | null)[];
  anexos: Anexo[];
  chaves: number;
  vagas_cobertura: string;
  papel1: string;
  papel2: string;
  data_venda: string;
  bloco: string;
  andar: string;
  area: number;
  vagas: number;
  banco: string;
  corretor: string;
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
  suite: string;
  assinatura: string;
  pos_obra: number;
  pos_valor: number;
  pos_parcelas: number;
  pos_inicio: string;
  pos_juros: number;
  pos_igpm: string;
  incc_de: string;
  incc_ate: string;
  intermediarias: { id: number; data: string; valor: number }[];
  parcelas: Parcela[];
}

/** Plano de pagamento de uma venda já salva. */
export function planoDaVenda(v: VendaCompleta): PlanoVenda {
  return {
    valor: v.valor, pctEntrada: v.pct_entrada, sinal: v.sinal, sinalData: v.sinal_data, qtdMensais: v.qtd_mensais, mensal: v.mensal,
    diaPagamento: v.dia_pagamento, primeiraMensal: v.primeira_mensal, intermediarias: v.intermediarias, chaves: v.chaves,
    temCorretagem: !!v.tem_corretagem, pctCorretagem: v.pct_corretagem, entrega: v.entrega,
    posObra: !!v.pos_obra, posValor: v.pos_valor || 0, posParcelas: v.pos_parcelas || 12, posInicio: v.pos_inicio || "", posJuros: v.pos_juros ?? 1,
  };
}

/** IGP-M digitado à mão na venda: {"AAAA-MM": 0.45} */
export const igpmDigitado = (v: { pos_igpm?: string }): Record<string, number> => {
  try {
    const o = JSON.parse(v.pos_igpm || "{}");
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
};

export async function salvarIgpmDigitado(vendaId: number, valores: Record<string, number>) {
  const db = await getDb();
  await db.execute(`UPDATE vendas SET pos_igpm = $1 WHERE id = $2`, [JSON.stringify(valores), vendaId]);
}

export async function salvarPeriodoIncc(vendaId: number, de: string, ate: string) {
  const db = await getDb();
  await db.execute(`UPDATE vendas SET incc_de = $1, incc_ate = $2 WHERE id = $3`, [de, ate, vendaId]);
}

export interface FichaVenda extends PlanoVenda {
  empreendimento: string;
  unidade: string;
  bloco: string;
  andar: string;
  area: number;
  vagas: number;
  dataVenda: string;
  banco: string;
  corretor: string;
  vagasCobertura: string;
  comprador1: DadosCliente;
  comprador2: DadosCliente;
  papel1: string;
  papel2: string;
  indice: string;
  observacoes: string;
  suite: string; // 'com' | 'sem' | ''
  assinatura: string; // 'Digital' | 'Presencial' | ''
}

export const ASSINATURAS = ["Presencial", "Digital"];

export const PAPEIS = ["Comprador", "Cônjuge", "Companheiro(a)", "Sócio(a)", "Fiador(a)", "Procurador(a)"];

// ---------- Empreendimentos ----------

export async function listarEmpreendimentos(): Promise<Empreendimento[]> {
  const db = await getDb();
  return db.select<Empreendimento[]>(
    `SELECT e.*,
            (SELECT COUNT(*) FROM vendas v WHERE v.empreendimento_id = e.id) AS unidades,
            COALESCE((SELECT SUM(v.valor) FROM vendas v WHERE v.empreendimento_id = e.id), 0) AS vgv,
            COALESCE((SELECT SUM(COALESCE(p.valor_pago, p.valor)) FROM parcelas p JOIN vendas v ON v.id = p.venda_id
                       WHERE v.empreendimento_id = e.id AND p.pago_em IS NOT NULL AND p.tipo <> 'financiamento'), 0) AS recebido,
            (SELECT COUNT(*) FROM vendas v WHERE v.empreendimento_id = e.id AND v.suite = 'com') AS vendidas_suite,
            (SELECT COUNT(*) FROM vendas v WHERE v.empreendimento_id = e.id AND v.suite = 'sem') AS vendidas_sem_suite,
            COALESCE((SELECT SUM(CASE WHEN v.tem_corretagem = 1 THEN CAST(ROUND(v.valor * v.pct_corretagem / 100.0) AS INTEGER) ELSE 0 END)
                       FROM vendas v WHERE v.empreendimento_id = e.id), 0) AS corretagem
       FROM empreendimentos e ORDER BY e.nome COLLATE NOCASE`
  );
}

export async function salvarEmpreendimento(e: DadosEmpreendimento): Promise<number> {
  const db = await getDb();
  const vals = CAMPOS_EMP.map((k) => (typeof e[k] === "number" ? e[k] : String(e[k] ?? "").trim()));
  if (e.id) {
    const sets = CAMPOS_EMP.map((k, i) => `${k}=$${i + 1}`).join(", ");
    await db.execute(`UPDATE empreendimentos SET ${sets} WHERE id=$${CAMPOS_EMP.length + 1}`, [...vals, e.id]);
    return e.id;
  }
  const ph = CAMPOS_EMP.map((_, i) => `$${i + 1}`).join(",");
  const r = await db.execute(`INSERT INTO empreendimentos (${CAMPOS_EMP.join(",")}) VALUES (${ph})`, vals);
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
  return salvarEmpreendimento({ ...empreendimentoVazio(), nome: n, entrega });
}

// ---------- Clientes ----------

export async function listarClientes(): Promise<Cliente[]> {
  const db = await getDb();
  return db.select<Cliente[]>(
    `SELECT c.*, (SELECT COUNT(*) FROM vendas v WHERE v.comprador1_id = c.id OR v.comprador2_id = c.id) AS vendas
       FROM clientes c ORDER BY c.nome COLLATE NOCASE`
  );
}

export async function salvarCliente(c: DadosCliente): Promise<number> {
  const db = await getDb();
  const vals = CAMPOS_CLIENTE.map((k) => String(c[k] ?? "").trim());
  if (c.id) {
    const sets = CAMPOS_CLIENTE.map((k, i) => `${k}=$${i + 1}`).join(", ");
    await db.execute(`UPDATE clientes SET ${sets} WHERE id=$${CAMPOS_CLIENTE.length + 1}`, [...vals, c.id]);
    return c.id;
  }
  const ph = CAMPOS_CLIENTE.map((_, i) => `$${i + 1}`).join(",");
  const r = await db.execute(`INSERT INTO clientes (${CAMPOS_CLIENTE.join(",")}) VALUES (${ph})`, vals);
  return Number(r.lastInsertId);
}

export async function excluirCliente(id: number) {
  const db = await getDb();
  await db.execute(`UPDATE vendas SET comprador1_id = NULL WHERE comprador1_id = $1`, [id]);
  await db.execute(`UPDATE vendas SET comprador2_id = NULL WHERE comprador2_id = $1`, [id]);
  await db.execute(`DELETE FROM clientes WHERE id = $1`, [id]);
}

/** Grava o comprador da ficha: atualiza quem já existe (por id, CPF ou nome) sem apagar dados já preenchidos. */
async function salvarComprador(c: DadosCliente): Promise<number | null> {
  const nome = c.nome.trim();
  if (!nome) return null;
  const db = await getDb();
  let id = c.id;
  const cpf = c.cpf.replace(/\D/g, "");
  if (!id && cpf) {
    const r = await db.select<{ id: number }[]>(`SELECT id FROM clientes WHERE REPLACE(REPLACE(cpf,'.',''),'-','') = $1`, [cpf]);
    id = r[0]?.id;
  }
  if (!id) {
    const r = await db.select<{ id: number }[]>(`SELECT id FROM clientes WHERE nome = $1 COLLATE NOCASE`, [nome]);
    id = r[0]?.id;
  }
  if (!id) return salvarCliente({ ...c, id: undefined });
  const campos = CAMPOS_CLIENTE.filter((k) => k !== "observacoes");
  const sets = campos.map((k, i) => `${k} = COALESCE(NULLIF($${i + 1}, ''), ${k})`).join(", ");
  await db.execute(`UPDATE clientes SET ${sets} WHERE id = $${campos.length + 1}`, [...campos.map((k) => String(c[k] ?? "").trim()), id]);
  return id;
}

// ---------- Vendas ----------

/** Valor que conta para a entrada: o que foi pago de fato, ou o valor previsto se ainda está em aberto. */
const VALOR_EFETIVO = "CASE WHEN p.pago_em IS NOT NULL THEN COALESCE(p.valor_pago, p.valor) ELSE p.valor END";

export async function listarVendas(clienteId?: number): Promise<VendaLista[]> {
  const db = await getDb();
  const filtro = clienteId ? "WHERE v.comprador1_id = $1 OR v.comprador2_id = $1" : "";
  return db.select<VendaLista[]>(
    `SELECT v.id, v.unidade, v.bloco, v.valor, v.entrega, v.empreendimento_id, v.comprador1_id, v.comprador2_id, v.suite, v.assinatura, v.pos_obra,
            e.nome AS empreendimento, c1.nome AS comprador1, c2.nome AS comprador2, c1.telefone AS telefone1,
            CASE WHEN v.tem_corretagem = 1 THEN CAST(ROUND(v.valor * v.pct_corretagem / 100.0) AS INTEGER) ELSE 0 END AS corretagem,
            COALESCE((SELECT SUM(${VALOR_EFETIVO}) FROM parcelas p WHERE p.venda_id = v.id AND p.tipo NOT IN ('financiamento','posobra')), 0) AS plano_entrada,
            COALESCE((SELECT SUM(COALESCE(p.valor_pago, p.valor)) FROM parcelas p WHERE p.venda_id = v.id AND p.tipo NOT IN ('financiamento','posobra') AND p.pago_em IS NOT NULL), 0) AS pago_entrada,
            (SELECT MIN(p.vencimento) FROM parcelas p WHERE p.venda_id = v.id AND p.tipo <> 'financiamento' AND p.pago_em IS NULL) AS proximo_venc,
            (SELECT COUNT(*) FROM parcelas p WHERE p.venda_id = v.id AND p.tipo <> 'financiamento' AND p.pago_em IS NULL AND p.vencimento < date('now','localtime')) AS atrasadas,
            (SELECT COUNT(*) FROM anexos a WHERE a.venda_id = v.id) AS anexos
       FROM vendas v
       LEFT JOIN empreendimentos e ON e.id = v.empreendimento_id
       LEFT JOIN clientes c1 ON c1.id = v.comprador1_id
       LEFT JOIN clientes c2 ON c2.id = v.comprador2_id
      ${filtro}
      ORDER BY v.criado_em DESC, v.id DESC`,
    clienteId ? [clienteId] : []
  );
}

export async function buscarVenda(id: number): Promise<VendaCompleta | null> {
  const db = await getDb();
  const linhas = await db.select<Omit<VendaCompleta, "intermediarias" | "parcelas" | "compradores" | "anexos">[]>(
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
  const v = linhas[0] as unknown as { comprador1_id: number | null; comprador2_id: number | null };
  const compradores: (Cliente | null)[] = [];
  for (const cid of [v.comprador1_id, v.comprador2_id]) {
    compradores.push(cid ? (await db.select<Cliente[]>(`SELECT * FROM clientes WHERE id = $1`, [cid]))[0] ?? null : null);
  }
  const parcelas = await db.select<Parcela[]>(
    `SELECT * FROM parcelas WHERE venda_id = $1
      ORDER BY vencimento, CASE tipo WHEN 'sinal' THEN 0 WHEN 'mensal' THEN 1 WHEN 'intermediaria' THEN 2 WHEN 'chaves' THEN 3 ELSE 4 END, numero`,
    [id]
  );
  const anexos = await listarAnexos(id);
  return { ...linhas[0], compradores, intermediarias, parcelas, anexos };
}

/**
 * Cria ou atualiza a venda. As parcelas pagas ficam como estão (valor pago, forma, anexos);
 * as em aberto são recalculadas pela ficha.
 */
export async function salvarVenda(f: FichaVenda, id?: number): Promise<number> {
  const db = await getDb();
  const empId = await acharOuCriarEmpreendimento(f.empreendimento, f.entrega);
  const c1 = await salvarComprador(f.comprador1);
  const c2 = await salvarComprador(f.comprador2);
  const campos = [
    empId, f.unidade.trim(), c1, c2, f.valor, f.pctEntrada, f.sinal, f.sinalData, Math.round(f.qtdMensais),
    f.mensal, Math.round(f.diaPagamento), f.primeiraMensal, f.temCorretagem ? 1 : 0, f.pctCorretagem,
    f.indice, f.entrega, f.observacoes,
    f.dataVenda, f.bloco.trim(), f.andar.trim(), f.area || 0, Math.round(f.vagas || 0), f.banco.trim(), f.corretor.trim(),
    f.chaves || 0, f.vagasCobertura, f.papel1 || "Comprador", f.papel2 || "Cônjuge",
    f.suite || "", f.assinatura || "", f.posObra ? 1 : 0, f.posValor || 0, Math.round(f.posParcelas || 12), f.posInicio || "", f.posJuros ?? 1,
  ];
  let vendaId = id;
  if (vendaId) {
    await db.execute(
      `UPDATE vendas SET empreendimento_id=$1, unidade=$2, comprador1_id=$3, comprador2_id=$4, valor=$5, pct_entrada=$6,
              sinal=$7, sinal_data=$8, qtd_mensais=$9, mensal=$10, dia_pagamento=$11, primeira_mensal=$12,
              tem_corretagem=$13, pct_corretagem=$14, indice=$15, entrega=$16, observacoes=$17,
              data_venda=$18, bloco=$19, andar=$20, area=$21, vagas=$22, banco=$23, corretor=$24,
              chaves=$25, vagas_cobertura=$26, papel1=$27, papel2=$28,
              suite=$29, assinatura=$30, pos_obra=$31, pos_valor=$32, pos_parcelas=$33, pos_inicio=$34, pos_juros=$35
        WHERE id=$36`,
      [...campos, vendaId]
    );
  } else {
    const r = await db.execute(
      `INSERT INTO vendas (empreendimento_id, unidade, comprador1_id, comprador2_id, valor, pct_entrada, sinal, sinal_data,
              qtd_mensais, mensal, dia_pagamento, primeira_mensal, tem_corretagem, pct_corretagem, indice, entrega, observacoes,
              data_venda, bloco, andar, area, vagas, banco, corretor, chaves, vagas_cobertura, papel1, papel2,
              suite, assinatura, pos_obra, pos_valor, pos_parcelas, pos_inicio, pos_juros)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,
               $29,$30,$31,$32,$33,$34,$35)`,
      campos
    );
    vendaId = Number(r.lastInsertId);
  }

  await db.execute(`DELETE FROM intermediarias WHERE venda_id = $1`, [vendaId]);
  for (const it of f.intermediarias.filter((i) => i.valor > 0 && i.data)) {
    await db.execute(`INSERT INTO intermediarias (venda_id, data, valor) VALUES ($1,$2,$3)`, [vendaId, it.data, it.valor]);
  }

  // Sincroniza as parcelas no lugar (mantém os ids, para os anexos continuarem ligados).
  // As parcelas criadas à mão (avulsas) não são tocadas aqui.
  const existentes = await db.select<{ id: number; tipo: string; numero: number; pago_em: string | null }[]>(
    `SELECT id, tipo, numero, pago_em FROM parcelas WHERE venda_id = $1 AND avulsa = 0 AND tipo <> 'posobra'`,
    [vendaId]
  );
  const porChave = new Map(existentes.map((p) => [`${p.tipo}:${p.numero}`, p]));
  const usadas = new Set<number>();
  for (const p of gerarParcelas(f)) {
    const atual = porChave.get(`${p.tipo}:${p.numero}`);
    if (atual) {
      usadas.add(atual.id);
      if (atual.pago_em) {
        await db.execute(`UPDATE parcelas SET total = $1 WHERE id = $2`, [p.total, atual.id]);
      } else {
        await db.execute(`UPDATE parcelas SET total=$1, vencimento=$2, valor=$3, ajustada=0 WHERE id=$4`, [p.total, p.vencimento, p.valor, atual.id]);
      }
    } else {
      await db.execute(
        `INSERT INTO parcelas (venda_id, tipo, numero, total, vencimento, valor) VALUES ($1,$2,$3,$4,$5,$6)`,
        [vendaId, p.tipo, p.numero, p.total, p.vencimento, p.valor]
      );
    }
  }
  // Parcelas que saíram do plano: as pagas ficam (histórico), as em aberto somem.
  for (const p of existentes) {
    if (!usadas.has(p.id) && !p.pago_em) await db.execute(`DELETE FROM parcelas WHERE id = $1`, [p.id]);
  }
  // Pós-obra: as parcelas são montadas pela tela da venda (dependem do INCC e do IGP-M). Sem pós-obra, saem as em aberto.
  if (!f.posObra) await db.execute(`DELETE FROM parcelas WHERE venda_id = $1 AND tipo = 'posobra' AND avulsa = 0 AND pago_em IS NULL`, [vendaId]);
  await renumerarAvulsas(vendaId);
  return vendaId;
}

/** Avulsas vêm depois das do plano: "Mensal 25 de 25". Atualiza o total de cada tipo. */
async function renumerarAvulsas(vendaId: number) {
  const db = await getDb();
  const linhas = await db.select<{ id: number; tipo: string; avulsa: number; numero: number }[]>(
    `SELECT id, tipo, avulsa, numero FROM parcelas WHERE venda_id = $1 ORDER BY avulsa, vencimento, numero`,
    [vendaId]
  );
  const porTipo = new Map<string, typeof linhas>();
  for (const l of linhas) porTipo.set(l.tipo, [...(porTipo.get(l.tipo) ?? []), l]);
  for (const [, lista] of porTipo) {
    if (!lista.some((l) => l.avulsa)) continue;
    const doPlano = lista.filter((l) => !l.avulsa).length;
    let n = doPlano;
    for (const l of lista) {
      if (l.avulsa) await db.execute(`UPDATE parcelas SET numero = $1, total = $2 WHERE id = $3`, [++n, lista.length, l.id]);
      else await db.execute(`UPDATE parcelas SET total = $1 WHERE id = $2`, [lista.length, l.id]);
    }
  }
}

/** Cria uma parcela à mão (mensal ou intermediária). Pode abater o valor das outras em aberto. */
export async function criarParcela(vendaId: number, tipo: "mensal" | "intermediaria", valor: number, vencimento: string, modo: ModoRecalculo) {
  const db = await getDb();
  const r = await db.execute(
    `INSERT INTO parcelas (venda_id, tipo, numero, total, vencimento, valor, avulsa) VALUES ($1,$2,0,0,$3,$4,1)`,
    [vendaId, tipo, vencimento, valor]
  );
  const novaId = Number(r.lastInsertId);
  if (modo !== "nenhum") {
    const abertas = await abertasParaRecalculo(vendaId, novaId, tipo);
    await aplicarRecalculo(redistribuir(abertas, valor, modo), hojeISO(), "Quitada pela parcela nova", new Map(abertas.map((x) => [x.id, x.valor])));
  }
  await renumerarAvulsas(vendaId);
}

/** Exclui uma parcela criada à mão (só as avulsas em aberto). */
export async function excluirParcelaAvulsa(p: Parcela) {
  if (!p.avulsa || p.pago_em) return;
  const db = await getDb();
  await db.execute(`DELETE FROM parcelas WHERE id = $1`, [p.id]);
  await renumerarAvulsas(p.venda_id);
}

/** Cria/atualiza as parcelas do pós-obra conforme o cálculo (só mexe nas em aberto). Devolve se mudou algo. */
export async function sincronizarPosObra(vendaId: number, linhas: { numero: number; vencimento: string; valor: number }[]): Promise<boolean> {
  const db = await getDb();
  const atuais = await db.select<{ id: number; numero: number; vencimento: string; valor: number; pago_em: string | null; total: number; ajustada: number }[]>(
    `SELECT id, numero, vencimento, valor, pago_em, total, ajustada FROM parcelas WHERE venda_id = $1 AND tipo = 'posobra' AND avulsa = 0`,
    [vendaId]
  );
  const total = linhas.length;
  let mudou = false;
  for (const l of linhas) {
    const a = atuais.find((x) => x.numero === l.numero);
    if (!a) {
      if (l.valor <= 0) continue;
      await db.execute(`INSERT INTO parcelas (venda_id, tipo, numero, total, vencimento, valor) VALUES ($1,'posobra',$2,$3,$4,$5)`, [vendaId, l.numero, total, l.vencimento, l.valor]);
      mudou = true;
    } else if (!a.pago_em && l.valor <= 0) {
      // Valor zero: ou escolheram não pagar neste mês (o saldo só é corrigido), ou o saldo já zerou (pagaram a mais).
      const semPagamento = !!a.ajustada;
      await db.execute(
        `UPDATE parcelas SET valor = 0, pago_em = $1, valor_pago = 0, forma = $2, observacao = $3, total = $4 WHERE id = $5`,
        [semPagamento ? a.vencimento : hojeISO(), semPagamento ? "Sem pagamento" : "Antecipação", semPagamento ? "Mês sem pagamento" : "Saldo do pós-obra já quitado", total, a.id]
      );
      mudou = true;
    } else if (!a.pago_em && (a.valor !== l.valor || a.vencimento !== l.vencimento || a.total !== total)) {
      await db.execute(`UPDATE parcelas SET valor = $1, vencimento = $2, total = $3 WHERE id = $4`, [l.valor, l.vencimento, total, a.id]);
      mudou = true;
    } else if (a.pago_em && a.total !== total) {
      await db.execute(`UPDATE parcelas SET total = $1 WHERE id = $2`, [total, a.id]);
      mudou = true;
    }
  }
  for (const a of atuais) {
    if (a.numero > total && !a.pago_em) {
      await db.execute(`DELETE FROM parcelas WHERE id = $1`, [a.id]);
      mudou = true;
    }
  }
  return mudou;
}

export async function excluirVenda(id: number) {
  const db = await getDb();
  for (const a of await listarAnexos(id)) await invoke("excluir_arquivo", { caminho: a.caminho }).catch(() => {});
  await db.execute(`DELETE FROM anexos WHERE venda_id = $1`, [id]);
  await db.execute(`DELETE FROM parcelas WHERE venda_id = $1`, [id]);
  await db.execute(`DELETE FROM intermediarias WHERE venda_id = $1`, [id]);
  await db.execute(`DELETE FROM vendas WHERE id = $1`, [id]);
}

// ---------- Pagamentos e recálculo ----------

/** Parcelas em aberto da venda que podem ser recalculadas (não entra o financiamento). */
/** Parcelas em aberto que absorvem a diferença: as do mesmo tipo (ex.: mensais); se não houver, todas. */
async function abertasParaRecalculo(vendaId: number, exceto: number, tipo: string) {
  const db = await getDb();
  const todas = await db.select<{ id: number; valor: number; tipo: string }[]>(
    `SELECT id, valor, tipo FROM parcelas
      WHERE venda_id = $1 AND id <> $2 AND pago_em IS NULL AND tipo <> 'financiamento'
      ORDER BY vencimento, CASE tipo WHEN 'sinal' THEN 0 WHEN 'mensal' THEN 1 WHEN 'intermediaria' THEN 2 ELSE 3 END, numero`,
    [vendaId, exceto]
  );
  const mesmas = todas.filter((p) => p.tipo === tipo);
  return mesmas.length ? mesmas : todas;
}

/** Aplica os novos valores. Parcela que chega a zero fica quitada automaticamente. */
async function aplicarRecalculo(novos: Map<number, number>, data: string, motivo: string, antes?: Map<number, number>) {
  const db = await getDb();
  for (const [pid, valor] of novos) {
    if (antes && antes.get(pid) === valor) continue;
    if (valor <= 0) {
      await db.execute(
        `UPDATE parcelas SET valor = 0, pago_em = $1, valor_pago = 0, forma = 'Antecipação', observacao = $2, ajustada = 1 WHERE id = $3`,
        [data, motivo, pid]
      );
    } else {
      await db.execute(`UPDATE parcelas SET valor = $1, ajustada = 1 WHERE id = $2`, [valor, pid]);
    }
  }
}

export interface Pagamento {
  parcela: Parcela;
  data: string;
  valorPago: number;
  forma: string;
  observacao: string;
  modo: ModoRecalculo;
}

export async function registrarPagamento(p: Pagamento) {
  const db = await getDb();
  await db.execute(
    `UPDATE parcelas SET pago_em = $1, valor_pago = $2, forma = $3, observacao = $4 WHERE id = $5`,
    [p.data, p.valorPago, p.forma, p.observacao.trim(), p.parcela.id]
  );
  const diferenca = p.valorPago - p.parcela.valor;
  if (diferenca && p.modo !== "nenhum") {
    const abertas = await abertasParaRecalculo(p.parcela.venda_id, p.parcela.id, p.parcela.tipo);
    await aplicarRecalculo(redistribuir(abertas, diferenca, p.modo), p.data, `Quitada com o pagamento a mais de ${p.data}`, new Map(abertas.map((x) => [x.id, x.valor])));
  }
}

export async function desfazerPagamento(parcelaId: number) {
  const db = await getDb();
  // "Mês sem pagamento" do pós-obra volta para o valor automático.
  await db.execute(
    `UPDATE parcelas SET ajustada = CASE WHEN forma IN ('Sem pagamento', 'Antecipação') AND tipo = 'posobra' THEN 0 ELSE ajustada END,
            pago_em = NULL, valor_pago = NULL, forma = '', observacao = '' WHERE id = $1`,
    [parcelaId]
  );
}

/** Volta uma parcela escolhida à mão para o valor automático (pós-obra). */
export async function liberarParcela(id: number) {
  const db = await getDb();
  await db.execute(`UPDATE parcelas SET ajustada = 0 WHERE id = $1`, [id]);
}

/** Muda o valor de uma parcela em aberto e recalcula as outras para manter o total. */
export async function ajustarParcela(parcela: Parcela, novoValor: number, novoVencimento: string, modo: ModoRecalculo) {
  const db = await getDb();
  await db.execute(`UPDATE parcelas SET valor = $1, vencimento = $2, ajustada = 1 WHERE id = $3`, [novoValor, novoVencimento, parcela.id]);
  const diferenca = parcela.valor - novoValor; // positivo = esta ficou menor -> as outras aumentam
  if (diferenca && modo !== "nenhum") {
    const abertas = await abertasParaRecalculo(parcela.venda_id, parcela.id, parcela.tipo);
    await aplicarRecalculo(redistribuir(abertas, -diferenca, modo), hojeISO(), "Quitada pelo ajuste de outra parcela", new Map(abertas.map((x) => [x.id, x.valor])));
  }
}

// ---------- Anexos ----------

export async function listarAnexos(vendaId?: number): Promise<Anexo[]> {
  const db = await getDb();
  return vendaId
    ? db.select<Anexo[]>(`SELECT * FROM anexos WHERE venda_id = $1 ORDER BY criado_em DESC`, [vendaId])
    : db.select<Anexo[]>(`SELECT * FROM anexos ORDER BY criado_em DESC`);
}

/** Copia o arquivo para Documentos/Sistema Barbosa/Anexos e registra na venda (e na parcela, se houver). */
export interface DetalhesAnexo {
  titulo?: string;
  observacao?: string;
  clienteId?: number | null;
}

export async function anexar(vendaId: number, origem: string, categoria: string, pasta: string, parcelaId?: number, det: DetalhesAnexo = {}) {
  const arq = await invoke<{ caminho: string; nome: string; tamanho: number }>("anexar_arquivo", { origem, pasta });
  const db = await getDb();
  await db.execute(
    `INSERT INTO anexos (venda_id, parcela_id, categoria, nome, caminho, tamanho, titulo, observacao, cliente_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [vendaId, parcelaId ?? null, categoria, arq.nome, arq.caminho, arq.tamanho, (det.titulo ?? "").trim(), (det.observacao ?? "").trim(), det.clienteId ?? null]
  );
}

export async function editarAnexo(id: number, d: { titulo: string; observacao: string; categoria: string; clienteId: number | null }) {
  const db = await getDb();
  await db.execute(`UPDATE anexos SET titulo = $1, observacao = $2, categoria = $3, cliente_id = $4 WHERE id = $5`, [d.titulo.trim(), d.observacao.trim(), d.categoria, d.clienteId, id]);
}

export async function excluirAnexo(a: Anexo) {
  const db = await getDb();
  await invoke("excluir_arquivo", { caminho: a.caminho }).catch(() => {});
  await db.execute(`DELETE FROM anexos WHERE id = $1`, [a.id]);
}

export interface ParcelaComVenda extends Parcela {
  unidade: string;
  empreendimento: string | null;
}

/** Parcelas da entrada ainda não pagas com vencimento até `ate` (inclui as atrasadas). */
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

// ---------- Exportar / importar / backup ----------

const TABELAS = ["empreendimentos", "clientes", "vendas", "intermediarias", "parcelas", "anexos"] as const;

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
    `SELECT e.nome AS empreendimento, v.unidade, c1.nome AS comprador1, c1.cpf AS cpf1, c2.nome AS comprador2, c2.cpf AS cpf2,
            p.tipo, p.numero, p.total, p.vencimento, p.valor, COALESCE(p.valor_pago, '') AS valor_pago, p.pago_em
       FROM parcelas p JOIN vendas v ON v.id = p.venda_id
       LEFT JOIN empreendimentos e ON e.id = v.empreendimento_id
       LEFT JOIN clientes c1 ON c1.id = v.comprador1_id
       LEFT JOIN clientes c2 ON c2.id = v.comprador2_id
      ORDER BY e.nome, v.unidade, p.vencimento`
  );
  const cab = ["Empreendimento", "Unidade", "Comprador 1", "CPF 1", "Comprador 2", "CPF 2", "Tipo", "Parcela", "Vencimento", "Valor (R$)", "Valor pago (R$)", "Pago em"];
  const esc = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const corpo = linhas.map((l) =>
    [l.empreendimento, l.unidade, l.comprador1, l.cpf1, l.comprador2, l.cpf2, l.tipo, `${l.numero}/${l.total}`, l.vencimento,
      (Number(l.valor) / 100).toFixed(2).replace(".", ","), l.valor_pago === "" || l.valor_pago === null ? "" : (Number(l.valor_pago) / 100).toFixed(2).replace(".", ","), l.pago_em ?? ""].map(esc).join(";")
  );
  return "﻿" + [cab.map(esc).join(";"), ...corpo].join("\r\n");
}

/** Cópia consistente do banco, mesmo com o app aberto. */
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
