-- Fase 1.1 — complemento aplicado junto com 20261216120000 em 2026-12-16.
-- O papel authenticated ainda tinha TRUNCATE (concessão padrão do Supabase). TRUNCATE ignora RLS,
-- então um usuário logado poderia esvaziar a tabela de todos. O cliente só precisa de SELECT;
-- gravações passam pelas funções casa_push_project / casa_delete_project.
revoke truncate, references, trigger on public.projects from anon, authenticated;
