-- Índices de correção (INCC, IPCA, IGP-M) baixados do Banco Central, guardados para funcionar sem internet.
CREATE TABLE IF NOT EXISTS indices (
  serie  TEXT NOT NULL,              -- 'INCC' | 'IPCA' | 'IGP-M'
  mes    TEXT NOT NULL,              -- 'AAAA-MM'
  valor  REAL NOT NULL,              -- variação do mês em %
  PRIMARY KEY (serie, mes)
);
