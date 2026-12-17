import { notFound } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { PersonnelDossier } from '@/components/PersonnelDossier';
import type {
  AwardReprimand,
  Formation,
  Profession,
  Profile,
  Rank,
  RankHistoryEntry,
  Vehicle,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function PersonnelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const { data: target } = await supabase
    .from('profiles')
    .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
    .eq('id', id)
    .maybeSingle();

  if (!target) {
    notFound();
  }

  const [
    { data: allProfiles },
    { data: ranks },
    { data: formations },
    { data: history },
    { data: awards },
    { data: vehicles },
    { data: professions },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, username, minecraft_nick, callsign, rank:ranks(name, rank_order)')
      .order('minecraft_nick', { ascending: true }),
    supabase.from('ranks').select('*').order('rank_order', { ascending: false }),
    supabase.from('formations').select('*').order('name', { ascending: true }),
    supabase
      .from('rank_history')
      .select(
        '*, old_rank:ranks!rank_history_old_rank_id_fkey(*), new_rank:ranks!rank_history_new_rank_id_fkey(*), changer:profiles!rank_history_changed_by_fkey(id, minecraft_nick, callsign)'
      )
      .eq('profile_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('awards_reprimands')
      .select('*, issuer:profiles!awards_reprimands_issued_by_fkey(id, minecraft_nick, callsign)')
      .eq('profile_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('vehicles')
      .select('*')
      .or(
        target.formation_id
          ? `assigned_profile_id.eq.${id},engineer_id.eq.${id},crew_formation_id.eq.${target.formation_id}`
          : `assigned_profile_id.eq.${id},engineer_id.eq.${id}`
      )
      .order('updated_at', { ascending: false }),
    supabase.from('professions').select('*').order('name', { ascending: true }),
  ]);

  return (
    <PersonnelDossier
      target={target as Profile}
      allProfiles={(allProfiles as unknown as Profile[]) ?? []}
      ranks={(ranks as Rank[]) ?? []}
      formations={(formations as Formation[]) ?? []}
      professions={(professions as Profession[]) ?? []}
      history={(history as RankHistoryEntry[]) ?? []}
      awards={(awards as AwardReprimand[]) ?? []}
      vehicles={(vehicles as Vehicle[]) ?? []}
    />
  );
}
