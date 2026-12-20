import { texture, mojangSkin, elySkin } from '@/lib/knr-texture';
import { NextRequest, NextResponse } from 'next/server';
import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return reply({}, 401);
  const params = request.nextUrl.searchParams;
  const profileId = params.get('profile') || viewer.id;
  // Same RLS as the registry. No arbitrary nickname lookups or public portraits.
  const db = await createServerSupabaseClient();
  const { data, error } = await db
    .from('knr_passports')
    .select('skin_source, skin_png, skin_model, profile:profiles!inner(minecraft_nick)')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (error || !data) return reply({}, error ? 500 : 404);
  const requested = params.get('preview');
  if (requested && requested !== 'mojang' && requested !== 'elyby') return reply({}, 400);
  if (!requested && data.skin_source !== 'elyby' && data.skin_png)
    return reply({ source: 'custom', png: data.skin_png, model: data.skin_model });
  const source = requested || (data.skin_source === 'elyby' ? 'elyby' : 'mojang');
  const owner = Array.isArray(data.profile) ? data.profile[0] : data.profile;
  const snapshot =
    !requested && source === 'elyby' && data.skin_png
      ? { png: data.skin_png, model: data.skin_model, cached: true }
      : {};
  try {
    const skin =
      source === 'elyby' ? await elySkin(owner.minecraft_nick) : await mojangSkin(owner.minecraft_nick);
    return reply(skin ? { source, ...skin } : { source, ...snapshot, missing: true });
  } catch {
    return reply({ source, ...snapshot, unavailable: true });
  }
}

export async function PUT(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return reply({}, 401);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({}, 415);
  if (Number(request.headers.get('content-length')) > 41000) return reply({}, 413);
  const body = await request.json().catch(() => null);
  const source = body?.source;
  let skin;
  if (source === 'custom') {
    if (typeof body.png !== 'string' || body.png.length > 40000) return reply({}, 400);
    try {
      skin = await texture(Buffer.from(body.png, 'base64'), body.model === 'slim');
    } catch {
      return reply({}, 400);
    }
  } else if (source === 'elyby' || source === 'mojang') {
    // Look up the signed-in player's skin again. Never accept a provider URL or nickname from the client.
    try {
      skin =
        source === 'elyby'
          ? await elySkin(viewer.minecraft_nick)
          : await mojangSkin(viewer.minecraft_nick);
    } catch {
      return reply({}, 503);
    }
    if (!skin) return reply({}, 404);
  } else return reply({}, 400);

  const { data: updated, error } = await createAdminClient()
    .from('knr_passports')
    .update({
      skin_source: source,
      skin_png: source === 'mojang' ? null : skin.png,
      skin_model: skin.model,
    })
    .eq('profile_id', viewer.id)
    .neq('citizenship', 'pending')
    .select('profile_id')
    .maybeSingle();
  if (!error && !updated) return new Response(null, { status: 409 });
  return error ? reply({}, 500) : reply({ source, ...skin });
}
