-- 172: descrição do fato opcional quando a carta assinada estiver anexada (só afeta advertências).
CREATE OR REPLACE FUNCTION public.fn_dp_registrar_advertencia(
  p_colaborador_id INTEGER, p_data DATE, p_motivo TEXT, p_descricao TEXT,
  p_ciencia TEXT, p_carta_path TEXT, p_usuario TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id BIGINT; v_mat TEXT;
BEGIN
  IF auth_perfil() NOT IN ('rh','admin') THEN RAISE EXCEPTION 'Somente o RH pode registrar advertência.'; END IF;
  IF p_colaborador_id IS NULL OR p_data IS NULL OR COALESCE(trim(p_motivo),'') = '' THEN
    RAISE EXCEPTION 'Preencha data e motivo.'; END IF;
  IF COALESCE(trim(p_descricao),'') = '' AND COALESCE(p_carta_path,'') = '' THEN
    RAISE EXCEPTION 'Descreva o fato ou anexe a carta assinada.'; END IF;
  IF p_ciencia NOT IN ('assinou','testemunhas') THEN RAISE EXCEPTION 'Informe a ciência do colaborador.'; END IF;
  SELECT matricula INTO v_mat FROM colaboradores WHERE id = p_colaborador_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Colaborador não encontrado.'; END IF;

  PERFORM set_config('dp.adv_rpc', '1', true);
  INSERT INTO dev_historico (matricula_colaborador, colaborador_id, data, tipo, titulo, descricao, modulo_origem, created_by, dados)
  VALUES (v_mat, p_colaborador_id, p_data, 'advertencia', 'Advertência — ' || p_motivo, NULLIF(trim(COALESCE(p_descricao,'')),''), 'dp', p_usuario,
          jsonb_build_object('motivo', p_motivo, 'ciencia', p_ciencia, 'carta_path', NULLIF(p_carta_path,''), 'cancelada', false))
  RETURNING id INTO v_id;
  PERFORM set_config('dp.adv_rpc', '', true);

  UPDATE colaboradores
     SET historico = COALESCE(CASE WHEN jsonb_typeof(historico) = 'array' THEN historico END, '[]'::jsonb)
                     || jsonb_build_array(jsonb_build_object('tipo','advertencia','detalhe','Advertência registrada — ' || p_motivo || ' (' || to_char(p_data,'DD/MM/YYYY') || ')','data', to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'usuario', p_usuario))
   WHERE id = p_colaborador_id;
  RETURN v_id;
END $$;

