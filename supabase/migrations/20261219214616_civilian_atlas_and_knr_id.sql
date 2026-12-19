-- Separate civil map. No joins, views or replication of tactical map data.
create table public.civil_atlas (
  id smallint primary key default 1 check (id = 1),
  image_path text not null check (image_path ~ '^[0-9a-f-]{36}\.(png|jpg|webp)$'),
  width integer not null check (width between 1 and 32768),
  height integer not null check (height between 1 and 32768)
);
create table public.civil_places (
  id bigint generated always as identity primary key,
  atlas_id smallint not null default 1 references public.civil_atlas(id),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  name text not null check (length(trim(name)) between 1 and 72),
  description text not null default '' check (length(description) <= 500),
  -- Fractions of the original image, independent of viewport, zoom and resolution.
  u double precision not null check (u between 0 and 1),
  v double precision not null check (v between 0 and 1)
);
create index civil_places_author_idx on public.civil_places(created_by);
create index civil_places_atlas_idx on public.civil_places(atlas_id);

alter table public.civil_atlas enable row level security;
alter table public.civil_places enable row level security;
revoke all on public.civil_atlas, public.civil_places from public, anon, authenticated;
grant select, insert, update on public.civil_atlas to authenticated;
grant select, delete on public.civil_places to authenticated;
grant insert (name, description, u, v, status), update (name, description, u, v, status)
  on public.civil_places to authenticated;
grant usage on sequence public.civil_places_id_seq to authenticated;

create policy atlas_read on public.civil_atlas for select to authenticated
  using (exists (select 1 from public.profiles where id = (select auth.uid())));
create policy atlas_insert on public.civil_atlas for insert to authenticated
  with check ((select public.has_permission('map_manage_layers')));
create policy atlas_update on public.civil_atlas for update to authenticated
  using ((select public.has_permission('map_manage_layers')))
  with check ((select public.has_permission('map_manage_layers')));
-- Players submit a draft. Only a map administrator can publish or edit it.
create policy places_read on public.civil_places for select to authenticated
  using (exists (select 1 from public.profiles where id = (select auth.uid()))
    and (status = 'approved' or created_by = (select auth.uid())
      or (select public.has_permission('map_manage_layers'))));
create policy places_insert on public.civil_places for insert to authenticated
  with check (created_by = (select auth.uid())
    and exists (select 1 from public.profiles where id = (select auth.uid()))
    and (status = 'pending' or (select public.has_permission('map_manage_layers'))));
create policy places_update on public.civil_places for update to authenticated
  using ((select public.has_permission('map_manage_layers')))
  with check ((select public.has_permission('map_manage_layers')));
create policy places_delete on public.civil_places for delete to authenticated
  using ((created_by = (select auth.uid()) and status <> 'approved')
    or (select public.has_permission('map_manage_layers')));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('civil-atlas', 'civil-atlas', false, 26214400, array['image/png','image/jpeg','image/webp']);
create policy civil_image_read on storage.objects for select to authenticated
  using (bucket_id = 'civil-atlas' and (
    name in (select image_path from public.civil_atlas)
    or (select public.has_permission('map_manage_layers'))
  ));
create policy civil_image_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'civil-atlas' and (select public.has_permission('map_manage_layers')));
create policy civil_image_cleanup on storage.objects for delete to authenticated
  using (bucket_id = 'civil-atlas' and (select public.has_permission('map_manage_layers'))
    and name not in (select image_path from public.civil_atlas));

-- In-game identity only. Personal data stays in profiles and is not duplicated.
create table public.knr_passports (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  serial bigint generated always as identity unique not null,
  issued_at timestamptz not null default now()
);
alter table public.knr_passports enable row level security;
revoke all on public.knr_passports from public, anon, authenticated;
grant select on public.knr_passports to authenticated;
grant select, insert on public.knr_passports to service_role;
grant usage on sequence public.knr_passports_serial_seq to service_role;
create policy passports_read on public.knr_passports for select to authenticated
  using (profile_id = (select auth.uid()) or (select public.has_permission('manage_accounts')));

-- All approved profiles are inserted by the existing service-side approval routes.
create function public.issue_knr_passport() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.knr_passports (profile_id) values (new.id)
    on conflict (profile_id) do nothing;
  return new;
end;
$$;
revoke execute on function public.issue_knr_passport() from public, anon, authenticated;
create trigger issue_knr_passport after insert on public.profiles
  for each row execute function public.issue_knr_passport();

insert into public.knr_passports (profile_id)
select id from public.profiles order by joined_at, id
on conflict (profile_id) do nothing;
