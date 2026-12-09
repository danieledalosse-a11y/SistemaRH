-- Migration 156: Etapa 2 — totais de he_importacoes restritos a rh/admin/diretoria
--
-- Contexto: he_importacoes guarda totais da EMPRESA inteira (total_colabs,
-- total_horas, total_valor). Gestor passa a ver R$ da própria equipe (via
-- he_registros, já filtrado por RLS — migration 150), mas não pode ver os
-- totais por empresa.
--
-- RLS filtra linhas, não colunas. Por isso:
--   1. SELECT de tabela é trocado por SELECT só nas colunas sem totais
--      (privilégio de coluna, vale para todos os perfis authenticated).
--   2. Os totais passam a ser lidos só pela função he_fn_historico_importacoes,
--      SECURITY DEFINER, que valida rh/admin/diretoria.
--
-- Não afetado:
--   - he_fn_importar (SECURITY DEFINER, owner postgres) continua gravando os totais.
--   - Embeds he_registros -> he_importacoes que pedem só empresa/id (módulo HE e
--     ficha do colaborador).
--   - Políticas RLS existentes (150/153) não mudam.
--
-- ATENÇÃO para o futuro: coluna nova em he_importacoes NÃO fica legível
-- automaticamente — incluir no GRANT abaixo se for exibida na tela.
--
-- Depende do deploy da tela no mesmo momento (select=* do carregamento inicial
-- passa a listar colunas; Histórico de Importações passa a usar a função).

BEGIN;

REVOKE SELECT ON public.he_importacoes FROM anon, authenticated;
GRANT SELECT (id, competencia, param_empresa_id, arquivo_nome, versao, ativo,
              importado_em, importado_por, obs)
  ON public.he_importacoes TO authenticated;

CREATE OR REPLACE FUNCTION public.he_fn_historico_importacoes(p_limite integer DEFAULT 100)
 RETURNS TABLE (
   id uuid, competencia text, param_empresa_id integer, empresa text,
   arquivo_nome text, versao integer, ativo boolean,
   importado_em timestamptz, importado_por text,
   total_colabs integer, total_horas numeric, total_valor numeric
 )
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth_perfil() NOT IN ('rh', 'admin', 'diretoria') THEN
    RAISE EXCEPTION 'Acesso negado: histórico de importações restrito a rh, admin e diretoria.'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY
    SELECT i.id, i.competencia, i.param_empresa_id, e.nome_simplificado::text,
           i.arquivo_nome, i.versao, i.ativo, i.importado_em, i.importado_por,
           i.total_colabs, i.total_horas, i.total_valor
      FROM he_importacoes i
      LEFT JOIN param_empresa e ON e.id = i.param_empresa_id
     ORDER BY i.importado_em DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limite, 100), 1), 500);
END;
$function$;

REVOKE ALL ON FUNCTION public.he_fn_historico_importacoes(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.he_fn_historico_importacoes(integer) TO authenticated;

COMMIT;

-- Verificação pós-aplicação:
-- SELECT column_name FROM information_schema.column_privileges
--  WHERE table_name='he_importacoes' AND grantee='authenticated' AND privilege_type='SELECT';
-- (não deve listar total_colabs, total_horas, total_valor)
