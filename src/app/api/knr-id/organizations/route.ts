import sharp from 'sharp';
import { getViewer } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
async function image(file: File, size: number) {
  if (file.size > 3 * 1024 * 1024) throw new Error();
  const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 20000000 });
  const { format } = await source.metadata();
  if (!['png', 'jpeg', 'webp'].includes(format)) throw new Error();
  return (
    await source
      .rotate()
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer()
  ).toString('base64');
}

const messages: Record<string, string> = {
  openings: 'Сначала закройте вакансии в Центре занятости.',
  staff: 'Сначала завершите работу всех сотрудников.',
  denied: 'Нет прав для этого действия.',
  passport: 'Нужен действующий паспорт КНР. Проверьте номер руководителя.',
  invalid: 'Проверьте заполнение полей.',
  stale: 'Запись изменилась. Обновите список.',
  pending: 'У вас уже есть заявка на рассмотрении.',
  name: 'Название уже занято.',
};
const fail = (error: string, status = 400) => Response.json({ error }, { status });
async function run(req?: Request) {
  const viewer = await getViewer();
  if (!viewer) return fail('Войдите в систему.', 401);
  let action = 'list';
  const payload: Record<string, string> = {};
  if (req) {
    if (req.headers.get('x-knr-action') !== 'organization') return fail(messages.invalid);
    const form = await req.formData().catch(() => null);
    if (!form) return fail(messages.invalid);
    action = String(form.get('action'));
    if (!['create', 'approve', 'reject', 'edit', 'transfer', 'dismiss', 'archive'].includes(action))
      return fail(messages.invalid);
    for (const key of [
      'expected',
      'id',
      'name',
      'address',
      'sector',
      'description',
      'reason',
      'job',
      'serial',
      'remove',
    ]) {
      const value = form.get(key);
      if (typeof value === 'string') payload[key] = value.trim();
    }
    if (payload.serial) payload.serial = payload.serial.replace(/^KNR-/i, '');
    const logo = form.get('logo');
    if (logo instanceof File && logo.size) {
      try {
        payload.logo = await image(logo, 144);
      } catch {
        return fail('Выберите PNG, JPEG или WebP до 3 МБ.');
      }
    }
  }
  const args = {
    p_actor: viewer.id,
    p_manager: hasPermission(viewer, 'manage_accounts'),
    p_data: payload,
  };
  const client = createAdminClient();
  const { data, error } =
    action === 'archive'
      ? await client.rpc('knr_archive_organization', args)
      : await client.rpc('knr_organizations_data', { ...args, p_action: action });
  if (error || !data) return fail('Не удалось загрузить организации.', 503);
  if (data.error)
    return fail(messages[data.error] || messages.invalid, data.error === 'denied' ? 403 : 409);
  return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function GET() {
  return run();
}
export async function POST(req: Request) {
  return run(req);
}
