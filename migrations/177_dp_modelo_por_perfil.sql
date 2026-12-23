-- 177 · Modelo de avaliação criado a partir de um Perfil de competências (Etapa 1)
-- Somente ACRESCENTA: novo tipo de cálculo, colunas opcionais (nulas) e duas escalas.
-- Nada existente é alterado: o modelo do CD continua com tipo_calculo 'soma' e sem esses campos.

-- 1) Novo tipo de cálculo (usado só por modelos criados a partir de perfil)
alter type dp_tipo_calculo add value if not exists 'por_competencia';

insert into dp_tipos_calculo_config (codigo, label, descricao, ativo, ordem)
select 'por_competencia', 'Por competência (perfil)',
       'Competência = média das perguntas · Parte = média ponderada das competências · Final = média ponderada das partes',
       true, 6
where not exists (select 1 from dp_tipos_calculo_config where codigo = 'por_competencia');

-- 2) Versão lembra de qual perfil nasceu
alter table dp_versoes add column if not exists perfil_id uuid references dp_perfis(id) on delete set null;

-- 3) Parte (bloco) com escala própria e peso
alter table dp_versao_blocos add column if not exists escala_id uuid references dp_escalas(id) on delete set null;
alter table dp_versao_blocos add column if not exists peso numeric;

-- 4) Pergunta da versão sabe sua competência e a meta (nota esperada) da competência
alter table dp_versao_criterios add column if not exists competencia_id uuid references dp_competencias(id) on delete set null;
alter table dp_versao_criterios add column if not exists meta numeric;

-- 5) Escalas usadas pelo perfil de Vendas (editáveis em Configurações → Escalas)
do $$
declare e uuid;
begin
  if not exists (select 1 from dp_escalas where nome = 'Frequência') then
    insert into dp_escalas (nome, descricao) values ('Frequência', 'Com que frequência o comportamento aparece (0 a 5)') returning id into e;
    insert into dp_escala_opcoes (escala_id, label, valor_numerico, ordem) values
      (e,'Nunca',0,1),(e,'Raramente',1,2),(e,'Às vezes',2,3),(e,'Frequentemente',3,4),(e,'Quase sempre',4,5),(e,'Todas as vezes',5,6);
  end if;
  if not exists (select 1 from dp_escalas where nome = 'Domínio') then
    insert into dp_escalas (nome, descricao) values ('Domínio', 'Nível de conhecimento técnico (0 a 5)') returning id into e;
    insert into dp_escala_opcoes (escala_id, label, valor_numerico, ordem) values
      (e,'Não tem conhecimento',0,1),(e,'Iniciante',1,2),(e,'Básico',2,3),(e,'Intermediário',3,4),(e,'Avançado',4,5),(e,'Multiplicador',5,6);
  end if;
end $$;
