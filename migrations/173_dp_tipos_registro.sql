-- 173_dp_tipos_registro.sql
-- Catálogo de tipos de registro da Trajetória (D&P), gerido pelo RH em Configurações.
-- Aditivo: tabela NOVA + carga dos tipos que já existem no código. dev_historico NÃO é alterado.
-- codigo = valor gravado em dev_historico.tipo (os registros existentes continuam com os mesmos códigos).

CREATE TABLE IF NOT EXISTS public.dp_tipos_registro (
  codigo          TEXT PRIMARY KEY CHECK (codigo ~ '^[a-z0-9_]+$'),
  nome            TEXT NOT NULL,
  icone           TEXT NOT NULL DEFAULT '📝',
  categoria       TEXT NOT NULL DEFAULT 'feedback' CHECK (categoria IN ('feedback','acompanhamento','disciplinar')),
  ativo           BOOLEAN NOT NULL DEFAULT true,
  ordem           INTEGER NOT NULL DEFAULT 100,
  perfis_registro TEXT[] NOT NULL DEFAULT ARRAY['rh','gestor'],
  setores         TEXT[] NOT NULL DEFAULT '{}',   -- vazio = todos
  cargos          TEXT[] NOT NULL DEFAULT '{}',   -- vazio = todos
  campos          JSONB  NOT NULL DEFAULT '[]',   -- [{k,label,tipo:texto|brl|numero|pct|data|mes,obrig}]
  descricao_obrig BOOLEAN NOT NULL DEFAULT true,
  sistema         BOOLEAN NOT NULL DEFAULT false, -- regras travadas (advertência)
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por  TEXT
);

-- Tipo de sistema: só nome, ícone e ordem podem mudar
CREATE OR REPLACE FUNCTION public.dp_trg_tipos_registro_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.codigo := OLD.codigo;   -- código nunca muda (liga com dev_historico.tipo)
    IF OLD.sistema THEN
      NEW.categoria := OLD.categoria; NEW.ativo := OLD.ativo; NEW.perfis_registro := OLD.perfis_registro;
      NEW.setores := OLD.setores; NEW.cargos := OLD.cargos; NEW.campos := OLD.campos;
      NEW.descricao_obrig := OLD.descricao_obrig; NEW.sistema := true;
    END IF;
    NEW.atualizado_em := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS dp_tipos_registro_guard ON public.dp_tipos_registro;
CREATE TRIGGER dp_tipos_registro_guard BEFORE UPDATE ON public.dp_tipos_registro
  FOR EACH ROW EXECUTE FUNCTION public.dp_trg_tipos_registro_guard();

ALTER TABLE public.dp_tipos_registro ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dp_tipos_select ON public.dp_tipos_registro;
CREATE POLICY dp_tipos_select ON public.dp_tipos_registro FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS dp_tipos_insert ON public.dp_tipos_registro;
CREATE POLICY dp_tipos_insert ON public.dp_tipos_registro FOR INSERT TO authenticated
  WITH CHECK (public.auth_perfil() IN ('rh','admin') AND sistema = false);
DROP POLICY IF EXISTS dp_tipos_update ON public.dp_tipos_registro;
CREATE POLICY dp_tipos_update ON public.dp_tipos_registro FOR UPDATE TO authenticated
  USING (public.auth_perfil() IN ('rh','admin')) WITH CHECK (public.auth_perfil() IN ('rh','admin'));
-- Sem DELETE: tipo é desativado, nunca apagado (preserva o histórico).
GRANT SELECT, INSERT, UPDATE ON public.dp_tipos_registro TO authenticated;

-- Carga inicial: os tipos de hoje + Acompanhamento de meta
INSERT INTO public.dp_tipos_registro (codigo, nome, icone, categoria, ordem, perfis_registro, campos, descricao_obrig, sistema) VALUES
 ('feedback_positivo',   'Feedback positivo',      '👍', 'feedback',       10, ARRAY['rh','gestor'], '[]', true,  false),
 ('ponto_melhoria',      'Ponto de melhoria',      '🎯', 'feedback',       20, ARRAY['rh','gestor'], '[]', true,  false),
 ('anotacao',            'Anotação',               '📝', 'feedback',       30, ARRAY['rh','gestor'], '[]', true,  false),
 ('acompanhamento_meta', 'Acompanhamento de meta', '📈', 'acompanhamento', 40, ARRAY['rh','gestor'],
   '[{"k":"mes_ref","label":"Mês de referência","tipo":"mes","obrig":true},{"k":"meta","label":"Meta","tipo":"brl","obrig":false},{"k":"realizado","label":"Realizado","tipo":"brl","obrig":false}]', true, false),
 ('advertencia',         'Advertência',            '⚠️', 'disciplinar',    90, ARRAY['rh'],          '[]', false, true)
ON CONFLICT (codigo) DO NOTHING;
