-- Migration 150: RLS granular para he_registros + índice composto
--
-- STATUS: já aplicada em produção (policies he_registros_sel_rh/_dir/_ges
-- confirmadas via pg_policies em 09/12/2026). Versionada depois da aplicação.
--
-- Contexto:
--   Migration 145 criou he_registros com política SELECT aberta (USING true),
--   permitindo que qualquer usuário autenticado leia todos os registros de HE.
--   Essa exposição contradiz a separação de acesso já aplicada em he_eventos
--   (migration 147) e nas tabelas dp_* (migrations 112–113).
--
-- O que muda:
--   1. DROP da política SELECT aberta em he_registros
--   2. Três políticas granulares por perfil (rh/admin, diretoria, gestor)
--   3. Índice composto (colaborador_id, competencia DESC) para histórico individual
--
-- O que NÃO muda:
--   - he_registros_ins (política de INSERT): permanece intacta — a única via
--     de INSERT é he_fn_importar (SECURITY DEFINER), que já valida auth_perfil()
--     internamente, tornando a política de INSERT no nível de tabela irrelevante
--     para segurança; alterar agora seria ruído sem ganho.
--   - he_importacoes: nenhuma política alterada
--   - Código JS do módulo: nenhuma alteração necessária
--   - Módulos D&P, Férias, Cadastro, Processos: sem qualquer efeito
--   - auth_gestor_equipe_ids(): lida, não modificada
--
-- Dependências:
--   - he_registros (migration 145)
--   - auth_perfil() — função existente
--   - auth_gestor_equipe_ids() — função existente (migration 113)


-- ═══════════════════════════════════════════════════════════════════
-- 1. REMOVER POLÍTICA SELECT ABERTA
-- ═══════════════════════════════════════════════════════════════════

-- Remove a política que permitia leitura irrestrita a qualquer autenticado.
-- A substituição pelas três políticas abaixo entra na mesma transação,
-- garantindo que não haja janela sem cobertura.

DROP POLICY IF EXISTS "he_registros_sel" ON public.he_registros;


-- ═══════════════════════════════════════════════════════════════════
-- 2. POLÍTICAS SELECT GRANULARES POR PERFIL
-- ═══════════════════════════════════════════════════════════════════

-- RH e Admin: visão completa
-- Necessário para: importação, conferência de Excel, Painel, Colaboradores,
-- Análise — todas as abas do módulo, incluindo registros não vinculados
-- (nao_encontrado / ambiguo) que aparecem no preview de importação.
CREATE POLICY "he_registros_sel_rh" ON public.he_registros
  FOR SELECT TO authenticated
  USING (auth_perfil() IN ('rh', 'admin'));


-- Diretoria: visão completa (mesma amplitude que RH, sem escrita)
-- Necessário para: Painel, Análise, histórico individual — visão gerencial
-- sem restrição de empresa ou equipe.
CREATE POLICY "he_registros_sel_dir" ON public.he_registros
  FOR SELECT TO authenticated
  USING (auth_perfil() = 'diretoria');


-- Gestor: somente colaboradores vinculados da própria equipe ativa
--
-- Condições:
--   colaborador_id IS NOT NULL  — exclui registros não vinculados (nao_encontrado /
--                                 ambiguo); esses registros não pertencem a nenhuma
--                                 equipe e nunca devem ser expostos ao gestor.
--   colaborador_id = ANY(...)   — restringe ao conjunto retornado por
--                                 auth_gestor_equipe_ids(), que já filtra:
--                                 · colaboradores com gestor ILIKE apelido do gestor logado
--                                 · apenas colaboradores com data_demissao IS NULL
--                                 · apenas param_gestor.ativo = true
--
-- Padrão idêntico ao usado em dp_ciclo_participantes (migration 113) e
-- he_eventos (migration 147) — sem introdução de nova lógica de acesso.
CREATE POLICY "he_registros_sel_ges" ON public.he_registros
  FOR SELECT TO authenticated
  USING (
    auth_perfil() = 'gestor'
    AND colaborador_id IS NOT NULL
    AND colaborador_id = ANY(SELECT auth_gestor_equipe_ids())
  );


-- ═══════════════════════════════════════════════════════════════════
-- 3. ÍNDICE COMPOSTO PARA HISTÓRICO INDIVIDUAL
-- ═══════════════════════════════════════════════════════════════════

-- Justificativa:
--   A query do histórico individual sempre filtra por dois campos juntos:
--     WHERE colaborador_id = :id AND competencia BETWEEN :inicio AND :fim
--     ORDER BY competencia DESC
--
--   Com dois índices separados (colaborador_idx e competencia_idx), o banco
--   escolhe um e aplica o outro como filtro residual em memória. Eficiente
--   hoje (poucos registros por colaborador), mas degrada linearmente com
--   o crescimento anual do histórico.
--
--   O índice composto permite um único range scan: posiciona no colaborador
--   e percorre as competências em ordem decrescente sem varredura adicional.
--
-- Partial (WHERE colaborador_id IS NOT NULL):
--   Registros não vinculados (nao_encontrado / ambiguo) nunca são consultados
--   no histórico individual. Excluí-los reduz o índice sem perder cobertura.
--
-- Os índices simples existentes (colaborador_idx, competencia_idx) são mantidos:
--   - colaborador_idx: útil para queries que filtram só por colaborador_id
--   - competencia_idx: útil para queries que filtram só por competencia
--                      (como loadData(), que filtra por importacao_id mas não
--                       por colaborador_id)
--
-- Custo de armazenamento: desprezível no volume atual; cresce linearmente
-- com o número de registros vinculados.

CREATE INDEX IF NOT EXISTS he_registros_colab_comp_idx
  ON public.he_registros(colaborador_id, competencia DESC)
  WHERE colaborador_id IS NOT NULL;
