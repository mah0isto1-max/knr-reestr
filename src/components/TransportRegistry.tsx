'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  Plus,
  Search,
  MapPin,
  Edit3,
  Trash2,
  X,
  Upload,
  Eye,
  FilePlus2,
  SearchX,
  Check,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { hasPermission } from '@/lib/permissions';
import { VEHICLE_STATUS_META, VEHICLE_TYPE_META } from '@/lib/constants';
import { VehicleTypeIcon } from '@/components/Icons';
import { PlayerPicker, type PickablePlayer } from '@/components/PlayerPicker';
import { CustomSelect } from '@/components/CustomSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { PickableMarker } from '@/components/MapBasePickerModal';
import type {
  AirTrials,
  Formation,
  GroundTrials,
  MapLayer,
  Vehicle,
  VehicleApplication,
  VehicleStatus,
  VehicleType,
} from '@/types/database';

const EMPTY_GROUND_TRIALS: GroundTrials = {
  highway_speed: '',
  offroad_speed: '',
  water_capable: false,
  water_speed: '',
  max_wall_height: '',
  phys_objects: '',
  crew_composition: '',
  has_solid_fuel: false,
  has_manual_fcs: false,
  alt_systems_notes: '',
  slope_capability: '',
};

function hasAnyGroundTrials(gt?: GroundTrials | null): boolean {
  if (!gt) return false;
  return Boolean(
    gt.highway_speed ||
      gt.offroad_speed ||
      gt.water_capable ||
      gt.water_speed ||
      gt.max_wall_height ||
      gt.phys_objects ||
      gt.crew_composition ||
      gt.has_solid_fuel ||
      gt.has_manual_fcs ||
      gt.alt_systems_notes ||
      gt.slope_capability
  );
}

const EMPTY_AIR_TRIALS: AirTrials = {
  max_frontal_speed: '',
  wind_resistance: '',
  response_time: '',
  turn_rate: '',
  slalom_radius: '',
  stabilization: '',
  speed_limit_handling: '',
  control_survivability: '',
  spin_risk: '',
};

function hasAnyAirTrials(at?: AirTrials | null): boolean {
  if (!at) return false;
  return Boolean(
    at.max_frontal_speed ||
      at.wind_resistance ||
      at.response_time ||
      at.turn_rate ||
      at.slalom_radius ||
      at.stabilization ||
      at.speed_limit_handling ||
      at.control_survivability ||
      at.spin_risk
  );
}

const MapBasePickerModal = dynamic(
  () => import('@/components/MapBasePickerModal').then((m) => m.MapBasePickerModal),
  { ssr: false }
);

function parseVehicleImages(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
      }
    } catch {
      // Fallback to single URL
    }
  }
  return [trimmed];
}

