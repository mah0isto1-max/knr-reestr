import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { PendingAccessClient } from '@/components/PendingAccessClient';
import type { AccessRequest } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function PendingPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle();

  if (profile) {
    redirect('/');
  }

  const { data: reqRow } = await admin
    .from('access_requests')
    .select('*')
    .eq('auth_user_id', user.id)
    .maybeSingle();

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const discordUsername = String(
    meta.full_name || meta.user_name || meta.name || meta.preferred_username || ''
  ).trim();
  const discordAvatar = String(meta.avatar_url || meta.picture || '').trim();

  return (
    <PendingAccessClient
      initialRequest={(reqRow as AccessRequest) ?? null}
      discordUsername={discordUsername}
      discordAvatar={discordAvatar}
    />
  );
}
