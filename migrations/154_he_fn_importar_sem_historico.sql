-- Migration 154: he_fn_importar deixa de gravar em colaboradores.historico
--
-- Decisão (09/12/2026): o histórico do colaborador registra só movimentações
-- funcionais (admissão, cargo, transferência, reajuste, desligamento).
-- HE é dado mensal e já tem rastreabilidade própria:
--   - valores/horas: he_registros (módulo HE e aba HE da ficha)
--   - quem importou, quando e qual versão: he_importacoes
--
-- Única mudança: remoção do bloco final "WITH vinculados ... UPDATE colaboradores".
-- Assinatura, SECURITY DEFINER, search_path, validações, versionamento e
-- inserts permanecem idênticos à versão em produção (lida via
-- pg_get_functiondef em 09/12/2026). CREATE OR REPLACE preserva owner e GRANTs.
-- O campo detalhe_historico enviado pela tela passa a ser ignorado (sem erro).

CREATE OR REPLACE FUNCTION public.he_fn_importar(
  p_competencia text,
  p_param_empresa_id integer,
  p_arquivo_nome text,
  p_importado_por text,
  p_total_colabs integer,
  p_total_horas numeric,
  p_total_valor numeric,
  p_registros jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_perfil        text;
  v_lock_key      bigint;
  v_versao        integer;
  v_importacao_id uuid;
  v_empresa_nome  text;
BEGIN
  v_perfil := auth_perfil();
  IF v_perfil NOT IN ('rh', 'admin') THEN
    RAISE EXCEPTION 'Acesso negado: somente perfil rh ou admin pode importar horas extras.'
      USING ERRCODE = 'P0001';
  END IF;
  IF p_competencia IS NULL OR p_competencia !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Competência inválida: esperado formato YYYY-MM, recebido %', p_competencia
      USING ERRCODE = 'P0002';
  END IF;
  IF p_registros IS NULL OR jsonb_array_length(p_registros) = 0 THEN
    RAISE EXCEPTION 'Nenhum registro informado para importação.'
      USING ERRCODE = 'P0003';
  END IF;
  SELECT nome_simplificado INTO v_empresa_nome
    FROM param_empresa
   WHERE id = p_param_empresa_id AND ativo = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empresa id=% não encontrada ou inativa.', p_param_empresa_id
      USING ERRCODE = 'P0004';
  END IF;
  v_lock_key := hashtext(p_competencia || '|' || p_param_empresa_id::text);
  PERFORM pg_advisory_xact_lock(v_lock_key);
  SELECT COALESCE(MAX(versao), 0) + 1
    INTO v_versao
    FROM he_importacoes
   WHERE competencia = p_competencia AND param_empresa_id = p_param_empresa_id;
  UPDATE he_importacoes
     SET ativo = false
   WHERE competencia = p_competencia AND param_empresa_id = p_param_empresa_id AND ativo = true;
  INSERT INTO he_importacoes(
    competencia, param_empresa_id, arquivo_nome, versao,
    importado_por, total_colabs, total_horas, total_valor
  )
  VALUES (
    p_competencia, p_param_empresa_id, p_arquivo_nome, v_versao,
    p_importado_por, p_total_colabs, p_total_horas, p_total_valor
  )
  RETURNING id INTO v_importacao_id;
  INSERT INTO he_registros(
    importacao_id, colaborador_id, matricula_pdf, empresa_codigo,
    competencia, percentuais, dsr_quant, dsr_valor, total_quant, total_valor, status_vinculo
  )
  SELECT
    v_importacao_id,
    NULLIF(r->>'colaborador_id', '')::integer,
    r->>'matricula_pdf', r->>'empresa_codigo', p_competencia,
    r->'percentuais',
    (r->>'dsr_quant')::numeric, (r->>'dsr_valor')::numeric,
    (r->>'total_quant')::numeric, (r->>'total_valor')::numeric,
    r->>'status_vinculo'
  FROM jsonb_array_elements(p_registros) AS r;
  RETURN jsonb_build_object(
    'importacao_id', v_importacao_id, 'versao', v_versao,
    'empresa', v_empresa_nome, 'competencia', p_competencia
  );
EXCEPTION
  WHEN OTHERS THEN
    RAISE EXCEPTION 'he_fn_importar falhou [%]: %', SQLSTATE, SQLERRM;
END;
$function$;
