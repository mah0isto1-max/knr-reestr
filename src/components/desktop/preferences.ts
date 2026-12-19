import { appIds, type AppId } from '@/lib/apps';

export const wallpapers = {
  midnight: 'Полночь',
  polar: 'Север',
  dusk: 'Закат',
  graphite: 'Графит',
};

export type Wallpaper = keyof typeof wallpapers;
export type Preferences = { wallpaper: Wallpaper; order: AppId[]; seconds: boolean };
export const defaults: Preferences = { wallpaper: 'midnight', order: appIds, seconds: false };
export const preferenceKey = 'knr.desktop.v1';

export function readPreferences(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(preferenceKey) || '{}');
    const saved: unknown[] = Array.isArray(value.order) ? value.order : [];
    const order = saved.filter((id): id is AppId => appIds.includes(id as AppId));
    return {
      wallpaper: Object.hasOwn(wallpapers, value.wallpaper) ? value.wallpaper : 'midnight',
      order: Array.from(new Set([...order, ...appIds])),
      seconds: value.seconds === true,
    };
  } catch {
    return defaults;
  }
}
