-- 184: cargos que podem ser avaliados no modelo (null/vazio = todos). Parametrizado pelo RH no modelo.
alter table dp_modelos add column if not exists cargos text[];
-- Ponto de partida para o modelo de Vendas: cargos de vendedor existentes (o RH ajusta no modelo)
update dp_modelos set cargos = (select array_agg(distinct trim(cargo) order by trim(cargo)) from colaboradores
  where data_demissao is null and cargo ilike 'vendedor%')
 where id = '2d7f40da-4a12-4eac-8f2a-68568d9f592c' and cargos is null;
