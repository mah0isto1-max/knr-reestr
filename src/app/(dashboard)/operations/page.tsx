import { createServerSupabaseClient } from '@/lib/supabase/server';
import { OperationsBoard } from '@/components/OperationsBoard';
import type {
  Formation,
  MapLayer,
  MapMarker,
  OperationOrder,
  Profile,
  Vehicle,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function OperationsPage() {
  const supabase = await createServerSupabaseClient();

  const [
    { data: operations },
    { data: profiles },
    { data: formations },
    { data: vehicles },
    { data: markers },
    { data: layers },
  ] = await Promise.all([
    supabase
      .from('operations')
      .select(
        `
          *,
          assigned_formation:formations(*),
          assigned_profile:profiles!operations_assigned_profile_id_fkey(id, minecraft_nick, callsign),
          vehicle:vehicles(id, hull_number, name, status),
          target_marker:map_markers(id, title, coord_x, coord_y, coord_z),
          creator:profiles!operations_created_by_fkey(id, minecraft_nick, callsign)
        `
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('id, minecraft_nick, callsign, rank:ranks(name, rank_order)')
      .order('minecraft_nick', { ascending: true }),
    supabase.from('formations').select('*').order('name', { ascending: true }),
    supabase
      .from('vehicles')
      .select('id, hull_number, name, status')
      .order('hull_number', { ascending: true }),
    supabase
      .from('map_markers')
      .select('id, title, category, coord_x, coord_y, coord_z, layer_id')
      .not('description', 'like', '[[PING:%')
      .order('title', { ascending: true }),
    supabase.from('map_layers').select('*').eq('dimension', 'overworld').limit(1),
  ]);

  return (
    <OperationsBoard
      initialOperations={(operations as OperationOrder[]) ?? []}
      profiles={(profiles as unknown as Profile[]) ?? []}
      formations={(formations as Formation[]) ?? []}
      vehicles={
        (vehicles as Pick<Vehicle, 'id' | 'hull_number' | 'name' | 'status'>[]) ?? []
      }
      markers={
        (markers as Pick<
          MapMarker,
          'id' | 'title' | 'category' | 'coord_x' | 'coord_y' | 'coord_z' | 'layer_id'
        >[]) ?? []
      }
      mapLayer={((layers as MapLayer[]) ?? [])[0] ?? null}
    />
  );
}
