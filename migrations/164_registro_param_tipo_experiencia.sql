-- 164 — REGISTRO da tabela param_tipo_experiencia (16/12/2026)
--
-- A tabela JÁ EXISTE no banco: foi criada em jul/2026 pelo script avulso criar_tabelas_param.sql,
-- anterior ao padrão de migrations (as outras 3 tabelas daquele script estão na 007).
-- Este arquivo só documenta a estrutura real, conferida no banco em 16/12/2026.
-- NÃO PRECISA SER EXECUTADO. Se for, é inofensivo (IF NOT EXISTS / ON CONFLICT DO NOTHING).
--
-- Estado conferido: 10 colunas, 5 registros, RLS ativo, 1 policy ("auth_only").

CREATE TABLE IF NOT EXISTS public.param_tipo_experiencia (
    id           SERIAL PRIMARY KEY,
    codigo       TEXT NOT NULL,
    descricao    TEXT NOT NULL,
    dias_total   INT,
    ativo        BOOLEAN DEFAULT TRUE,
    ordem        INT DEFAULT 0,
    created_at   TIMESTAMPTZ DEFAULT now(),
    updated_at   TIMESTAMPTZ DEFAULT now(),
    criado_por   TEXT,
    alterado_por TEXT
);

ALTER TABLE public.param_tipo_experiencia ENABLE ROW LEVEL SECURITY;
-- Policy existente no banco: "auth_only" (acesso de usuários autenticados) — não recriada aqui.

-- Dados iniciais (originais de jul/2026)
INSERT INTO public.param_tipo_experiencia (codigo, descricao, dias_total, ordem) VALUES
('45_45', '45 + 45 dias (90 dias total)', 90, 1),
('90',    '90 dias direto',               90, 2),
('30_60', '30 + 60 dias (90 dias total)', 90, 3),
('60_30', '60 + 30 dias (90 dias total)', 90, 4),
('NA',    'Nao se aplica (PJ / Estagio)', NULL, 5)
ON CONFLICT DO NOTHING;
