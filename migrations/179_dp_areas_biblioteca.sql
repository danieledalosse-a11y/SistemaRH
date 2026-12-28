-- 179: Biblioteca organizada por área
-- dp_areas: lista parametrizável de áreas (nome, ícone, cor, ordem)
-- dp_familias.area: área dona da família (null = comum a todas as áreas)
-- Não altera perguntas, perfis, modelos nem avaliações.
create table if not exists dp_areas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  icone text,
  cor text,
  ordem integer not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table dp_areas enable row level security;
drop policy if exists dp_areas_sel on dp_areas;
drop policy if exists dp_areas_ins on dp_areas;
drop policy if exists dp_areas_upd on dp_areas;
create policy dp_areas_sel on dp_areas for select using (auth_perfil() = any (array['admin','rh','diretoria','gestor']));
create policy dp_areas_ins on dp_areas for insert with check (auth_perfil() = any (array['admin','rh']));
create policy dp_areas_upd on dp_areas for update using (auth_perfil() = any (array['admin','rh'])) with check (auth_perfil() = any (array['admin','rh']));

alter table dp_familias add column if not exists area text;

insert into dp_areas (nome, icone, cor, ordem) values
  ('Comercial', '🛒', '#FFFAEB', 10),
  ('CD', '📦', '#EEF4FF', 20),
  ('Marketing', '📣', '#FDF2FA', 30),
  ('E-commerce', '🛍️', '#F0F9FF', 40),
  ('Compras', '🧾', '#F4F3FF', 50),
  ('Administrativo e Financeiro', '💼', '#ECFDF3', 60)
on conflict (nome) do nothing;

-- Uma família técnica só para o Comercial: junta "Técnico — Vendas" e "Técnico — Processos e Sistemas"
update dp_familias set nome = 'Técnicas do Comercial', icone = '🛠️', area = 'Comercial', atualizado_em = now()
 where id = 'd502a58f-f8b8-498a-8f97-ef0b98141b0e';
update dp_competencias set familia_id = 'd502a58f-f8b8-498a-8f97-ef0b98141b0e', atualizado_em = now()
 where familia_id = '27e5bf63-8652-48a0-93ee-8aea3934258d';
update dp_competencias set areas = array['Comercial'], atualizado_em = now()
 where familia_id = 'd502a58f-f8b8-498a-8f97-ef0b98141b0e';
-- família antiga fica inativa (não é apagada)
update dp_familias set ativo = false, atualizado_em = now()
 where id = '27e5bf63-8652-48a0-93ee-8aea3934258d';
