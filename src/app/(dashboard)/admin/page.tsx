import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AdminPanel } from '@/components/AdminPanel';
import type { Formation, MapLayer, Profile, Rank } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: profiles }, { data: ranks }, { data: formations }, { data: layers }] =
    await Promise.all([
      supabase
        .from('profiles')
        .select('*, rank:ranks(*), formation:formations(*)')
        .order('joined_at', { ascending: false }),
      supabase.from('ranks').select('*').order('rank_order', { ascending: false }),
      supabase.from('formations').select('*').order('name', { ascending: true }),
      supabase.from('map_layers').select('*').eq('dimension', 'overworld'),
    ]);

  return (
    <AdminPanel
      initialProfiles={(profiles as Profile[]) ?? []}
      initialRanks={(ranks as Rank[]) ?? []}
      initialFormations={(formations as Formation[]) ?? []}
      initialLayers={(layers as MapLayer[]) ?? []}
    />
  );
}
