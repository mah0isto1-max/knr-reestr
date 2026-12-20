import 'server-only';
import sharp from 'sharp';
// Decode and re-encode the texture without file metadata before it reaches a passport.
export async function texture(bytes: Buffer, slim: boolean) {
  const image = sharp(bytes, { limitInputPixels: 4096, failOn: 'warning' });
  const { format, width, height, pages } = await image.metadata();
  if (format !== 'png' || width !== 64 || ![32, 64].includes(height) || (pages && pages !== 1))
    throw new Error('Invalid skin');
  const png = (await image.png().toBuffer()).toString('base64');
  return { png, model: slim && height === 64 ? 'slim' : 'classic' };
}

export async function mojangSkin(nick: string) {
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

export async function elySkin(nick: string) {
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
