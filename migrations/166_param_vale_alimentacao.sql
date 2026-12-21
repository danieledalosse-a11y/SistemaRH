-- Migration 166: Vale-Alimentação — histórico de valores (mesmo padrão de param_bonus_indicacao, migration 039)
-- Um valor por vigência; vigencia_fim NULL = valor atual. Ao cadastrar um novo valor pelos Parâmetros,
-- a tela encerra o anterior na véspera do início do novo.
CREATE TABLE IF NOT EXISTS param_vale_alimentacao (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  valor           NUMERIC(10,2) NOT NULL CHECK (valor >= 0),
  vigencia_inicio DATE NOT NULL,
  vigencia_fim    DATE,
  observacao      TEXT,
  criado_por      TEXT,
  criado_em       TIMESTAMPTZ DEFAULT NOW(),
  alterado_por    TEXT,
  updated_at      TIMESTAMPTZ,
  CHECK (vigencia_fim IS NULL OR vigencia_fim >= vigencia_inicio)
);

ALTER TABLE param_vale_alimentacao ENABLE ROW LEVEL SECURITY;
-- Leitura: usuários logados (o valor aparece na ficha para RH, Gestor e Diretoria). Escrita: usuários logados (tela de Parâmetros, só admin/RH acessam)
CREATE POLICY "leitura autenticada" ON param_vale_alimentacao FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "escrita autenticada" ON param_vale_alimentacao FOR ALL USING (auth.role() = 'authenticated');

-- Valor atual informado pelo RH: R$ 700,00 desde 01/01/2024 (o anterior era R$ 600,00, início não informado).
INSERT INTO param_vale_alimentacao (valor, vigencia_inicio, vigencia_fim, observacao, criado_por)
SELECT 700.00, DATE '2024-01-01', NULL, 'Valor vigente desde 01/01/2024 (antes R$ 600,00)', 'RH Revest'
WHERE NOT EXISTS (SELECT 1 FROM param_vale_alimentacao);
