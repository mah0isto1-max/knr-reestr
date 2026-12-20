import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';
import { parseCharacter, parsePose } from '@/lib/knr-id';

export async function PATCH(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401 });
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return new Response(null, { status: 415 });
  const raw = await request.text();
  if (raw.length > 48000) return new Response(null, { status: 413 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const field = body?.field;
  if (field !== 'character_info' && field !== 'avatar_pose') return new Response(null, { status: 400 });
  const value =
    field === 'character_info' ? parseCharacter({ ...body.value, city: '' }) : parsePose(body.value);
  if (!value) return new Response(null, { status: 400 });
  const { data: updated, error } = await createAdminClient()
    .from('knr_passports')
    .update({ [field]: value })
    .eq('profile_id', viewer.id)
    .neq('citizenship', 'pending')
    .select('profile_id')
    .maybeSingle();
  if (!error && !updated) return new Response(null, { status: 409 });
  if (error) return new Response(null, { status: 500 });
  return Response.json({ value }, { headers: { 'Cache-Control': 'private, no-store' } });
}
