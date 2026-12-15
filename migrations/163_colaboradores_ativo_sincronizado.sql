-- 163_colaboradores_ativo_sincronizado.sql  (15/12/2026)
-- Problema: colaboradores.ativo nem sempre acompanha a data de demissão.
--   O desligamento grava data_demissao, mas ativo só era atualizado se a ficha fosse salva depois.
--   Em 15/12/2026: 19 desligados (demissão entre 31/08 e 10/12/2026) com ativo = true.
--   As telas usam data_demissao (não aparece para o usuário), mas Férias (visão RH/admin da equipe),
--   D&P, busca de indicador no Cadastro e a checagem de matrícula duplicada leem ativo.
-- Regra (já usada pelo sistema): ativo = (data_demissao IS NULL).
--   Hoje não existe nenhum caso de ativo = false sem data de demissão, então a regra não muda nada além dos 19.
-- Reativação (Processos: data_demissao = null) continua funcionando: o gatilho põe ativo = true.

BEGIN;

-- 1) Backup dos registros que serão corrigidos
CREATE TABLE IF NOT EXISTS backup_163_colaboradores_ativo AS
SELECT id, matricula, nome, setor, cargo, data_demissao, ativo, now() AS copiado_em
FROM colaboradores
WHERE ativo IS DISTINCT FROM (data_demissao IS NULL);
ALTER TABLE backup_163_colaboradores_ativo ENABLE ROW LEVEL SECURITY;   -- sem policies: só o painel do Supabase acessa

-- 2) Gatilho: mantém ativo sempre coerente com data_demissao, venha a alteração de onde vier
CREATE OR REPLACE FUNCTION fn_colaboradores_sync_ativo()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.ativo := (NEW.data_demissao IS NULL);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_colaboradores_sync_ativo ON colaboradores;
CREATE TRIGGER trg_colaboradores_sync_ativo
  BEFORE INSERT OR UPDATE OF data_demissao, ativo ON colaboradores
  FOR EACH ROW EXECUTE FUNCTION fn_colaboradores_sync_ativo();

-- 3) Corrige os casos antigos
UPDATE colaboradores SET ativo = (data_demissao IS NULL)
WHERE ativo IS DISTINCT FROM (data_demissao IS NULL);

COMMIT;

-- Conferência (deve retornar 0):
-- SELECT count(*) FROM colaboradores WHERE ativo IS DISTINCT FROM (data_demissao IS NULL);
-- Desfazer:
-- DROP TRIGGER trg_colaboradores_sync_ativo ON colaboradores; DROP FUNCTION fn_colaboradores_sync_ativo();
-- UPDATE colaboradores c SET ativo = b.ativo FROM backup_163_colaboradores_ativo b WHERE b.id = c.id;
