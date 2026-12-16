-- ROLLBACK da migração 20261216120000_casa_sync_revisions.sql
-- Fica FORA de supabase/migrations para nunca ser aplicado automaticamente.
-- Usar somente se for preciso voltar a versão anterior do app (web e nativo) após aplicar a migração.
-- Não exclui dados: colunas novas permanecem (são ignoradas pela versão antiga).

begin;

drop function if exists public.casa_push_project(text, bigint, text, jsonb, uuid);
drop function if exists public.casa_delete_project(text, bigint, uuid);

-- Restaura a escrita direta que a versão anterior usava (as políticas RLS originais continuam valendo).
grant select, insert, update, delete, truncate, references, trigger on public.projects to authenticated;

update storage.buckets set allowed_mime_types = null where id = 'project-images';

-- ATENÇÃO: projetos excluídos pela versão nova ficam como lápide (deleted_at preenchido).
-- A versão antiga não conhece essa coluna e os mostraria de novo. Revise-os antes de decidir:
--   select user_id, id, name, deleted_at from public.projects where deleted_at is not null;
-- Só depois, se o dono confirmar, remova as lápides:
--   delete from public.projects where deleted_at is not null;

commit;
