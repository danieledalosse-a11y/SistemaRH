-- 187: liga RLS em dev_historico (Trajetória). Antes: sem RLS e anon com acesso total.
-- anon: nada | rh/admin: tudo | diretoria: ler | gestor: equipe (ou avaliação em que é o avaliador).
-- Funções SECURITY DEFINER existentes (advertência) seguem funcionando.
CREATE OR REPLACE FUNCTION public.fn_dev_hist_gestor_pode(p_colab integer, p_matricula text, p_aval uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.auth_perfil() = 'gestor' AND (
       (p_colab IS NOT NULL AND p_colab IN (SELECT public.auth_gestor_equipe_ids()))
    OR (p_colab IS NULL AND p_matricula IS NOT NULL AND EXISTS (
          SELECT 1 FROM colaboradores c WHERE c.matricula = p_matricula AND c.id IN (SELECT public.auth_gestor_equipe_ids())))
    OR (p_aval IS NOT NULL AND EXISTS (SELECT 1 FROM dp_avaliacoes a WHERE a.id = p_aval AND a.avaliador_id = auth.uid()))
  );
$$;

ALTER TABLE public.dev_historico ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dev_historico FROM anon;

DROP POLICY IF EXISTS devh_rh_all ON public.dev_historico;
CREATE POLICY devh_rh_all ON public.dev_historico FOR ALL TO authenticated
  USING (public.auth_perfil() IN ('rh','admin')) WITH CHECK (public.auth_perfil() IN ('rh','admin'));

DROP POLICY IF EXISTS devh_dir_sel ON public.dev_historico;
CREATE POLICY devh_dir_sel ON public.dev_historico FOR SELECT TO authenticated
  USING (public.auth_perfil() = 'diretoria');

DROP POLICY IF EXISTS devh_gestor_all ON public.dev_historico;
CREATE POLICY devh_gestor_all ON public.dev_historico FOR ALL TO authenticated
  USING (public.fn_dev_hist_gestor_pode(colaborador_id, matricula_colaborador, avaliacao_id))
  WITH CHECK (public.fn_dev_hist_gestor_pode(colaborador_id, matricula_colaborador, avaliacao_id));
