-- Migration 153: fecha escrita direta nas tabelas de Horas Extras
--
-- Contexto:
--   A migration 145 criou INSERT/UPDATE abertos (WITH CHECK true / USING true)
--   para qualquer usuário autenticado em he_importacoes e he_registros.
--   Pela API, qualquer logado (gestor, colaborador do autoatendimento etc.)
--   podia inserir registros ou alterar importações (ex.: ativo=false).
--   he_config_sel estava liberada para a role public, incluindo anon.
--
-- O que muda:
--   1. he_importacoes INSERT  → somente rh/admin
--   2. he_importacoes UPDATE  → somente rh/admin
--   3. he_registros   INSERT  → somente rh/admin
--   4. he_config      SELECT  → somente authenticated (antes: public/anon)
--
-- O que NÃO muda:
--   - Nenhuma política de leitura de he_importacoes, he_registros e he_eventos
--     (rh/admin/diretoria seguem vendo tudo, incluindo demitidos; gestor segue
--     restrito à equipe atual via auth_gestor_equipe_ids()).
--   - he_fn_importar: intocada. É SECURITY DEFINER com owner postgres
--     (bypassrls), valida auth_perfil() IN ('rh','admin') internamente e
--     não é afetada por estas políticas.
--   - Nenhuma tela grava diretamente nessas tabelas (verificado no código).
--   - DELETE: continua sem política (negado para todos), como já estava.
--
-- Os nomes das políticas são mantidos; DROP + CREATE na mesma transação
-- substitui a regra antiga sem deixar janela nem política duplicada.

BEGIN;

DROP POLICY IF EXISTS "he_importacoes_ins" ON public.he_importacoes;
CREATE POLICY "he_importacoes_ins" ON public.he_importacoes
  FOR INSERT TO authenticated
  WITH CHECK (auth_perfil() IN ('rh', 'admin'));

DROP POLICY IF EXISTS "he_importacoes_upd" ON public.he_importacoes;
CREATE POLICY "he_importacoes_upd" ON public.he_importacoes
  FOR UPDATE TO authenticated
  USING (auth_perfil() IN ('rh', 'admin'))
  WITH CHECK (auth_perfil() IN ('rh', 'admin'));

DROP POLICY IF EXISTS "he_registros_ins" ON public.he_registros;
CREATE POLICY "he_registros_ins" ON public.he_registros
  FOR INSERT TO authenticated
  WITH CHECK (auth_perfil() IN ('rh', 'admin'));

DROP POLICY IF EXISTS "he_config_sel" ON public.he_config;
CREATE POLICY "he_config_sel" ON public.he_config
  FOR SELECT TO authenticated
  USING (true);

COMMIT;

-- Verificação pós-aplicação:
-- SELECT tablename, policyname, cmd, roles::text, qual, with_check
--   FROM pg_policies
--  WHERE tablename IN ('he_importacoes','he_registros','he_config')
--  ORDER BY 1, 2;
