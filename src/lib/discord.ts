import { createAdminClient } from '@/lib/supabase/admin';

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordNotificationPayload {
  mentionUserIds?: (string | null | undefined)[];
  mentionCommandRole?: boolean;
  title: string;
  description?: string;
  fields?: DiscordEmbedField[];
  color?: number;
  footer?: string;
}

export async function getDiscordWebhookConfig(): Promise<{
  webhookUrl: string;
  commandRoleId: string;
  enabled: boolean;
}> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('discord_settings')
      .select('webhook_url, command_role_id, enabled')
      .eq('id', 1)
      .maybeSingle();

    const webhookUrl = (data?.webhook_url || process.env.DISCORD_WEBHOOK_URL || '').trim();
    const commandRoleId = (data?.command_role_id || process.env.DISCORD_COMMAND_ROLE_ID || '').trim();
    const enabled = data ? Boolean(data.enabled) : Boolean(webhookUrl);
    return { webhookUrl, commandRoleId, enabled };
  } catch {
    return {
      webhookUrl: (process.env.DISCORD_WEBHOOK_URL || '').trim(),
      commandRoleId: (process.env.DISCORD_COMMAND_ROLE_ID || '').trim(),
      enabled: Boolean(process.env.DISCORD_WEBHOOK_URL),
    };
  }
}

export function formatDiscordMention(discordId?: string | null, fallbackName?: string): string {
  const clean = (discordId || '').trim();
  if (/^\d{15,22}$/.test(clean)) {
    return fallbackName ? `<@${clean}> (${fallbackName})` : `<@${clean}>`;
  }
  return fallbackName || 'Боец';
}

export async function sendDiscordNotification(
  payload: DiscordNotificationPayload
): Promise<{ sent: boolean; error?: string }> {
  const { webhookUrl, commandRoleId, enabled } = await getDiscordWebhookConfig();
  if (!enabled || !webhookUrl) {
    return { sent: false };
  }

  const mentions: string[] = [];
  if (payload.mentionCommandRole && /^\d{15,22}$/.test(commandRoleId)) {
    mentions.push(`<@&${commandRoleId}>`);
  }

  const uniqueUserIds = Array.from(
    new Set(
      (payload.mentionUserIds ?? [])
        .map((id) => (id || '').trim())
        .filter((id) => /^\d{15,22}$/.test(id))
    )
  );
  for (const uid of uniqueUserIds) {
    mentions.push(`<@${uid}>`);
  }

  const body = {
    username: 'КНР Реестр',
    content: mentions.length > 0 ? mentions.join(' ') : undefined,
    allowed_mentions: {
      users: uniqueUserIds,
      roles:
        payload.mentionCommandRole && /^\d{15,22}$/.test(commandRoleId) ? [commandRoleId] : [],
    },
    embeds: [
      {
        title: payload.title,
        description: payload.description || undefined,
        color: payload.color ?? 0xffffff,
        fields: (payload.fields ?? [])
          .filter((f) => f.value && f.value.trim().length > 0)
          .map((f) => ({
            name: f.name,
            value: f.value.slice(0, 1000),
            inline: Boolean(f.inline),
          })),
        footer: {
          text: payload.footer || 'КНР Реестр • Орган управления',
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { sent: false, error: `Discord HTTP ${res.status}: ${errText.slice(0, 160)}` };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Ошибка отправки в Discord',
    };
  }
}
