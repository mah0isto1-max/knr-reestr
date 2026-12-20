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

async function elySkin(nick: string) {
  if (!/^[a-zA-Z0-9_]{1,16}$/.test(nick)) return null;
  const signal = AbortSignal.timeout(7000);
  const get = (url: string) => fetch(url, { signal, redirect: 'error', next: { revalidate: 300 } });
  const response = await get('https://skinsystem.ely.by/textures/' + nick);
  if (response.status === 204 || response.status === 404) return null;
  if (!response.ok) throw new Error('Ely.by lookup failed');
  const { SKIN } = await response.json();
  if (!SKIN?.url) return null;
  // Ely.by can proxy a Mojang skin. Only use recognised texture IDs over HTTPS.
  const local = /^https?:\/\/ely\.by\/storage\/skins\/([a-f0-9]{32,64})\.png$/i.exec(SKIN.url);
  const official = /^https?:\/\/textures\.minecraft\.net\/texture\/([a-f0-9]{32,64})$/i.exec(SKIN.url);
  const url = local
    ? 'https://ely.by/storage/skins/' + local[1] + '.png'
    : official
      ? 'https://textures.minecraft.net/texture/' + official[1]
      : null;
  if (!url) throw new Error('Unknown texture provider');
  const image = await get(url);
  if (image.status === 404) return null;
  if (!image.ok || Number(image.headers.get('content-length')) > 1024 * 1024)
    throw new Error('Ely.by image unavailable');
  return texture(Buffer.from(await image.arrayBuffer()), SKIN.metadata?.model === 'slim');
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