function serializeVehicleImages(urls: string[]): string {
  const clean = urls.map((u) => u.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  return JSON.stringify(clean);
}

interface TransportRegistryProps {
  initialVehicles: Vehicle[];
  initialApplications: VehicleApplication[];
  profiles: PickablePlayer[];
  formations: Formation[];
  markers: PickableMarker[];
  mapLayer: MapLayer | null;
}

export function TransportRegistry({
  initialVehicles,
  initialApplications,
  profiles,
  formations,
  markers,
  mapLayer,
}: TransportRegistryProps) {
  const router = useRouter();
  const { profile: actor } = useAuth();
  const canManage = hasPermission(actor, 'transport_manage');
  const canApprove =
    hasPermission(actor, 'transport_approve') || hasPermission(actor, 'transport_manage');

  const [viewTab, setViewTab] = useState<'registry' | 'museum' | 'applications'>('registry');
  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);
  const [applications, setApplications] =
    useState<VehicleApplication[]>(initialApplications);

  // Always load fresh vehicles & applications on mount so Next.js client cache never hides newly added items
  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    async function loadFresh() {
      const [{ data: freshVehicles }, { data: freshApps }] = await Promise.all([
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
      if (cancelled) return;
      if (freshVehicles) setVehicles(freshVehicles as Vehicle[]);
      if (freshApps) setApplications(freshApps as VehicleApplication[]);
    }
    void loadFresh();
    return () => {
      cancelled = true;
    };
  }, []);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [notice, setNotice] = useState<string | null>(null);

  // Detail viewer modal (available to ANY KNR member)
  const [viewingVehicle, setViewingVehicle] = useState<Vehicle | null>(null);
  const [detailPhotoIdx, setDetailPhotoIdx] = useState(0);
  const [cardPhotoIdx, setCardPhotoIdx] = useState<Record<string, number>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Create/Edit vehicle or Submit Application modal
  const [editorMode, setEditorMode] = useState<'vehicle' | 'application' | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
  const [rejectTarget, setRejectTarget] = useState<VehicleApplication | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [hullNumber, setHullNumber] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<VehicleType>('ground');
  const [roleBz, setRoleBz] = useState('');
  const [status, setStatus] = useState<VehicleStatus>('trials');
  const [trialNotes, setTrialNotes] = useState('');
  const [engineerId, setEngineerId] = useState('');
  const [assignedProfileId, setAssignedProfileId] = useState('');
  const [crewFormationId, setCrewFormationId] = useState('');
  const [homeMarkerId, setHomeMarkerId] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [notes, setNotes] = useState('');
  const [isMuseum, setIsMuseum] = useState(false);
  const [groundTrials, setGroundTrials] = useState<GroundTrials>(EMPTY_GROUND_TRIALS);
  const [airTrials, setAirTrials] = useState<AirTrials>(EMPTY_AIR_TRIALS);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const registryVehicles = useMemo(
    () => vehicles.filter((v) => !v.is_museum),
    [vehicles]
  );
  const museumVehicles = useMemo(
    () => vehicles.filter((v) => Boolean(v.is_museum)),
    [vehicles]
  );
  const pendingApplications = useMemo(
    () => applications.filter((a) => a.status === 'pending'),
    [applications]
  );
  const pendingCount = pendingApplications.length;

  const filtered = useMemo(() => {
    const source = viewTab === 'museum' ? museumVehicles : registryVehicles;
    const q = search.trim().toLowerCase();
    return source.filter((v) => {
      if (typeFilter !== 'all' && v.type !== typeFilter) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (q) {
        const hay =
          `${v.hull_number} ${v.name} ${v.role_bz ?? ''} ${v.trial_notes ?? ''} ${v.notes ?? ''} ${v.engineer?.minecraft_nick ?? ''} ${v.assigned_profile?.minecraft_nick ?? ''} ${v.crew_formation?.name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [viewTab, registryVehicles, museumVehicles, search, typeFilter, statusFilter]);

  function flashNotice(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(null), 4000);
  }

  function resetForm() {
    setEditingId(null);
    setHullNumber('');
    setName('');
    setType('ground');
    setRoleBz('');
    setStatus('trials');
    setTrialNotes('');
    setEngineerId('');
    setAssignedProfileId('');
    setCrewFormationId('');
    setHomeMarkerId('');
    setImageUrls([]);
    setImageUrlInput('');
    setNotes('');
    setIsMuseum(viewTab === 'museum');
    setGroundTrials(EMPTY_GROUND_TRIALS);
    setAirTrials(EMPTY_AIR_TRIALS);
    setError(null);
  }

  function openCreateVehicleModal() {
    resetForm();
    setEditorMode('vehicle');
  }

  function openApplicationModal() {
    resetForm();
    setEditorMode('application');
  }

  function openEditModal(v: Vehicle) {
    setEditingId(v.id);
    setHullNumber(v.hull_number);
    setName(v.name);
    setType(v.type);
    setRoleBz(v.role_bz || '');
    setStatus(v.status);
    setTrialNotes(v.trial_notes || '');
    setEngineerId(v.engineer_id || '');
    setAssignedProfileId(v.assigned_profile_id || '');
    setCrewFormationId(v.crew_formation_id || '');
    setHomeMarkerId(v.home_marker_id || '');
    setImageUrls(parseVehicleImages(v.image_url));
    setImageUrlInput('');
    setNotes(v.notes || '');
    setIsMuseum(Boolean(v.is_museum));
    setGroundTrials({ ...EMPTY_GROUND_TRIALS, ...(v.ground_trials ?? {}) });
    setAirTrials({ ...EMPTY_AIR_TRIALS, ...(v.air_trials ?? {}) });
    setError(null);
    setEditorMode('vehicle');
  }

  function openVehicleDetails(v: Vehicle) {
    setDetailPhotoIdx(0);
    setViewingVehicle(v);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setUploading(true);
    setError(null);

    try {
      const supabase = createClient();
      const uploaded: string[] = [];
      for (const file of files) {
        const ext = file.name.split('.').pop() || 'png';
        const path = `vehicles/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('knr-media')
          .upload(path, file, { upsert: true });

        if (upErr) {
          setError(`Ошибка загрузки фото: ${upErr.message}`);
          break;
        }

        const { data: pub } = supabase.storage.from('knr-media').getPublicUrl(path);
        uploaded.push(pub.publicUrl);
      }
      if (uploaded.length > 0) {
        setImageUrls((prev) => [...prev, ...uploaded]);
      }
    } finally {
      e.target.value = '';
      setUploading(false);
    }
  }

  function handleAddImageUrl() {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    setImageUrls((prev) => [...prev, trimmed]);
    setImageUrlInput('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!hullNumber.trim() || !name.trim()) return;
    setSaving(true);
    setError(null);

    try {
      const supabase = createClient();

      const serializedImages = serializeVehicleImages(
        imageUrlInput.trim() ? [...imageUrls, imageUrlInput.trim()] : imageUrls
      );
      const trialsPayload =
        type === 'ground' && hasAnyGroundTrials(groundTrials) ? groundTrials : null;
      const airTrialsPayload =
        type === 'air' && hasAnyAirTrials(airTrials) ? airTrials : null;

      if (editorMode === 'application') {
        const { data, error: appErr } = await supabase
          .from('vehicle_applications')
          .insert({
            hull_number: hullNumber.trim().toUpperCase(),
            name: name.trim(),
            type,
            role_bz: roleBz.trim(),
            description: trialNotes.trim(),
            notes: notes.trim(),
            image_url: serializedImages,
            is_museum: isMuseum,
            ground_trials: trialsPayload,
            air_trials: airTrialsPayload,
            crew_formation_id: crewFormationId || null,
            home_marker_id: homeMarkerId || null,
            submitted_by: actor?.id ?? null,
            status: 'pending',
          })
          .select(
            `
              *,
              submitter:profiles!vehicle_applications_submitted_by_fkey(id, minecraft_nick, callsign),
              reviewer:profiles!vehicle_applications_reviewed_by_fkey(id, minecraft_nick, callsign),
              crew_formation:formations(*),
              home_marker:map_markers(id, title, coord_x, coord_y, coord_z, layer_id)
            `
          )
          .single();

        if (appErr) {
          setError(
            appErr.message.includes('vehicle_applications')
              ? 'Таблица заявок ещё не создана в Supabase — выполните supabase/migration_applications.sql.'
              : appErr.message
          );
          return;
        }
        if (data) {
          setApplications((prev) => [data as VehicleApplication, ...prev]);
        }
        setEditorMode(null);
        setViewTab('applications');
        flashNotice('Заявка на регистрацию техники отправлена на рассмотрение.');
        void fetch('/api/discord/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'vehicle_app_created',
            title: `${hullNumber.trim().toUpperCase()} — ${name.trim()}`,
            subtitle: `${VEHICLE_TYPE_META[type].label}${roleBz.trim() ? ` · ${roleBz.trim()}` : ''}`,
          }),
        });
        router.refresh();
        return;
      }

      const payload = {
        hull_number: hullNumber.trim().toUpperCase(),
        name: name.trim(),
        type,
        role_bz: roleBz.trim(),
        status,
        trial_notes: trialNotes.trim(),
        engineer_id: engineerId || null,
        assigned_profile_id: assignedProfileId || null,
        crew_formation_id: crewFormationId || null,
        home_marker_id: homeMarkerId || null,
        image_url: serializedImages,
        notes: notes.trim(),
        is_museum: isMuseum,
        ground_trials: trialsPayload,
        air_trials: airTrialsPayload,
        updated_at: new Date().toISOString(),
      };

      const selectQuery = `
        *,
        engineer:profiles!vehicles_engineer_id_fkey(id, minecraft_nick, callsign),
        assigned_profile:profiles!vehicles_assigned_profile_id_fkey(id, minecraft_nick, callsign),
        crew_formation:formations(*),
        home_marker:map_markers(id, title, coord_x, coord_y, coord_z, layer_id)
      `;

      if (editingId) {
        const { data, error: updErr } = await supabase
          .from('vehicles')
          .update(payload)
          .eq('id', editingId)
          .select(selectQuery)
          .single();

        if (updErr) {
          setError(updErr.message);
          return;
        }
        if (data) {
          setVehicles((prev) =>
            prev.map((v) => (v.id === editingId ? (data as Vehicle) : v))
          );
        }
      } else {
        const { data, error: insErr } = await supabase
          .from('vehicles')
          .insert(payload)
          .select(selectQuery)
          .single();

        if (insErr) {
          setError(insErr.message);
          return;
        }
        if (data) {
          setVehicles((prev) => [data as Vehicle, ...prev]);
        }
      }

      setEditorMode(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleApproveApplication(app: VehicleApplication) {
    const supabase = createClient();

    // 1. Create vehicle in registry
    const { data: createdVehicle, error: vehErr } = await supabase
      .from('vehicles')
      .insert({
        hull_number: app.hull_number,
        name: app.name,
        type: app.type,
        role_bz: app.role_bz || '',
        status: 'operational',
        trial_notes: app.description || '',
        notes: app.notes || '',
        image_url: app.image_url || '',
        is_museum: Boolean(app.is_museum),
        ground_trials: app.ground_trials ?? null,
        air_trials: app.air_trials ?? null,
        assigned_profile_id: app.submitted_by || null,
        crew_formation_id: app.crew_formation_id || null,
        home_marker_id: app.home_marker_id || null,
        updated_at: new Date().toISOString(),
      })
      .select(
        `
          *,
          engineer:profiles!vehicles_engineer_id_fkey(id, minecraft_nick, callsign),
          assigned_profile:profiles!vehicles_assigned_profile_id_fkey(id, minecraft_nick, callsign),
          crew_formation:formations(*),
          home_marker:map_markers(id, title, coord_x, coord_y, coord_z, layer_id)
        `
      )
      .single();

    if (vehErr) {
      flashNotice(`Не удалось зарегистрировать технику: ${vehErr.message}`);
      return;
    }

    // 2. Remove approved application from pending queue
    await supabase.from('vehicle_applications').delete().eq('id', app.id);

    if (createdVehicle) {
      setVehicles((prev) => [createdVehicle as Vehicle, ...prev]);
    }
    setApplications((prev) => prev.filter((a) => a.id !== app.id));
    flashNotice(
      `Заявка «${app.hull_number} ${app.name}» одобрена и перенесена в ${
        app.is_museum ? 'Музей' : 'Реестр'
      }.`
    );
    void fetch('/api/discord/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'vehicle_app_reviewed',
        status: 'approved',
        targetProfileId: app.submitted_by,
        title: `${app.hull_number} ${app.name}`,
        reason: app.is_museum ? 'Одобрено и добавлено в Музей' : 'Одобрено и внесено в Реестр',
      }),
    });
    router.refresh();
  }

  async function confirmRejectApplication(reason?: string) {
    if (!rejectTarget) return;
    const app = rejectTarget;
    setRejectTarget(null);

    const supabase = createClient();
    const { error: delErr } = await supabase
      .from('vehicle_applications')
      .delete()
      .eq('id', app.id);

    if (!delErr) {
      setApplications((prev) => prev.filter((a) => a.id !== app.id));
      flashNotice(`Заявка «${app.hull_number}» отклонена и удалена.`);
      void fetch('/api/discord/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'vehicle_app_reviewed',
          status: 'rejected',
          targetProfileId: app.submitted_by,
          title: `${app.hull_number} ${app.name}`,
          reason: (reason || '').trim() || 'Отклонено командованием',
        }),
      });
      router.refresh();
    }
  }

  async function confirmDeleteVehicle() {
    if (!deleteTarget) return;
    const v = deleteTarget;
    setDeleteTarget(null);
    const supabase = createClient();
    const { error: delErr } = await supabase.from('vehicles').delete().eq('id', v.id);
    if (!delErr) {
      setVehicles((prev) => prev.filter((item) => item.id !== v.id));
      router.refresh();
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="eyebrow">
            Техника и экипажи
          </div>
          <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-ink">
            Реестр транспорта
          </h1>
          <p className="text-xs text-muted">
            Подавайте заявку после завершения постройки.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openApplicationModal}
            className="btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-xs tracking-wide cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" /> Подать заявку
          </button>

          {canManage && (
            <button
              type="button"
              onClick={openCreateVehicleModal}
              className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs tracking-wide cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Добавить технику
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-ink/[0.06] border border-ink/20 text-xs font-mono text-ink">
          {notice}
        </div>
      )}

      {/* Registry / Museum / Applications Switcher */}
      <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-ink/[0.04] border border-ink/[0.08]">
        <button
          type="button"
          onClick={() => setViewTab('registry')}
          className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
            viewTab === 'registry' ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'
          }`}
        >
          Реестр ({registryVehicles.length})
        </button>
        <button
          type="button"
          onClick={() => setViewTab('museum')}
          className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
            viewTab === 'museum' ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'
          }`}
        >
          Музей ({museumVehicles.length})
        </button>
        <button
          type="button"
          onClick={() => setViewTab('applications')}
          className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
            viewTab === 'applications'
              ? 'bg-accent text-on-accent'
              : 'text-muted hover:text-ink'
          }`}
        >
          <span>Заявки</span>
          {pendingCount > 0 && (
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                viewTab === 'applications'
                  ? 'bg-base text-ink'
                  : 'bg-accent text-on-accent font-semibold'
              }`}
            >
              {pendingCount}
            </span>
          )}
        </button>
      </div>

      {viewTab === 'registry' || viewTab === 'museum' ? (
        <>
          {viewTab === 'museum' && (
            <div className="p-3.5 rounded-xl bg-ink/[0.025] border border-ink/[0.08] text-xs text-muted">
              Музей техники КНР — существующие проекты и образцы, которые ещё не построены в мире.
            </div>
          )}
          {/* Filters */}
          <div className="panel p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Поиск техники"
                placeholder="Борт, модель, экипаж, задача..."
                className="tactical-input w-full pl-9"
              />
            </div>

            <CustomSelect
              value={typeFilter}
              onChange={setTypeFilter}
              options={[
                { value: 'all', label: 'Все типы техники' },
                ...(Object.keys(VEHICLE_TYPE_META) as VehicleType[]).map((t) => ({
                  value: t,
                  label: VEHICLE_TYPE_META[t].label,
                })),
              ]}
            />

            <CustomSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: 'Любой статус допуска' },
                ...(Object.keys(VEHICLE_STATUS_META) as VehicleStatus[]).map((s) => ({
                  value: s,
                  label: VEHICLE_STATUS_META[s].label,
                })),
              ]}
            />
          </div>

          {/* Cards Grid */}
          {filtered.length === 0 ? (
            <div className="panel empty-state">
              <SearchX />
              <p>Техника не найдена</p>
              {(search || typeFilter !== 'all' || statusFilter !== 'all') && (
                <button type="button" className="text-accent hover:underline"
                  onClick={() => { setSearch(''); setTypeFilter('all'); setStatusFilter('all'); }}>
                  Сбросить фильтры
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filtered.map((v) => {
                const st = VEHICLE_STATUS_META[v.status] ?? VEHICLE_STATUS_META.reserve;
                const tp = VEHICLE_TYPE_META[v.type] ?? VEHICLE_TYPE_META.ground;
                const isOperational = v.status === 'operational';
                const isDefect = v.status === 'suspended_defect';
                const photos = parseVehicleImages(v.image_url);
                const curIdx = Math.min(cardPhotoIdx[v.id] ?? 0, Math.max(0, photos.length - 1));
                const currentPhoto = photos[curIdx] ?? '';

                return (
                  <div
                    key={v.id}
                    className="registry-card panel overflow-hidden flex flex-col hover:border-ink/20 transition-colors"
                  >
                    <div className="h-52 bg-base border-b border-ink/[0.08] relative flex items-center justify-center overflow-hidden mono-hatch-subtle w-full group">
                      <button
                        type="button"
                        onClick={() => openVehicleDetails(v)}
                        className="w-full h-full flex items-center justify-center p-2 cursor-pointer"
                      >
                        {currentPhoto ? (
                          <img
                            src={currentPhoto}
                            alt={v.name}
                            className="max-w-full max-h-full w-auto h-auto object-contain rounded-md transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="vehicle-silhouette">
                            <VehicleTypeIcon type={v.type} className="w-16 h-16 text-accent" />
                            <span className="font-mono text-[10px] uppercase tracking-[0.16em]">
                              {tp.code} • Нет снимка
                            </span>
                          </div>
                        )}
                      </button>

                      {photos.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCardPhotoIdx((prev) => ({
                                ...prev,
                                [v.id]: (curIdx - 1 + photos.length) % photos.length,
                              }));
                            }}
                            className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/75 border border-white/15 text-white flex items-center justify-center hover:bg-accent hover:text-on-accent transition-colors cursor-pointer"
                            aria-label="Предыдущее фото"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCardPhotoIdx((prev) => ({
                                ...prev,
                                [v.id]: (curIdx + 1) % photos.length,
                              }));
                            }}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/75 border border-white/15 text-white flex items-center justify-center hover:bg-accent hover:text-on-accent transition-colors cursor-pointer"
                            aria-label="Следующее фото"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                          <span className="absolute bottom-2.5 right-3 px-2 py-0.5 rounded-full bg-black/80 border border-white/15 font-mono text-[10px] text-white">
                            {curIdx + 1} / {photos.length}
                          </span>
                        </>
                      )}

                      <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-black/80 border border-white/15 font-mono text-[11px] text-white backdrop-blur-xs pointer-events-none">
                        {v.hull_number}
                      </span>

                      <span
                        className={`absolute top-3 right-3 px-2.5 py-0.5 rounded-full font-mono text-[10px] backdrop-blur-xs pointer-events-none ${
                          isOperational
                            ? 'bg-good text-base font-semibold'
                            : isDefect
                            ? 'bg-bad text-base font-semibold'
                            : 'bg-black/75 text-white border border-white/15'
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>

                    <div className="p-5 flex-1 flex flex-col space-y-3.5">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
                          {tp.code} {v.role_bz ? `• ${v.role_bz}` : ''}
                        </div>
                        <button
                          type="button"
                          onClick={() => openVehicleDetails(v)}
                          className="text-left text-base font-medium text-ink hover:text-soft mt-1 tracking-[-0.01em] cursor-pointer"
                        >
                          {v.name}
                        </button>
                      </div>

                      {v.type === 'ground' && hasAnyGroundTrials(v.ground_trials) && v.ground_trials && (
                        <div className="p-2.5 rounded-xl bg-ink/[0.025] border border-ink/[0.08] space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[9px] font-mono uppercase tracking-[0.14em]">
                            <span className="text-muted">Испытания</span>
                            <span
                              className={
                                v.ground_trials.has_solid_fuel && v.ground_trials.has_manual_fcs
                                  ? 'text-ink font-semibold'
                                  : 'text-muted'
                              }
                            >
                              {v.ground_trials.has_solid_fuel && v.ground_trials.has_manual_fcs
                                ? '✓ Допуск'
                                : '! Неполные агрегаты'}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-soft">
                            {v.ground_trials.highway_speed && (
                              <span>Шоссе: {v.ground_trials.highway_speed}</span>
                            )}
                            {v.ground_trials.offroad_speed && (
                              <span>Пересеч.: {v.ground_trials.offroad_speed}</span>
                            )}
                            {v.ground_trials.max_wall_height && (
                              <span>Стена: {v.ground_trials.max_wall_height}</span>
                            )}
                          </div>
                        </div>
                      )}

                      {v.type === 'air' && hasAnyAirTrials(v.air_trials) && v.air_trials && (
                        <div className="p-2.5 rounded-xl bg-ink/[0.025] border border-ink/[0.08] space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[9px] font-mono uppercase tracking-[0.14em]">
                            <span className="text-muted">Лётные испытания</span>
                            <span className="text-ink font-semibold">Протокол заполнен</span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-soft">
                            {v.air_trials.max_frontal_speed && (
                              <span>Скорость: {v.air_trials.max_frontal_speed}</span>
                            )}
                            {v.air_trials.wind_resistance && (
                              <span>Ветер: {v.air_trials.wind_resistance}</span>
                            )}
                            {v.air_trials.turn_rate && (
                              <span>Вираж: {v.air_trials.turn_rate}</span>
                            )}
                          </div>
                        </div>
                      )}

                      {v.trial_notes && (
                        <div className="p-3 rounded-xl text-xs leading-relaxed border bg-ink/[0.02] border-ink/[0.08] text-soft line-clamp-3">
                          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted mb-1">
                            Описание
                          </div>
                          {v.trial_notes}
                        </div>
                      )}

                      {v.notes && (
                        <div className="p-3 rounded-xl text-xs leading-relaxed border bg-ink/[0.015] border-ink/[0.06] text-muted line-clamp-2">
                          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted mb-1">
                            Заметки
                          </div>
                          {v.notes}
                        </div>
                      )}

                      <div className="mt-auto pt-3.5 border-t border-ink/[0.07] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openVehicleDetails(v)}
                          className="inline-flex items-center gap-1.5 text-xs font-mono text-soft hover:text-ink transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> Подробнее
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {v.home_marker && (
                            <Link
                              href={`/map?marker=${v.home_marker.id}`}
                              className="p-1.5 rounded-lg bg-ink/[0.05] hover:bg-accent hover:text-on-accent text-soft transition-colors"
                              title={`База: ${v.home_marker.title}`}
                            >
                              <MapPin className="w-3.5 h-3.5" />
                            </Link>
                          )}
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(v)}
                                className="p-1.5 rounded-lg bg-ink/[0.05] hover:bg-accent hover:text-on-accent text-soft transition-colors cursor-pointer"
                                title="Редактировать"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(v)}
                                className="p-1.5 rounded-lg bg-ink/[0.05] hover:bg-accent hover:text-on-accent text-muted transition-colors cursor-pointer"
                                title="Удалить"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* APPLICATIONS TAB */
        <div className="space-y-4">
          {pendingApplications.length === 0 ? (
            <div className="panel p-14 text-center space-y-3">
              <div className="text-xs font-mono text-muted">
                Ожидающих заявок на регистрацию транспорта нет.
              </div>
              <button
                type="button"
                onClick={openApplicationModal}
                className="btn-primary px-4 py-2 text-xs cursor-pointer"
              >
                Подать заявку
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {pendingApplications.map((app) => {
                const tp = VEHICLE_TYPE_META[app.type] ?? VEHICLE_TYPE_META.ground;
                const isPending = app.status === 'pending';
                const isApproved = app.status === 'approved';

                return (
                  <div key={app.id} className="panel p-5 space-y-4 flex flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-ink/[0.05] border border-ink/10 flex items-center justify-center text-ink shrink-0">
                          <VehicleTypeIcon type={app.type} className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-mono text-muted flex items-center gap-1.5">
                            <span>
                              {app.hull_number} · {tp.label}
                            </span>
                            {app.is_museum && (
                              <span className="px-1.5 py-0.5 rounded bg-ink/10 text-ink text-[9px] uppercase">
                                Музей
                              </span>
                            )}
                          </div>
                          <div className="text-base font-medium text-ink truncate">
                            {app.name}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] shrink-0 ${
                          isPending
                            ? 'bg-accent text-on-accent font-semibold'
                            : isApproved
                            ? 'bg-ink/[0.1] text-ink border border-ink/25'
                            : 'bg-ink/[0.04] text-muted border border-ink/10'
                        }`}
                      >
                        {isPending
                          ? 'На рассмотрении'
                          : isApproved
                          ? 'Одобрена'
                          : 'Отклонена'}
                      </span>
                    </div>

                    {(() => {
                      const appPhotos = parseVehicleImages(app.image_url);
                      if (appPhotos.length === 0) return null;
                      return (
                        <div className="grid grid-cols-2 gap-2">
                          {appPhotos.map((src, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setLightboxUrl(src)}
                              className="h-36 rounded-xl bg-base border border-ink/10 p-1.5 flex items-center justify-center overflow-hidden cursor-pointer hover:border-ink/30"
                            >
                              <img
                                src={src}
                                alt={`${app.name} ${idx + 1}`}
                                className="max-w-full max-h-full w-auto h-auto object-contain rounded"
                              />
                            </button>
                          ))}
                        </div>
                      );
                    })()}

                    <div className="space-y-2 text-xs">
                      {app.role_bz && (
                        <div className="font-mono text-muted">
                          Профиль БЗ: <span className="text-soft">{app.role_bz}</span>
                        </div>
                      )}
                      {app.description && (
                        <div className="p-3 rounded-xl bg-ink/[0.02] border border-ink/[0.08] text-soft">
                          <div className="text-[9px] font-mono uppercase text-muted mb-1">
                            Описание
                          </div>
                          {app.description}
                        </div>
                      )}
                      {app.notes && (
                        <div className="p-3 rounded-xl bg-ink/[0.015] border border-ink/[0.06] text-muted">
                          <div className="text-[9px] font-mono uppercase text-muted mb-1">
                            Заметки
                          </div>
                          {app.notes}
                        </div>
                      )}
                      {app.type === 'ground' && hasAnyGroundTrials(app.ground_trials) && app.ground_trials && (
                        <GroundTrialsDetails trials={app.ground_trials} compact />
                      )}
                      {app.type === 'air' && hasAnyAirTrials(app.air_trials) && app.air_trials && (
                        <AirTrialsDetails trials={app.air_trials} compact />
                      )}
                      {app.review_comment && !isPending && (
                        <div className="text-[11px] font-mono text-muted">
                          Решение ({app.reviewer?.minecraft_nick ?? 'ОГ'}): {app.review_comment}
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-3 border-t border-ink/[0.07] flex items-center justify-between gap-2">
                      <div className="text-[11px] font-mono text-muted">
                        Подал: {app.submitter?.minecraft_nick ?? 'Боец'} •{' '}
                        {new Date(app.created_at).toLocaleDateString('ru-RU')}
                      </div>

                      {isPending && canApprove && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setRejectTarget(app)}
                            className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Отклонить
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleApproveApplication(app)}
                            className="btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Одобрить
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VEHICLE DETAILS VIEWER MODAL (open to ALL players, full uncropped gallery) */}
      {viewingVehicle && (() => {
        const detailPhotos = parseVehicleImages(viewingVehicle.image_url);
        const safeIdx = Math.min(detailPhotoIdx, Math.max(0, detailPhotos.length - 1));
        const activePhoto = detailPhotos[safeIdx] ?? '';

        return (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setViewingVehicle(null);
            }}
          >
            <div className="panel-elevated w-full max-w-3xl overflow-hidden my-6">
              <div className="bg-base border-b border-ink/[0.08] relative">
                <div className="h-72 sm:h-80 flex items-center justify-center p-3 mono-hatch-subtle relative">
                  {activePhoto ? (
                    <img
                      src={activePhoto}
                      alt={viewingVehicle.name}
                      onClick={() => setLightboxUrl(activePhoto)}
                      className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg cursor-zoom-in"
                    />
                  ) : (
                    <VehicleTypeIcon
                      type={viewingVehicle.type}
                      className="w-14 h-14 text-muted"
                    />
                  )}

                  {detailPhotos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setDetailPhotoIdx(
                            (safeIdx - 1 + detailPhotos.length) % detailPhotos.length
                          )
                        }
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/80 border border-white/15 text-white flex items-center justify-center hover:bg-accent hover:text-on-accent transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDetailPhotoIdx((safeIdx + 1) % detailPhotos.length)
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/80 border border-white/15 text-white flex items-center justify-center hover:bg-accent hover:text-on-accent transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setViewingVehicle(null)}
                    className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/80 border border-white/15 text-white flex items-center justify-center hover:bg-accent hover:text-on-accent transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <span className="absolute bottom-3 left-4 px-3 py-1 rounded-full bg-black/85 border border-white/15 font-mono text-xs text-white">
                    {viewingVehicle.hull_number}
                  </span>
                </div>

                {detailPhotos.length > 1 && (
                  <div className="px-4 py-2.5 border-t border-ink/[0.06] flex items-center gap-2 overflow-x-auto bg-surface">
                    {detailPhotos.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDetailPhotoIdx(idx)}
                        className={`h-12 w-16 rounded-lg bg-base p-0.5 flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                          idx === safeIdx
                            ? 'border-accent'
                            : 'border-ink/10 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={src}
                          alt={`Фото ${idx + 1}`}
                          className="max-w-full max-h-full object-contain rounded-sm"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono text-muted">
                      {VEHICLE_TYPE_META[viewingVehicle.type]?.label}
                      {viewingVehicle.role_bz ? ` · ${viewingVehicle.role_bz}` : ''}
                    </div>
                    <h2 className="text-2xl font-medium text-ink mt-0.5">
                      {viewingVehicle.name}
                    </h2>
                  </div>
                  <span className="mono-pill text-ink">
                    {VEHICLE_STATUS_META[viewingVehicle.status]?.label}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                  <div className="p-3 rounded-xl bg-ink/[0.02] border border-ink/[0.07]">
                    <div className="text-[10px] text-muted uppercase">Формирование</div>
                    <div className="text-ink mt-1">
                      {viewingVehicle.crew_formation?.name || 'Не назначено'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-ink/[0.02] border border-ink/[0.07]">
                    <div className="text-[10px] text-muted uppercase">Ответственный</div>
                    <div className="text-ink mt-1">
                      {viewingVehicle.assigned_profile?.minecraft_nick || 'Не назначен'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-ink/[0.02] border border-ink/[0.07]">
                    <div className="text-[10px] text-muted uppercase">Инженер</div>
                    <div className="text-ink mt-1">
                      {viewingVehicle.engineer?.minecraft_nick || 'Не указан'}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-ink/[0.02] border border-ink/[0.08]">
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1.5">
                      Описание
                    </div>
                    <p className="text-sm text-soft whitespace-pre-wrap leading-relaxed">
                      {viewingVehicle.trial_notes || 'Описание не заполнено.'}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-ink/[0.02] border border-ink/[0.08]">
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1.5">
                      Заметки
                    </div>
                    <p className="text-sm text-soft whitespace-pre-wrap leading-relaxed">
                      {viewingVehicle.notes || 'Заметок пока нет.'}
                    </p>
                  </div>

                  {viewingVehicle.type === 'ground' && (
                    <GroundTrialsDetails trials={viewingVehicle.ground_trials ?? null} />
                  )}
                  {viewingVehicle.type === 'air' && (
                    <AirTrialsDetails trials={viewingVehicle.air_trials ?? null} />
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-ink/[0.08]">
                  {viewingVehicle.home_marker ? (
                    <Link
                      href={`/map?marker=${viewingVehicle.home_marker.id}`}
                      className="btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      База: {viewingVehicle.home_marker.title}
                    </Link>
                  ) : (
                    <span className="text-xs font-mono text-muted">База не привязана</span>
                  )}

                  <button
                    type="button"
                    onClick={() => setViewingVehicle(null)}
                    className="btn-primary px-5 py-2 text-xs cursor-pointer"
                  >
                    Закрыть
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CREATE/EDIT VEHICLE OR SUBMIT APPLICATION MODAL (Wide Landscape 2-Column Layout) */}
      {editorMode && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditorMode(null);
          }}
        >
          <form
            onSubmit={handleSave}
            className={`panel-elevated w-full p-6 space-y-5 my-6 ${
              type === 'ground' || type === 'air' ? 'max-w-6xl' : 'max-w-3xl'
            }`}
          >
            <div className="flex items-center justify-between border-b border-ink/[0.08] pb-3.5">
              <h2 className="text-xs font-mono uppercase tracking-[0.16em] text-ink">
                {editorMode === 'application'
                  ? 'Заявка на регистрацию техники'
                  : editingId
                  ? 'Редактирование карточки техники'
                  : 'Постановка техники на учёт'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                className="text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-ink/[0.06] border border-ink/20 text-xs text-ink">
                {error}
              </div>
            )}

            {editorMode === 'application' && !isMuseum && (
              <div className="p-3 rounded-xl bg-ink/[0.03] border border-ink/[0.1] text-xs text-soft">
                В Реестр принимается только уже построенный транспорт. Для ещё не построенных
                образцов выберите раздел «Музей».
              </div>
            )}

            <div className="inline-flex gap-1 p-1 rounded-xl bg-ink/[0.04] border border-ink/[0.08]">
              <button
                type="button"
                onClick={() => setIsMuseum(false)}
                className={`px-3.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  !isMuseum ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'
                }`}
              >
                Реестр (построен)
              </button>
              <button
                type="button"
                onClick={() => setIsMuseum(true)}
                className={`px-3.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  isMuseum ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'
                }`}
              >
                Музей (не построен)
              </button>
            </div>

            <div
              className={
                type === 'ground' || type === 'air'
                  ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
                  : 'space-y-4'
              }
            >
              {/* Left Column: Core Vehicle Details */}
              <div
                className={
                  type === 'ground' || type === 'air' ? 'lg:col-span-6 space-y-4' : 'space-y-4'
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Бортовой номер *
                    </label>
                    <input
                      type="text"
                      required
                      value={hullNumber}
                      onChange={(e) => setHullNumber(e.target.value)}
                      placeholder="ОМЗ-7Б3"
                      className="tactical-input w-full font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Название *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Танк ОМЗ-7б3"
                      className="tactical-input w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Тип
                    </label>
                    <CustomSelect
                      value={type}
                      onChange={(v) => setType(v as VehicleType)}
                      options={(Object.keys(VEHICLE_TYPE_META) as VehicleType[]).map((t) => ({
                        value: t,
                        label: VEHICLE_TYPE_META[t].label,
                      }))}
                    />
                  </div>

                  {editorMode === 'vehicle' && (
                    <div className="min-w-0">
                      <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                        Статус допуска к БЗ
                      </label>
                      <CustomSelect
                        value={status}
                        onChange={(v) => setStatus(v as VehicleStatus)}
                        options={(Object.keys(VEHICLE_STATUS_META) as VehicleStatus[]).map(
                          (s) => ({
                            value: s,
                            label: VEHICLE_STATUS_META[s].label,
                          })
                        )}
                      />
                    </div>
                  )}

                  <div
                    className={`min-w-0 ${editorMode === 'application' ? 'sm:col-span-2' : ''}`}
                  >
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Профиль БЗ
                    </label>
                    <input
                      type="text"
                      value={roleBz}
                      onChange={(e) => setRoleBz(e.target.value)}
                      placeholder="Штурм, ПВО, разведка"
                      className="tactical-input w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Формирование
                    </label>
                    <CustomSelect
                      value={crewFormationId}
                      onChange={setCrewFormationId}
                      searchable
                      options={[
                        { value: '', label: 'Не назначено' },
                        ...formations.map((f) => ({
                          value: f.id,
                          label: f.name,
                          sublabel: `до ${f.max_members} бойцов`,
                        })),
                      ]}
                    />
                  </div>

                  {editorMode === 'vehicle' && (
                    <>
                      <div className="min-w-0">
                        <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                          Ответственный
                        </label>
                        <PlayerPicker
                          players={profiles}
                          value={assignedProfileId}
                          onChange={setAssignedProfileId}
                          placeholder="Выберите ответственного"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                          Инженер
                        </label>
                        <PlayerPicker
                          players={profiles}
                          value={engineerId}
                          onChange={setEngineerId}
                          placeholder="Выберите инженера"
                        />
                      </div>
                    </>
                  )}

                  <div className="min-w-0">
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Точка базирования на карте
                    </label>
                    <button
                      type="button"
                      onClick={() => setMapPickerOpen(true)}
                      className="tactical-input w-full min-w-0 flex items-center justify-between gap-2 text-left hover:border-ink/35 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0 flex-1">
                        <MapPin className="w-4 h-4 text-ink shrink-0" />
                        {(() => {
                          const sel = markers.find((m) => m.id === homeMarkerId);
                          return sel ? (
                            <span className="text-sm text-ink truncate">
                              {sel.title} ({sel.coord_x}, {sel.coord_z})
                            </span>
                          ) : (
                            <span className="text-sm text-muted truncate">
                              Выбрать на карте
                            </span>
                          );
                        })()}
                      </span>
                      {homeMarkerId && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setHomeMarkerId('');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.stopPropagation();
                              setHomeMarkerId('');
                            }
                          }}
                          className="p-0.5 rounded hover:bg-ink/10 text-muted hover:text-ink shrink-0"
                          title="Убрать точку"
                        >
                          <X className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Описание
                    </label>
                    <textarea
                      rows={4}
                      value={trialNotes}
                      onChange={(e) => setTrialNotes(e.target.value)}
                      placeholder="Характеристики, особенности, вооружение..."
                      className="tactical-input w-full"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                      Заметки
                    </label>
                    <textarea
                      rows={4}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ремонт, обслуживание, замечания экипажа..."
                      className="tactical-input w-full"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
                    Фотографии техники
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={imageUrlInput}
                      onChange={(e) => setImageUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddImageUrl();
                        }
                      }}
                      placeholder="Вставьте URL или загрузите файлы"
                      className="tactical-input flex-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddImageUrl}
                      disabled={!imageUrlInput.trim()}
                      className="btn-secondary px-3 py-2 text-xs font-mono disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      + URL
                    </button>
                    <label className="btn-secondary px-3.5 py-2 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      {uploading ? 'Загрузка...' : 'Файлы'}
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {imageUrls.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                      {imageUrls.map((src, idx) => (
                        <div
                          key={`${src}-${idx}`}
                          className="relative h-20 rounded-xl bg-base border border-ink/12 p-1 flex items-center justify-center overflow-hidden group"
                        >
                          <img
                            src={src}
                            alt={`Фото ${idx + 1}`}
                            className="max-w-full max-h-full object-contain rounded"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setImageUrls((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/85 border border-white/25 text-white flex items-center justify-center hover:bg-accent hover:text-on-accent transition-colors cursor-pointer"
                            title="Удалить фото"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Ground or Air Vehicle Trials Protocol */}
              {type === 'ground' && (
                <div className="lg:col-span-6">
                  <GroundTrialsForm value={groundTrials} onChange={setGroundTrials} />
                </div>
              )}
              {type === 'air' && (
                <div className="lg:col-span-6">
                  <AirTrialsForm value={airTrials} onChange={setAirTrials} />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-ink/[0.08]">
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                className="btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="btn-primary px-5 py-2 text-xs disabled:opacity-40 cursor-pointer"
              >
                {saving
                  ? 'Отправка...'
                  : editorMode === 'application'
                  ? 'Отправить заявку'
                  : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}

      {mapPickerOpen && (
        <MapBasePickerModal
          layer={mapLayer}
          markers={markers}
          selectedId={homeMarkerId}
          onSelect={(id) => setHomeMarkerId(id)}
          onClose={() => setMapPickerOpen(false)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget
            ? `Удалить технику «${deleteTarget.hull_number} ${deleteTarget.name}»?`
            : ''
        }
        description="Карточка техники будет удалена из реестра без возможности восстановления."
        confirmLabel="Удалить"
        onConfirm={confirmDeleteVehicle}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title={
          rejectTarget
            ? `Отклонить заявку «${rejectTarget.hull_number} ${rejectTarget.name}»?`
            : ''
        }
        description="Укажите причину отклонения."
        confirmLabel="Отклонить"
        inputMode={{ placeholder: 'Причина отклонения...', type: 'text', minLength: 0 }}
        onConfirm={confirmRejectApplication}
        onCancel={() => setRejectTarget(null)}
      />
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[9999] bg-black/92 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/10 hover:bg-accent hover:text-on-accent text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Полный размер"
            className="max-w-[94vw] max-h-[90vh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}

function MonoCheckbox({
  checked,
  onChange,
  title,
  subtitle,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  subtitle?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`w-full text-left flex items-start gap-3 p-2.5 rounded-xl border transition-colors cursor-pointer ${
        checked
          ? 'bg-ink/[0.07] border-ink/30'
          : 'bg-ink/[0.02] border-ink/[0.08] hover:border-ink/20'
      }`}
    >
      <span
        className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
          checked
            ? 'bg-accent border-accent text-on-accent'
            : 'bg-ink/[0.04] border-ink/25 text-transparent'
        }`}
      >
        <Check className="w-3 h-3 stroke-[3]" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-ink leading-snug">{title}</span>
        {subtitle && (
          <span className="block text-[10px] text-muted mt-0.5">{subtitle}</span>
        )}
      </span>
    </button>
  );
}

