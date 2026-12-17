import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { AuthProvider } from '@/components/AuthProvider';
import { Sidebar } from '@/components/Sidebar';
import type { Profile } from '@/types/database';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: profile }, { data: defaultSettings }] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('default_rank_settings')
      .select('permissions')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  if (!profile) {
    redirect('/pending');
  }

  const enrichedProfile: Profile = {
    ...(profile as Profile),
    default_permissions: (defaultSettings?.permissions as Profile['default_permissions']) ?? null,
  };

  return (
    <AuthProvider initialProfile={enrichedProfile}>
      <div className="min-h-screen flex flex-col mono-ambient-bg text-[#fafafa]">
        <Sidebar />
        <main className="flex-1 flex flex-col min-w-0">{children}</main>
      </div>
    </AuthProvider>
  );
}
