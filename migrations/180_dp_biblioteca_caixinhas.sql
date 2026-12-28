-- 180: Biblioteca em caixinhas por área (Área → Comportamentais/Técnicas → Competência → Perguntas)
-- Só reorganiza o cadastro da Biblioteca. NÃO altera dp_versao_criterios, respostas, resultados
-- nem nome/descrição/tipo/ativo das perguntas — a avaliação do CD (snapshot da versão) não muda.
alter table dp_familias add column if not exists tipo text;
update dp_familias set tipo = 'tecnico' where id = 'd502a58f-f8b8-498a-8f97-ef0b98141b0e';

-- uma família por área × tipo
insert into dp_familias (nome, icone, area, tipo, ordem, ativo)
select (case t.tipo when 'comportamental' then 'Comportamentais do ' else 'Técnicas do ' end) || a.nome,
       case t.tipo when 'comportamental' then '🧠' else '🛠️' end, a.nome, t.tipo,
       a.ordem * 10 + case t.tipo when 'comportamental' then 1 else 2 end, true
  from dp_areas a cross join (values ('comportamental'), ('tecnico')) t(tipo)
 where not exists (select 1 from dp_familias f where f.area = a.nome and f.tipo = t.tipo);

-- Comercial: as 8 comportamentais que têm perguntas (usadas pelo perfil de Vendas)
update dp_competencias k set familia_id = f.id, areas = array['Comercial'], atualizado_em = now()
  from dp_familias f
 where f.area = 'Comercial' and f.tipo = 'comportamental'
   and k.tipo = 'comportamental' and k.familia_id in (select id from dp_familias where area is null)
   and exists (select 1 from dp_criterios c where c.competencia_id = k.id);

-- CD: as 8 competências (hoje sem perguntas) com o mesmo nome dos critérios do CD
update dp_competencias k set familia_id = f.id, areas = array['CD'], atualizado_em = now()
  from dp_familias f
 where f.area = 'CD' and f.tipo = 'comportamental'
   and k.familia_id in (select id from dp_familias where area is null)
   and not exists (select 1 from dp_criterios c where c.competencia_id = k.id)
   and lower(replace(replace(k.nome,' ',''),'/','')) in (
     select lower(replace(replace(c.nome,' ',''),'/','')) from dp_criterios c
      where c.competencia_id is null and c.id in (select criterio_id from dp_versao_criterios where versao_id = 'f9bbd6f9-8cce-462c-bc30-8ce456ea9b60'));

-- CD: Comunicação e Responsabilidade próprias do CD
insert into dp_competencias (nome, tipo, familia_id, areas, ordem, ativo)
select n.nome, 'comportamental', f.id, array['CD'], 0, true
  from (values ('Comunicação'), ('Responsabilidade')) n(nome)
  join dp_familias f on f.area = 'CD' and f.tipo = 'comportamental'
 where not exists (select 1 from dp_competencias k where k.familia_id = f.id and k.nome = n.nome);

-- liga cada critério do CD à competência do CD de mesmo nome (só o cadastro da Biblioteca)
update dp_criterios c set competencia_id = k.id
  from dp_competencias k join dp_familias f on f.id = k.familia_id and f.area = 'CD'
 where c.competencia_id is null
   and c.id in (select criterio_id from dp_versao_criterios where versao_id = 'f9bbd6f9-8cce-462c-bc30-8ce456ea9b60')
   and lower(replace(replace(k.nome,' ',''),'/','')) = lower(replace(replace(c.nome,' ',''),'/',''));

-- famílias antigas sem área ficam inativas (não apagadas)
update dp_familias f set ativo = false, atualizado_em = now()
 where f.area is null and not exists (select 1 from dp_competencias k where k.familia_id = f.id);
