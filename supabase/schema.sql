-- ============================================================================
-- КНР РЕЕСТР (Картонная Народная Республика) — Supabase PostgreSQL Schema
-- Запустите этот скрипт целиком в Supabase -> SQL Editor -> New Query
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ЗВАНИЯ И МАТРИЦА ПРАВ
CREATE TABLE IF NOT EXISTS public.ranks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  rank_order INTEGER NOT NULL DEFAULT 10,
  badge_color TEXT NOT NULL DEFAULT '#94a3b8',
  description TEXT DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '{
    "map_place_own": true,
    "map_moderate_all": false,
    "map_see_classified": false,
    "map_manage_layers": false,
    "transport_manage": false,
    "personnel_promote": false,
    "personnel_awards": false,
    "manage_formations": false,
    "manage_ranks": false,
    "manage_accounts": false
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. ВОИНСКИЕ ФОРМИРОВАНИЯ
CREATE TABLE IF NOT EXISTS public.formations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  max_members INTEGER NOT NULL DEFAULT 3 CHECK (max_members >= 1),
  description TEXT DEFAULT '',
  parent_formation_id UUID REFERENCES public.formations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. ПРОФИЛИ И ЛИЧНЫЕ ДЕЛА (привязаны к auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  minecraft_nick TEXT NOT NULL,
  callsign TEXT DEFAULT '',
  rank_id UUID REFERENCES public.ranks(id) ON DELETE SET NULL,
  formation_id UUID REFERENCES public.formations(id) ON DELETE SET NULL,
  commander_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  deputy_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reserve', 'leave', 'suspended')),
  is_superadmin BOOLEAN NOT NULL DEFAULT false,
  notes TEXT DEFAULT '',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. ИСТОРИЯ ПОВЫШЕНИЙ И ПЕРЕВОДОВ
CREATE TABLE IF NOT EXISTS public.rank_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  old_rank_id UUID REFERENCES public.ranks(id) ON DELETE SET NULL,
  new_rank_id UUID REFERENCES public.ranks(id) ON DELETE SET NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. НАГРАДЫ И ДИСЦИПЛИНАРНЫЕ ВЗЫСКАНИЯ
CREATE TABLE IF NOT EXISTS public.awards_reprimands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('award', 'reprimand')),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. СЛОЙ КОМАНДНОЙ КАРТЫ (Обычный мир)
CREATE TABLE IF NOT EXISTS public.map_layers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dimension TEXT NOT NULL UNIQUE CHECK (dimension IN ('overworld')),
  display_name TEXT NOT NULL,
  image_url TEXT DEFAULT '',
  min_x INTEGER NOT NULL DEFAULT -2500,
  max_x INTEGER NOT NULL DEFAULT 2500,
  min_z INTEGER NOT NULL DEFAULT -2500,
  max_z INTEGER NOT NULL DEFAULT 2500,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. ТАКТИЧЕСКИЕ МЕТКИ НА КАРТЕ (Real-time)
CREATE TABLE IF NOT EXISTS public.map_markers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  layer_id UUID NOT NULL REFERENCES public.map_layers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'base' CHECK (
    category IN ('hq', 'base', 'bz', 'enemy', 'aa', 'recon', 'airfield', 'resource', 'other')
  ),
  coord_x INTEGER NOT NULL,
  coord_y INTEGER NOT NULL DEFAULT 64,
  coord_z INTEGER NOT NULL,
  description TEXT DEFAULT '',
  min_rank_order INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. РЕЕСТР ТРАНСПОРТА И ИСПЫТАНИЙ ТЕХНИКИ
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hull_number TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ground', 'air', 'sea', 'rail')),
  role_bz TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'operational' CHECK (
    status IN ('operational', 'trials', 'suspended_defect', 'repair', 'reserve', 'destroyed')
  ),
  trial_notes TEXT DEFAULT '',
  engineer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  crew_formation_id UUID REFERENCES public.formations(id) ON DELETE SET NULL,
  home_marker_id UUID REFERENCES public.map_markers(id) ON DELETE SET NULL,
  image_url TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДЛЯ RLS (динамическая проверка прав от звания)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_rank_order()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT CASE
    WHEN p.is_superadmin THEN 999999
    ELSE COALESCE(r.rank_order, 0)
  END
  FROM public.profiles p
  LEFT JOIN public.ranks r ON r.id = p.rank_id
  WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.has_permission(perm_key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (
      SELECT p.is_superadmin OR COALESCE((r.permissions ->> perm_key)::boolean, false)
      FROM public.profiles p
      LEFT JOIN public.ranks r ON r.id = p.rank_id
      WHERE p.id = auth.uid()
    ),
    false
  );
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (полностью закрытый контур — только авторизованные)
-- ============================================================================

