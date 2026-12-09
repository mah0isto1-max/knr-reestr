import { createServerSupabaseClient } from '@/lib/supabase/server';
import { MapClientWrapper } from '@/components/MapClientWrapper';
import type { MapLayer, MapMarker, Rank } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function MapPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: layers }, { data: markers }, { data: ranks }] = await Promise.all([
    supabase.from('map_layers').select('*').eq('dimension', 'overworld'),
    supabase.from('map_markers').select('*').order('updated_at', { ascending: false }),
    supabase.from('ranks').select('*').order('rank_order', { ascending: true }),
  ]);

  return (
    <MapClientWrapper
      initialLayers={(layers as MapLayer[]) ?? []}
      initialMarkers={(markers as MapMarker[]) ?? []}
      ranks={(ranks as Rank[]) ?? []}
    />
  );
}
