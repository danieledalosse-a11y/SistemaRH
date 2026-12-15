-- 162 — Corrige as regras de validação de he_eventos para o modelo de várias empresas/setores (159)
-- Problema: a regra antiga he_eventos_chk_setor (migration 147) exige empresa_id + setor para
--   abrangência 'setor'. Desde a 159 o evento por setores usa a lista "setores" e não tem empresa,
--   então todo evento novo/editado por setores era recusado ao salvar.
-- Correção: as regras passam a olhar as listas novas (mesma validação que a tela já faz):
--   'setor'   → ao menos um setor em "setores"
--   'empresa' → ao menos uma empresa em "empresa_ids" (ou empresa_id, eventos antigos)
-- Nenhum dado é alterado ou apagado; só as regras de validação são substituídas.

BEGIN;

-- Conferência prévia: deve retornar 0 linhas (nenhum evento atual violaria as regras novas)
-- SELECT id, titulo, abrangencia, empresa_id, empresa_ids, setor, setores FROM he_eventos
--  WHERE (abrangencia = 'setor'   AND coalesce(array_length(setores, 1), 0) = 0)
--     OR (abrangencia = 'empresa' AND coalesce(array_length(empresa_ids, 1), 0) = 0 AND empresa_id IS NULL);

ALTER TABLE he_eventos DROP CONSTRAINT IF EXISTS he_eventos_chk_setor;
ALTER TABLE he_eventos DROP CONSTRAINT IF EXISTS he_eventos_chk_empresa;

ALTER TABLE he_eventos ADD CONSTRAINT he_eventos_chk_setor
  CHECK (abrangencia <> 'setor' OR coalesce(array_length(setores, 1), 0) > 0);

ALTER TABLE he_eventos ADD CONSTRAINT he_eventos_chk_empresa
  CHECK (abrangencia <> 'empresa' OR coalesce(array_length(empresa_ids, 1), 0) > 0 OR empresa_id IS NOT NULL);

COMMIT;

-- Conferência (rodar depois):
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--  WHERE conrelid = 'he_eventos'::regclass AND conname LIKE 'he_eventos_chk_%';
