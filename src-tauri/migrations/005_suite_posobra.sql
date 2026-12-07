-- 0.4.0: suíte, assinatura, pós-obra, número do endereço, unidades por tipo, anexos detalhados e parcelas avulsas.

-- Venda
ALTER TABLE vendas ADD COLUMN suite TEXT NOT NULL DEFAULT '';          -- 'com' | 'sem' | '' (não informado)
ALTER TABLE vendas ADD COLUMN assinatura TEXT NOT NULL DEFAULT '';     -- 'Digital' | 'Presencial' | ''
ALTER TABLE vendas ADD COLUMN pos_obra INTEGER NOT NULL DEFAULT 0;     -- 1 = tem parcelamento pós-obra
ALTER TABLE vendas ADD COLUMN pos_valor INTEGER NOT NULL DEFAULT 0;    -- centavos parcelados no pós-obra (antes da correção)
ALTER TABLE vendas ADD COLUMN pos_parcelas INTEGER NOT NULL DEFAULT 12;
ALTER TABLE vendas ADD COLUMN pos_inicio TEXT NOT NULL DEFAULT '';     -- 'AAAA-MM' da 1ª parcela pós-obra
ALTER TABLE vendas ADD COLUMN pos_juros REAL NOT NULL DEFAULT 1;       -- % ao mês somado ao IGP-M
ALTER TABLE vendas ADD COLUMN pos_igpm TEXT NOT NULL DEFAULT '{}';     -- IGP-M digitado à mão: {"AAAA-MM": 0.45}
ALTER TABLE vendas ADD COLUMN incc_de TEXT NOT NULL DEFAULT '';        -- período do INCC escolhido ('' = automático)
ALTER TABLE vendas ADD COLUMN incc_ate TEXT NOT NULL DEFAULT '';

-- Empreendimento
ALTER TABLE empreendimentos ADD COLUMN numero TEXT NOT NULL DEFAULT '';
ALTER TABLE empreendimentos ADD COLUMN unid_suite INTEGER NOT NULL DEFAULT 0;
ALTER TABLE empreendimentos ADD COLUMN unid_sem_suite INTEGER NOT NULL DEFAULT 0;
ALTER TABLE empreendimentos ADD COLUMN valor_suite INTEGER NOT NULL DEFAULT 0;       -- valor médio da unidade com suíte
ALTER TABLE empreendimentos ADD COLUMN valor_sem_suite INTEGER NOT NULL DEFAULT 0;   -- valor médio da unidade sem suíte

-- Cliente
ALTER TABLE clientes ADD COLUMN numero TEXT NOT NULL DEFAULT '';

-- Anexo
ALTER TABLE anexos ADD COLUMN titulo TEXT NOT NULL DEFAULT '';
ALTER TABLE anexos ADD COLUMN observacao TEXT NOT NULL DEFAULT '';
ALTER TABLE anexos ADD COLUMN cliente_id INTEGER;

-- Parcela criada à mão (não é refeita quando a ficha é editada)
ALTER TABLE parcelas ADD COLUMN avulsa INTEGER NOT NULL DEFAULT 0;
