import { createServerSupabaseClient } from '@/lib/supabase/server';
import { GrantsBoard } from '@/components/GrantsBoard';
import type { GrantProject } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function GrantsPage() {
  const supabase = await createServerSupabaseClient();

  const { data: grants } = await supabase
    .from('grants')
    .select(
      `
        *,
        submitter:profiles!grants_submitted_by_fkey(id, minecraft_nick, callsign),
        reviewer:profiles!grants_reviewed_by_fkey(id, minecraft_nick, callsign)
      `
    )
    .order('created_at', { ascending: false });

  return <GrantsBoard initialGrants={(grants as GrantProject[]) ?? []} />;
}
