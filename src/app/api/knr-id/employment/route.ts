import { getViewer } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const messages: Record<string, string> = {
  stale: 'Статус уже изменился. Обновите список.',
  pending: 'Сначала рассмотрите все отклики на эту вакансию.',
  duplicate: 'Такая должность уже есть в трудовой или ожидает подтверждения.',
  denied: 'Недостаточно прав для этого действия.',
  invalid: 'Проверьте поля и выбранный город.',
};
async function run(action: string, payload: Record<string, unknown>) {
  const viewer = await getViewer();
  if (!viewer) return fail('Войдите в систему.', 401);
  const { data, error } = await createAdminClient().rpc('knr_employment', {
    p_actor: viewer.id,
    p_manager: hasPermission(viewer, 'manage_accounts'),
    p_action: action,
    p_data: payload,
  });
  if (error || !data) return fail('Центр занятости временно недоступен.', 503);
  if (data.error)
    return fail(messages[data.error] || messages.invalid, data.error === 'denied' ? 403 : 409);
  // Omit the old currency from cards and filters without rewriting saved vacancies.
  for (const vacancy of data.vacancies) {
    vacancy.pay = vacancy.pay.replace(/^(\d+(?:[.,]\d+)?)\s*ар(?=\s|\/|$)/i, '$1');
  }
  return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function GET() {
  return run('list', {});
}
export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return fail(messages.invalid);
  const body = await req.json().catch(() => null);
  if (!body || !['publish', 'apply', 'withdraw', 'close', 'accept', 'decline'].includes(body.action))
    return fail(messages.invalid);
  const fields: Record<string, unknown> = { beginners: body.beginners === true };
  for (const key of [
    'organization',
    'vacancy',
    'id',
    'title',
    'employer',
    'city',
    'pay',
    'schedule',
    'sector',
    'description',
    'message',
    'reason',
  ]) {
    if (typeof body[key] === 'string') fields[key] = body[key].trim();
  }
  if (
    body.action === 'publish' &&
    (typeof fields.pay !== 'string' || !/^[0-9]+([.,][0-9]+)?$/.test(fields.pay))
  )
    return fail('Введите цену числом без валюты.');
  return run(body.action, fields);
}
