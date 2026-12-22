-- 171_dp_advertencias.sql
-- Advertência disciplinar na Trajetória (D&P). RH/Admin registram, editam, excluem e cancelam; Gestor e Diretoria só visualizam.
-- Aditivo: nova coluna opcional em dev_historico, gatilho que atua SÓ em linhas tipo='advertencia',
-- duas funções novas e um bucket privado novo. Nada existente é alterado.

-- 1) Dados extras (motivo, ciência, carta, cancelamento) — nullable, ignorado pelos demais tipos
ALTER TABLE public.dev_historico ADD COLUMN IF NOT EXISTS dados JSONB;

-- 2) Proteção: advertência só é criada/alterada/excluída pelo RH ou Admin (ou pelas funções abaixo);
--    edição e exclusão ficam registradas no histórico da ficha do colaborador.
CREATE OR REPLACE FUNCTION public.dp_trg_advertencia_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_rpc boolean := COALESCE(current_setting('dp.adv_rpc', true), '') = '1';
        v_rh  boolean := COALESCE(auth_perfil(), '') IN ('rh','admin');
        v_agora text := to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.tipo <> 'advertencia' THEN RETURN OLD; END IF;
    IF NOT (v_rpc OR v_rh) THEN RAISE EXCEPTION 'Somente o RH pode excluir advertência.'; END IF;
    UPDATE colaboradores SET historico = COALESCE(CASE WHEN jsonb_typeof(historico) = 'array' THEN historico END, '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object('tipo','advertencia_excluida','detalhe','Advertência excluída — ' || COALESCE(OLD.titulo,'') || ' (' || to_char(OLD.data,'DD/MM/YYYY') || ')','data', v_agora,'usuario', auth_perfil()))
     WHERE id = OLD.colaborador_id;
    RETURN OLD;
  END IF;
  IF NOT (NEW.tipo = 'advertencia' OR (TG_OP = 'UPDATE' AND OLD.tipo = 'advertencia')) THEN RETURN NEW; END IF;
  IF NOT (v_rpc OR v_rh) THEN RAISE EXCEPTION 'Somente o RH pode registrar ou alterar advertência.'; END IF;
  IF TG_OP = 'UPDATE' AND NOT v_rpc AND NEW.descricao IS DISTINCT FROM OLD.descricao THEN
    UPDATE colaboradores SET historico = COALESCE(CASE WHEN jsonb_typeof(historico) = 'array' THEN historico END, '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object('tipo','advertencia_editada','detalhe','Advertência editada — ' || COALESCE(OLD.titulo,''),'data', v_agora,'usuario', auth_perfil()))
     WHERE id = OLD.colaborador_id;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS dp_advertencia_guard ON public.dev_historico;
CREATE TRIGGER dp_advertencia_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.dev_historico
  FOR EACH ROW EXECUTE FUNCTION public.dp_trg_advertencia_guard();

-- 3) Registrar (somente RH/admin) + histórico da ficha do colaborador
CREATE OR REPLACE FUNCTION public.fn_dp_registrar_advertencia(
  p_colaborador_id INTEGER, p_data DATE, p_motivo TEXT, p_descricao TEXT,
  p_ciencia TEXT, p_carta_path TEXT, p_usuario TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id BIGINT; v_mat TEXT;
BEGIN
  IF auth_perfil() NOT IN ('rh','admin') THEN RAISE EXCEPTION 'Somente o RH pode registrar advertência.'; END IF;
  IF p_colaborador_id IS NULL OR p_data IS NULL OR COALESCE(trim(p_motivo),'') = '' OR COALESCE(trim(p_descricao),'') = '' THEN
    RAISE EXCEPTION 'Preencha data, motivo e descrição.'; END IF;
  IF p_ciencia NOT IN ('assinou','testemunhas') THEN RAISE EXCEPTION 'Informe a ciência do colaborador.'; END IF;
  SELECT matricula INTO v_mat FROM colaboradores WHERE id = p_colaborador_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Colaborador não encontrado.'; END IF;

  PERFORM set_config('dp.adv_rpc', '1', true);
  INSERT INTO dev_historico (matricula_colaborador, colaborador_id, data, tipo, titulo, descricao, modulo_origem, created_by, dados)
  VALUES (v_mat, p_colaborador_id, p_data, 'advertencia', 'Advertência — ' || p_motivo, trim(p_descricao), 'dp', p_usuario,
          jsonb_build_object('motivo', p_motivo, 'ciencia', p_ciencia, 'carta_path', NULLIF(p_carta_path,''), 'cancelada', false))
  RETURNING id INTO v_id;
  PERFORM set_config('dp.adv_rpc', '', true);

  UPDATE colaboradores
     SET historico = COALESCE(CASE WHEN jsonb_typeof(historico) = 'array' THEN historico END, '[]'::jsonb)
                     || jsonb_build_array(jsonb_build_object('tipo','advertencia','detalhe','Advertência registrada — ' || p_motivo || ' (' || to_char(p_data,'DD/MM/YYYY') || ')','data', to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'usuario', p_usuario))
   WHERE id = p_colaborador_id;
  RETURN v_id;
END $$;

-- 4) Cancelar com justificativa (somente RH/admin) — o registro permanece
CREATE OR REPLACE FUNCTION public.fn_dp_cancelar_advertencia(p_id BIGINT, p_justificativa TEXT, p_usuario TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r dev_historico;
BEGIN
  IF auth_perfil() NOT IN ('rh','admin') THEN RAISE EXCEPTION 'Somente o RH pode cancelar advertência.'; END IF;
  IF COALESCE(trim(p_justificativa),'') = '' THEN RAISE EXCEPTION 'Informe a justificativa do cancelamento.'; END IF;
  SELECT * INTO r FROM dev_historico WHERE id = p_id AND tipo = 'advertencia';
  IF NOT FOUND THEN RAISE EXCEPTION 'Advertência não encontrada.'; END IF;
  IF COALESCE((r.dados->>'cancelada')::boolean, false) THEN RAISE EXCEPTION 'Advertência já cancelada.'; END IF;

  PERFORM set_config('dp.adv_rpc', '1', true);
  UPDATE dev_historico SET dados = COALESCE(dados,'{}'::jsonb) || jsonb_build_object(
    'cancelada', true, 'cancel_justificativa', trim(p_justificativa), 'cancel_por', p_usuario,
    'cancel_em', to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  WHERE id = p_id;
  PERFORM set_config('dp.adv_rpc', '', true);

  UPDATE colaboradores
     SET historico = COALESCE(CASE WHEN jsonb_typeof(historico) = 'array' THEN historico END, '[]'::jsonb)
                     || jsonb_build_array(jsonb_build_object('tipo','advertencia_cancelada','detalhe','Advertência cancelada — ' || trim(p_justificativa),'data', to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'usuario', p_usuario))
   WHERE id = r.colaborador_id;
END $$;

REVOKE ALL ON FUNCTION public.fn_dp_registrar_advertencia(INTEGER,DATE,TEXT,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_dp_cancelar_advertencia(BIGINT,TEXT,TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_dp_registrar_advertencia(INTEGER,DATE,TEXT,TEXT,TEXT,TEXT,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_dp_cancelar_advertencia(BIGINT,TEXT,TEXT) TO authenticated;

-- 5) Bucket PRIVADO das cartas. Caminho: <colaborador_id>/<arquivo>
INSERT INTO storage.buckets (id, name, public) VALUES ('dp-advertencias','dp-advertencias', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS dp_adv_insert ON storage.objects;
CREATE POLICY dp_adv_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'dp-advertencias' AND public.auth_perfil() IN ('rh','admin'));

DROP POLICY IF EXISTS dp_adv_select ON storage.objects;
CREATE POLICY dp_adv_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'dp-advertencias' AND (
    public.auth_perfil() IN ('rh','admin','diretoria')
    OR (public.auth_perfil() = 'gestor'
        AND (storage.foldername(name))[1] ~ '^\d+$'
        AND ((storage.foldername(name))[1])::int IN (SELECT public.auth_gestor_equipe_ids()))
  ));
-- Sem UPDATE/DELETE: carta anexada não é substituída nem apagada.
