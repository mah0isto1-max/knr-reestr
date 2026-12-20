import sharp from 'sharp';
import { getViewer } from '@/lib/viewer';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const invalid = () => new Response(null, { status: 400 });
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401 });

  if (
    !request.headers.get('content-type')?.startsWith('multipart/form-data') ||
    request.headers.get('x-knr-journal') !== '1'
  )
    return invalid();
  const form = await request.formData().catch(() => null);
  const body = form?.get('body');
  const photo = form?.get('photo');
  const place = form?.get('place');
  if (typeof body !== 'string' || body.length > 800 || (!body.trim() && !photo)) return invalid();
  const place_id = place ? Number(place) : null;
  if (place_id !== null) {
    if (!Number.isSafeInteger(place_id) || place_id < 1) return invalid();
    const db = await createServerSupabaseClient();
    const { data } = await db
      .from('civil_places')
      .select('id')
      .eq('id', place_id)
      .eq('status', 'approved')
      .maybeSingle();
    if (!data) return invalid();
  }
  let image_webp = null;
  if (photo) {
    if (!(photo instanceof File) || photo.size > 3 * 1024 * 1024) return invalid();
    try {
      const asset = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 20000000 });
      const { format } = await asset.metadata();
      if (!['webp', 'png', 'jpeg'].includes(format)) return invalid();
      image_webp = (
        await asset
          .rotate()
          .resize(1080, 1080, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 78 })
          .toBuffer()
      ).toString('base64');
      if (image_webp.length > 640000) return invalid();
    } catch {
      return invalid();
    }
  }
  const { error } = await createAdminClient()
    .from('knr_id_posts')
    .insert({ profile_id: viewer.id, body: body.trim(), place_id, image_webp });
  return new Response(null, { status: error ? 500 : 201 });
}