ALTER TABLE public.ranks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rank_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.awards_reprimands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.map_layers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.map_markers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;

-- RANKS
CREATE POLICY "ranks_select_auth" ON public.ranks
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "ranks_manage" ON public.ranks
  FOR ALL TO authenticated USING (public.has_permission('manage_ranks'))
  WITH CHECK (public.has_permission('manage_ranks'));

-- FORMATIONS
CREATE POLICY "formations_select_auth" ON public.formations
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "formations_manage" ON public.formations
  FOR ALL TO authenticated USING (public.has_permission('manage_formations'))
  WITH CHECK (public.has_permission('manage_formations'));

-- PROFILES
CREATE POLICY "profiles_select_auth" ON public.profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles_update_authorized" ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = id
    OR public.has_permission('manage_accounts')
    OR public.has_permission('personnel_promote')
    OR public.has_permission('manage_formations')
  )
  WITH CHECK (
    auth.uid() = id
    OR public.has_permission('manage_accounts')
    OR public.has_permission('personnel_promote')
    OR public.has_permission('manage_formations')
  );

-- RANK HISTORY
CREATE POLICY "rank_history_select_auth" ON public.rank_history
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "rank_history_insert" ON public.rank_history
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('personnel_promote') OR public.has_permission('manage_accounts'));

-- AWARDS & REPRIMANDS
CREATE POLICY "awards_select_auth" ON public.awards_reprimands
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "awards_manage" ON public.awards_reprimands
  FOR ALL TO authenticated
  USING (public.has_permission('personnel_awards'))
  WITH CHECK (public.has_permission('personnel_awards'));

-- MAP LAYERS
CREATE POLICY "map_layers_select_auth" ON public.map_layers
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "map_layers_manage" ON public.map_layers
  FOR ALL TO authenticated
  USING (public.has_permission('map_manage_layers'))
  WITH CHECK (public.has_permission('map_manage_layers'));

-- MAP MARKERS (с учётом уровня допуска min_rank_order)
CREATE POLICY "map_markers_select_clearance" ON public.map_markers
  FOR SELECT TO authenticated
  USING (
    min_rank_order <= public.current_user_rank_order()
    OR public.has_permission('map_see_classified')
    OR created_by = auth.uid()
  );
CREATE POLICY "map_markers_insert" ON public.map_markers
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('map_place_own') OR public.has_permission('map_moderate_all'));
CREATE POLICY "map_markers_update" ON public.map_markers
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.has_permission('map_moderate_all'))
  WITH CHECK (created_by = auth.uid() OR public.has_permission('map_moderate_all'));
CREATE POLICY "map_markers_delete" ON public.map_markers
  FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR public.has_permission('map_moderate_all'));

-- VEHICLES
CREATE POLICY "vehicles_select_auth" ON public.vehicles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "vehicles_manage" ON public.vehicles
  FOR ALL TO authenticated
  USING (public.has_permission('transport_manage') OR public.has_permission('transport_approve'))
  WITH CHECK (public.has_permission('transport_manage') OR public.has_permission('transport_approve'));

-- 9. ЗАЯВКИ НА РЕГИСТРАЦИЮ ТРАНСПОРТА
CREATE TABLE IF NOT EXISTS public.vehicle_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hull_number TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ground', 'air', 'sea', 'rail')),
  role_bz TEXT DEFAULT '',
  description TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  image_url TEXT DEFAULT '',
  crew_formation_id UUID REFERENCES public.formations(id) ON DELETE SET NULL,
  home_marker_id UUID REFERENCES public.map_markers(id) ON DELETE SET NULL,
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_comment TEXT DEFAULT '',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.vehicle_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_apps_select_auth" ON public.vehicle_applications
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "vehicle_apps_insert_own" ON public.vehicle_applications
  FOR INSERT TO authenticated
  WITH CHECK (submitted_by = auth.uid());
