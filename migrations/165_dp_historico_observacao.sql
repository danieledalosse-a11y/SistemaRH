-- Migration 165: dp_fn_historico_criterio passa a devolver também a observação do ciclo anterior
-- Uso: balão 💬 no selo "Mês anterior" do formulário de avaliação (D&P).
-- Só leitura: acrescenta a chave 'observacao' ao JSON; nenhuma regra, filtro ou permissão muda.
-- Assinatura igual → CREATE OR REPLACE mantém GRANTs e a chamada via dp_fn_historico_criterio_batch.
CREATE OR REPLACE FUNCTION public.dp_fn_historico_criterio(p_colaborador_id integer, p_criterio_id uuid, p_ciclo_atual_id uuid, p_modelo_id uuid, p_escala_id uuid, p_tipo_resposta dp_tipo_resposta)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_resultado JSONB;
BEGIN
  SELECT jsonb_build_object(
    'comparavel',           true,
    'ciclo_nome',           c.nome,
    'ciclo_encerrado_em',   c.encerrado_em,
    'escala_opcao_label',   r.snapshot_opcao_label,
    'escala_opcao_valor',   r.snapshot_opcao_valor_num,
    'valor_numerico_livre', r.valor_numerico_livre,
    'meta',                 r.meta,
    'realizado',            r.realizado,
    'conceito_selecionado', r.conceito_selecionado,
    'resposta_texto',       r.resposta_texto,
    'observacao',           r.observacao,
    'nota_final',           res.nota_final,
    'conceito_resultado',   res.conceito
  )
  INTO v_resultado
  FROM dp_respostas r
  JOIN dp_versao_criterios vc    ON vc.id  = r.versao_criterio_id
  JOIN dp_versoes v              ON v.id   = vc.versao_id
  JOIN dp_avaliacoes a           ON a.id   = r.avaliacao_id
  JOIN dp_ciclo_participantes cp ON cp.id  = a.participante_id
  JOIN dp_ciclos c               ON c.id   = cp.ciclo_id
  LEFT JOIN dp_resultados res    ON res.avaliacao_id = a.id
  WHERE cp.colaborador_id = p_colaborador_id
    AND vc.criterio_id    = p_criterio_id
    AND c.id             != p_ciclo_atual_id
    AND v.modelo_id       = p_modelo_id
    AND a.status          IN ('concluida', 'publicada')
    AND (p_escala_id IS NULL OR vc.escala_id = p_escala_id)
    AND vc.tipo_resposta  = p_tipo_resposta
  ORDER BY c.encerrado_em DESC NULLS LAST, a.concluida_em DESC NULLS LAST
  LIMIT 1;

  IF v_resultado IS NULL THEN
    RETURN jsonb_build_object('comparavel', false);
  END IF;

  RETURN v_resultado;
END;
$function$;
