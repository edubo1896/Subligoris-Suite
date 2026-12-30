-- SubliGoris Suite v0.8.0 · Primera etapa de PostgreSQL/Supabase.
-- Ejecuta una sola vez en Supabase → SQL Editor. La clave service_role NUNCA va al navegador.
-- Cada usuario autenticado tiene su propio respaldo JSONB (NO compartido con otros usuarios).

create table if not exists public.suite_snapshots (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.suite_snapshots enable row level security;
revoke all on public.suite_snapshots from public, anon;
grant select, insert, update on public.suite_snapshots to authenticated;

drop policy if exists "sg_snapshot_read_owner" on public.suite_snapshots;
create policy "sg_snapshot_read_owner" on public.suite_snapshots
  for select to authenticated using ((select auth.uid()) = owner_id);

drop policy if exists "sg_snapshot_insert_owner" on public.suite_snapshots;
create policy "sg_snapshot_insert_owner" on public.suite_snapshots
  for insert to authenticated with check ((select auth.uid()) = owner_id);

drop policy if exists "sg_snapshot_update_owner" on public.suite_snapshots;
create policy "sg_snapshot_update_owner" on public.suite_snapshots
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- Un guardado solo procede si la revisión coincide. Previene sobrescrituras silenciosas
-- cuando se trabaja desde más de un dispositivo o pestaña.
create or replace function public.write_suite_snapshot(
  p_expected_revision bigint,
  p_payload jsonb
)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_revision bigint;
  v_updated timestamptz;
begin
  if v_owner is null then
    raise exception 'Autenticación requerida' using errcode = '28000';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_payload is null
      or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Parámetros inválidos' using errcode = '22023';
  end if;

  if p_expected_revision = 0 then
    insert into public.suite_snapshots(owner_id, payload, revision)
      values(v_owner, p_payload, 1)
      on conflict (owner_id) do nothing
      returning suite_snapshots.revision, suite_snapshots.updated_at
      into v_revision, v_updated;
  else
    update public.suite_snapshots s
      set payload = p_payload, revision = s.revision + 1, updated_at = now()
      where s.owner_id = v_owner and s.revision = p_expected_revision
      returning s.revision, s.updated_at into v_revision, v_updated;
  end if;
  if v_revision is null then
    raise exception 'CONFLICTO_REVISION' using errcode='P0001';
  end if;
  return query select v_revision, v_updated;
end;
$$;
revoke execute on function public.write_suite_snapshot(bigint,jsonb) from public, anon;
grant execute on function public.write_suite_snapshot(bigint,jsonb) to authenticated;
