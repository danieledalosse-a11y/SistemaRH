-- 174 — Biblioteca de competências: famílias, competências e vínculo pergunta → competência
-- SOMENTE ACRÉSCIMOS. Não altera nem apaga nada existente.
-- Critérios usados na avaliação do CD (dp_versao_criterios) NÃO são tocados por esta migration.

-- 1) Famílias (agrupamento visual da biblioteca)
CREATE TABLE IF NOT EXISTS dp_familias (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL,
  icone       text,
  cor         text,
  ordem       int  NOT NULL DEFAULT 100,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- 2) Competências (cada uma reúne uma ou mais perguntas = dp_criterios)
CREATE TABLE IF NOT EXISTS dp_competencias (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL,
  descricao   text,
  tipo        text NOT NULL DEFAULT 'comportamental' CHECK (tipo IN ('comportamental','tecnico')),
  familia_id  uuid REFERENCES dp_familias(id) ON DELETE SET NULL,
  areas       text[] NOT NULL DEFAULT '{}',   -- vazio = vale para todas as áreas
  ordem       int  NOT NULL DEFAULT 100,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- 3) Vínculo opcional pergunta → competência (coluna nova, nula por padrão)
ALTER TABLE dp_criterios ADD COLUMN IF NOT EXISTS competencia_id uuid REFERENCES dp_competencias(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS dp_criterios_competencia_idx ON dp_criterios(competencia_id);

-- 4) RLS — mesmo padrão de dp_criterios (RH/Admin editam; Diretoria e Gestor leem)
ALTER TABLE dp_familias     ENABLE ROW LEVEL SECURITY;
ALTER TABLE dp_competencias ENABLE ROW LEVEL SECURITY;
DO $p$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='dp_familias' AND policyname='dp_familias_sel') THEN
    CREATE POLICY dp_familias_sel ON dp_familias FOR SELECT TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh','diretoria','gestor']));
    CREATE POLICY dp_familias_ins ON dp_familias FOR INSERT TO authenticated WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
    CREATE POLICY dp_familias_upd ON dp_familias FOR UPDATE TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh'])) WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='dp_competencias' AND policyname='dp_competencias_sel') THEN
    CREATE POLICY dp_competencias_sel ON dp_competencias FOR SELECT TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh','diretoria','gestor']));
    CREATE POLICY dp_competencias_ins ON dp_competencias FOR INSERT TO authenticated WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
    CREATE POLICY dp_competencias_upd ON dp_competencias FOR UPDATE TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh'])) WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
  END IF;
END $p$;
-- sem DELETE: desativar (ativo=false) em vez de excluir

-- 5) Seeds — famílias e competências (só se ainda não existirem)
INSERT INTO dp_familias (nome, icone, cor, ordem)
SELECT * FROM (VALUES
  ('Relacionamento e Comunicação', '🤝', '#EEF4FF', 10),
  ('Atitude e Compromisso',        '💪', '#ECFDF3', 20),
  ('Cliente e Resultados',         '🎯', '#FFFAEB', 30),
  ('Técnico — Vendas',             '🛒', '#F4F3FF', 40),
  ('Técnico — Processos e Sistemas','🚚', '#FEF3F2', 50)
) v(nome, icone, cor, ordem)
WHERE NOT EXISTS (SELECT 1 FROM dp_familias);

