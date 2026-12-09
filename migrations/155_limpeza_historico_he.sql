-- Migration 155: remove de colaboradores.historico as entradas tipo 'he_importacao'
--
-- Pré-requisito: migration 154 aplicada (a importação não grava mais no histórico).
-- Executar num momento sem ninguém editando fichas no Cadastro: a ficha regrava
-- o histórico inteiro ao salvar e traria de volta as entradas de quem estiver aberto.
--
-- Contagem em 09/12/2026: 2.048 entradas em 248 colaboradores (de 2.729 no total).
-- As demais entradas são preservadas, na mesma ordem.
-- Backup completo em public.bkp_historico_he_20261209 (sem acesso pela API).
-- Tudo numa transação: se a conferência final falhar, nada é aplicado.

BEGIN;

CREATE TABLE public.bkp_historico_he_20261209 (
  colaborador_id integer     NOT NULL,
  posicao        integer     NOT NULL,
  entrada        jsonb       NOT NULL,
  copiado_em     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (colaborador_id, posicao)
);
ALTER TABLE public.bkp_historico_he_20261209 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bkp_historico_he_20261209 FROM anon, authenticated;

INSERT INTO public.bkp_historico_he_20261209 (colaborador_id, posicao, entrada)
SELECT c.id, t.ord, t.e
  FROM colaboradores c,
       jsonb_array_elements(CASE WHEN jsonb_typeof(c.historico) = 'array' THEN c.historico ELSE '[]'::jsonb END) WITH ORDINALITY AS t(e, ord)
 WHERE t.e->>'tipo' = 'he_importacao';

DO $$
DECLARE
  v_total_antes   bigint;
  v_he_antes      bigint;
  v_backup        bigint;
  v_total_depois  bigint;
  v_he_depois     bigint;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE e->>'tipo' = 'he_importacao')
    INTO v_total_antes, v_he_antes
    FROM colaboradores c, jsonb_array_elements(CASE WHEN jsonb_typeof(c.historico) = 'array' THEN c.historico ELSE '[]'::jsonb END) e;

  SELECT count(*) INTO v_backup FROM public.bkp_historico_he_20261209;
  IF v_backup <> v_he_antes THEN
    RAISE EXCEPTION 'Backup incompleto: % copiadas, % esperadas', v_backup, v_he_antes;
  END IF;

  UPDATE colaboradores c
     SET historico = (
           SELECT COALESCE(jsonb_agg(t.e ORDER BY t.ord), '[]'::jsonb)
             FROM jsonb_array_elements(c.historico) WITH ORDINALITY AS t(e, ord)
            WHERE t.e->>'tipo' IS DISTINCT FROM 'he_importacao'
         )
   WHERE jsonb_typeof(c.historico) = 'array'
     AND c.historico @> '[{"tipo":"he_importacao"}]';

  SELECT count(*), count(*) FILTER (WHERE e->>'tipo' = 'he_importacao')
    INTO v_total_depois, v_he_depois
    FROM colaboradores c, jsonb_array_elements(CASE WHEN jsonb_typeof(c.historico) = 'array' THEN c.historico ELSE '[]'::jsonb END) e;

  IF v_he_depois <> 0 OR v_total_depois <> v_total_antes - v_he_antes THEN
    RAISE EXCEPTION 'Conferência falhou: antes %/% HE, depois %/% HE',
      v_total_antes, v_he_antes, v_total_depois, v_he_depois;
  END IF;

  RAISE NOTICE 'OK: % entradas HE removidas e guardadas no backup; % movimentações preservadas.',
    v_he_antes, v_total_depois;
END $$;

COMMIT;

-- Restauração (se um dia for necessário), por colaborador:
-- UPDATE colaboradores c
--    SET historico = COALESCE(c.historico, '[]'::jsonb) || (
--          SELECT jsonb_agg(b.entrada ORDER BY b.posicao)
--            FROM public.bkp_historico_he_20261209 b WHERE b.colaborador_id = c.id)
--  WHERE c.id IN (SELECT colaborador_id FROM public.bkp_historico_he_20261209);
