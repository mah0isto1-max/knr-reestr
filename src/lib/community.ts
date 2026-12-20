import type { Pose } from './knr-id';
export const palettes = {
  ocean: 'Север',
  forest: 'Тайга',
  sunset: 'Закат',
  violet: 'Сирень',
  graphite: 'Графит',
};
export type Color = keyof typeof palettes;
export type Settings = {
  enabled: boolean;
  bio: string;
  color: Color;
  cover: boolean;
  updated_at: string;
  show_city: boolean;
  show_job: boolean;
  show_online: boolean;
};
export type Person = {
  id: string;
  nick: string;
  color: Color;
  show_online: boolean;
  bio: string;
  city: string | null;
  profession: string | null;
  following: boolean;
};
export type Member = Person & {
  avatar_pose: Pose;
  posts: number;
  followers: number;
  cover: boolean;
  updated_at: string;
};
export type Reply = {
  id: string;
  author: string;
  nick: string;
  color: Color;
  body: string;
  created_at: string;
};
export type Post = Reply & {
  photo: boolean;
  place: string | null;
  place_id: number | null;
  likes: number;
  liked: boolean;
  comments: number;
  pinned: boolean;
  answer: string | null;
};
export type Thread = { post: Post; comments: Reply[] };
export type Alert = {
  id: string;
  date: string;
  seen: boolean;
  sender: string | null;
  post: string | null;
  nick: string | null;
  kind: 'like' | 'follow' | 'comment' | 'passport' | 'work' | 'cities';
  title: string;
};
export type Inbox = { unread: number; requests: number; items: Alert[] };
export const communityApi = '/api/knr-id/community';
export const mediaUrl = (action: 'cover' | 'photo', id: string, version = '') =>
  communityApi +
  '?action=' +
  action +
  '&id=' +
  encodeURIComponent(id) +
  '&v=' +
  encodeURIComponent(version);
export async function social<T>(
  action: string,
  params: Record<string, string | number> = {},
  signal?: AbortSignal
): Promise<T> {
  const query = new URLSearchParams({ action });
  for (const [key, value] of Object.entries(params)) if (value !== '') query.set(key, String(value));
  const res = await fetch(communityApi + '?' + query, { cache: 'no-store', signal });
  if (!res.ok)
    throw new Error(
      res.status === 404 ? 'Страница или публикация недоступна.' : 'Не удалось загрузить данные.'
    );
  return res.json();
}
export async function change(action: string, fields: Record<string, boolean | string> | FormData = {}) {
  const form = fields instanceof FormData ? fields : new FormData();
  if (!(fields instanceof FormData))
    for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
  form.set('action', action);
  const res = await fetch(communityApi, {
    method: 'POST',
    headers: { 'X-KNR-Community': '1' },
    body: form,
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result || result.error)
    throw new Error(result?.error || 'Не удалось сохранить изменения.');
  return result;
}
