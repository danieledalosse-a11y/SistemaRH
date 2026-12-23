-- 178 · Etapa 2 — Regras de leitura do resultado e devolutiva (só ACRESCENTA)
-- Nada existente é alterado: modelos sem regras (ex.: CD) seguem como estão.

-- Regras de leitura configuráveis por versão do modelo (null = usa o padrão do sistema)
alter table dp_versoes add column if not exists regras_leitura jsonb;

-- Leitura ajustada pelo RH (null = vale a leitura sugerida pelas regras)
alter table dp_resultados add column if not exists leitura_rh text;
alter table dp_resultados add column if not exists leitura_rh_por text;
alter table dp_resultados add column if not exists leitura_rh_em timestamptz;

-- Tipo de registro da Trajetória para a devolutiva da avaliação
insert into dp_tipos_registro (codigo, nome, icone, categoria, ordem, perfis_registro, descricao_obrig)
select 'devolutiva_avaliacao', 'Devolutiva de avaliação', '💬', 'feedback', 35, array['rh','gestor'], true
where not exists (select 1 from dp_tipos_registro where codigo = 'devolutiva_avaliacao');
