import sharp from 'sharp';
import { getViewer } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const invalid = (error = 'Проверьте данные города.') => Response.json({ error }, { status: 400 });
const read = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value.trim() : '');

export async function GET(request: Request) {
  if (!(await getViewer())) return new Response(null, { status: 401 });
  const params = new URL(request.url).searchParams;
  const id = params.get('id') || '';
  const field = params.get('image');
  if (!uuid.test(id) || (field !== 'photo' && field !== 'crest')) return invalid();
  const { data, error } = await createAdminClient()
    .from('knr_cities')
    .select(field)
    .eq('id', id)
    .maybeSingle();
  const value = (data as Record<string, string> | null)?.[field];
  if (error || !value) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(value, 'base64')), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function image(file: File, size: number) {
  if (file.size > 3 * 1024 * 1024) throw new Error();
  const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 20000000 });
  const { format } = await source.metadata();
  if (!['png', 'jpeg', 'webp'].includes(format)) throw new Error();
  return (
    await source
      .rotate()
      .resize(size, size === 960 ? 480 : size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer()
  ).toString('base64');
}
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer || !hasPermission(viewer, 'manage_accounts')) return new Response(null, { status: 403 });
  if (
    request.headers.get('x-knr-city') !== '1' ||
    !request.headers.get('content-type')?.startsWith('multipart/form-data')
  )
    return invalid();
  const form = await request.formData().catch(() => null);
  if (!form) return invalid();
  const name = read(form.get('name')),
    mayor = read(form.get('mayor')),
    description = read(form.get('description')),
    id = read(form.get('id'));
  const marker = read(form.get('place')),
    place_id = marker ? Number(marker) : null;
  if (
    !name ||
    name.length > 48 ||
    mayor.length > 32 ||
    description.length > 320 ||
    (id && !uuid.test(id))
  )
    return invalid();
  if (place_id !== null) {
    if (!Number.isSafeInteger(place_id) || place_id < 1) return invalid();
    const { data } = await (
      await createServerSupabaseClient()
    )
      .from('civil_places')
      .select('id')
      .eq('id', place_id)
      .eq('status', 'approved')
      .maybeSingle();
    if (!data) return invalid('Выберите опубликованную метку гражданской карты.');
  }
  const row: Record<string, unknown> = {
    name,
    mayor,
    description,
    place_id,
    updated_at: new Date().toISOString(),
  };
  try {
    for (const key of ['photo', 'crest']) {
      const file = form.get(key);
      if (file instanceof File && file.size) row[key] = await image(file, key === 'photo' ? 960 : 192);
      else if (form.get('remove_' + key) === 'on') row[key] = null;
    }
  } catch {
    return invalid('Подойдут изображения PNG, JPG или WebP до 3 МБ.');
  }
  const table = createAdminClient().from('knr_cities');
  const mutation = id ? table.update(row).eq('id', id) : table.insert(row);
  const { data, error } = await mutation.select('id').single();
  if (error)
    return invalid(
      error.code === '23505'
        ? 'Такое название или метка уже заняты.'
        : 'Не удалось сохранить город. Проверьте данные.'
    );
  return Response.json(data);
}
