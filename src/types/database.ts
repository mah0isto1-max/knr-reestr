export interface RankPermissions {
  map_place_own: boolean;
  map_ping: boolean;
  map_draw: boolean;
  map_manage_plans: boolean;
  map_moderate_all: boolean;
  map_see_classified: boolean;
  map_manage_layers: boolean;
  transport_manage: boolean;
  transport_approve: boolean;
  grants_approve: boolean;
  grants_delete: boolean;
  personnel_promote: boolean;
  personnel_awards: boolean;
  personnel_edit_notes: boolean;
  manage_formations: boolean;
  manage_ranks: boolean;
  manage_accounts: boolean;
  manage_access_requests: boolean;
  manage_discord: boolean;
}

export type PermissionKey = keyof RankPermissions;

export interface Rank {
  id: string;
  name: string;
  rank_order: number;
  badge_color: string;
  description: string;
  permissions: RankPermissions;
  created_at: string;
}

export interface Profession {
  id: string;
  name: string;
  description: string;
  created_at: string;
}

export interface Formation {
  id: string;
  name: string;
  max_members: number;
  description: string;
  parent_formation_id: string | null;
  leader_id?: string | null;
  created_at: string;
}

export type PersonnelStatus = 'active' | 'reserve' | 'leave' | 'suspended';

export interface Profile {
  id: string;
  username: string;
  minecraft_nick: string;
  callsign: string;
  rank_id: string | null;
  formation_id: string | null;
  commander_id: string | null;
  deputy_id: string | null;
  status: PersonnelStatus;
  is_superadmin: boolean;
  notes: string;
  secondary_rank?: string;
  discord_id?: string;
  discord_username?: string;
  joined_at: string;
  updated_at: string;
  rank?: Rank | null;
  formation?: Formation | null;
  default_permissions?: Partial<RankPermissions> | null;
}

export interface RankHistoryEntry {
  id: string;
  profile_id: string;
  old_rank_id: string | null;
  new_rank_id: string | null;
  changed_by: string | null;
  reason: string;
  created_at: string;
  old_rank?: Rank | null;
  new_rank?: Rank | null;
  changer?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
}

export interface AwardReprimand {
  id: string;
  profile_id: string;
  kind: 'award' | 'reprimand';
  title: string;
  description: string;
  issued_by: string | null;
  is_active: boolean;
  created_at: string;
  issuer?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
}

export type MapDimension = 'overworld';

export interface MapLayer {
  id: string;
  dimension: MapDimension;
  display_name: string;
  image_url: string;
  min_x: number;
  max_x: number;
  min_z: number;
  max_z: number;
  updated_at: string;
}

export type MarkerCategory =
  | 'hq'
  | 'base'
  | 'bz'
  | 'enemy'
  | 'aa'
  | 'recon'
  | 'airfield'
  | 'resource'
  | 'other';

export interface MapMarker {
  id: string;
  layer_id: string;
  title: string;
  category: MarkerCategory;
  coord_x: number;
  coord_y: number;
  coord_z: number;
  description: string;
  color?: string;
  min_rank_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  creator?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
}

export type DrawingKind = 'arrow' | 'line' | 'polygon' | 'circle' | 'freehand';

export interface MapPlan {
  id: string;
  name: string;
  description: string;
  created_by: string | null;
  created_at: string;
}

export interface MapDrawing {
  id: string;
  layer_id: string;
  plan_id: string | null;
  kind: DrawingKind;
  label: string;
  color: string;
  dashed: boolean;
  points: [number, number][];
  created_by: string | null;
  created_at: string;
}

export type OperationPriority = 'low' | 'normal' | 'high' | 'critical';
export type OperationStatus = 'pending' | 'in_progress' | 'completed' | 'failed';

export interface OperationOrder {
  id: string;
  code: string;
  title: string;
  description: string;
  priority: OperationPriority;
  status: OperationStatus;
  assigned_formation_id: string | null;
  assigned_profile_id: string | null;
  vehicle_id: string | null;
  target_marker_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  assigned_formation?: Formation | null;
  assigned_profile?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
  vehicle?: Pick<Vehicle, 'id' | 'hull_number' | 'name' | 'status'> | null;
  target_marker?: Pick<MapMarker, 'id' | 'title' | 'coord_x' | 'coord_y' | 'coord_z'> | null;
  creator?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
}

export interface GroundTrials {
  highway_speed: string;
  offroad_speed: string;
  water_capable: boolean;
  water_speed: string;
  max_wall_height: string;
  phys_objects: string;
  crew_composition: string;
  has_solid_fuel: boolean;
  has_manual_fcs: boolean;
  alt_systems_notes: string;
  slope_capability: string;
}

export interface AirTrials {
  max_frontal_speed: string;
  wind_resistance: string;
  response_time: string;
  turn_rate: string;
  slalom_radius: string;
  stabilization: string;
  speed_limit_handling: string;
  control_survivability: string;
  spin_risk: string;
}

export type VehicleType = 'ground' | 'air' | 'sea' | 'rail';
export type VehicleStatus =
  | 'operational'
  | 'trials'
  | 'suspended_defect'
  | 'repair'
  | 'reserve'
  | 'destroyed';

export interface Vehicle {
  id: string;
  hull_number: string;
  name: string;
  type: VehicleType;
  role_bz: string;
  status: VehicleStatus;
  trial_notes: string;
  engineer_id: string | null;
  assigned_profile_id: string | null;
  crew_formation_id: string | null;
  home_marker_id: string | null;
  image_url: string;
  notes: string;
  is_museum?: boolean;
  ground_trials?: GroundTrials | null;
  air_trials?: AirTrials | null;
  created_at: string;
  updated_at: string;
  engineer?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
  assigned_profile?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
  crew_formation?: Formation | null;
  home_marker?: Pick<MapMarker, 'id' | 'title' | 'coord_x' | 'coord_y' | 'coord_z' | 'layer_id'> | null;
}

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface VehicleApplication {
  id: string;
  hull_number: string;
  name: string;
  type: VehicleType;
  role_bz: string;
  description: string;
  notes: string;
  image_url: string;
  is_museum?: boolean;
  ground_trials?: GroundTrials | null;
  air_trials?: AirTrials | null;
  crew_formation_id: string | null;
  home_marker_id: string | null;
  submitted_by: string | null;
  status: ApplicationStatus;
  review_comment: string;
  reviewed_by: string | null;
  created_at: string;
  submitter?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
  reviewer?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
  crew_formation?: Formation | null;
  home_marker?: Pick<MapMarker, 'id' | 'title' | 'coord_x' | 'coord_y' | 'coord_z' | 'layer_id'> | null;
}

export interface GrantProject {
  id: string;
  title: string;
  summary: string;
  description: string;
  requested_resources: string;
  image_url: string;
  submitted_by: string | null;
  status: ApplicationStatus;
  review_comment: string;
  reviewed_by: string | null;
  created_at: string;
  submitter?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
  reviewer?: Pick<Profile, 'id' | 'minecraft_nick' | 'callsign'> | null;
}

export interface AccessRequest {
  id: string;
  auth_user_id: string;
  discord_id: string;
  discord_username: string;
  discord_avatar: string;
  minecraft_nick: string;
  callsign: string;
  comment: string;
  status: ApplicationStatus;
  review_comment: string;
  reviewed_by: string | null;
  created_at: string;
}

export interface DiscordSettings {
  id: number;
  webhook_url: string;
  command_role_id: string;
  enabled: boolean;
  updated_at: string;
}