INSERT INTO dp_competencias (nome, tipo, familia_id, areas, ordem)
SELECT v.nome, v.tipo, f.id, v.areas, v.ordem
FROM (VALUES
  ('Comunicação',                'comportamental', 'Relacionamento e Comunicação',  '{}'::text[], 10),
  ('Relacionamento Interpessoal','comportamental', 'Relacionamento e Comunicação',  '{}'::text[], 20),
  ('Respeito',                   'comportamental', 'Relacionamento e Comunicação',  '{}'::text[], 30),
  ('Trabalho em Equipe',         'comportamental', 'Relacionamento e Comunicação',  '{}'::text[], 40),
  ('Iniciativa',                 'comportamental', 'Atitude e Compromisso',         '{}'::text[], 10),
  ('Motivação',                  'comportamental', 'Atitude e Compromisso',         '{}'::text[], 20),
  ('Responsabilidade',           'comportamental', 'Atitude e Compromisso',         '{}'::text[], 30),
  ('Comprometimento',            'comportamental', 'Atitude e Compromisso',         '{}'::text[], 40),
  ('Assiduidade',                'comportamental', 'Atitude e Compromisso',         '{}'::text[], 50),
  ('Pontualidade',               'comportamental', 'Atitude e Compromisso',         '{}'::text[], 60),
  ('Apresentação Pessoal',       'comportamental', 'Atitude e Compromisso',         '{}'::text[], 70),
  ('Foco no Cliente',            'comportamental', 'Cliente e Resultados',          '{}'::text[], 10),
  ('Foco em Resultados',         'comportamental', 'Cliente e Resultados',          '{}'::text[], 20),
  ('Atendimento',                'comportamental', 'Cliente e Resultados',          '{}'::text[], 30),
  ('Produtividade',              'comportamental', 'Cliente e Resultados',          '{}'::text[], 40),
  ('Zelo / Quebra',              'comportamental', 'Cliente e Resultados',          '{}'::text[], 50),
  ('Técnica de Vendas',          'tecnico',        'Técnico — Vendas',              '{Comercial}'::text[], 10),
  ('Técnicas de Negociação',     'tecnico',        'Técnico — Vendas',              '{Comercial}'::text[], 20),
  ('Marcas do setor',            'tecnico',        'Técnico — Vendas',              '{Comercial}'::text[], 30),
  ('Tipos de Produtos do setor', 'tecnico',        'Técnico — Vendas',              '{Comercial}'::text[], 40),
  ('Regras de Devolução',        'tecnico',        'Técnico — Processos e Sistemas','{}'::text[], 10),
  ('Regras de Entrega',          'tecnico',        'Técnico — Processos e Sistemas','{}'::text[], 20),
  ('Sistemas (Fronter e Cria)',  'tecnico',        'Técnico — Processos e Sistemas','{Comercial}'::text[], 30)
) v(nome, tipo, familia, areas, ordem)
JOIN dp_familias f ON f.nome = v.familia
WHERE NOT EXISTS (SELECT 1 FROM dp_competencias);

-- 6) Liga APENAS as 20 perguntas da avaliação de vendas (lista explícita por id).
--    Trava extra: só liga se o critério NÃO estiver em nenhum modelo (dp_versao_criterios).
--    Os 10 critérios da avaliação do CD não estão na lista e ficam intocados.
UPDATE dp_criterios c SET competencia_id = k.id
FROM (VALUES
  ('37c07d79-1695-4cbb-9240-3b3105dc45a3'::uuid, 'Comunicação'),
  ('3d9bda06-5fd2-45cc-b8a7-293c8914326d'::uuid, 'Comunicação'),
  ('87cff16b-fcae-437c-842c-6972f1b08578'::uuid, 'Comunicação'),
  ('cbeb2ffe-894a-4c64-9da5-06930065ff5c'::uuid, 'Foco em Resultados'),
  ('fbf158ae-7035-4b27-8501-9fe020a36f94'::uuid, 'Foco em Resultados'),
  ('67b1b940-4476-4ec1-b173-704b103eebb9'::uuid, 'Foco no Cliente'),
  ('9c50bb3e-e990-42e0-a4ff-08d1119bc0df'::uuid, 'Foco no Cliente'),
  ('79bf9f53-2e33-43e6-af66-20196de83fe2'::uuid, 'Foco no Cliente'),
  ('23a4b957-0e53-4cfe-8be0-4bf4d9973a0a'::uuid, 'Iniciativa'),
  ('ff572511-c22a-4a51-a7fc-e76eb3b64479'::uuid, 'Motivação'),
  ('a9f88863-77ef-4862-95ab-280c74dfc73b'::uuid, 'Relacionamento Interpessoal'),
  ('3cffaaea-7cd2-4296-8e94-efd4d0bdf7d7'::uuid, 'Respeito'),
  ('1df676da-4105-4cac-8694-9a8749e714d7'::uuid, 'Responsabilidade'),
  ('977b1c14-2336-4aff-b373-25b9e5f0b7d9'::uuid, 'Marcas do setor'),
  ('61c3faa9-b535-4612-b216-4e91f12a8593'::uuid, 'Tipos de Produtos do setor'),
  ('d66ec3e4-dc34-4ed0-9e87-d168db921f38'::uuid, 'Técnica de Vendas'),
  ('dbf9d86a-a1c5-4c27-ad4f-573927557384'::uuid, 'Técnicas de Negociação'),
  ('846c50a6-5237-4032-a73e-5e47a70c00e6'::uuid, 'Regras de Devolução'),
  ('2a23a0ec-b74a-4f69-a3d4-9bc97ed56b5d'::uuid, 'Regras de Entrega'),
  ('bd383cfa-c193-4bc8-94db-31dbca7bc42f'::uuid, 'Sistemas (Fronter e Cria)')
) v(criterio_id, competencia) JOIN dp_competencias k ON k.nome = v.competencia
WHERE c.id = v.criterio_id
  AND c.competencia_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM dp_versao_criterios vc WHERE vc.criterio_id = c.id);
