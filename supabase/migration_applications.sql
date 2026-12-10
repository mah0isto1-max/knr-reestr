-- ============================================================================
-- МИГРАЦИЯ: Заявки на регистрацию транспорта + права transport_approve
-- Запустите этот скрипт в Supabase -> SQL Editor -> New Query -> Run
-- ============================================================================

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

-- Все авторизованные бойцы КНР могут видеть заявки
DROP POLICY IF EXISTS "vehicle_apps_select_auth" ON public.vehicle_applications;
CREATE POLICY "vehicle_apps_select_auth" ON public.vehicle_applications
  FOR SELECT TO authenticated USING (true);

-- Любой авторизованный боец может подать заявку от своего имени
DROP POLICY IF EXISTS "vehicle_apps_insert_own" ON public.vehicle_applications;
CREATE POLICY "vehicle_apps_insert_own" ON public.vehicle_applications
  FOR INSERT TO authenticated
  WITH CHECK (submitted_by = auth.uid());

-- Одобрять/отклонять заявки могут звания с правом transport_approve или transport_manage
DROP POLICY IF EXISTS "vehicle_apps_update_approver" ON public.vehicle_applications;
CREATE POLICY "vehicle_apps_update_approver" ON public.vehicle_applications
  FOR UPDATE TO authenticated
  USING (public.has_permission('transport_approve') OR public.has_permission('transport_manage'))
  WITH CHECK (public.has_permission('transport_approve') OR public.has_permission('transport_manage'));

DROP POLICY IF EXISTS "vehicle_apps_delete_approver" ON public.vehicle_applications;
CREATE POLICY "vehicle_apps_delete_approver" ON public.vehicle_applications
  FOR DELETE TO authenticated
  USING (
    submitted_by = auth.uid()
    OR public.has_permission('transport_approve')
    OR public.has_permission('transport_manage')
  );

-- Разрешить одобряющим также вставлять технику в реестр при подтверждении заявки
DROP POLICY IF EXISTS "vehicles_manage" ON public.vehicles;
CREATE POLICY "vehicles_manage" ON public.vehicles
  FOR ALL TO authenticated
  USING (public.has_permission('transport_manage') OR public.has_permission('transport_approve'))
  WITH CHECK (public.has_permission('transport_manage') OR public.has_permission('transport_approve'));

-- Выдать право transport_approve старшим званиям по умолчанию
UPDATE public.ranks
SET permissions = permissions || '{"transport_approve": true}'::jsonb
WHERE rank_order >= 60;
