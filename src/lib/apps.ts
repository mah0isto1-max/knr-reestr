// Registry links and local windows share one catalogue and a stable display order.
export const apps = {
  army: { title: 'Армия', path: '/army', keywords: 'штаб реестр звания' },
  map: { title: 'Карта', path: '/atlas', keywords: 'гражданская места метки' },
  profile: { title: 'KNR ID', path: null, keywords: 'паспорт документы гражданство аккаунт профиль' },
  employment: {
    title: 'Центр занятости',
    path: '/?app=employment',
    keywords: 'работа вакансии трудоустройство отклики работодатель',
  },
  organizations: {
    title: 'Организации',
    path: '/?app=organizations',
    keywords: 'предприятия компании бизнес руководители сотрудники',
  },
  laws: {
    title: 'Законы',
    path: '/?app=laws',
    keywords: 'статьи кодекс конституция указы постановления',
  },
  news: { title: 'Новости', path: '/?app=news', keywords: 'пресса события объявления публикации' },
  messages: {
    title: 'Сообщения',
    path: '/?app=messages',
    keywords: 'переписка чат личные организации диалоги',
  },
  settings: { title: 'Настройки', path: null, keywords: 'обои темы оформление значки' },
} as const;

export type AppId = keyof typeof apps;
export const appIds = Object.keys(apps) as AppId[];

// Only these local destinations may be resumed after a password or Discord login.
export function loginDestination(next: string | null) {
  if (
    next &&
    (Object.values(apps).some((app) => app.path === next) ||
      ['/admin', '/map', '/personnel', '/transport', '/grants'].includes(next) ||
      next === '/?app=profile' ||
      /^\/\?app=(?:news|laws)&id=[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(next) ||
      /^\/personnel\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(next))
  )
    return next;
  return '/';
}
