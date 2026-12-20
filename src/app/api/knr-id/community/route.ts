import sharp from 'sharp';
import { getViewer } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { mojangSkin, elySkin } from '@/lib/knr-texture';
import { palettes } from '@/lib/community';

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error = 'Проверьте заполненные поля.', status = 400) => json({ error }, status);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Data = Record<string, string | boolean | null | number>;
type Viewer = NonNullable<Awaited<ReturnType<typeof getViewer>>>;
async function run(viewer: Viewer, action: string, params: Data) {
  const { data, error } = await createAdminClient().rpc('knr_social', {
    p_actor: viewer.id,
    p_manager: hasPermission(viewer, 'manage_accounts'),
    p_action: action,
    p_data: params,
  });
  if (error || data === null) return fail('Сервис временно недоступен.', 500);
  if (data.error === 'private') return fail('Сначала откройте свою страницу в разделе «Игроки».', 403);
  if (data.error === 'place') return fail('Выберите опубликованное место.');
  if (data.error === 'missing') return fail('Страница или публикация недоступна.', 404);
  if (data.error) return fail('Недостаточно прав.', 403);
  if (action === 'photo' || action === 'cover') {
    if (!data.image) return fail('Нет изображения.', 404);
    return new Response(new Uint8Array(Buffer.from(data.image, 'base64')), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  if (action === 'skin') {
    if (data.png && data.source !== 'elyby')
      return json({ source: 'custom', png: data.png, model: data.model });
    const source = data.source === 'elyby' ? 'elyby' : 'mojang';
    const snapshot = data.png ? { png: data.png, model: data.model, cached: true } : {};
    try {
      const skin = source === 'elyby' ? await elySkin(data.nick) : await mojangSkin(data.nick);
      return json({ source, ...(skin ?? snapshot) });
    } catch {
      return json({ source, ...snapshot, unavailable: true });
    }
  }
  return json(data);
}
export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return fail('Войдите в KNR OS.', 401);
  const query = new URL(req.url).searchParams;
  const action = query.get('action') || '',
    id = query.get('id'),
    mode = query.get('mode') || 'all',
    offset = Number(query.get('offset') || 0);
  if (
    !['settings', 'inbox', 'member', 'people', 'feed', 'thread', 'cover', 'photo', 'skin'].includes(
      action
    )
  )
    return fail();
  if (
    (id !== null || ['member', 'thread', 'cover', 'photo', 'skin'].includes(action)) &&
    !uuid.test(id || '')
  )
    return fail();
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 2147483647 ||
    !['all', 'media', 'likes', 'replies', 'following'].includes(mode)
  )
    return fail();
  return run(viewer, action, { id, mode, offset, q: (query.get('q') || '').trim().slice(0, 48) });
}
export async function POST(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return fail('Войдите в KNR OS.', 401);
  if (
    req.headers.get('x-knr-community') !== '1' ||
    !req.headers.get('content-type')?.startsWith('multipart/form-data')
  )
    return fail();
  if (Number(req.headers.get('content-length')) > 4 * 1024 * 1024) return fail('Файл слишком большой.');
  const form = await req.formData().catch(() => null);
  if (!form) return fail();
  const read = (key: string) => {
    const value = form.get(key);
    return typeof value === 'string' ? value.trim() : '';
  };
  const action = read('action'),
    id = read('id'),
    body = read('body');
  const params: Data = {};
  if (action === 'publish' || action === 'save') {
    const file = form.get('image');
    if (file instanceof File && file.size) {
      try {
        if (file.size > 3 * 1024 * 1024) throw new Error();
        const img = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 20000000 });
        if (!['png', 'jpeg', 'webp'].includes((await img.metadata()).format)) throw new Error();
        const cover = action === 'save';
        const bytes = await img
          .rotate()
          .resize(1080, cover ? 420 : 1080, {
            fit: cover ? 'cover' : 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 78 })
          .toBuffer();
        if (bytes.length > 480000) throw new Error();
        params.image = bytes.toString('base64');
      } catch {
        return fail('Выберите PNG, JPG или WebP до 3 МБ. Если файл не проходит, уменьшите разрешение.');
      }
    } else if (action === 'save' && read('remove') === 'true') params.image = null;
    if (action === 'publish') {
      if ((!body && !params.image) || body.length > 800) return fail();
      params.body = body;
      if (read('place')) {
        const place = Number(read('place'));
        if (!Number.isSafeInteger(place) || place < 1) return fail();
        params.place = place;
      }
    } else {
      params.bio = read('bio');
      params.color = read('color');
      if (params.bio.length > 300 || !Object.hasOwn(palettes, params.color)) return fail();
      for (const key of ['value', 'show_city', 'show_online', 'show_job'])
        params[key] = read(key) === 'true';
    }
  } else {
    if (!['read', 'pin', 'delete', 'removeComment', 'like', 'follow', 'comment'].includes(action))
      return fail();
    if (action !== 'read' || id) {
      if (!uuid.test(id)) return fail();
      params.id = id;
    }
    if (action === 'comment') {
      if (!body || body.length > 400) return fail();
      params.body = body;
    }
    if (['follow', 'pin', 'like'].includes(action)) {
      if (!['true', 'false'].includes(read('value'))) return fail();
      params.value = read('value') === 'true';
    }
  }
  return run(viewer, action, params);
}
