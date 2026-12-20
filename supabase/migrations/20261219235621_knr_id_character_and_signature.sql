-- Character and pose inherit the existing owner / account-manager read policy.
-- Only authenticated server routes can change the permitted fields.
alter table public.knr_passports
  add column character_info jsonb not null default '{}'::jsonb
    check (jsonb_typeof(character_info) = 'object' and octet_length(character_info::text) <= 48000),
  add column avatar_pose jsonb not null default '{}'::jsonb
    check (jsonb_typeof(avatar_pose) = 'object' and octet_length(avatar_pose::text) <= 1024);

grant update (character_info, avatar_pose) on public.knr_passports to service_role;

-- The personal timeline is private even when the passport is read from the registry.
create table public.knr_id_posts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 800),
  image_webp text check (octet_length(image_webp) <= 640000),
  place_id bigint references public.civil_places(id) on delete set null,
  created_at timestamptz not null default now(),
  check (char_length(trim(body)) > 0 or image_webp is not null)
);

create index knr_id_posts_owner_time on public.knr_id_posts (profile_id, created_at desc);
create index knr_id_posts_place on public.knr_id_posts (place_id) where place_id is not null;
alter table public.knr_id_posts enable row level security;
revoke all on public.knr_id_posts from public, anon, authenticated;
grant select, delete on public.knr_id_posts to authenticated;
grant select, insert on public.knr_id_posts to service_role;
create policy id_posts_read on public.knr_id_posts for select to authenticated
  using (profile_id = (select auth.uid()));
create policy id_posts_remove on public.knr_id_posts for delete to authenticated
  using (profile_id = (select auth.uid()));
