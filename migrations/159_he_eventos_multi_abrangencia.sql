-- 159 — Eventos de HE com várias empresas e vários setores
-- Antes: um evento tinha UMA empresa (empresa_id) e UM setor digitado (setor).
-- Agora: empresa_ids (várias empresas) e setores (vários setores, da lista param_setor).
--   abrangencia = 'global'  → todas as empresas (sem listas)
--   abrangencia = 'empresa' → empresa_ids
--   abrangencia = 'setor'   → setores (nomes exatamente como em param_setor.descricao / colaboradores.setor)
-- As colunas antigas (empresa_id, setor) ficam por compatibilidade: o sistema grava nelas
-- o primeiro item de cada lista. Nenhum dado é apagado.

BEGIN;

ALTER TABLE he_eventos
  ADD COLUMN IF NOT EXISTS empresa_ids integer[],
  ADD COLUMN IF NOT EXISTS setores     text[];

-- Copia os eventos atuais para o formato novo
UPDATE he_eventos SET empresa_ids = ARRAY[empresa_id]
 WHERE empresa_id IS NOT NULL AND empresa_ids IS NULL;
UPDATE he_eventos SET setores = ARRAY[setor]
 WHERE setor IS NOT NULL AND setores IS NULL;

-- Gestor: mesma regra de antes, agora olhando as listas
DROP POLICY IF EXISTS he_eventos_sel_ges ON he_eventos;
CREATE POLICY he_eventos_sel_ges ON he_eventos FOR SELECT
  USING (
    auth_perfil() = 'gestor' AND ativo = true AND excluido_em IS NULL
    AND (
      abrangencia = 'global'
      OR (abrangencia = 'empresa' AND EXISTS (
            SELECT 1 FROM param_empresa pe
            JOIN colaboradores c ON c.empresa_registro = pe.nome_simplificado
            WHERE c.id IN (SELECT auth_gestor_equipe_ids())
              AND pe.id = ANY (he_eventos.empresa_ids)))
      OR (abrangencia = 'setor' AND EXISTS (
            SELECT 1 FROM colaboradores c
            WHERE c.id IN (SELECT auth_gestor_equipe_ids())
              AND c.setor = ANY (he_eventos.setores)))
    )
  );

COMMIT;

-- Conferência (rodar depois):
-- SELECT titulo, abrangencia, empresa_id, empresa_ids, setor, setores FROM he_eventos WHERE excluido_em IS NULL;
