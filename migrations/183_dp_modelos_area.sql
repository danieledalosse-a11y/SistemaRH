-- 183: área do modelo (para separar o histórico por área na tela Avaliações). Só apresentação.
alter table dp_modelos add column if not exists area text;
update dp_modelos set area = 'CD'        where id = 'faa8a444-ac1a-470d-8918-84e65be489a9' and area is null;
update dp_modelos set area = 'Comercial' where id = '2d7f40da-4a12-4eac-8f2a-68568d9f592c' and area is null;
