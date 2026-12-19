import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { Profile } from '@/types/database';

// One identity per request for the desktop, registry and permission checks.
export const getViewer = cache(async (): Promise<Profile | null> => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const [{ data: profile }, { data: defaultSettings }] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
      .eq('id', user.id)
      .maybeSingle(),
    supabase.from('default_rank_settings').select('permissions').eq('id', 1).maybeSingle(),
  ]);

  if (!profile) {
    redirect('/pending');
  }

  const enrichedProfile: Profile = {
    ...(profile as Profile),
    default_permissions: (defaultSettings?.permissions as Profile['default_permissions']) ?? null,
  };

  return enrichedProfile;
});

export async function requireViewer() {
  const profile = await getViewer();
  if (!profile) redirect('/login');
  return profile;
}
