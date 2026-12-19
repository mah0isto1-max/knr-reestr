import sharp from 'sharp';
import { NextRequest, NextResponse } from 'next/server';
import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

// Decode and re-encode the texture without file metadata before it reaches a passport.
async function texture(bytes: Buffer, slim: boolean) {
  const image = sharp(bytes, { limitInputPixels: 4096, failOn: 'warning' });
  const { format, width, height, pages } = await image.metadata();
  if (format !== 'png' || width !== 64 || ![32, 64].includes(height) || (pages && pages !== 1))
    throw new Error('Invalid skin');
  const png = (await image.png().toBuffer()).toString('base64');
  return { png, model: slim && height === 64 ? 'slim' : 'classic' };
}

async function mojangSkin(nick: string) {
  if (!/^[a-zA-Z0-9_]{1,16}$/.test(nick)) return null;
  // Only public responses from Mojang are cached. Never follow a URL supplied by a client.
  const signal = AbortSignal.timeout(6500);
  const get = (url: string) => fetch(url, { signal, redirect: 'error', next: { revalidate: 900 } });
  const lookup = await get('https://api.minecraftservices.com/minecraft/profile/lookup/name/' + nick);
  if (lookup.status === 404 || lookup.status === 204) return null;
  if (!lookup.ok) throw new Error('Lookup failed');
  const { id } = await lookup.json();
  if (!/^[a-f0-9]{32}$/i.test(id)) return null;
  const session = await get('https://sessionserver.mojang.com/session/minecraft/profile/' + id);
  if (!session.ok) throw new Error('Session failed');
  const { properties } = await session.json();
  const value = properties?.find((p: { name: string }) => p.name === 'textures')?.value;
  if (!value) return null;
  const skin = JSON.parse(Buffer.from(value, 'base64').toString('utf8')).textures?.SKIN;
  const hash = /^https?:\/\/textures\.minecraft\.net\/texture\/([a-f0-9]{32,64})$/i.exec(
    skin?.url
  )?.[1];
  if (!hash) return null;
  const image = await get('https://textures.minecraft.net/texture/' + hash);
  if (!image.ok) throw new Error('Texture failed');
  return texture(Buffer.from(await image.arrayBuffer()), skin.metadata?.model === 'slim');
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
    .select('skin_png, skin_model, profile:profiles!inner(minecraft_nick)')
    .eq('profile_id', profileId)
    .maybeSingle();
  if (error || !data) return reply({}, error ? 500 : 404);
  if (data.skin_png && params.get('preview') !== 'mojang')
    return reply({ source: 'custom', png: data.skin_png, model: data.skin_model });
  const owner = Array.isArray(data.profile) ? data.profile[0] : data.profile;
  try {
    const skin = await mojangSkin(owner.minecraft_nick);
    return reply({ source: 'mojang', ...skin, ...(!skin && { missing: true }) });
  } catch {
    return reply({ source: 'mojang', unavailable: true });
  }
}

export async function PUT(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return reply({}, 401);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({}, 415);
  if (Number(request.headers.get('content-length')) > 41000) return reply({}, 413);
  let skin;
  try {
    const body = await request.json();
    if (body.source === 'custom' && typeof body.png === 'string' && body.png.length <= 40000) {
      skin = await texture(Buffer.from(body.png, 'base64'), body.model === 'slim');
    } else if (body.source !== 'mojang') return reply({}, 400);
  } catch {
    return reply({}, 400);
  }
  // Only the authenticated owner can change their own texture, even with registry access.
  const { error } = await createAdminClient()
    .from('knr_passports')
    .update({ skin_png: skin?.png ?? null, skin_model: skin?.model ?? 'classic' })
    .eq('profile_id', viewer.id)
    .select('profile_id')
    .single();
  return error ? reply({}, 500) : reply(skin ? { source: 'custom', ...skin } : { source: 'mojang' });
}
