import { createServerSupabaseClient } from '@/lib/supabase/server';
import { TransportRegistry } from '@/components/TransportRegistry';
import type {
  Formation,
  MapLayer,
  MapMarker,
  Profile,
  Vehicle,
  VehicleApplication,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function TransportPage() {
  const supabase = await createServerSupabaseClient();

  const [
    { data: vehicles },
    { data: profiles },
    { data: formations },
    { data: markers },
    { data: layers },
    appsRes,
  ] = await Promise.all([
    supabase
      .from('vehicles')
      .select(
        `
          *,
          engineer:profiles!vehicles_engineer_id_fkey(id, minecraft_nick, callsign),
          assigned_profile:profiles!vehicles_assigned_profile_id_fkey(id, minecraft_nick, callsign),
          crew_formation:formations(*),
          home_marker:map_markers(id, title, coord_x, coord_y, coord_z, layer_id)
        `
      )
      .order('updated_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('id, minecraft_nick, callsign, rank:ranks(name, rank_order)')
      .order('minecraft_nick', { ascending: true }),
    supabase.from('formations').select('*').order('name', { ascending: true }),
    supabase
      .from('map_markers')
      .select('id, title, category, coord_x, coord_y, coord_z, layer_id')
      .or('description.is.null,description.not.like.[[PING:*')
      .order('title', { ascending: true }),
    supabase.from('map_layers').select('*').eq('dimension', 'overworld').limit(1),
    supabase
      .from('vehicle_applications')
      .select(
        `
          *,
          submitter:profiles!vehicle_applications_submitted_by_fkey(id, minecraft_nick, callsign),
          reviewer:profiles!vehicle_applications_reviewed_by_fkey(id, minecraft_nick, callsign),
          crew_formation:formations(*),
          home_marker:map_markers(id, title, coord_x, coord_y, coord_z, layer_id)
        `
      )
      .order('created_at', { ascending: false }),
  ]);

  return (
    <TransportRegistry
      initialVehicles={(vehicles as Vehicle[]) ?? []}
      initialApplications={(appsRes.data as VehicleApplication[]) ?? []}
      profiles={(profiles as unknown as Profile[]) ?? []}
      formations={(formations as Formation[]) ?? []}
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
