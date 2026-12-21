import sharp from 'sharp';
import { getViewer } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { createAdminClient } from '@/lib/supabase/admin';

const messages: Record<string, string> = {
  invalid: 'Проверьте поля публикации.',
  denied: 'Нет прав на это действие.',
  stale: 'Материал изменён в другом окне. Скопируйте свои правки и обновите список.',
  missing: 'Публикация не найдена.',
};
const fail = (error: string, status = 400) => Response.json({ error }, { status });
async function run(req: Request, write: boolean) {
  const user = await getViewer();
  if (!user) return fail('Войдите в KNR OS.', 401);
  const params = new URL(req.url).searchParams;
  const kind = params.get('kind');
  if (kind !== 'news' && kind !== 'laws') return fail(messages.invalid);
  const payload: Record<string, string> = { kind };
  let action = 'list';
  if (write) {
    if (req.headers.get('x-knr-action') !== 'publish') return fail(messages.invalid);
    const form = await req.formData().catch(() => null);
    if (!form) return fail(messages.invalid);
    action = String(form.get('action'));
    if (!['draft', 'publish', 'delete', 'pin', 'restore', 'archive'].includes(action))
      return fail(messages.invalid);
    for (const key of [
      'id',
      'revision',
      'number',
      'title',
      'body',
      'category',
      'organization',
      'law',
      'remove',
    ]) {
      const v = form.get(key);
      if (typeof v === 'string') payload[key] = v.trim();
    }
    const file = form.get('cover');
    if (file instanceof File && file.size) {
      try {
        if (kind !== 'news' || file.size > 3 * 1024 * 1024) throw Error();
        const img = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 20000000 });
        if (!['webp', 'jpeg', 'png'].includes((await img.metadata()).format)) throw Error();
        const buf = await img
          .rotate()
          .resize(1200, 900, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 78 })
          .toBuffer();
        if (buf.length > 450000) throw Error();
        payload.cover = buf.toString('base64');
      } catch {
        return fail('Выберите изображение PNG, JPEG или WebP до 3 МБ меньшего размера.');
      }
    }
  } else if (params.has('cover')) {
    payload.id = params.get('cover') || '';
    action = 'cover';
  }
  const { data, error } = await createAdminClient().rpc('knr_press', {
    p_actor: user.id,
    p_manager: hasPermission(user, 'manage_accounts'),
    p_action: action,
    p_data: payload,
  });
  if (error || !data) return fail('Сервис публикаций временно недоступен.', 503);
  if (data.error)
    return fail(messages[data.error] || messages.invalid, data.error === 'denied' ? 403 : 409);
  const headers = { 'Cache-Control': 'private, no-store' };
  if (action === 'cover')
    return data.image
      ? new Response(new Uint8Array(Buffer.from(data.image, 'base64')), {
          headers: { ...headers, 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' },
        })
      : new Response(null, { status: 404 });
  return Response.json(data, { headers });
}
export async function GET(req: Request) {
  return run(req, false);
}
export async function POST(req: Request) {
  return run(req, true);
}
