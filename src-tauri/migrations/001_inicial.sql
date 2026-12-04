-- Sistema Barbosa · esquema inicial (v0.1.0)
-- Todos os valores em dinheiro são guardados em CENTAVOS (inteiro), nunca em float.

CREATE TABLE IF NOT EXISTS empreendimentos (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nome          TEXT    NOT NULL UNIQUE,
  construtora   TEXT    NOT NULL DEFAULT '',
  endereco      TEXT    NOT NULL DEFAULT '',
  entrega       TEXT    NOT NULL DEFAULT '',           -- 'AAAA-MM'
  criado_em     TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS clientes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nome          TEXT    NOT NULL,
  cpf           TEXT    NOT NULL DEFAULT '',
  telefone      TEXT    NOT NULL DEFAULT '',
  email         TEXT    NOT NULL DEFAULT '',
  observacoes   TEXT    NOT NULL DEFAULT '',
  criado_em     TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS vendas (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  empreendimento_id INTEGER REFERENCES empreendimentos(id),
  unidade           TEXT    NOT NULL,
  comprador1_id     INTEGER REFERENCES clientes(id),
  comprador2_id     INTEGER REFERENCES clientes(id),
  valor             INTEGER NOT NULL,                  -- centavos
  pct_entrada       REAL    NOT NULL DEFAULT 20,
  sinal             INTEGER NOT NULL DEFAULT 0,        -- centavos
  sinal_data        TEXT    NOT NULL DEFAULT '',       -- 'AAAA-MM-DD'
  qtd_mensais       INTEGER NOT NULL DEFAULT 0,
  mensal            INTEGER NOT NULL DEFAULT 0,        -- centavos
  dia_pagamento     INTEGER NOT NULL DEFAULT 10,
  primeira_mensal   TEXT    NOT NULL DEFAULT '',       -- 'AAAA-MM'
  tem_corretagem    INTEGER NOT NULL DEFAULT 0,
  pct_corretagem    REAL    NOT NULL DEFAULT 0,
  indice            TEXT    NOT NULL DEFAULT 'INCC',
  entrega           TEXT    NOT NULL DEFAULT '',       -- 'AAAA-MM'
  observacoes       TEXT    NOT NULL DEFAULT '',
  criado_em         TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS intermediarias (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  venda_id  INTEGER NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
  data      TEXT    NOT NULL,                          -- 'AAAA-MM-DD'
  valor     INTEGER NOT NULL                           -- centavos
);

CREATE TABLE IF NOT EXISTS parcelas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  venda_id    INTEGER NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
  tipo        TEXT    NOT NULL,                        -- sinal | mensal | intermediaria | financiamento
  numero      INTEGER NOT NULL DEFAULT 1,
  total       INTEGER NOT NULL DEFAULT 1,
  vencimento  TEXT    NOT NULL,                        -- 'AAAA-MM-DD'
  valor       INTEGER NOT NULL,                        -- centavos
  pago_em     TEXT                                     -- 'AAAA-MM-DD' ou NULL
);

CREATE INDEX IF NOT EXISTS idx_parcelas_venda ON parcelas(venda_id);
CREATE INDEX IF NOT EXISTS idx_parcelas_vencimento ON parcelas(vencimento);
CREATE INDEX IF NOT EXISTS idx_intermediarias_venda ON intermediarias(venda_id);
