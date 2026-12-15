-- Fase 1.1 — Controle de concorrência otimista na sincronização.
--
-- NÃO aplicada automaticamente: aplicar no projeto Supabase somente após homologação e
-- autorização do proprietário (ver docs/FASE_1_1_RELATORIO.md, seção "Alterações no banco").
--
-- O que muda:
--   * `revision` (bigint) controlado pelo SERVIDOR: começa em 1 e é incrementado a cada gravação.
--   * Gravações passam a ser feitas SOMENTE pelas funções casa_push_project / casa_delete_project,
--     que comparam atomicamente a revisão conhecida pelo aparelho com a revisão atual
--     (SELECT ... FOR UPDATE). Revisão diferente = conflito explícito, nunca sobrescrita silenciosa.
--   * `last_op_id` torna o reenvio da mesma operação idempotente (resposta perdida na rede).
--   * Exclusão vira "lápide" (deleted = true) com revisão própria: um aparelho desatualizado
--     não consegue recriar um projeto excluído (recebe conflito).
--   * INSERT/UPDATE/DELETE diretos na tabela são revogados dos papéis do cliente; versões antigas
--     do app que ainda usem upsert direto passam a receber erro (os dados ficam no aparelho),
--     em vez de sobrescrever a nuvem sem controle de versão.
--
-- Nenhum dado existente é excluído: as linhas atuais recebem revision = 1.

alter table public.projects add column if not exists revision bigint not null default 1;
alter table public.projects add column if not exists last_op_id uuid;
alter table public.projects add column if not exists deleted_at timestamptz;

-- Limites de sanidade no servidor (o cliente também valida).
alter table public.projects drop constraint if exists projects_id_len;
alter table public.projects add constraint projects_id_len check (char_length(id) between 1 and 120);
alter table public.projects drop constraint if exists projects_name_len;
alter table public.projects add constraint projects_name_len check (char_length(name) <= 300);

-- Somente leitura direta para o cliente; gravações apenas via funções abaixo.
revoke insert, update, delete on public.projects from anon, authenticated;
revoke all on public.projects from anon;
grant select on public.projects to authenticated;

-- Gravação condicional de um projeto.
--   p_base_revision = revisão em que a alteração local se baseia (null = projeto nunca enviado).
--   Retorna status 'ok' | 'conflict' | 'deleted', a revisão atual e o último op_id aplicado.
create or replace function public.casa_push_project(
  p_id text,
  p_base_revision bigint,
  p_name text,
  p_data jsonb,
  p_op_id uuid
)
returns table (status text, revision bigint, last_op_id uuid, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_row public.projects%rowtype;
begin
  if v_uid is null then
    raise exception 'não autenticado' using errcode = '42501';
  end if;
  if p_id is null or char_length(p_id) not between 1 and 120 then
    raise exception 'id de projeto inválido' using errcode = '22023';
  end if;
  if p_op_id is null then
    raise exception 'op_id obrigatório' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or (p_data ->> 'id') is distinct from p_id then
    raise exception 'documento de projeto inválido' using errcode = '22023';
  end if;
  if pg_column_size(p_data) > 8 * 1024 * 1024 then
    raise exception 'projeto excede o tamanho máximo' using errcode = '54000';
  end if;

  select * into v_row from public.projects p where p.user_id = v_uid and p.id = p_id for update;

  if not found then
    if p_base_revision is not null then
      -- O aparelho acha que o projeto existe na nuvem, mas não existe: não recria às cegas.
      return query select 'missing'::text, null::bigint, null::uuid, null::timestamptz;
      return;
    end if;
    insert into public.projects as t (user_id, id, name, data, deleted, revision, last_op_id)
    values (v_uid, p_id, left(coalesce(p_name, ''), 300), p_data, false, 1, p_op_id)
    on conflict (user_id, id) do nothing
    returning * into v_row;
    if v_row.id is null then
      -- Outro aparelho inseriu ao mesmo tempo: conflito.
      select * into v_row from public.projects p where p.user_id = v_uid and p.id = p_id;
      return query select 'conflict'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
      return;
    end if;
    return query select 'ok'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
    return;
  end if;

  -- Reenvio da mesma operação (resposta anterior perdida): idempotente.
  if v_row.last_op_id = p_op_id then
    return query select 'ok'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
    return;
  end if;

  if p_base_revision is null or v_row.revision <> p_base_revision then
    return query select (case when v_row.deleted then 'deleted' else 'conflict' end)::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
    return;
  end if;

  if v_row.deleted then
    -- Lápide na mesma revisão só ocorre se o próprio aparelho excluiu; não recria.
    return query select 'deleted'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
    return;
  end if;

  update public.projects p
     set data = p_data,
         name = left(coalesce(p_name, ''), 300),
         deleted = false,
         deleted_at = null,
         revision = v_row.revision + 1,
         last_op_id = p_op_id
   where p.user_id = v_uid and p.id = p_id
  returning * into v_row;
  return query select 'ok'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
end;
$$;

-- Exclusão condicional (lápide). Mesmo protocolo de revisão.
create or replace function public.casa_delete_project(
  p_id text,
  p_base_revision bigint,
  p_op_id uuid
)
returns table (status text, revision bigint, last_op_id uuid, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_row public.projects%rowtype;
begin
  if v_uid is null then
    raise exception 'não autenticado' using errcode = '42501';
  end if;
  if p_op_id is null then
    raise exception 'op_id obrigatório' using errcode = '22023';
  end if;
  select * into v_row from public.projects p where p.user_id = v_uid and p.id = p_id for update;
  if not found then
    return query select 'missing'::text, null::bigint, null::uuid, null::timestamptz;
    return;
  end if;
  if v_row.last_op_id = p_op_id or v_row.deleted then
    return query select 'ok'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
    return;
  end if;
  if p_base_revision is null or v_row.revision <> p_base_revision then
    return query select 'conflict'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
    return;
  end if;
  update public.projects p
     set deleted = true,
         deleted_at = now(),
         data = null,
         revision = v_row.revision + 1,
         last_op_id = p_op_id
   where p.user_id = v_uid and p.id = p_id
  returning * into v_row;
  return query select 'ok'::text, v_row.revision, v_row.last_op_id, v_row.updated_at;
end;
$$;

revoke all on function public.casa_push_project(text, bigint, text, jsonb, uuid) from public, anon;
revoke all on function public.casa_delete_project(text, bigint, uuid) from public, anon;
grant execute on function public.casa_push_project(text, bigint, text, jsonb, uuid) to authenticated;
grant execute on function public.casa_delete_project(text, bigint, uuid) to authenticated;

-- Fotografias: limita os tipos aceitos a imagens (o bucket já limita o tamanho a 25 MB).
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif', 'image/bmp']
 where id = 'project-images';
