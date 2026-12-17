import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient, usernameToInternalEmail } from '@/lib/supabase/admin';
import type { Profile } from '@/types/database';
import { hasPermission } from '@/lib/permissions';

async function requireAccountsManager(): Promise<{
  actor: Profile | null;
  errorResponse?: NextResponse;
}> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      actor: null,
      errorResponse: NextResponse.json({ error: 'Необходима авторизация' }, { status: 401 }),
    };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*, rank:ranks(*)')
    .eq('id', user.id)
    .single();

  if (!profile || !hasPermission(profile as Profile, 'manage_accounts')) {
    return {
      actor: null,
      errorResponse: NextResponse.json(
        { error: 'Недостаточно прав (требуется право управления аккаунтами)' },
        { status: 403 }
      ),
    };
  }

  return { actor: profile as Profile };
}

export async function POST(request: Request) {
  const { actor, errorResponse } = await requireAccountsManager();
  if (errorResponse || !actor) return errorResponse;

  try {
    const body = await request.json();
    const {
      username,
      password,
      minecraft_nick,
      callsign,
      rank_id,
      formation_id,
      commander_id,
      notes,
    } = body as {
      username?: string;
      password?: string;
      minecraft_nick?: string;
      callsign?: string;
      rank_id?: string | null;
      formation_id?: string | null;
      commander_id?: string | null;
      notes?: string;
    };

    if (!username || !password || !minecraft_nick) {
      return NextResponse.json(
        { error: 'Логин, пароль и ник Minecraft обязательны.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Пароль должен быть не короче 6 символов.' },
        { status: 400 }
      );
    }

    const cleanUsername = username.trim().toLowerCase();
    const email = usernameToInternalEmail(cleanUsername);
    const admin = createAdminClient();

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message || 'Не удалось создать пользователя' },
        { status: 400 }
      );
    }

    const { data: insertedProfile, error: profErr } = await admin
      .from('profiles')
      .insert({
        id: created.user.id,
        username: cleanUsername,
        minecraft_nick: minecraft_nick.trim(),
        callsign: (callsign || '').trim(),
        rank_id: rank_id || null,
        formation_id: formation_id || null,
        commander_id: commander_id || null,
        status: 'active',
        is_superadmin: false,
        notes: (notes || '').trim(),
      })
      .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
      .single();

    if (profErr) {
      await admin.auth.admin.deleteUser(created.user.id);
      return NextResponse.json({ error: profErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, profile: insertedProfile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Ошибка сервера' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const { actor, errorResponse } = await requireAccountsManager();
  if (errorResponse || !actor) return errorResponse;

  try {
    const body = await request.json();
    const { user_id, new_password } = body as { user_id?: string; new_password?: string };

    if (!user_id || !new_password || new_password.length < 6) {
      return NextResponse.json(
        { error: 'Укажите user_id и новый пароль (от 6 символов).' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(user_id, {
      password: new_password,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Ошибка сервера' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const { actor, errorResponse } = await requireAccountsManager();
  if (errorResponse || !actor) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('id');

    if (!userId) {
      return NextResponse.json({ error: 'Не указан id пользователя' }, { status: 400 });
    }

    if (userId === actor.id) {
      return NextResponse.json({ error: 'Нельзя удалить собственный аккаунт' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: target } = await admin
      .from('profiles')
      .select('is_superadmin')
      .eq('id', userId)
      .maybeSingle();

    if (target?.is_superadmin && !actor.is_superadmin) {
      return NextResponse.json(
        { error: 'Нельзя удалить аккаунт Верховного командования' },
        { status: 403 }
      );
    }

    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Ошибка сервера' },
      { status: 500 }
    );
  }
}
