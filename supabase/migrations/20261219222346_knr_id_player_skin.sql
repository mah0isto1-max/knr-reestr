-- NULL selects the current Mojang texture. Keep the tiny custom texture under
-- the same read policy as its passport, without making passport fields editable.
alter table public.knr_passports
  add column skin_png text,
  add column skin_model text not null default 'classic',
  add constraint knr_passport_skin_model check (skin_model in ('classic', 'slim')),
  add constraint knr_passport_skin_size check (octet_length(skin_png) <= 40000);

grant update (skin_png, skin_model) on public.knr_passports to service_role;
