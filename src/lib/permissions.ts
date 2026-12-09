import type { PermissionKey, Profile, RankPermissions } from '@/types/database';

export const DEFAULT_PERMISSIONS: RankPermissions = {
  map_place_own: true,
  map_moderate_all: false,
  map_see_classified: false,
  map_manage_layers: false,
  transport_manage: false,
  personnel_promote: false,
  personnel_awards: false,
  manage_formations: false,
  manage_ranks: false,
  manage_accounts: false,
};

export const PERMISSION_LABELS: Record<PermissionKey, { label: string; hint: string }> = {
  map_place_own: {
    label: 'Свои метки на карте',
    hint: 'Постановка, правка и удаление собственных меток',
  },
  map_moderate_all: {
    label: 'Модерация всех меток',
    hint: 'Редактирование и удаление любых меток на карте',
  },
  map_see_classified: {
    label: 'Доступ к секретным меткам',
    hint: 'Просмотр меток с повышенным уровнем допуска',
  },
  map_manage_layers: {
    label: 'Управление слоями карты',
    hint: 'Загрузка подложек миров и калибровка координат X/Z',
  },
  transport_manage: {
    label: 'Реестр транспорта',
    hint: 'Добавление, испытания, допуск к БЗ и списание техники',
  },
  personnel_promote: {
    label: 'Повышение / понижение',
    hint: 'Изменение званий бойцам с рангом строго ниже своего',
  },
  personnel_awards: {
    label: 'Награды и взыскания',
    hint: 'Выдача орденов, медалей и выговоров младшему составу',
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
  return Boolean(profile.rank?.permissions?.[permission]);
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
    hasPermission(profile, 'manage_ranks') ||
    hasPermission(profile, 'manage_formations') ||
    hasPermission(profile, 'map_manage_layers')
  );
}
