import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

function safeSecretEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(request: Request) {
  const expectedSecret = (process.env.BOOTSTRAP_SECRET || '').trim();
  if (!expectedSecret) {
    return NextResponse.json(
      { error: 'BOOTSTRAP_SECRET не задан в переменных окружения сервера' },
      { status: 500 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Необходима авторизация' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { secret?: string };
  const provided = (body.secret || '').trim();

  if (!provided || !safeSecretEqual(provided, expectedSecret)) {
    return NextResponse.json({ error: 'Неверный BOOTSTRAP_SECRET' }, { status: 403 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from('profiles')
    .update({ is_superadmin: true, updated_at: new Date().toISOString() })
    .eq('id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
