import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PersonnelList } from '@/components/PersonnelList';
import type { Formation, Profile, Rank } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function PersonnelPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: profiles }, { data: ranks }, { data: formations }] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
      .order('joined_at', { ascending: true }),
    supabase.from('ranks').select('*').order('rank_order', { ascending: false }),
    supabase.from('formations').select('*').order('name', { ascending: true }),
  ]);

  return (
    <PersonnelList
      profiles={(profiles as Profile[]) ?? []}
      ranks={(ranks as Rank[]) ?? []}
      formations={(formations as Formation[]) ?? []}
    />
  );
}
