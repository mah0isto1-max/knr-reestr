// Registry links and local windows share one catalogue and a stable display order.
export const apps = {
  army: { title: 'Армия', path: '/army', keywords: 'штаб реестр звания' },
  map: { title: 'Карта', path: '/map', keywords: 'тактическая метки базы' },
  personnel: { title: 'Состав', path: '/personnel', keywords: 'личный состав бойцы игроки' },
  transport: { title: 'Транспорт', path: '/transport', keywords: 'техника машины' },
  grants: { title: 'Гранты', path: '/grants', keywords: 'проекты финансирование' },
  profile: { title: 'KNR ID', path: null, keywords: 'аккаунт профиль досье' },
  notes: { title: 'Заметки', path: null, keywords: 'блокнот записи' },
  settings: { title: 'Настройки', path: null, keywords: 'обои темы оформление значки' },
} as const;

export type AppId = keyof typeof apps;
export const appIds = Object.keys(apps) as AppId[];

// Only these local destinations may be resumed after a password or Discord login.
export function loginDestination(next: string | null) {
  if (
    next &&
    (Object.values(apps).some((app) => app.path === next) ||
      next === '/admin' ||
      next === '/?app=profile' ||
      /^\/personnel\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(next))
  )
    return next;
  return '/';
}
