-- Sistema Barbosa · v0.1.1 · dados completos dos compradores e da unidade

ALTER TABLE clientes ADD COLUMN rg             TEXT NOT NULL DEFAULT '';
ALTER TABLE clientes ADD COLUMN nascimento     TEXT NOT NULL DEFAULT '';  -- 'AAAA-MM-DD'
ALTER TABLE clientes ADD COLUMN estado_civil   TEXT NOT NULL DEFAULT '';
ALTER TABLE clientes ADD COLUMN profissao      TEXT NOT NULL DEFAULT '';
ALTER TABLE clientes ADD COLUMN nacionalidade  TEXT NOT NULL DEFAULT 'Brasileira';
ALTER TABLE clientes ADD COLUMN cep            TEXT NOT NULL DEFAULT '';
ALTER TABLE clientes ADD COLUMN endereco       TEXT NOT NULL DEFAULT '';  -- rua, número e complemento
ALTER TABLE clientes ADD COLUMN bairro         TEXT NOT NULL DEFAULT '';
ALTER TABLE clientes ADD COLUMN cidade         TEXT NOT NULL DEFAULT '';
ALTER TABLE clientes ADD COLUMN uf             TEXT NOT NULL DEFAULT '';

ALTER TABLE vendas ADD COLUMN data_venda   TEXT    NOT NULL DEFAULT '';   -- 'AAAA-MM-DD'
ALTER TABLE vendas ADD COLUMN bloco        TEXT    NOT NULL DEFAULT '';   -- torre / bloco
ALTER TABLE vendas ADD COLUMN andar        TEXT    NOT NULL DEFAULT '';
ALTER TABLE vendas ADD COLUMN area         REAL    NOT NULL DEFAULT 0;    -- m² privativos
ALTER TABLE vendas ADD COLUMN vagas        INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vendas ADD COLUMN banco        TEXT    NOT NULL DEFAULT '';   -- banco do financiamento
ALTER TABLE vendas ADD COLUMN corretor     TEXT    NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_clientes_cpf ON clientes(cpf);
