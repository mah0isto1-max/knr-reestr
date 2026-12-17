'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { Profile } from '@/types/database';

interface AuthContextValue {
  profile: Profile | null;
  loading: boolean;
  onlineUserIds: Set<string>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  profile: null,
  loading: true,
  onlineUserIds: new Set(),
  refreshProfile: async () => {},
});

export function AuthProvider({
  initialProfile,
  children,
}: {
  initialProfile: Profile | null;
  children: React.ReactNode;
}) {
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [loading, setLoading] = useState(!initialProfile);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() =>
    initialProfile?.id ? new Set([initialProfile.id]) : new Set()
  );

  // Sync whenever Server Component layout re-renders with updated rank/permissions
  useEffect(() => {
    if (initialProfile) {
      setProfile(initialProfile);
      setLoading(false);
    }
  }, [initialProfile]);

  const refreshProfile = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setProfile(null);
        return;
      }

      const [{ data }, { data: defaultSettings }] = await Promise.all([
        supabase
          .from('profiles')
          .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
          .eq('id', user.id)
          .single(),
        supabase
          .from('default_rank_settings')
          .select('permissions')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      if (data) {
        setProfile({
          ...(data as Profile),
          default_permissions:
            (defaultSettings?.permissions as Profile['default_permissions']) ?? null,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Keep rank permissions fresh when switching back to the tab
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const onFocus = () => {
      void refreshProfile();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshProfile]);

  // Global Supabase Realtime Presence: tracks who is currently online on the portal
  const currentUserId = profile?.id;
  const currentNick = profile?.minecraft_nick;

  useEffect(() => {
    if (!isSupabaseConfigured() || !currentUserId) return;
    const supabase = createClient();
    const channel = supabase.channel('knr-online-presence', {
      config: {
        presence: {
          key: currentUserId,
        },
      },
    });

    const syncOnline = () => {
      const state = channel.presenceState();
      const ids = new Set<string>(Object.keys(state));
      ids.add(currentUserId);
      setOnlineUserIds(ids);
    };

    channel
      .on('presence', { event: 'sync' }, syncOnline)
      .on('presence', { event: 'join' }, syncOnline)
      .on('presence', { event: 'leave' }, syncOnline)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: currentUserId,
            minecraft_nick: currentNick ?? '',
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, currentNick]);

  return (
    <AuthContext.Provider value={{ profile, loading, onlineUserIds, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
