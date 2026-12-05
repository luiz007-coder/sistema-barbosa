-- Sistema Barbosa · v0.3.0 · pagamentos detalhados, chaves, vagas, papéis, empreendimentos e anexos

-- Parcelas: quanto foi pago de fato, como e se o valor foi ajustado
ALTER TABLE parcelas ADD COLUMN valor_pago  INTEGER;                    -- centavos (NULL = em aberto)
ALTER TABLE parcelas ADD COLUMN forma       TEXT NOT NULL DEFAULT '';   -- Pix, boleto, TED…
ALTER TABLE parcelas ADD COLUMN observacao  TEXT NOT NULL DEFAULT '';
ALTER TABLE parcelas ADD COLUMN ajustada    INTEGER NOT NULL DEFAULT 0; -- 1 = valor mudou por recálculo/edição
UPDATE parcelas SET valor_pago = valor WHERE pago_em IS NOT NULL;

-- Vendas: parcela das chaves, vaga coberta e o papel de cada comprador
ALTER TABLE vendas ADD COLUMN chaves          INTEGER NOT NULL DEFAULT 0;   -- centavos, pago na entrega
ALTER TABLE vendas ADD COLUMN vagas_cobertura TEXT    NOT NULL DEFAULT '';  -- 'coberta' | 'descoberta'
ALTER TABLE vendas ADD COLUMN papel1          TEXT    NOT NULL DEFAULT 'Comprador';
ALTER TABLE vendas ADD COLUMN papel2          TEXT    NOT NULL DEFAULT 'Cônjuge';

-- Empreendimentos mais completos
ALTER TABLE empreendimentos ADD COLUMN cep          TEXT    NOT NULL DEFAULT '';
ALTER TABLE empreendimentos ADD COLUMN bairro       TEXT    NOT NULL DEFAULT '';
ALTER TABLE empreendimentos ADD COLUMN cidade       TEXT    NOT NULL DEFAULT '';
ALTER TABLE empreendimentos ADD COLUMN uf           TEXT    NOT NULL DEFAULT '';
ALTER TABLE empreendimentos ADD COLUMN status       TEXT    NOT NULL DEFAULT 'Em obras';  -- Lançamento | Em obras | Pronto
ALTER TABLE empreendimentos ADD COLUMN obra_pct     INTEGER NOT NULL DEFAULT 0;
ALTER TABLE empreendimentos ADD COLUMN torres       INTEGER NOT NULL DEFAULT 0;
ALTER TABLE empreendimentos ADD COLUMN andares      INTEGER NOT NULL DEFAULT 0;
ALTER TABLE empreendimentos ADD COLUMN total_unid   INTEGER NOT NULL DEFAULT 0;
ALTER TABLE empreendimentos ADD COLUMN tipologias   TEXT    NOT NULL DEFAULT '';  -- ex.: 2 dorm. 52 m², 3 dorm. 68 m²
ALTER TABLE empreendimentos ADD COLUMN lazer        TEXT    NOT NULL DEFAULT '';
ALTER TABLE empreendimentos ADD COLUMN contato      TEXT    NOT NULL DEFAULT '';  -- telefone/site da construtora
ALTER TABLE empreendimentos ADD COLUMN observacoes  TEXT    NOT NULL DEFAULT '';

-- Arquivos anexados (comprovantes, contrato, documentos)
CREATE TABLE IF NOT EXISTS anexos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  venda_id    INTEGER NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
  parcela_id  INTEGER,                               -- preenchido quando é comprovante de uma parcela
  categoria   TEXT    NOT NULL DEFAULT 'Outro',      -- Comprovante | Contrato | Documento pessoal | Outro
  nome        TEXT    NOT NULL,                      -- nome original do arquivo
  caminho     TEXT    NOT NULL,                      -- onde o app guardou a cópia
  tamanho     INTEGER NOT NULL DEFAULT 0,
  criado_em   TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_anexos_venda ON anexos(venda_id);
CREATE INDEX IF NOT EXISTS idx_anexos_parcela ON anexos(parcela_id);
