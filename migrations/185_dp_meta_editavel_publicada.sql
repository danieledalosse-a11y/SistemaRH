-- 185: em versão publicada, permite alterar SOMENTE a meta enquanto nenhuma avaliação
--      da versão foi concluída. Exceções 1 e 2 mantidas idênticas.
CREATE OR REPLACE FUNCTION public.dp_fn_versao_proteger_em_uso()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_em_uso BOOLEAN;
BEGIN
  SELECT em_uso INTO v_em_uso
  FROM dp_versoes
  WHERE id = COALESCE(NEW.versao_id, OLD.versao_id);

  IF NOT v_em_uso THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  -- Exceção 1 (migration 116): snapshot de nome
  IF TG_OP = 'UPDATE'
     AND NEW.criterio_nome_snapshot IS NOT NULL
     AND OLD.criterio_nome_snapshot IS NULL
     AND NEW.versao_id              = OLD.versao_id
     AND NEW.criterio_id            = OLD.criterio_id
     AND NEW.bloco_id               IS NOT DISTINCT FROM OLD.bloco_id
     AND NEW.ordem                  IS NOT DISTINCT FROM OLD.ordem
     AND NEW.tipo_resposta          = OLD.tipo_resposta
     AND NEW.escala_id              IS NOT DISTINCT FROM OLD.escala_id
     AND NEW.peso                   IS NOT DISTINCT FROM OLD.peso
     AND NEW.obrigatorio            = OLD.obrigatorio
     AND NEW.contribui_calculo      = OLD.contribui_calculo
     AND NEW.nota_min               IS NOT DISTINCT FROM OLD.nota_min
     AND NEW.nota_max               IS NOT DISTINCT FROM OLD.nota_max
     AND NEW.valor_se_sim           IS NOT DISTINCT FROM OLD.valor_se_sim
     AND NEW.valor_se_nao           IS NOT DISTINCT FROM OLD.valor_se_nao
     AND NEW.obs_condicao           IS NOT DISTINCT FROM OLD.obs_condicao
     AND NEW.instrucao_avaliador    IS NOT DISTINCT FROM OLD.instrucao_avaliador
  THEN
    RETURN NEW;
  END IF;

  -- Exceção 2 (migration 129): reordenação
  IF TG_OP = 'UPDATE'
     AND NEW.versao_id              = OLD.versao_id
     AND NEW.criterio_id            = OLD.criterio_id
     AND NEW.criterio_nome_snapshot IS NOT DISTINCT FROM OLD.criterio_nome_snapshot
     AND NEW.bloco_id               IS NOT DISTINCT FROM OLD.bloco_id
     AND NEW.ordem                  IS DISTINCT FROM OLD.ordem
     AND NEW.tipo_resposta          = OLD.tipo_resposta
     AND NEW.escala_id              IS NOT DISTINCT FROM OLD.escala_id
     AND NEW.peso                   IS NOT DISTINCT FROM OLD.peso
     AND NEW.obrigatorio            = OLD.obrigatorio
     AND NEW.contribui_calculo      = OLD.contribui_calculo
     AND NEW.nota_min               IS NOT DISTINCT FROM OLD.nota_min
     AND NEW.nota_max               IS NOT DISTINCT FROM OLD.nota_max
     AND NEW.valor_se_sim           IS NOT DISTINCT FROM OLD.valor_se_sim
     AND NEW.valor_se_nao           IS NOT DISTINCT FROM OLD.valor_se_nao
     AND NEW.obs_condicao           IS NOT DISTINCT FROM OLD.obs_condicao
     AND NEW.instrucao_avaliador    IS NOT DISTINCT FROM OLD.instrucao_avaliador
  THEN
    RETURN NEW;
  END IF;

  -- Exceção 3 (migration 185): somente `meta` muda e nenhuma avaliação da versão foi concluída
  IF TG_OP = 'UPDATE'
     AND NEW.meta                   IS DISTINCT FROM OLD.meta
     AND (to_jsonb(NEW) - 'meta')   = (to_jsonb(OLD) - 'meta')
     AND NOT EXISTS (
       SELECT 1 FROM dp_avaliacoes a JOIN dp_ciclos c ON c.id = a.ciclo_id
       WHERE c.versao_id = NEW.versao_id AND a.status = 'concluida')
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Esta versão está publicada e em uso. Crie uma nova versão para fazer alterações.';
END;
$function$;
