-- Migration 150 — Reajuste Coletivo em Lote
--
-- Cria:
--   1. Tabela reajuste_coletivo_itens  — itens de cada processo coletivo
--   2. RLS com auth_perfil()           — apenas rh / diretoria / admin
--   3. Função fn_executar_reajuste_coletivo — execução atômica (SECURITY DEFINER)
--      Aplica todos os itens numa única transação; qualquer falha reverte tudo.
--
-- Dependências que já existem no banco:
--   processos_rh, colaboradores, historico_remuneracao, auth_perfil()

-- ── 1. Tabela ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.reajuste_coletivo_itens (
  id                        bigserial       PRIMARY KEY,
  processo_id               bigint          NOT NULL REFERENCES public.processos_rh(id) ON DELETE CASCADE,
  colaborador_id            bigint          REFERENCES public.colaboradores(id),
  colaborador_nome          text,
  cargo                     text,
  empresa_registro          text,
  salario_anterior          numeric(12,2)   NOT NULL,
  salario_novo              numeric(12,2)   NOT NULL,
  percentual_acordo         numeric(6,4)    NOT NULL,
  percentual_aplicado       numeric(6,4)    NOT NULL,
  editado                   boolean         NOT NULL DEFAULT false,
  editado_por               text,
  justificativa             text,
  status                    text            NOT NULL DEFAULT 'pendente'
    CHECK (status IN (
      'pendente',
      'aplicado',
      'excluido',
      'excluido_divergencia',
      'estornado',
      'cancelado_processo'
    )),
  historico_remuneracao_id  bigint,
  created_at                timestamptz     NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rci_processo    ON public.reajuste_coletivo_itens(processo_id);
CREATE INDEX IF NOT EXISTS idx_rci_colaborador ON public.reajuste_coletivo_itens(colaborador_id);
CREATE INDEX IF NOT EXISTS idx_rci_status      ON public.reajuste_coletivo_itens(status);

-- ── 2. RLS ───────────────────────────────────────────────────────────────────
--
-- Usa auth_perfil() — função SECURITY DEFINER criada na migration 048.
-- Lê usuarios_perfil WHERE user_id = auth.uid() e retorna o perfil do usuário.
-- Gestor e Colaborador não têm acesso a esta tabela.

ALTER TABLE public.reajuste_coletivo_itens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rci_rh_diretoria_all" ON public.reajuste_coletivo_itens
  FOR ALL TO authenticated
  USING    (public.auth_perfil() IN ('rh', 'diretoria', 'admin'))
  WITH CHECK (public.auth_perfil() IN ('rh', 'diretoria', 'admin'));

-- ── 3. Função de execução atômica ────────────────────────────────────────────
--
-- Recebe o processo_id e o nome do usuário.
-- Dentro de uma única transação PostgreSQL:
--   a) Valida tipo e fase do processo
--   b) Para cada item com status='pendente':
--      - Atualiza colaboradores.salario (se vigência <= hoje)
--      - Insere em historico_remuneracao
--      - Marca item como 'aplicado'
--      - Atualiza historico_remuneracao_id no item
--   c) Marca processo como 'concluido'
-- Se qualquer passo falhar, o banco reverte toda a transação.
-- Retorna {"ok": true, "aplicados": N} ou {"ok": false, "erro": "mensagem"}.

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
BEGIN

  -- ── Verificação de perfil (guarda independente da RLS) ──────────────────
  -- SECURITY DEFINER contorna a RLS das tabelas internas, por isso a função
  -- precisa verificar explicitamente quem está chamando.
  IF public.auth_perfil() NOT IN ('rh', 'diretoria', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Acesso negado: perfil sem permissão para executar reajuste coletivo');
  END IF;

  -- ── Carrega e trava o processo ───────────────────────────────────────────
  SELECT * INTO v_proc
  FROM processos_rh
  WHERE id = p_processo_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Processo não encontrado');
  END IF;

  IF v_proc.tipo <> 'reajuste_coletivo' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Processo não é do tipo reajuste_coletivo');
  END IF;

  v_extras := COALESCE(v_proc.dados_extras, '{}'::JSONB);
  v_fase   := v_extras->>'fase';

  IF v_fase NOT IN ('confirmado') THEN
    RETURN jsonb_build_object('ok', false, 'erro',
      'Processo deve estar na fase confirmado para execução. Fase atual: ' || COALESCE(v_fase, 'nula'));
  END IF;

  v_vig          := (v_extras->>'data_vigencia')::DATE;
  v_motivo_cod   := v_extras->>'motivo_codigo';
  v_motivo_desc  := COALESCE(v_extras->>'motivo_descricao', 'Reajuste coletivo');
  v_aplicar_hoje := (v_vig IS NOT NULL AND v_vig <= CURRENT_DATE);

  IF v_vig IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'data_vigencia ausente em dados_extras');
  END IF;

  -- ── Processa cada item pendente ──────────────────────────────────────────
  FOR v_item IN
    SELECT *
    FROM reajuste_coletivo_itens
    WHERE processo_id = p_processo_id
      AND status = 'pendente'
    ORDER BY id
    FOR UPDATE
  LOOP

    -- Valida colaborador
    SELECT * INTO v_colab
    FROM colaboradores
    WHERE id = v_item.colaborador_id;

    IF NOT FOUND OR v_colab.data_demissao IS NOT NULL THEN
      CONTINUE; -- item inválido, pula sem abortar (já foi validado no frontend)
    END IF;

    v_sal_ant := v_colab.salario;

    IF v_sal_ant IS NOT NULL AND v_sal_ant <> 0 THEN
      v_percentual := ROUND(((v_item.salario_novo - v_sal_ant) / v_sal_ant) * 100, 4);
    ELSE
      v_percentual := v_item.percentual_aplicado;
    END IF;

    -- Insere em historico_remuneracao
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
    )
    RETURNING id INTO v_hist_id;

    -- Atualiza salário no cadastro (somente se vigência <= hoje)
    IF v_aplicar_hoje THEN
      UPDATE colaboradores SET
        salario       = v_item.salario_novo,
        atualizado_em = NOW()
      WHERE id = v_item.colaborador_id;
    END IF;

    -- Marca item como aplicado e vincula ao histórico
    UPDATE reajuste_coletivo_itens SET
      status                   = 'aplicado',
      historico_remuneracao_id = v_hist_id
    WHERE id = v_item.id;

    v_aplicados := v_aplicados + 1;

  END LOOP;

  -- ── Conclui o processo ───────────────────────────────────────────────────
  UPDATE processos_rh SET
    status        = 'concluido',
    concluido_em  = NOW(),
    atualizado_em = NOW(),
    dados_extras  = v_extras
      || jsonb_build_object('fase',         'concluido')
      || jsonb_build_object('aplicados',    v_aplicados)
      || jsonb_build_object('concluido_por', p_usuario)
  WHERE id = p_processo_id;

  RETURN jsonb_build_object('ok', true, 'aplicados', v_aplicados);

EXCEPTION WHEN OTHERS THEN
  -- Qualquer exceção reverte toda a transação via RAISE
  RAISE; -- re-lança para o PostgreSQL desfazer tudo
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_executar_reajuste_coletivo(BIGINT, TEXT) TO authenticated;
