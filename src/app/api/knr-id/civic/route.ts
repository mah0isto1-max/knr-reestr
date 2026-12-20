import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';
import { hasPermission } from '@/lib/permissions';
import { civicErrors } from '@/lib/civic';

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return json({}, 401);
  const { data, error } = await createAdminClient().rpc('knr_civic_data', {
    p_actor: viewer.id,
    p_manager: hasPermission(viewer, 'manage_accounts'),
  });
  return error ? json({}, 500) : json(data);
}
const text = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const date = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && v.slice(0, 4) !== '0000';
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return json({}, 401);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json({}, 415);
  const raw = await request.text();
  if (raw.length > 4096) return json({}, 413);
  const invalid = () => json({ error: civicErrors.invalid }, 400);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return invalid();
  }
  const manager = hasPermission(viewer, 'manage_accounts');
  switch (body?.action) {
    case 'apply':
      break;
    case 'review':
      if (!manager) return json({}, 403);
      if (
        !['move', 'passport', 'job'].includes(body.kind) ||
        typeof body.approve !== 'boolean' ||
        !text(body.id, 36)
      )
        return invalid();
      if (!body.approve && !text(body.reason, 280)) return json({ error: civicErrors.reason }, 400);
      break;
    case 'move':
    case 'cancelMove':
      if (!text(body.city, 36) || (body.action === 'cancelMove' && !text(body.id, 36)))
        return invalid();
      break;
    case 'job':
      if (
        !text(body.title, 64) ||
        !text(body.employer, 80) ||
        !date(body.starts) ||
        (body.ends !== '' && !date(body.ends))
      )
        return invalid();
      break;
    case 'closeJob':
      if (!text(body.id, 36) || !date(body.ends)) return invalid();
      break;
    default:
      return invalid();
  }
  const { data, error } = await createAdminClient().rpc('knr_civic_action', {
    p_actor: viewer.id,
    p_manager: manager,
    p_action: body.action,
    p_data: body,
  });
  if (error) return json({}, 500);
  if (data !== 'ok')
    return json({ error: civicErrors[data] || civicErrors.invalid }, data === 'stale' ? 409 : 400);
  return json({ ok: true });
}