function GroundTrialsForm({
  value,
  onChange,
}: {
  value: GroundTrials;
  onChange: (next: GroundTrials) => void;
}) {
  const patch = (p: Partial<GroundTrials>) => onChange({ ...value, ...p });

  return (
    <div className="p-4 rounded-2xl bg-ink/[0.025] border border-ink/[0.12] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/[0.08] pb-2.5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.15em] text-ink font-medium">
            Проверка испытаний
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            Показатели ходовых и конструкционных испытаний
          </div>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] ${
            value.has_solid_fuel && value.has_manual_fcs
              ? 'bg-accent text-on-accent font-semibold'
              : 'bg-ink/[0.05] text-muted border border-ink/15'
          }`}
        >
          {value.has_solid_fuel && value.has_manual_fcs
            ? 'Обязат. требования: OK'
            : 'Требуются ТТД + СУО без пульта'}
        </span>
      </div>

      {/* 1. Максимальная скорость при полной боевой нагрузке */}
      <div className="space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft">
          1. Максимальная скорость при полной боевой нагрузке
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              По шоссе
            </label>
            <input
              type="text"
              value={value.highway_speed}
              onChange={(e) => patch({ highway_speed: e.target.value })}
              placeholder="18 м/с"
              className="tactical-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              На пересечённой местности
            </label>
            <input
              type="text"
              value={value.offroad_speed}
              onChange={(e) => patch({ offroad_speed: e.target.value })}
              placeholder="Скорость управляемости"
              className="tactical-input w-full text-xs"
            />
          </div>
        </div>
      </div>

      {/* 2. Способность преодолевать водные преграды */}
      <div className="space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft">
          2. Способность преодолевать водные преграды
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <MonoCheckbox
            checked={value.water_capable}
            onChange={(checked) => patch({ water_capable: checked })}
            title="Преодолевает водные преграды"
          />
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Максимальная скорость на воде
            </label>
            <input
              type="text"
              value={value.water_speed}
              onChange={(e) => patch({ water_speed: e.target.value })}
              placeholder="5 м/с"
              className="tactical-input w-full text-xs"
            />
          </div>
        </div>
      </div>

      {/* 3. Максимально преодолеваемая высота + 5. Длина и угол возвышения */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft mb-1">
            3. Высота отвесной стены
          </div>
          <input
            type="text"
            value={value.max_wall_height}
            onChange={(e) => patch({ max_wall_height: e.target.value })}
            placeholder="2 блока"
            className="tactical-input w-full text-xs"
          />
        </div>
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft mb-1">
            5. Длина и угол возвышения
          </div>
          <input
            type="text"
            value={value.slope_capability}
            onChange={(e) => patch({ slope_capability: e.target.value })}
            placeholder="18 м на 25°"
            className="tactical-input w-full text-xs"
          />
        </div>
      </div>

      {/* 4. Конструкционные особенности */}
      <div className="space-y-2.5">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft">
          4. Конструкционные особенности
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Количество физ-объектов
            </label>
            <input
              type="text"
              value={value.phys_objects}
              onChange={(e) => patch({ phys_objects: e.target.value })}
              placeholder="3"
              className="tactical-input w-full text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Состав экипажа
            </label>
            <input
              type="text"
              value={value.crew_composition}
              onChange={(e) => patch({ crew_composition: e.target.value })}
              placeholder="Мехвод, наводчик, командир"
              className="tactical-input w-full text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <MonoCheckbox
            checked={value.has_solid_fuel}
            onChange={(checked) => patch({ has_solid_fuel: checked })}
            title="Твердотопливные агрегаты"
            subtitle="Обязательное требование"
          />
          <MonoCheckbox
            checked={value.has_manual_fcs}
            onChange={(checked) => patch({ has_manual_fcs: checked })}
            title="СУО без пульта управления"
            subtitle="Обязательное требование"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono text-muted mb-1">
            Альтернативные варианты СУО и основных двигательных агрегатов
          </label>
          <textarea
            rows={3}
            value={value.alt_systems_notes}
            onChange={(e) => patch({ alt_systems_notes: e.target.value })}
            placeholder="Резервные двигатели, механические приводы СУО и характеристики..."
            className="tactical-input w-full text-xs"
          />
        </div>
      </div>
    </div>
  );
}

function GroundTrialsDetails({
  trials,
  compact = false,
}: {
  trials: GroundTrials | null;
  compact?: boolean;
}) {
  if (!trials || !hasAnyGroundTrials(trials)) {
    if (compact) return null;
    return (
      <div className="p-4 rounded-xl bg-ink/[0.02] border border-ink/[0.08]">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
          Протокол испытаний
        </div>
        <div className="text-xs font-mono text-muted">
          Данные испытаний ещё не заполнены.
        </div>
      </div>
    );
  }

  const meetsMandatory = trials.has_solid_fuel && trials.has_manual_fcs;

  return (
    <div className="p-4 rounded-xl bg-ink/[0.025] border border-ink/[0.1] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/[0.07] pb-2">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-ink">
          Протокол испытаний
        </div>
        <span
          className={`px-2 py-0.5 rounded-full font-mono text-[10px] ${
            meetsMandatory
              ? 'bg-accent text-on-accent font-semibold'
              : 'bg-ink/[0.06] text-soft border border-ink/20'
          }`}
        >
          {meetsMandatory
            ? 'Обязат. требования соблюдены'
            : 'Нет обязат. ТТД / СУО без пульта'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div className="p-2.5 rounded-lg bg-ink/[0.02] border border-ink/[0.06]">
          <div className="text-[10px] font-mono text-muted">
            1. Макс. скорость (полная нагрузка)
          </div>
          <div className="text-soft mt-1 space-y-0.5 font-mono">
            <div>Шоссе: {trials.highway_speed || '—'}</div>
            <div>Пересечённая (2–6 бл.): {trials.offroad_speed || '—'}</div>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-ink/[0.02] border border-ink/[0.06]">
          <div className="text-[10px] font-mono text-muted">
            2. Водные преграды
          </div>
          <div className="text-soft mt-1 space-y-0.5 font-mono">
            <div>Преодоление: {trials.water_capable ? 'Да' : 'Нет'}</div>
            <div>Скорость на воде: {trials.water_speed || '—'}</div>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-ink/[0.02] border border-ink/[0.06]">
          <div className="text-[10px] font-mono text-muted">
            3. Отвесная стена / 5. Подъём (м на градус)
          </div>
          <div className="text-soft mt-1 space-y-0.5 font-mono">
            <div>Высота стены: {trials.max_wall_height || '—'}</div>
            <div>Угол возвышения: {trials.slope_capability || '—'}</div>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-ink/[0.02] border border-ink/[0.06]">
          <div className="text-[10px] font-mono text-muted">
            4. Конструкция и экипаж
          </div>
          <div className="text-soft mt-1 space-y-0.5 font-mono">
            <div>Физ-объектов: {trials.phys_objects || '—'}</div>
            <div>Экипаж: {trials.crew_composition || '—'}</div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px] font-mono">
        <span
          className={`px-2.5 py-1 rounded-full border ${
            trials.has_solid_fuel
              ? 'bg-ink/[0.08] border-ink/25 text-ink'
              : 'bg-ink/[0.02] border-ink/10 text-muted'
          }`}
        >
          {trials.has_solid_fuel ? '✓' : '✕'} Твердотопливные агрегаты
        </span>
        <span
          className={`px-2.5 py-1 rounded-full border ${
            trials.has_manual_fcs
              ? 'bg-ink/[0.08] border-ink/25 text-ink'
              : 'bg-ink/[0.02] border-ink/10 text-muted'
          }`}
        >
          {trials.has_manual_fcs ? '✓' : '✕'} СУО без пульта управления
        </span>
      </div>

      {trials.alt_systems_notes && (
        <div className="p-2.5 rounded-lg bg-ink/[0.02] border border-ink/[0.06] text-xs text-soft whitespace-pre-wrap">
          <div className="text-[10px] font-mono text-muted mb-1">
            Альтернативные СУО и двигательные агрегаты
          </div>
          {trials.alt_systems_notes}
        </div>
      )}
    </div>
  );
}

function AirTrialsForm({
  value,
  onChange,
}: {
  value: AirTrials;
  onChange: (next: AirTrials) => void;
}) {
  const patch = (p: Partial<AirTrials>) => onChange({ ...value, ...p });

  const filledCount = [
    value.max_frontal_speed,
    value.wind_resistance,
    value.response_time,
    value.turn_rate,
    value.slalom_radius,
    value.stabilization,
    value.speed_limit_handling,
    value.control_survivability,
    value.spin_risk,
  ].filter((v) => v?.trim()).length;

  return (
    <div className="p-4 rounded-2xl bg-ink/[0.025] border border-ink/[0.12] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/[0.08] pb-2.5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.15em] text-ink font-medium">
            Испытания лётной техники
          </div>
          <div className="text-[11px] text-muted mt-0.5">
            Скорость, устойчивость к ветрам и протокол управляемости
          </div>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] ${
            filledCount === 9
              ? 'bg-accent text-on-accent font-semibold'
              : 'bg-ink/[0.05] text-muted border border-ink/15'
          }`}
        >
          Заполнено: {filledCount} / 9
        </span>
      </div>

      {/* 1. Скорость и устойчивость к ветрам */}
      <div className="space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft">
          1. Лётно-технические показатели
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Максимальная фронтальная скорость, м/с
            </label>
            <input
              type="text"
              value={value.max_frontal_speed}
              onChange={(e) => patch({ max_frontal_speed: e.target.value })}
              placeholder="48 м/с"
              className="tactical-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Устойчивость к ветрам
            </label>
            <input
              type="text"
              value={value.wind_resistance}
              onChange={(e) => patch({ wind_resistance: e.target.value })}
              placeholder="Устойчив / снос"
              className="tactical-input w-full text-xs"
            />
          </div>
        </div>
      </div>

      {/* 2. Управляемость */}
      <div className="space-y-3 pt-1 border-t border-ink/[0.06]">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft">
          2. Управляемость
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Время отклика
            </label>
            <input
              type="text"
              value={value.response_time}
              onChange={(e) => patch({ response_time: e.target.value })}
              placeholder="0.3 сек"
              className="tactical-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Скорость виража
            </label>
            <input
              type="text"
              value={value.turn_rate}
              onChange={(e) => patch({ turn_rate: e.target.value })}
              placeholder="180° — 4 сек"
              className="tactical-input w-full text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Воздушная «змейка»
            </label>
            <input
              type="text"
              value={value.slalom_radius}
              onChange={(e) => patch({ slalom_radius: e.target.value })}
              placeholder="Радиус 25 м"
              className="tactical-input w-full text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-mono text-muted mb-1">
              Стабилизация
            </label>
            <input
              type="text"
              value={value.stabilization}
              onChange={(e) => patch({ stabilization: e.target.value })}
              placeholder="Выравнивается сам"
              className="tactical-input w-full text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-mono text-muted mb-1">
            Рули на пределе скоростей
          </label>
          <input
            type="text"
            value={value.speed_limit_handling}
            onChange={(e) => patch({ speed_limit_handling: e.target.value })}
            placeholder="У грани сваливания / на форсаже"
            className="tactical-input w-full text-xs"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono text-muted mb-1">
            Живучесть управления
          </label>
          <input
            type="text"
            value={value.control_survivability}
            onChange={(e) => patch({ control_survivability: e.target.value })}
            placeholder="Без 1 двигателя или части рулей"
            className="tactical-input w-full text-xs"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono text-muted mb-1">
            Риск потери управления
          </label>
          <input
            type="text"
            value={value.spin_risk}
            onChange={(e) => patch({ spin_risk: e.target.value })}
            placeholder="Крен + тангаж, срыв в штопор"
            className="tactical-input w-full text-xs"
          />
        </div>
      </div>
    </div>
  );
}