CREATE POLICY "vehicle_apps_update_approver" ON public.vehicle_applications
  FOR UPDATE TO authenticated
  USING (public.has_permission('transport_approve') OR public.has_permission('transport_manage'))
  WITH CHECK (public.has_permission('transport_approve') OR public.has_permission('transport_manage'));
CREATE POLICY "vehicle_apps_delete_approver" ON public.vehicle_applications
  FOR DELETE TO authenticated
  USING (
    submitted_by = auth.uid()
    OR public.has_permission('transport_approve')
    OR public.has_permission('transport_manage')
  );

-- ============================================================================
-- REALTIME PUBLICATION (живые обновления карты и реестров)
-- ============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.map_markers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.map_layers;

-- ============================================================================
-- STORAGE BUCKET ДЛЯ СКРИНШОТОВ ТЕХНИКИ И ПОДЛОЖЕК КАРТ
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('knr-media', 'knr-media', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "knr_media_select_public" ON storage.objects
  FOR SELECT USING (bucket_id = 'knr-media');

CREATE POLICY "knr_media_upload_auth" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'knr-media');

CREATE POLICY "knr_media_delete_auth" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'knr-media');

-- ============================================================================
-- СТАРТОВЫЕ ДАННЫЕ ПО ДОКТРИНЕ КНР (2-й сезон Humanitas)
-- ============================================================================
INSERT INTO public.ranks (name, rank_order, badge_color, description, permissions) VALUES
(
  'Рядовой',
  10,
  '#64748b',
  'Низшее воинское звание. Основной состав боевых отрядов, привязан к Главе отряда.',
  '{"map_place_own":true,"map_moderate_all":false,"map_see_classified":false,"map_manage_layers":false,"transport_manage":false,"personnel_promote":false,"personnel_awards":false,"manage_formations":false,"manage_ranks":false,"manage_accounts":false}'::jsonb
),
(
  'Глава отряда',
  30,
  '#22c55e',
  'Координирует боевой отряд (до 3 бойцов) или экипаж техники по приказам командования.',
  '{"map_place_own":true,"map_moderate_all":false,"map_see_classified":false,"map_manage_layers":false,"transport_manage":true,"personnel_promote":false,"personnel_awards":false,"manage_formations":false,"manage_ranks":false,"manage_accounts":false}'::jsonb
),
(
  'Командир',
  60,
  '#3b82f6',
  'Координирует отделения (2+ огневых групп), взводы и смежные подразделения.',
  '{"map_place_own":true,"map_moderate_all":true,"map_see_classified":true,"map_manage_layers":false,"transport_manage":true,"personnel_promote":true,"personnel_awards":true,"manage_formations":true,"manage_ranks":false,"manage_accounts":false}'::jsonb
),
(
  'Заместитель ОГ',
  85,
  '#f59e0b',
  'Доверенный заместитель Высшего командования в Органе управления государства.',
  '{"map_place_own":true,"map_moderate_all":true,"map_see_classified":true,"map_manage_layers":true,"transport_manage":true,"personnel_promote":true,"personnel_awards":true,"manage_formations":true,"manage_ranks":true,"manage_accounts":true}'::jsonb
),
(
  'Высшее командование',
  100,
  '#ef4444',
  'Высшее звено Органа управления (ОГ), отвечающее за военный суверенитет и все роды войск КНР.',
  '{"map_place_own":true,"map_moderate_all":true,"map_see_classified":true,"map_manage_layers":true,"transport_manage":true,"personnel_promote":true,"personnel_awards":true,"manage_formations":true,"manage_ranks":true,"manage_accounts":true}'::jsonb
)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.formations (name, max_members, description) VALUES
('Орган управления (ОГ)', 5, 'Высшее командование и заместители, управление операциями и разведкой'),
('1-е Отделение', 9, 'Общевойсковое отделение сухопутных войск'),
('1-й Боевой отряд', 3, 'Огневая группа (до 3 бойцов)'),
('Экипаж бронетехники №1', 3, 'Танковый экипаж (1–3 бойца)')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.map_layers (dimension, display_name, min_x, max_x, min_z, max_z) VALUES
('overworld', 'Карта сервера КНР', -2500, 2500, -2500, 2500)
ON CONFLICT (dimension) DO NOTHING;
