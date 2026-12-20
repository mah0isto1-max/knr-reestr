-- Preserve saved uploads and keep an Ely.by snapshot for temporary outages.
alter table public.knr_passports
  add column skin_source text not null default 'mojang'
  check (skin_source in ('mojang', 'elyby', 'custom'));

update public.knr_passports set skin_source = 'custom' where skin_png is not null;

grant update (skin_source) on public.knr_passports to service_role;
