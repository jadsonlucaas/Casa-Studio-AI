-- Aplicada no projeto Supabase "casa-studio-ai" em 2026-12-15.
-- Projetos do Casa Studio AI sincronizados entre aparelhos (um registro por projeto e usuário)
create table public.projects (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null default '',
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index projects_user_updated_idx on public.projects (user_id, updated_at desc);

-- O horário de atualização é sempre o do servidor (evita depender do relógio do aparelho)
create or replace function public.projects_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger projects_touch
before insert or update on public.projects
for each row execute function public.projects_touch();

alter table public.projects enable row level security;

create policy "projetos: ler os próprios" on public.projects
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "projetos: criar os próprios" on public.projects
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "projetos: alterar os próprios" on public.projects
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "projetos: excluir os próprios" on public.projects
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Fotografias de referência: bucket privado, pasta = id do usuário
insert into storage.buckets (id, name, public, file_size_limit)
values ('project-images', 'project-images', false, 26214400)
on conflict (id) do nothing;

create policy "fotos: ler as próprias" on storage.objects
  for select to authenticated
  using (bucket_id = 'project-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotos: enviar as próprias" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'project-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotos: alterar as próprias" on storage.objects
  for update to authenticated
  using (bucket_id = 'project-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fotos: excluir as próprias" on storage.objects
  for delete to authenticated
  using (bucket_id = 'project-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
