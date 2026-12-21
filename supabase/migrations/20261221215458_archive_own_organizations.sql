-- Archived organizations no longer reserve a name or appear in the catalogue.
alter table public.knr_organizations
  drop constraint knr_organizations_state_check,
  add constraint knr_organizations_state_check check (state in ('pending','approved','rejected','archived')),
  add column archived_at timestamptz;

create function public.knr_archive_organization(p_actor uuid,p_manager boolean,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  org public.knr_organizations;
begin
  -- Publishing and hiring hold a shared lock on this row.
  select * into org from public.knr_organizations
    where id=(p_data->>'id')::uuid and director=p_actor and state<>'archived'
    for update;
  if not found then return '{"error":"denied"}'; end if;
  -- A request can be approved while its withdrawal confirmation is open.
  if org.state is distinct from p_data->>'expected' then return '{"error":"stale"}'; end if;
  if exists(select from public.knr_vacancies where organization_id=org.id and active)
    then return '{"error":"openings"}'; end if;
  if exists(select from public.knr_jobs where organization_id=org.id and ends is null and state<>'rejected')
    then return '{"error":"staff"}'; end if;

  -- Keep historical employer names, employment dates, applications and decisions.
  -- Remove links to the now inaccessible organization.
  update public.knr_jobs set organization_id=null where organization_id=org.id;
  update public.knr_vacancies set organization_id=null,owner_id=null where organization_id=org.id;
  update public.knr_organizations set state='archived',director=null,archived_at=now() where id=org.id;
  return public.knr_organizations_data(p_actor,p_manager,'list','{}');
exception when invalid_text_representation then return '{"error":"invalid"}';
end $$;
revoke execute on function public.knr_archive_organization(uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.knr_archive_organization(uuid,boolean,jsonb) to service_role;
