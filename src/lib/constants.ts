import type {
  MarkerCategory,
  PersonnelStatus,
  VehicleStatus,
  VehicleType,
} from '@/types/database';

export function getMinecraftAvatarUrl(nick: string, size = 64): string {
  const safe = encodeURIComponent((nick || 'Steve').trim());
  return `https://mc-heads.net/avatar/${safe}/${size}`;
}

export const PERSONNEL_STATUS_META: Record<
  PersonnelStatus,
  { label: string; color: string; bg: string }
> = {
  active: { label: 'На службе', color: '#ffffff', bg: 'rgba(255, 255, 255, 0.12)' },
  reserve: { label: 'В резерве', color: '#a1a1aa', bg: 'rgba(255, 255, 255, 0.05)' },
  leave: { label: 'В увольнении', color: '#d4d4d8', bg: 'rgba(255, 255, 255, 0.07)' },
  suspended: { label: 'Отстранён', color: '#71717a', bg: 'rgba(255, 255, 255, 0.03)' },
};

export const VEHICLE_TYPE_META: Record<VehicleType, { label: string; code: string }> = {
  ground: { label: 'Наземная', code: 'НАЗЕМ' },
  air: { label: 'Авиация', code: 'АВИА' },
  sea: { label: 'Флот', code: 'ФЛОТ' },
  rail: { label: 'ЖД', code: 'ЖД' },
};

export const VEHICLE_STATUS_META: Record<
  VehicleStatus,
  { label: string; color: string; bg: string }
> = {
  operational: {
    label: 'Допущен к БЗ',
    color: '#ffffff',
    bg: 'rgba(255, 255, 255, 0.14)',
  },
  trials: {
    label: 'На испытаниях',
    color: '#d4d4d8',
    bg: 'rgba(255, 255, 255, 0.08)',
  },
  suspended_defect: {
    label: 'Отстранён',
    color: '#fafafa',
    bg: 'rgba(255, 255, 255, 0.04)',
  },
  repair: {
    label: 'На ремонте',
    color: '#a1a1aa',
    bg: 'rgba(255, 255, 255, 0.06)',
  },
  reserve: {
    label: 'В резерве',
    color: '#a1a1aa',
    bg: 'rgba(255, 255, 255, 0.05)',
  },
  destroyed: {
    label: 'Уничтожен',
    color: '#52525b',
    bg: 'rgba(255, 255, 255, 0.03)',
  },
};

export const MARKER_CATEGORY_META: Record<
  MarkerCategory,
  { label: string; color: string; symbol: string }
> = {
  hq: { label: 'Штаб', color: '#ffffff', symbol: '★' },
  base: { label: 'База', color: '#e4e4e7', symbol: '▲' },
  bz: { label: 'Боевая задача', color: '#ffffff', symbol: '◎' },
  enemy: { label: 'Противник', color: '#d4d4d8', symbol: '✕' },
  aa: { label: 'ПВО', color: '#e4e4e7', symbol: '⌖' },
  recon: { label: 'Разведка', color: '#d4d4d8', symbol: '⛨' },
  airfield: { label: 'Аэродром', color: '#e4e4e7', symbol: '✈' },
  resource: { label: 'Ресурсы', color: '#d4d4d8', symbol: '◆' },
  other: { label: 'Метка', color: '#a1a1aa', symbol: '●' },
};
