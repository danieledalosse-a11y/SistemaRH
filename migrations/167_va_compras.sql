-- 167: Vale-Alimentação — marcação de compra por colaborador e mês (admissões/demissões)
-- status: pendente | comprado | nao_comprar. log = histórico de mudanças (quem/quando), append-only pela tela.
CREATE TABLE IF NOT EXISTS va_compras (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id integer NOT NULL REFERENCES colaboradores(id) ON DELETE CASCADE,
  mes            text NOT NULL CHECK (mes ~ '^\d{4}-\d{2}$'),
  status         text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','comprado','nao_comprar')),
  valor          numeric(10,2),
  atualizado_por text,
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  log            jsonb NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (colaborador_id, mes)
);

ALTER TABLE va_compras ENABLE ROW LEVEL SECURITY;
-- Só RH e Admin leem e marcam
CREATE POLICY "va_compras rh admin" ON va_compras FOR ALL
  USING (auth_perfil() IN ('admin','rh'))
  WITH CHECK (auth_perfil() IN ('admin','rh'));
