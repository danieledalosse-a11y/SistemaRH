-- Migration 170 — fn_registrar_devolucao_uniforme (NOVA, exclusiva da tela "Registrar devolução")
-- Por peça: quanto volta ao estoque (reutilizavel) e quanto é descartado — tudo numa transação.
-- Não altera fn_registrar_movimentacao_uniforme (entregas/kit continuam iguais).
-- p_itens: [{item_id, tamanho, almox_origem, reutilizar, descartar}]
CREATE OR REPLACE FUNCTION public.fn_registrar_devolucao_uniforme(
  p_colaborador_id  BIGINT,
  p_almox_destino   UUID,
  p_data            DATE,
  p_registrado_por  TEXT,
  p_itens           JSONB,
  p_operacao_id     UUID DEFAULT NULL,
  p_obs             TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_item JSONB; v_item_id UUID; v_tam TEXT; v_ori UUID; v_re INT; v_de INT; v_nome TEXT;
  v_hist JSONB := '[]'::JSONB; v_tot_re INT := 0; v_tot_de INT := 0; v_lbl TEXT; v_ati BOOLEAN;
BEGIN
  IF p_operacao_id IS NOT NULL AND EXISTS (SELECT 1 FROM unif_movimentacoes WHERE operacao_id = p_operacao_id) THEN
    RETURN jsonb_build_object('ok', true, 'aviso', 'operação já registrada');
  END IF;
  IF p_itens IS NULL OR jsonb_array_length(p_itens) = 0 THEN RAISE EXCEPTION 'Informe ao menos 1 peça'; END IF;

  SELECT label, ativo INTO v_lbl, v_ati FROM tipos_evento WHERE codigo = 'devolucao_uniforme';
  IF NOT FOUND OR v_ati = FALSE THEN RAISE EXCEPTION 'Tipo de evento devolucao_uniforme inativo'; END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    v_item_id := (v_item->>'item_id')::UUID;
    v_tam     := coalesce(v_item->>'tamanho', '');
    v_ori     := nullif(v_item->>'almox_origem', '')::UUID;
    v_re      := greatest(0, coalesce((v_item->>'reutilizar')::INT, 0));
    v_de      := greatest(0, coalesce((v_item->>'descartar')::INT, 0));
    CONTINUE WHEN v_re + v_de = 0;
    SELECT nome INTO v_nome FROM unif_catalogo WHERE id = v_item_id;

    IF v_re > 0 THEN
      IF p_almox_destino IS NULL THEN RAISE EXCEPTION 'Selecione o almoxarifado de destino'; END IF;
      INSERT INTO unif_movimentacoes (colaborador_id, item_id, almoxarifado_id, tipo, motivo, tamanho, quantidade,
        condicao_devolucao, data_movimentacao, confirmado, registrado_por, obs, operacao_id)
      VALUES (p_colaborador_id, v_item_id, p_almox_destino, 'devolucao', 'devolucao', nullif(v_tam,''), v_re,
        'reutilizavel', p_data, true, p_registrado_por, p_obs, p_operacao_id);
      -- volta ao estoque; cria a linha se ainda não existir
      INSERT INTO unif_estoque (almoxarifado_id, item_id, tamanho, quantidade)
      VALUES (p_almox_destino, v_item_id, v_tam, v_re)
      ON CONFLICT (almoxarifado_id, item_id, tamanho)
      DO UPDATE SET quantidade = unif_estoque.quantidade + EXCLUDED.quantidade, updated_at = now();
      v_hist := v_hist || jsonb_build_object('item_id', v_item_id, 'nome', v_nome, 'tamanho', nullif(v_tam,''), 'quantidade', v_re, 'condicao', 'reutilizavel');
      v_tot_re := v_tot_re + v_re;
    END IF;

    IF v_de > 0 THEN
      INSERT INTO unif_movimentacoes (colaborador_id, item_id, almoxarifado_id, tipo, motivo, tamanho, quantidade,
        condicao_devolucao, data_movimentacao, confirmado, registrado_por, obs, operacao_id)
      VALUES (p_colaborador_id, v_item_id, coalesce(v_ori, p_almox_destino), 'devolucao', 'devolucao', nullif(v_tam,''), v_de,
        'descartado', p_data, true, p_registrado_por, p_obs, p_operacao_id);
      v_hist := v_hist || jsonb_build_object('item_id', v_item_id, 'nome', v_nome, 'tamanho', nullif(v_tam,''), 'quantidade', v_de, 'condicao', 'descartado');
      v_tot_de := v_tot_de + v_de;
    END IF;
  END LOOP;

  IF v_tot_re + v_tot_de = 0 THEN RAISE EXCEPTION 'Informe ao menos 1 peça'; END IF;

  INSERT INTO historico_eventos (colaborador_id, tipo, titulo, resumo, data_evento, dados,
    registrado_por, registrado_por_id, ref_tabela, origem)
  VALUES (p_colaborador_id, 'devolucao_uniforme', v_lbl,
    (v_tot_re + v_tot_de)::TEXT || ' peça(s) — ' || v_tot_re || ' reutilizável(is), ' || v_tot_de || ' descartada(s)',
    p_data,
    jsonb_build_object('motivo', 'devolucao', 'total_itens', jsonb_array_length(v_hist), 'itens', v_hist,
      'reutilizadas', v_tot_re, 'descartadas', v_tot_de, 'almoxarifado_id', p_almox_destino,
      'confirmado', true, 'operacao_id', p_operacao_id),
    p_registrado_por, auth.uid(), 'unif_movimentacoes', 'sistema');

  INSERT INTO unif_log (acao, tabela, registro_id, snapshot_antes, snapshot_depois, usuario)
  VALUES ('devolucao_registrada', 'unif_movimentacoes', coalesce(p_operacao_id::TEXT, p_colaborador_id::TEXT), NULL,
    jsonb_build_object('colaborador_id', p_colaborador_id, 'almoxarifado_id', p_almox_destino,
      'reutilizadas', v_tot_re, 'descartadas', v_tot_de, 'itens', v_hist), p_registrado_por);

  RETURN jsonb_build_object('ok', true, 'reutilizadas', v_tot_re, 'descartadas', v_tot_de);
END;
$$;
