-- Migration 150 — Reajuste Coletivo em Lote
--
-- Cria:
--   1. Tabela reajuste_coletivo_itens
--   2. RLS com auth_perfil() — apenas rh / diretoria / admin
--   3. fn_executar_reajuste_coletivo — execução atômica com retorno de ignorados
--   4. fn_estornar_reajuste_coletivo  — estorno atômico com retorno de bloqueados
--
-- Dependências (já existem no banco):
--   processos_rh, colaboradores, historico_remuneracao, auth_perfil() (migration 048)

-- ── 1. Tabela ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.reajuste_coletivo_itens (
  id                        bigserial     PRIMARY KEY,
  processo_id               bigint        NOT NULL REFERENCES public.processos_rh(id) ON DELETE CASCADE,
  colaborador_id            bigint        REFERENCES public.colaboradores(id),
  colaborador_nome          text,
  cargo                     text,
  empresa_registro          text,
  salario_anterior          numeric(12,2) NOT NULL,
  salario_novo              numeric(12,2) NOT NULL,
  percentual_acordo         numeric(6,4)  NOT NULL,
  percentual_aplicado       numeric(6,4)  NOT NULL,
  editado                   boolean       NOT NULL DEFAULT false,
  editado_por               text,
  justificativa             text,
  status                    text          NOT NULL DEFAULT 'pendente'
    CHECK (status IN (
      'pendente', 'aplicado', 'excluido',
      'excluido_divergencia', 'estornado', 'cancelado_processo'
    )),
  historico_remuneracao_id  bigint,
  created_at                timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rci_processo    ON public.reajuste_coletivo_itens(processo_id);
CREATE INDEX IF NOT EXISTS idx_rci_colaborador ON public.reajuste_coletivo_itens(colaborador_id);
CREATE INDEX IF NOT EXISTS idx_rci_status      ON public.reajuste_coletivo_itens(status);

-- ── 2. RLS ───────────────────────────────────────────────────────────────────
-- auth_perfil() lê usuarios_perfil WHERE user_id = auth.uid() (migration 048).
-- Gestor e Colaborador não têm acesso a esta tabela.

ALTER TABLE public.reajuste_coletivo_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rci_rh_diretoria_all" ON public.reajuste_coletivo_itens;
CREATE POLICY "rci_rh_diretoria_all" ON public.reajuste_coletivo_itens
  FOR ALL TO authenticated
  USING    (public.auth_perfil() IN ('rh', 'diretoria', 'admin'))
  WITH CHECK (public.auth_perfil() IN ('rh', 'diretoria', 'admin'));

-- ── 3. fn_executar_reajuste_coletivo ─────────────────────────────────────────
-- Executa todos os itens pendentes em uma única transação PostgreSQL.
-- Colaboradores desligados são ignorados e informados no retorno.
-- Retorna: {"ok": true, "aplicados": N, "ignorados": [{"nome":"...", "motivo":"..."}]}
--      ou: {"ok": false, "erro": "mensagem"}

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

  -- Verificação de perfil — SECURITY DEFINER contorna RLS das tabelas internas.
  -- COALESCE garante que NULL (usuário sem perfil) também seja negado,
  -- pois NULL NOT IN (...) avalia como NULL em PostgreSQL, não como TRUE.
  IF COALESCE(public.auth_perfil(), '') NOT IN ('rh', 'diretoria', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Acesso negado');
  END IF;

  -- Carrega e trava o processo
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

  -- Processa cada item pendente
  FOR v_item IN
    SELECT * FROM reajuste_coletivo_itens
    WHERE processo_id = p_processo_id AND status = 'pendente'
    ORDER BY id FOR UPDATE
  LOOP
    -- Colaborador desligado: ignora e registra no retorno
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
      UPDATE colaboradores SET salario = v_item.salario_novo, atualizado_em = NOW()
      WHERE id = v_item.colaborador_id;
    END IF;

    UPDATE reajuste_coletivo_itens SET
      status = 'aplicado', historico_remuneracao_id = v_hist_id
    WHERE id = v_item.id;

    v_aplicados := v_aplicados + 1;
  END LOOP;

  -- Conclui o processo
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
  RAISE; -- re-lança: PostgreSQL reverte toda a transação
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_executar_reajuste_coletivo(BIGINT, TEXT) TO authenticated;

-- ── 4. fn_estornar_reajuste_coletivo ─────────────────────────────────────────
-- Estorna os itens aplicados em uma única transação PostgreSQL.
-- Colaboradores com reajuste posterior são bloqueados e informados no retorno.
-- Retorna: {"ok": true, "estornados": N, "bloqueados": [{"nome":"..."}]}
--      ou: {"ok": false, "erro": "mensagem"}

CREATE OR REPLACE FUNCTION public.fn_estornar_reajuste_coletivo(
  p_processo_id  BIGINT,
  p_usuario      TEXT,
  p_motivo       TEXT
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
  v_item         reajuste_coletivo_itens%ROWTYPE;
  v_estornados   INTEGER := 0;
  v_bloqueados   JSONB   := '[]'::JSONB;
  v_hoje         DATE    := CURRENT_DATE;
BEGIN

  -- Verificação de perfil (mesma lógica da execução — COALESCE para tratar NULL)
  IF COALESCE(public.auth_perfil(), '') NOT IN ('rh', 'diretoria', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Acesso negado');
  END IF;

  IF p_motivo IS NULL OR TRIM(p_motivo) = '' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Motivo do estorno é obrigatório');
  END IF;

  -- Carrega e trava o processo
  SELECT * INTO v_proc FROM processos_rh WHERE id = p_processo_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Processo não encontrado');
  END IF;
  IF v_proc.tipo <> 'reajuste_coletivo' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'Tipo de processo inválido');
  END IF;

  v_extras := COALESCE(v_proc.dados_extras, '{}'::JSONB);
  v_fase   := v_extras->>'fase';
  IF v_fase NOT IN ('concluido', 'estornado_parcialmente') THEN
    RETURN jsonb_build_object('ok', false, 'erro',
      'Processo não está em fase estornável. Fase atual: ' || COALESCE(v_fase, 'nula'));
  END IF;

  v_vig := (v_extras->>'data_vigencia')::DATE;

  -- Processa cada item aplicado
  FOR v_item IN
    SELECT * FROM reajuste_coletivo_itens
    WHERE processo_id = p_processo_id AND status = 'aplicado'
    ORDER BY id FOR UPDATE
  LOOP
    -- Verifica reajuste posterior (qualquer registro de outro processo após a vigência)
    IF v_vig IS NOT NULL AND EXISTS (
      SELECT 1 FROM historico_remuneracao
      WHERE colaborador_id  = v_item.colaborador_id
        AND data_vigencia   > v_vig
        AND estornado       = FALSE
        AND processo_id    <> p_processo_id
    ) THEN
      v_bloqueados := v_bloqueados || jsonb_build_array(
        jsonb_build_object('nome', v_item.colaborador_nome, 'motivo', 'Reajuste posterior existente')
      );
      CONTINUE;
    END IF;

    -- Reverte o salário no cadastro somente se o reajuste já foi aplicado
    -- (aplicado_em IS NULL indica vigência futura — cadastro nunca foi alterado)
    IF EXISTS (
      SELECT 1 FROM historico_remuneracao
      WHERE colaborador_id = v_item.colaborador_id
        AND processo_id    = p_processo_id
        AND aplicado_em    IS NOT NULL
    ) THEN
      UPDATE colaboradores SET
        salario = v_item.salario_anterior, atualizado_em = NOW()
      WHERE id = v_item.colaborador_id;
    END IF;

    -- Marca o registro original como estornado
    UPDATE historico_remuneracao SET estornado = TRUE
    WHERE colaborador_id = v_item.colaborador_id
      AND processo_id    = p_processo_id
      AND estornado      = FALSE;

    -- Insere registro de estorno
    INSERT INTO historico_remuneracao (
      colaborador_id, processo_id, data_vigencia,
      salario_anterior, salario_novo, percentual,
      motivo_codigo, motivo_descricao,
      registrado_por, registrado_em, aplicado_em,
      estornado, esocial_enviado
    ) VALUES (
      v_item.colaborador_id, p_processo_id, v_hoje,
      v_item.salario_novo, v_item.salario_anterior,
      CASE WHEN v_item.salario_novo <> 0
        THEN ROUND(((v_item.salario_anterior - v_item.salario_novo) / v_item.salario_novo) * 100, 4)
        ELSE 0
      END,
      'estorno_reajuste_coletivo',
      'Estorno: ' || p_motivo,
      p_usuario, NOW(), NOW(),
      FALSE, FALSE
    );

    -- Marca item como estornado
    UPDATE reajuste_coletivo_itens SET status = 'estornado' WHERE id = v_item.id;

    v_estornados := v_estornados + 1;
  END LOOP;

  -- Atualiza fase do processo
  UPDATE processos_rh SET
    atualizado_em = NOW(),
    dados_extras  = v_extras
      || jsonb_build_object(
           'fase',          CASE WHEN jsonb_array_length(v_bloqueados) > 0
                                 THEN 'estornado_parcialmente' ELSE 'estornado' END,
           'estornados',    v_estornados,
           'estornado_por', p_usuario,
           'estornado_em',  NOW()::TEXT,
           'motivo_estorno', p_motivo
         )
  WHERE id = p_processo_id;

  RETURN jsonb_build_object(
    'ok',         true,
    'estornados', v_estornados,
    'bloqueados', v_bloqueados
  );

EXCEPTION WHEN OTHERS THEN
  RAISE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_estornar_reajuste_coletivo(BIGINT, TEXT, TEXT) TO authenticated;
