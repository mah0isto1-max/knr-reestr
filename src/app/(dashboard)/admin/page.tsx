import { redirect } from 'next/navigation';
import { requireViewer } from '@/lib/viewer';
import { hasAnyAdminAccess } from '@/lib/permissions';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminPanel } from '@/components/AdminPanel';
import type {
  AccessRequest,
  DiscordSettings,
  Formation,
  MapLayer,
  Profession,
  Profile,
  Rank,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  if (!hasAnyAdminAccess(await requireViewer())) redirect('/army');
  const supabase = await createServerSupabaseClient();

  const [
    { data: profiles },
    { data: ranks },
    { data: formations },
    { data: layers },
    { data: accessRequests },
    { data: discordSettings },
    { data: defaultRankSettings },
    { data: professions },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
      .order('joined_at', { ascending: false }),
    supabase.from('ranks').select('*').order('rank_order', { ascending: false }),
    supabase.from('formations').select('*').order('name', { ascending: true }),
    supabase.from('map_layers').select('*').eq('dimension', 'overworld'),
    supabase.from('access_requests').select('*').order('created_at', { ascending: false }),
    supabase.from('discord_settings').select('*').eq('id', 1).maybeSingle(),
    supabase.from('default_rank_settings').select('permissions').eq('id', 1).maybeSingle(),
    supabase.from('professions').select('*').order('name', { ascending: true }),
  ]);

  return (
    <AdminPanel
      initialProfiles={(profiles as Profile[]) ?? []}
      initialRanks={(ranks as Rank[]) ?? []}
      initialFormations={(formations as Formation[]) ?? []}
      initialLayers={(layers as MapLayer[]) ?? []}
      initialAccessRequests={(accessRequests as AccessRequest[]) ?? []}
      initialDiscordSettings={(discordSettings as DiscordSettings) ?? null}
      initialDefaultPermissions={
        (defaultRankSettings?.permissions as Partial<import('@/types/database').RankPermissions>) ??
        null
      }
      initialProfessions={(professions as Profession[]) ?? []}
    />
  );
}
