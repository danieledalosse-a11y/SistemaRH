-- 176 — Perfis de competências (agrupamento por função, aponta para a biblioteca)
-- SOMENTE ACRÉSCIMOS. Não altera nenhuma tabela, critério, modelo ou resposta existente.
-- O perfil do CD apenas APONTA para os 10 critérios do CD (leitura); o modelo do CD não é tocado.

CREATE TABLE IF NOT EXISTS dp_perfis (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL,
  icone         text,
  descricao     text,
  cargos        text[] NOT NULL DEFAULT '{}',
  area          text,
  status        text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','ativo','cancelado')),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Item do perfil: uma competência inteira (todas as perguntas dela) OU uma pergunta específica
CREATE TABLE IF NOT EXISTS dp_perfil_itens (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  perfil_id      uuid NOT NULL REFERENCES dp_perfis(id) ON DELETE CASCADE,
  competencia_id uuid REFERENCES dp_competencias(id) ON DELETE RESTRICT,
  criterio_id    uuid REFERENCES dp_criterios(id) ON DELETE RESTRICT,
  parte          text NOT NULL DEFAULT 'comportamental' CHECK (parte IN ('comportamental','tecnico')),
  meta           numeric,
  peso           numeric NOT NULL DEFAULT 1,
  ordem          int NOT NULL DEFAULT 100,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  CHECK ((competencia_id IS NOT NULL) <> (criterio_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS dp_perfil_itens_perfil_idx ON dp_perfil_itens(perfil_id);

ALTER TABLE dp_perfis       ENABLE ROW LEVEL SECURITY;
ALTER TABLE dp_perfil_itens ENABLE ROW LEVEL SECURITY;
DO $p$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='dp_perfis' AND policyname='dp_perfis_sel') THEN
    CREATE POLICY dp_perfis_sel ON dp_perfis FOR SELECT TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh','diretoria','gestor']));
    CREATE POLICY dp_perfis_ins ON dp_perfis FOR INSERT TO authenticated WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
    CREATE POLICY dp_perfis_upd ON dp_perfis FOR UPDATE TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh'])) WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
    CREATE POLICY dp_perfis_del ON dp_perfis FOR DELETE TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='dp_perfil_itens' AND policyname='dp_perfil_itens_sel') THEN
    CREATE POLICY dp_perfil_itens_sel ON dp_perfil_itens FOR SELECT TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh','diretoria','gestor']));
    CREATE POLICY dp_perfil_itens_ins ON dp_perfil_itens FOR INSERT TO authenticated WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
    CREATE POLICY dp_perfil_itens_upd ON dp_perfil_itens FOR UPDATE TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh'])) WITH CHECK (auth_perfil() = ANY (ARRAY['admin','rh']));
    CREATE POLICY dp_perfil_itens_del ON dp_perfil_itens FOR DELETE TO authenticated USING (auth_perfil() = ANY (ARRAY['admin','rh']));
  END IF;
END $p$;

-- Seeds (só se ainda não houver perfis)
DO $s$
DECLARE p_cd uuid; p_vd uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM dp_perfis) THEN RETURN; END IF;

  INSERT INTO dp_perfis (nome, icone, descricao, cargos, area, status)
  VALUES ('Ajudante / Operador — CD', '🚚', 'Critérios da Avaliação Mensal Produtividade CD (referência; o modelo do CD segue como está).', '{}', 'CD', 'ativo')
  RETURNING id INTO p_cd;

  INSERT INTO dp_perfil_itens (perfil_id, criterio_id, parte, meta, peso, ordem)
  SELECT p_cd, v.id, 'comportamental', NULL, 1, v.ordem FROM (VALUES
    ('b1c2ff1e-4c2b-4826-a961-5267d1356f3f'::uuid, 1), ('35667684-2945-4f36-b62f-bedbaaa85a62'::uuid, 2),
    ('543fd34a-1b99-40c5-a7d1-06ca3828beff'::uuid, 3), ('5580b8e4-1a65-453d-8e4d-8031cb888a6e'::uuid, 4),
    ('73ca14c5-aeb7-4bf4-bc1b-1897ce007a2c'::uuid, 5), ('e3dc5fc9-01e2-4e9b-9c88-485d3c6b7a3b'::uuid, 6),
    ('709f2f11-6cf8-4de3-b8d9-31fb583b8c37'::uuid, 7), ('61890efd-e959-4f54-8a12-90c80a101382'::uuid, 8),
    ('23aeef6e-b9ba-4130-ac06-e0147d6a7d1b'::uuid, 9), ('9497be12-dd04-4e60-be5d-6da37d75ceaf'::uuid, 10)
  ) v(id, ordem) WHERE EXISTS (SELECT 1 FROM dp_criterios c WHERE c.id = v.id);

  INSERT INTO dp_perfis (nome, icone, descricao, cargos, area, status)
  VALUES ('Vendedor Júnior', '🛍️', 'Avaliação de 6 meses / 1º ano — base para PDI e promoção a Pleno.', '{"Vendedor(a) Júnior"}', 'Comercial', 'rascunho')
  RETURNING id INTO p_vd;

  INSERT INTO dp_perfil_itens (perfil_id, competencia_id, parte, meta, peso, ordem)
  SELECT p_vd, k.id, v.parte, v.meta, 1, v.ordem
  FROM (VALUES
    ('Comunicação','comportamental',4,1), ('Foco em Resultados','comportamental',4,2), ('Foco no Cliente','comportamental',4,3),
    ('Iniciativa','comportamental',4,4), ('Motivação','comportamental',4,5), ('Relacionamento Interpessoal','comportamental',4,6),
    ('Respeito','comportamental',5,7), ('Responsabilidade','comportamental',5,8),
    ('Técnica de Vendas','tecnico',3,1), ('Marcas do setor','tecnico',3,2), ('Tipos de Produtos do setor','tecnico',2,3),
    ('Regras de Devolução','tecnico',3,4), ('Regras de Entrega','tecnico',4,5), ('Sistemas (Fronter e Cria)','tecnico',3,6),
    ('Técnicas de Negociação','tecnico',3,7)
  ) v(nome, parte, meta, ordem) JOIN dp_competencias k ON k.nome = v.nome;
END $s$;
