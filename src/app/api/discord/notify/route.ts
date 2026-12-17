import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { hasPermission } from '@/lib/permissions';
import { formatDiscordMention, sendDiscordNotification } from '@/lib/discord';
import type { Profile } from '@/types/database';

type NotifyEventType =
  | 'vehicle_app_created'
  | 'vehicle_app_reviewed'
  | 'grant_created'
  | 'grant_reviewed'
  | 'rank_changed'
  | 'award_issued'
  | 'test';

export async function POST(request: Request) {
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

  if (!actor) {
    return NextResponse.json({ error: 'Профиль не найден' }, { status: 403 });
  }

  const actorProfile = actor as Profile;
  const body = (await request.json().catch(() => ({}))) as {
    event?: NotifyEventType;
    targetProfileId?: string | null;
    title?: string;
    subtitle?: string;
    status?: 'approved' | 'rejected';
    kind?: 'award' | 'reprimand';
    oldRank?: string;
    newRank?: string;
    reason?: string;
  };

  const admin = createAdminClient();
  let targetProfile: { minecraft_nick: string; callsign: string; discord_id: string } | null = null;

  if (body.targetProfileId) {
    const { data } = await admin
      .from('profiles')
      .select('minecraft_nick, callsign, discord_id')
      .eq('id', body.targetProfileId)
      .maybeSingle();
    targetProfile = data;
  }

  switch (body.event) {
    case 'test': {
      if (
        !hasPermission(actorProfile, 'manage_discord') &&
        !hasPermission(actorProfile, 'manage_accounts')
      ) {
        return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
      }
      const res = await sendDiscordNotification({
        mentionCommandRole: true,
        mentionUserIds: actorProfile.discord_id ? [actorProfile.discord_id] : [],
        title: 'Тестовое уведомление КНР Реестр',
        description: `Связь с Discord Webhook работает. Инициатор: ${formatDiscordMention(actorProfile.discord_id, actorProfile.minecraft_nick)}.`,
        color: 0xffffff,
      });
      return NextResponse.json(res);
    }

    case 'vehicle_app_created': {
      const res = await sendDiscordNotification({
        mentionCommandRole: true,
        title: 'Новая заявка на регистрацию техники',
        description: `${formatDiscordMention(actorProfile.discord_id, actorProfile.minecraft_nick)} подал заявку на постановку техники на учёт.`,
        fields: [
          { name: 'Техника', value: body.title || 'Без названия', inline: true },
          ...(body.subtitle ? [{ name: 'Тип / БЗ', value: body.subtitle, inline: true }] : []),
        ],
        color: 0xe5e5e5,
      });
      return NextResponse.json(res);
    }

    case 'vehicle_app_reviewed': {
      if (
        !hasPermission(actorProfile, 'transport_approve') &&
        !hasPermission(actorProfile, 'transport_manage')
      ) {
        return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
      }
      const approved = body.status === 'approved';
      const res = await sendDiscordNotification({
        mentionUserIds: targetProfile?.discord_id ? [targetProfile.discord_id] : [],
        title: approved ? 'Заявка на технику одобрена' : 'Заявка на технику отклонена',
        description: `Техника **${body.title || '—'}** для ${formatDiscordMention(targetProfile?.discord_id, targetProfile?.minecraft_nick || 'бойца')}.`,
        fields: [
          { name: 'Решение принял', value: actorProfile.minecraft_nick, inline: true },
          ...(body.reason ? [{ name: 'Комментарий', value: body.reason, inline: false }] : []),
        ],
        color: approved ? 0xffffff : 0x52525b,
      });
      return NextResponse.json(res);
    }

    case 'grant_created': {
      const res = await sendDiscordNotification({
        mentionCommandRole: true,
        title: 'Новая заявка на грант',
        description: `${formatDiscordMention(actorProfile.discord_id, actorProfile.minecraft_nick)} подал проект на грант КНР.`,
        fields: [
          { name: 'Проект', value: body.title || 'Без названия', inline: false },
          ...(body.subtitle ? [{ name: 'Суть', value: body.subtitle, inline: false }] : []),
        ],
        color: 0xe5e5e5,
      });
      return NextResponse.json(res);
    }

    case 'grant_reviewed': {
      if (!hasPermission(actorProfile, 'grants_approve')) {
        return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
      }
      const approved = body.status === 'approved';
      const res = await sendDiscordNotification({
        mentionUserIds: targetProfile?.discord_id ? [targetProfile.discord_id] : [],
        title: approved ? 'Грант одобрен' : 'Грант отклонён',
        description: `Проект **${body.title || '—'}** (${formatDiscordMention(targetProfile?.discord_id, targetProfile?.minecraft_nick || 'автор')}).`,
        fields: [
          { name: 'Комиссия', value: actorProfile.minecraft_nick, inline: true },
          ...(body.reason ? [{ name: 'Резолюция', value: body.reason, inline: false }] : []),
        ],
        color: approved ? 0xffffff : 0x52525b,
      });
      return NextResponse.json(res);
    }

    case 'rank_changed': {
      if (!hasPermission(actorProfile, 'personnel_promote')) {
        return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
      }
      const res = await sendDiscordNotification({
        mentionUserIds: targetProfile?.discord_id ? [targetProfile.discord_id] : [],
        title: 'Изменение звания',
        description: `Бойцу ${formatDiscordMention(targetProfile?.discord_id, targetProfile?.minecraft_nick || 'бойцу')} присвоено новое звание.`,
        fields: [
          {
            name: 'Звание',
            value: `${body.oldRank || 'Без звания'} → **${body.newRank || 'Без звания'}**`,
            inline: true,
          },
          { name: 'Приказ отдал', value: actorProfile.minecraft_nick, inline: true },
          ...(body.reason ? [{ name: 'Основание', value: body.reason, inline: false }] : []),
        ],
        color: 0xffffff,
      });
      return NextResponse.json(res);
    }

    case 'award_issued': {
      if (!hasPermission(actorProfile, 'personnel_awards')) {
        return NextResponse.json({ error: 'Недостаточно прав' }, { status: 403 });
      }
      const isAward = body.kind !== 'reprimand';
      const res = await sendDiscordNotification({
        mentionUserIds: targetProfile?.discord_id ? [targetProfile.discord_id] : [],
        title: isAward ? 'Приказ: Награда' : 'Приказ: Выговор',
        description: `${formatDiscordMention(targetProfile?.discord_id, targetProfile?.minecraft_nick || 'Боец')} — **${body.title || 'Без названия'}**.`,
        fields: [
          { name: 'Выдал', value: actorProfile.minecraft_nick, inline: true },
          ...(body.reason ? [{ name: 'Основание', value: body.reason, inline: false }] : []),
        ],
        color: isAward ? 0xffffff : 0x71717a,
      });
      return NextResponse.json(res);
    }

    default:
      return NextResponse.json({ error: 'Неизвестный тип события' }, { status: 400 });
  }
}
