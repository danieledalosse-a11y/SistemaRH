-- Migration 151 — Registra movimentação em colaboradores.historico ao executar reajuste coletivo
--
-- Problema: fn_executar_reajuste_coletivo atualizava colaboradores.salario e gravava em
-- historico_remuneracao, mas não registrava entrada em colaboradores.historico (JSONB),
-- que alimenta a aba "Histórico" da ficha do colaborador no cadastro.
--
-- Correção: dentro do IF v_aplicar_hoje THEN, adiciona UPDATE em colaboradores.historico
-- apenas quando o salário é efetivamente aplicado (vigência presente/passada).
-- Vigência futura permanece sem registro — pendência separada.
--
-- Nenhuma outra lógica foi alterada.

CREATE OR REPLACE FUNCTION public.fn_executar_reajuste_coletivo(
  p_processo_id  BIGINT,
  p_usuario      TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_proc         processos_rh%ROWTYPE;
  v_extras       JSONB;
  v_fase         TEXT;
  v_vig          DATE;
  v_motivo_cod   TEXT;
  v_motivo_desc  TEXT;
  v_aplicar_hoje BOOLEAN;
  v_item         reajuste_coletivo_itens%ROWTYPE;
  v_colab        colaboradores%ROWTYPE;
  v_hist_id      BIGINT;
  v_sal_ant      NUMERIC(12,2);
  v_percentual   NUMERIC(6,4);
  v_aplicados    INTEGER := 0;
  v_ignorados    JSONB   := '[]'::JSONB;
BEGIN

  IF COALESCE(public.auth_perfil(), '') NOT IN ('rh', 'diretoria', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Acesso negado');
  END IF;

  SELECT * INTO v_proc FROM processos_rh WHERE id = p_processo_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Processo não encontrado');
  END IF;
  IF v_proc.tipo <> 'reajuste_coletivo' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Tipo de processo inválido');
  END IF;

  v_extras := COALESCE(v_proc.dados_extras, '{}'::JSONB);
  v_fase   := v_extras->>'fase';
  IF v_fase <> 'confirmado' THEN
    RETURN jsonb_build_object('ok', false, 'erro',
      'Fase deve ser confirmado. Fase atual: ' || COALESCE(v_fase, 'nula'));
  END IF;

  v_vig          := (v_extras->>'data_vigencia')::DATE;
  v_motivo_cod   := v_extras->>'motivo_codigo';
  v_motivo_desc  := COALESCE(v_extras->>'motivo_descricao', 'Reajuste coletivo');
  v_aplicar_hoje := (v_vig IS NOT NULL AND v_vig <= CURRENT_DATE);
  IF v_vig IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'data_vigencia ausente');
  END IF;

  FOR v_item IN
    SELECT * FROM reajuste_coletivo_itens
    WHERE processo_id = p_processo_id AND status = 'pendente'
    ORDER BY id FOR UPDATE
  LOOP
    SELECT * INTO v_colab FROM colaboradores WHERE id = v_item.colaborador_id;
    IF NOT FOUND OR v_colab.data_demissao IS NOT NULL THEN
      v_ignorados := v_ignorados || jsonb_build_array(
        jsonb_build_object('nome', v_item.colaborador_nome, 'motivo', 'Colaborador desligado')
      );
      CONTINUE;
    END IF;

    v_sal_ant    := v_colab.salario;
    v_percentual := CASE WHEN v_sal_ant IS NOT NULL AND v_sal_ant <> 0
      THEN ROUND(((v_item.salario_novo - v_sal_ant) / v_sal_ant) * 100, 4)
      ELSE v_item.percentual_aplicado
    END;

    INSERT INTO historico_remuneracao (
      colaborador_id, processo_id, data_vigencia,
      salario_anterior, salario_novo, percentual,
      motivo_codigo, motivo_descricao,
      registrado_por, registrado_em, aplicado_em,
      estornado, esocial_enviado
    ) VALUES (
      v_item.colaborador_id, p_processo_id, v_vig,
      v_sal_ant, v_item.salario_novo, v_percentual,
      v_motivo_cod, v_motivo_desc,
      p_usuario, NOW(),
      CASE WHEN v_aplicar_hoje THEN NOW() ELSE NULL END,
      FALSE, FALSE
    ) RETURNING id INTO v_hist_id;

    IF v_aplicar_hoje THEN
      UPDATE colaboradores
      SET salario = v_item.salario_novo, atualizado_em = NOW()
      WHERE id = v_item.colaborador_id;

      -- Registra movimentação na ficha do colaborador (mesmo padrão do cadastro manual)
      UPDATE colaboradores
      SET historico = jsonb_build_array(
        jsonb_build_object(
          'tipo',    'reajuste_coletivo',
          'de',      v_sal_ant::text,
          'para',    v_item.salario_novo::text,
          'data',    NOW(),
          'usuario', p_usuario,
          'detalhe', 'Processo #' || p_processo_id::text
        )
      ) || COALESCE(historico, '[]'::jsonb)
      WHERE id = v_item.colaborador_id;
    END IF;

    UPDATE reajuste_coletivo_itens SET
      status = 'aplicado', historico_remuneracao_id = v_hist_id
    WHERE id = v_item.id;

    v_aplicados := v_aplicados + 1;
  END LOOP;

  UPDATE processos_rh SET
    status        = 'concluido',
    concluido_em  = NOW(),
    atualizado_em = NOW(),
    dados_extras  = v_extras
      || jsonb_build_object('fase', 'concluido')
      || jsonb_build_object('aplicados', v_aplicados)
      || jsonb_build_object('concluido_por', p_usuario)
  WHERE id = p_processo_id;

  RETURN jsonb_build_object('ok', true, 'aplicados', v_aplicados, 'ignorados', v_ignorados);

EXCEPTION WHEN OTHERS THEN
  RAISE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_executar_reajuste_coletivo(BIGINT, TEXT) TO authenticated;
