-- 181: opção por modelo (versão) — exigir motivo quando a nota da pergunta ficar abaixo do esperado.
-- Padrão false: nenhuma versão existente (inclui a do CD) muda de comportamento.
alter table dp_versoes add column if not exists exigir_motivo boolean not null default false;
