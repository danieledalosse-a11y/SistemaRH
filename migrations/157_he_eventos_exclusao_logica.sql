-- 157 — Exclusão lógica de eventos de HE
-- Excluir ≠ Cancelar:
--   Cancelar (inativar): ativo=false, continua visível para o RH e pode ser reativado.
--   Excluir: excluido_em preenchido; some de todas as telas. O registro fica no banco
--            apenas para rastreabilidade e eventual recuperação (via SQL).
-- Exclusão física (DELETE) continua bloqueada: não há policy de DELETE.

BEGIN;

ALTER TABLE he_eventos
  ADD COLUMN IF NOT EXISTS excluido_em  timestamptz,
  ADD COLUMN IF NOT EXISTS excluido_por text;

-- Diretoria: não vê excluídos
DROP POLICY IF EXISTS he_eventos_sel_dir ON he_eventos;
CREATE POLICY he_eventos_sel_dir ON he_eventos FOR SELECT
  USING (auth_perfil() = 'diretoria' AND ativo = true AND excluido_em IS NULL);

-- Gestor: não vê excluídos (demais regras idênticas às atuais)
DROP POLICY IF EXISTS he_eventos_sel_ges ON he_eventos;
CREATE POLICY he_eventos_sel_ges ON he_eventos FOR SELECT
  USING (
    auth_perfil() = 'gestor' AND ativo = true AND excluido_em IS NULL
    AND (
      abrangencia = 'global'
      OR (abrangencia = 'empresa' AND empresa_id IN (
            SELECT pe.id FROM param_empresa pe
            JOIN colaboradores c ON c.empresa_registro = pe.nome_simplificado
            WHERE c.id IN (SELECT auth_gestor_equipe_ids())))
      OR (abrangencia = 'setor' AND EXISTS (
            SELECT 1 FROM colaboradores c
            JOIN param_empresa pe ON c.empresa_registro = pe.nome_simplificado
            WHERE c.id IN (SELECT auth_gestor_equipe_ids())
              AND pe.id = he_eventos.empresa_id
              AND c.setor = he_eventos.setor))
    )
  );

-- RH/Admin: policy de SELECT mantida (o filtro excluido_em IS NULL é feito na tela),
-- para permitir conferência e recuperação. UPDATE continua só para RH/Admin.

COMMIT;

-- Recuperar um evento excluído por engano:
-- UPDATE he_eventos SET excluido_em = NULL, excluido_por = NULL WHERE id = '<id>';
