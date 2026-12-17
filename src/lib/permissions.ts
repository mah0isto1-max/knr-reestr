import type { PermissionKey, Profile, RankPermissions } from '@/types/database';

export const DEFAULT_PERMISSIONS: RankPermissions = {
  map_place_own: true,
  map_ping: true,
  map_draw: false,
  map_manage_plans: false,
  map_moderate_all: false,
  map_see_classified: false,
  map_manage_layers: false,
  transport_manage: false,
  transport_approve: false,
  grants_approve: false,
  grants_delete: false,
  personnel_promote: false,
  personnel_awards: false,
  personnel_edit_notes: false,
  manage_formations: false,
  manage_ranks: false,
  manage_accounts: false,
  manage_access_requests: false,
  manage_discord: false,
};

export const PERMISSION_LABELS: Record<PermissionKey, { label: string; hint: string }> = {
  map_place_own: {
    label: 'Свои метки на карте',
    hint: 'Постановка, правка и удаление собственных меток',
  },
  map_ping: {
    label: 'Быстрые временные точки',
    hint: 'Постановка временных ПКМ-меток на карте с таймером',
  },
  map_draw: {
    label: 'Рисование на карте',
    hint: 'Стрелки, линии, границы, радиусы и карандаш',
  },
  map_manage_plans: {
    label: 'Планы операций',
    hint: 'Создание и удаление тактических слоёв и планов на карте',
  },
  map_moderate_all: {
    label: 'Модерация всех меток',
    hint: 'Редактирование и удаление любых меток и рисунков на карте',
  },
  map_see_classified: {
    label: 'Секретные метки',
    hint: 'Просмотр меток с повышенным уровнем допуска на карте',
  },
  map_manage_layers: {
    label: 'Управление картой',
    hint: 'Загрузка подложки мира и калибровка координат X/Z',
  },
  transport_manage: {
    label: 'Реестр транспорта',
    hint: 'Добавление, редактирование и удаление техники',
  },
  transport_approve: {
    label: 'Заявки на транспорт',
    hint: 'Одобрение и отклонение заявок бойцов на регистрацию техники',
  },
  grants_approve: {
    label: 'Одобрение грантов',
    hint: 'Рассмотрение, одобрение и отклонение проектов в разделе «Гранты»',
  },
  grants_delete: {
    label: 'Удаление чужих грантов',
    hint: 'Удаление любых проектов в разделе «Гранты»',
  },
  personnel_promote: {
    label: 'Повышение / понижение',
    hint: 'Изменение званий бойцам с рангом строго ниже своего',
  },
  personnel_awards: {
    label: 'Награды и взыскания',
    hint: 'Выдача орденов, медалей и выговоров младшему составу',
  },
  personnel_edit_notes: {
    label: 'Редактирование досье',
    hint: 'Правка позывных, статуса службы и заметок младшего состава',
  },
  manage_formations: {
    label: 'Управление формированиями',
    hint: 'Создание экипажей, отрядов, отделений и назначение командиров',
  },
  manage_ranks: {
    label: 'Редактор званий',
    hint: 'Настройка иерархии званий и матрицы прав доступа',
  },
  manage_accounts: {
    label: 'Управление аккаунтами',
    hint: 'Создание учётных записей, сброс паролей и удаление аккаунтов',
  },
  manage_access_requests: {
    label: 'Заявки на доступ (Discord)',
    hint: 'Одобрение и отклонение новых участников, вошедших через Discord',
  },
  manage_discord: {
    label: 'Настройки Discord Webhook',
    hint: 'Настройка канала уведомлений и роли командования для пингов',
  },
};

export function getRankOrder(profile: Profile | null | undefined): number {
  if (!profile) return 0;
  if (profile.is_superadmin) return 999999;
  return profile.rank?.rank_order ?? 0;
}

export function hasPermission(
  profile: Profile | null | undefined,
  permission: PermissionKey
): boolean {
  if (!profile) return false;
  if (profile.is_superadmin) return true;
  if (profile.rank) {
    return Boolean(profile.rank.permissions?.[permission]);
  }
  return Boolean(profile.default_permissions?.[permission]);
}

export function canManageTarget(
  actor: Profile | null | undefined,
  target: Profile | null | undefined
): boolean {
  if (!actor || !target) return false;
  if (actor.is_superadmin) return true;
  if (target.is_superadmin) return false;
  return getRankOrder(actor) > getRankOrder(target);
}

export function hasAnyAdminAccess(profile: Profile | null | undefined): boolean {
  return (
    hasPermission(profile, 'manage_accounts') ||
    hasPermission(profile, 'manage_access_requests') ||
    hasPermission(profile, 'manage_discord') ||
    hasPermission(profile, 'manage_ranks') ||
    hasPermission(profile, 'manage_formations') ||
    hasPermission(profile, 'map_manage_layers')
  );
}
