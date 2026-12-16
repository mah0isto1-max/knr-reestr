import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { hasPermission } from '@/lib/permissions';
import { formatDiscordMention, sendDiscordNotification } from '@/lib/discord';
import type { Profile } from '@/types/database';

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Необходима авторизация' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    minecraft_nick?: string;
    callsign?: string;
    comment?: string;
  };

  const mcNick = (body.minecraft_nick || '').trim();
  const callsign = (body.callsign || '').trim();
  const comment = (body.comment || '').trim();

  if (!mcNick || mcNick.length < 2) {
    return NextResponse.json({ error: 'Укажите корректный ник Minecraft' }, { status: 400 });
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const discordId = String(meta.provider_id || meta.sub || '').trim();
  const discordUsername = String(
    meta.full_name || meta.user_name || meta.name || meta.preferred_username || ''
  ).trim();
  const discordAvatar = String(meta.avatar_url || meta.picture || '').trim();

  const admin = createAdminClient();

  const { data: existingProfile } = await admin
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle();

  if (existingProfile) {
    return NextResponse.json({ error: 'У вас уже есть одобренный доступ' }, { status: 409 });
  }

  const { data, error } = await admin
    .from('access_requests')
    .upsert(
      {
        auth_user_id: user.id,
        discord_id: discordId,
        discord_username: discordUsername,
        discord_avatar: discordAvatar,
        minecraft_nick: mcNick,
        callsign,
        comment,
        status: 'pending',
        review_comment: '',
      },
      { onConflict: 'auth_user_id' }
    )
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await sendDiscordNotification({
    mentionCommandRole: true,
    mentionUserIds: discordId ? [discordId] : [],
    title: 'Новая заявка на доступ в КНР Реестр',
    description: `Боец ${formatDiscordMention(discordId, discordUsername || mcNick)} запросил доступ через Discord.`,
    fields: [
      { name: 'Ник Minecraft', value: mcNick, inline: true },
      ...(callsign ? [{ name: 'Позывной', value: callsign, inline: true }] : []),
      ...(comment ? [{ name: 'Комментарий', value: comment, inline: false }] : []),
    ],
    color: 0xe5e5e5,
  });

  return NextResponse.json({ request: data });
}

export async function PATCH(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Необходима авторизация' }, { status: 401 });
  }

  const { data: actor } = await supabase
    .from('profiles')
    .select('*, rank:ranks(*)')
    .eq('id', user.id)
    .maybeSingle();

  if (
    !actor ||
    (!hasPermission(actor as Profile, 'manage_access_requests') &&
      !hasPermission(actor as Profile, 'manage_accounts'))
  ) {
    return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    action?: 'approve' | 'reject';
    rank_id?: string | null;
    review_comment?: string;
  };

  if (!body.id || (body.action !== 'approve' && body.action !== 'reject')) {
    return NextResponse.json({ error: 'Некорректные параметры запроса' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: reqRow, error: fetchErr } = await admin
    .from('access_requests')
    .select('*')
    .eq('id', body.id)
    .single();

  if (fetchErr || !reqRow) {
    return NextResponse.json({ error: 'Заявка не найдена' }, { status: 404 });
  }

  const reviewComment = (body.review_comment || '').trim();

  if (body.action === 'approve') {
    // Build a unique lowercase username from minecraft_nick
    const baseUsername =
      reqRow.minecraft_nick
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 24) || `user_${reqRow.auth_user_id.slice(0, 6)}`;

    let finalUsername = baseUsername;
    const { data: conflict } = await admin
      .from('profiles')
      .select('id')
      .eq('username', finalUsername)
      .maybeSingle();
    if (conflict) {
      finalUsername = `${baseUsername}_${Math.floor(100 + Math.random() * 900)}`;
    }

    const { error: profErr } = await admin.from('profiles').upsert(
      {
        id: reqRow.auth_user_id,
        username: finalUsername,
        minecraft_nick: reqRow.minecraft_nick,
        callsign: reqRow.callsign || '',
        rank_id: body.rank_id || null,
        status: 'active',
        is_superadmin: false,
        discord_id: reqRow.discord_id || '',
        discord_username: reqRow.discord_username || '',
      },
      { onConflict: 'id' }
    );

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }

    await admin
      .from('access_requests')
      .update({
        status: 'approved',
        review_comment: reviewComment,
        reviewed_by: actor.id,
      })
      .eq('id', reqRow.id);

    await sendDiscordNotification({
      mentionUserIds: reqRow.discord_id ? [reqRow.discord_id] : [],
      title: 'Заявка на доступ одобрена',
      description: `${formatDiscordMention(reqRow.discord_id, reqRow.minecraft_nick)} принят в КНР Реестр.`,
      fields: [
        { name: 'Ник Minecraft', value: reqRow.minecraft_nick, inline: true },
        { name: 'Одобрил', value: (actor as Profile).minecraft_nick, inline: true },
        ...(reviewComment ? [{ name: 'Комментарий', value: reviewComment, inline: false }] : []),
      ],
      color: 0xffffff,
    });

    return NextResponse.json({ ok: true, status: 'approved' });
  }

  // Reject
  await admin
    .from('access_requests')
    .update({
      status: 'rejected',
      review_comment: reviewComment,
      reviewed_by: actor.id,
    })
    .eq('id', reqRow.id);

  await sendDiscordNotification({
    mentionUserIds: reqRow.discord_id ? [reqRow.discord_id] : [],
    title: 'Заявка на доступ отклонена',
    description: `Заявка ${formatDiscordMention(reqRow.discord_id, reqRow.minecraft_nick)} отклонена.`,
    fields: [
      { name: 'Рассмотрел', value: (actor as Profile).minecraft_nick, inline: true },
      ...(reviewComment ? [{ name: 'Причина', value: reviewComment, inline: false }] : []),
    ],
    color: 0x52525b,
  });

  return NextResponse.json({ ok: true, status: 'rejected' });
}
