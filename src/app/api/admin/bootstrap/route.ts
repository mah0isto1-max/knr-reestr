import { NextResponse } from 'next/server';
import { createAdminClient, usernameToInternalEmail } from '@/lib/supabase/admin';

/**
 * One-time bootstrap endpoint to create the very first Supreme Command account.
 * Works ONLY when there are 0 profiles in the database and BOOTSTRAP_SECRET matches.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { secret, username, password, minecraft_nick, callsign } = body as {
      secret?: string;
      username?: string;
      password?: string;
      minecraft_nick?: string;
      callsign?: string;
    };

    const expectedSecret = process.env.BOOTSTRAP_SECRET;
    if (!expectedSecret) {
      return NextResponse.json(
        { error: 'На сервере не задан BOOTSTRAP_SECRET.' },
        { status: 500 }
      );
    }

    if (!secret || secret !== expectedSecret) {
      return NextResponse.json({ error: 'Неверный секретный код инициализации.' }, { status: 403 });
    }

    if (!username || !password || !minecraft_nick) {
      return NextResponse.json(
        { error: 'Заполните логин, пароль и ник Minecraft.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Пароль должен быть не короче 6 символов.' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    // Ensure no superadmin exists yet
    const { count: existingCount, error: countErr } = await admin
      .from('profiles')
      .select('*', { count: 'exact', head: true });

    if (countErr) {
      return NextResponse.json({ error: countErr.message }, { status: 500 });
    }

    if ((existingCount ?? 0) > 0) {
      return NextResponse.json(
        { error: 'Штаб уже инициализирован. Новые аккаунты создаются через панель управления.' },
        { status: 409 }
      );
    }

    // Find highest rank (Высшее командование)
    const { data: topRank } = await admin
      .from('ranks')
      .select('id')
      .order('rank_order', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: hqFormation } = await admin
      .from('formations')
      .select('id')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    const email = usernameToInternalEmail(username);
    const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (authErr || !createdAuth.user) {
      return NextResponse.json(
        { error: authErr?.message || 'Ошибка создания пользователя Auth' },
        { status: 400 }
      );
    }

    const { error: profileErr } = await admin.from('profiles').insert({
      id: createdAuth.user.id,
      username: username.trim().toLowerCase(),
      minecraft_nick: minecraft_nick.trim(),
      callsign: (callsign || '').trim(),
      rank_id: topRank?.id ?? null,
      formation_id: hqFormation?.id ?? null,
      status: 'active',
      is_superadmin: true,
      notes: 'Основатель / Верховное командование ОГ КНР',
    });

    if (profileErr) {
      await admin.auth.admin.deleteUser(createdAuth.user.id);
      return NextResponse.json({ error: profileErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, username: username.trim().toLowerCase() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Внутренняя ошибка сервера' },
      { status: 500 }
    );
  }
}
