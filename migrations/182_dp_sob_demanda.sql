-- 182: avaliação sob demanda (uma pessoa por vez, iniciada pelo gestor ou pelo RH, sem periodicidade).
-- Aditivo: modelos existentes (inclui CD) ficam 'periodico' — nada muda neles.
alter table dp_modelos add column if not exists modo text not null default 'periodico';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'dp_modelos_modo_chk') then
    alter table dp_modelos add constraint dp_modelos_modo_chk check (modo in ('periodico','sob_demanda'));
  end if;
end $$;
alter table dp_ciclos add column if not exists sob_demanda boolean not null default false;
alter table dp_ciclos add column if not exists motivo text;
alter table dp_ciclos add column if not exists iniciado_por uuid;

-- Cria a avaliação (ciclo de 1 pessoa, já liberado). RH/admin: qualquer colaborador e gestor.
-- Gestor: só alguém da própria equipe e ele mesmo como avaliador.
create or replace function dp_iniciar_sob_demanda(
  p_versao_id uuid, p_colaborador_id integer, p_avaliador_id uuid,
  p_nome text, p_motivo text, p_prazo date, p_snapshot jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_perfil text := auth_perfil(); v_tipo uuid; v_ciclo uuid;
begin
  if v_perfil in ('rh','admin') then null;
  elsif v_perfil = 'gestor' then
    if p_avaliador_id is distinct from auth.uid() then raise exception 'O gestor só pode iniciar avaliações em que ele mesmo avalia.'; end if;
    if p_colaborador_id not in (select auth_gestor_equipe_ids()) then raise exception 'Colaborador não pertence à sua equipe.'; end if;
  else raise exception 'Sem permissão para iniciar avaliação.'; end if;
  if not exists (select 1 from dp_versoes v join dp_modelos m on m.id = v.modelo_id
                 where v.id = p_versao_id and v.em_uso and m.modo = 'sob_demanda') then
    raise exception 'Modelo não está publicado como "sob demanda".'; end if;
  if p_avaliador_id is null then raise exception 'Informe quem avalia.'; end if;
  select id into v_tipo from dp_tipos_avaliador where codigo = 'gestor_direto' limit 1;
  insert into dp_ciclos (versao_id, nome, status, tipo_avaliador_id, avaliador_id, tipo_elegibilidade, elegibilidade_ids,
                         data_inicio, data_fim, prazo_avaliacao, aberto_por, aberto_em, sob_demanda, motivo, iniciado_por)
  values (p_versao_id, p_nome, 'aberto', v_tipo, p_avaliador_id, 'por_colaborador', array[p_colaborador_id::text],
          null, current_date, p_prazo, auth.uid(), now(), true, nullif(trim(p_motivo),''), auth.uid())
  returning id into v_ciclo;
  insert into dp_ciclo_participantes (ciclo_id, colaborador_id, snapshot) values (v_ciclo, p_colaborador_id, coalesce(p_snapshot,'{}'::jsonb));
  return v_ciclo;
end $$;
grant execute on function dp_iniciar_sob_demanda(uuid,integer,uuid,text,text,date,jsonb) to authenticated;
