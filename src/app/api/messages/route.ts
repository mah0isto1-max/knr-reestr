import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';
const fail = (error: string, status = 400) => Response.json({ error }, { status });
async function run(action: string, payload: Record<string, string>) {
  const viewer = await getViewer();
  if (!viewer) return fail('Войдите в KNR OS.', 401);
  const { data, error } = await createAdminClient().rpc('knr_chat', {
    p_actor: viewer.id,
    p_action: action,
    p_data: payload,
  });
  if (error || !data) return fail('Не удалось подключиться к чату.', 503);
  if (data.error === 'denied') return fail('Этот чат больше недоступен.', 403);
  if (data.error) return fail('Проверьте адресата и текст сообщения.');
  return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  if (p.has('summary')) return run('summary', {});
  return run('list', { room: p.get('room') || '', before: p.get('before') || '' });
}
export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('Неверный формат.');
  const d = await req.json().catch(() => null);
  if (typeof d?.room !== 'string') return fail('Выберите чат.');
  if (d.action === 'read' && Number.isSafeInteger(d.through))
    return run('read', { room: d.room, through: String(d.through) });
  if (
    d.action !== 'send' ||
    typeof d.body !== 'string' ||
    !d.body.trim() ||
    d.body.length > 2000 ||
    typeof d.nonce !== 'string'
  )
    return fail('Введите до 2000 символов.');
  return run('send', { room: d.room, body: d.body.trim(), nonce: d.nonce });
}