function AirTrialsDetails({
  trials,
  compact = false,
}: {
  trials: AirTrials | null;
  compact?: boolean;
}) {
  if (!trials || !hasAnyAirTrials(trials)) {
    return (
      <div className="p-4 rounded-xl bg-ink/[0.02] border border-ink/[0.08]">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
          Испытания лётной техники
        </div>
        <div className="text-xs font-mono text-muted">
          Протокол лётных испытаний не заполнен.
        </div>
      </div>
    );
  }

  const rows: { label: string; value: string }[] = [
    { label: 'Макс. фронтальная скорость', value: trials.max_frontal_speed },
    { label: 'Устойчивость к ветрам', value: trials.wind_resistance },
    { label: 'Время отклика', value: trials.response_time },
    { label: 'Скорость виража', value: trials.turn_rate },
    { label: 'Воздушная «змейка»', value: trials.slalom_radius },
    { label: 'Стабилизация', value: trials.stabilization },
    { label: 'Рули на пределе скоростей', value: trials.speed_limit_handling },
    { label: 'Живучесть управления', value: trials.control_survivability },
    { label: 'Риск потери управления', value: trials.spin_risk },
  ].filter((r) => r.value && r.value.trim().length > 0);

  return (
    <div
      className={`rounded-xl bg-ink/[0.025] border border-ink/[0.1] space-y-3 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-soft">
          Испытания лётной техники
        </div>
        <span className="px-2.5 py-0.5 rounded-full font-mono text-[10px] bg-ink/[0.07] text-soft border border-ink/15">
          Пунктов: {rows.length} / 9
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        {rows.map((r) => (
          <div
            key={r.label}
            className="p-2.5 rounded-lg bg-ink/[0.02] border border-ink/[0.06]"
          >
            <div className="text-[10px] font-mono text-muted">{r.label}</div>
            <div className="text-ink mt-0.5 leading-snug">{r.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
