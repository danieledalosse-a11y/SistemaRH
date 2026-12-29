-- 186: bucket privado para o documento assinado da devolutiva da avaliação.
-- Mesmo padrão de acesso do dp-advertencias; pasta = colaborador_id. Nada existente é alterado.
INSERT INTO storage.buckets (id, name, public) VALUES ('dp-avaliacoes','dp-avaliacoes', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS dp_avd_insert ON storage.objects;
CREATE POLICY dp_avd_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'dp-avaliacoes' AND (
    public.auth_perfil() IN ('rh','admin','diretoria')
    OR (public.auth_perfil() = 'gestor'
        AND (storage.foldername(name))[1] ~ '^\d+$'
        AND ((storage.foldername(name))[1])::int IN (SELECT public.auth_gestor_equipe_ids()))));

DROP POLICY IF EXISTS dp_avd_select ON storage.objects;
CREATE POLICY dp_avd_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'dp-avaliacoes' AND (
    public.auth_perfil() IN ('rh','admin','diretoria')
    OR (public.auth_perfil() = 'gestor'
        AND (storage.foldername(name))[1] ~ '^\d+$'
        AND ((storage.foldername(name))[1])::int IN (SELECT public.auth_gestor_equipe_ids()))));
