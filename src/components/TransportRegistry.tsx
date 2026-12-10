'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Plus,
  Search,
  MapPin,
  Edit3,
  Trash2,
  X,
  Upload,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { hasPermission } from '@/lib/permissions';
import { VEHICLE_STATUS_META, VEHICLE_TYPE_META } from '@/lib/constants';
import { VehicleTypeIcon } from '@/components/Icons';
import { PlayerPicker, type PickablePlayer } from '@/components/PlayerPicker';
import { CustomSelect } from '@/components/CustomSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { PickableMarker } from '@/components/MapBasePickerModal';
import type {
  Formation,
  MapLayer,
  Vehicle,
  VehicleStatus,
  VehicleType,
} from '@/types/database';

const MapBasePickerModal = dynamic(
  () => import('@/components/MapBasePickerModal').then((m) => m.MapBasePickerModal),
  { ssr: false }
);

interface TransportRegistryProps {
  initialVehicles: Vehicle[];
  profiles: PickablePlayer[];
  formations: Formation[];
  markers: PickableMarker[];
  mapLayer: MapLayer | null;
}

export function TransportRegistry({
  initialVehicles,
  profiles,
  formations,
  markers,
  mapLayer,
}: TransportRegistryProps) {
  const { profile: actor } = useAuth();
  const canManage = hasPermission(actor, 'transport_manage');

  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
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
  const [imageUrl, setImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (typeFilter !== 'all' && v.type !== typeFilter) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (q) {
        const hay =
          `${v.hull_number} ${v.name} ${v.role_bz} ${v.trial_notes} ${v.assigned_profile?.minecraft_nick ?? ''} ${v.crew_formation?.name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vehicles, search, typeFilter, statusFilter]);

  function openCreateModal() {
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
    setImageUrl('');
    setNotes('');
    setError(null);
    setEditorOpen(true);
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
    setImageUrl(v.image_url || '');
    setNotes(v.notes || '');
    setError(null);
    setEditorOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isSupabaseConfigured()) {
      setImageUrl(URL.createObjectURL(file));
      return;
    }
    setUploading(true);
    setError(null);

    try {
      const supabase = createClient();
      const ext = file.name.split('.').pop() || 'png';
      const path = `vehicles/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('knr-media')
        .upload(path, file, { upsert: true });

      if (upErr) {
        setError(`Ошибка загрузки фото: ${upErr.message}`);
        return;
      }

      const { data: pub } = supabase.storage.from('knr-media').getPublicUrl(path);
      setImageUrl(pub.publicUrl);
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!hullNumber.trim() || !name.trim()) return;
    setSaving(true);
    setError(null);

    try {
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
        image_url: imageUrl.trim(),
        notes: notes.trim(),
        updated_at: new Date().toISOString(),
      };

      if (!isSupabaseConfigured()) {
        const hydrated: Vehicle = {
          ...payload,
          id: editingId ?? `demo-veh-${Date.now()}`,
          created_at: new Date().toISOString(),
          engineer: (() => {
            const found = profiles.find((p) => p.id === engineerId);
            return found
              ? { id: found.id, minecraft_nick: found.minecraft_nick, callsign: found.callsign ?? '' }
              : null;
          })(),
          assigned_profile: (() => {
            const found = profiles.find((p) => p.id === assignedProfileId);
            return found
              ? { id: found.id, minecraft_nick: found.minecraft_nick, callsign: found.callsign ?? '' }
              : null;
          })(),
          crew_formation: formations.find((f) => f.id === crewFormationId) ?? null,
          home_marker: markers.find((m) => m.id === homeMarkerId) ?? null,
        };
        if (editingId) {
          setVehicles((prev) => prev.map((v) => (v.id === editingId ? hydrated : v)));
        } else {
          setVehicles((prev) => [hydrated, ...prev]);
        }
        setEditorOpen(false);
        return;
      }

      const supabase = createClient();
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

      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(v: Vehicle) {
    setDeleteTarget(v);
  }

  async function confirmDeleteVehicle() {
    if (!deleteTarget) return;
    const v = deleteTarget;
    setDeleteTarget(null);
    const supabase = createClient();
    const { error: delErr } = await supabase.from('vehicles').delete().eq('id', v.id);
    if (!delErr) {
      setVehicles((prev) => prev.filter((item) => item.id !== v.id));
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-500">
            Учёт вооружения и допуск к БЗ
          </div>
          <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
            Реестр транспорта
          </h1>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs tracking-wide cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Добавить технику
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="panel p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
        <div className="panel p-14 text-center text-xs font-mono text-neutral-500">
          Техника по заданным фильтрам не найдена.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((v) => {
            const st = VEHICLE_STATUS_META[v.status] ?? VEHICLE_STATUS_META.reserve;
            const tp = VEHICLE_TYPE_META[v.type] ?? VEHICLE_TYPE_META.ground;
            const isOperational = v.status === 'operational';
            const isDefect = v.status === 'suspended_defect';

            return (
              <div
                key={v.id}
                className="panel overflow-hidden flex flex-col hover:border-white/20 transition-colors"
              >
                <div className="h-44 bg-[#0a0a0c] border-b border-white/[0.08] relative flex items-center justify-center overflow-hidden mono-hatch-subtle">
                  {v.image_url ? (
                    <img
                      src={v.image_url}
                      alt={v.name}
                      className="w-full h-full object-cover grayscale-[20%]"
                    />
                  ) : (
                    <div className="flex flex-col items-center text-neutral-500">
                      <VehicleTypeIcon type={v.type} className="w-10 h-10 mb-1.5" />
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em]">
                        {tp.code} • Нет снимка
                      </span>
                    </div>
                  )}

                  <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-black/80 border border-white/15 font-mono text-[11px] text-white backdrop-blur-xs">
                    {v.hull_number}
                  </span>

                  <span
                    className={`absolute top-3 right-3 px-2.5 py-0.5 rounded-full font-mono text-[10px] backdrop-blur-xs ${
                      isOperational
                        ? 'bg-white text-black font-semibold'
                        : isDefect
                        ? 'bg-black/90 text-white border border-white/40'
                        : 'bg-black/75 text-neutral-300 border border-white/15'
                    }`}
                  >
                    {st.label}
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col space-y-3.5">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                      {tp.code} {v.role_bz ? `• ${v.role_bz}` : ''}
                    </div>
                    <h3 className="text-base font-medium text-white mt-1 tracking-[-0.01em]">
                      {v.name}
                    </h3>
                  </div>

                  {v.trial_notes && (
                    <div
                      className={`p-3 rounded-xl text-xs leading-relaxed border ${
                        isDefect
                          ? 'bg-white/[0.06] border-white/25 text-white'
                          : 'bg-white/[0.02] border-white/[0.08] text-neutral-300'
                      }`}
                    >
                      <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-neutral-500 mb-1">
                        Описание
                      </div>
                      {v.trial_notes}
                    </div>
                  )}

                  {v.notes && (
                    <div className="p-3 rounded-xl text-xs leading-relaxed border bg-white/[0.015] border-white/[0.06] text-neutral-400">
                      <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-neutral-500 mb-1">
                        Заметки
                      </div>
                      {v.notes}
                    </div>
                  )}

                  <div className="space-y-1 text-xs font-mono text-neutral-400">
                    {v.crew_formation && (
                      <div className="text-neutral-200">Экипаж: {v.crew_formation.name}</div>
                    )}
                    {v.assigned_profile && (
                      <div>
                        Ответственный:{' '}
                        <Link
                          href={`/personnel/${v.assigned_profile.id}`}
                          className="text-neutral-200 hover:text-white underline underline-offset-4 decoration-white/20"
                        >
                          {v.assigned_profile.minecraft_nick}
                        </Link>
                      </div>
                    )}
                    {v.engineer && (
                      <div>
                        Инженер:{' '}
                        <Link
                          href={`/personnel/${v.engineer.id}`}
                          className="text-neutral-300 hover:text-white"
                        >
                          {v.engineer.minecraft_nick}
                        </Link>
                      </div>
                    )}
                  </div>

                  <div className="mt-auto pt-3.5 border-t border-white/[0.07] flex items-center justify-between gap-2">
                    {v.home_marker ? (
                      <Link
                        href={`/map?marker=${v.home_marker.id}`}
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-neutral-300 hover:text-white transition-colors truncate"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{v.home_marker.title}</span>
                      </Link>
                    ) : (
                      <span className="text-[11px] font-mono text-neutral-600">
                        База не привязана
                      </span>
                    )}

                    {canManage && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(v)}
                          className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white hover:text-black text-neutral-300 transition-colors cursor-pointer"
                          title="Редактировать"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(v)}
                          className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white hover:text-black text-neutral-400 transition-colors cursor-pointer"
                          title="Удалить"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Editor Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="panel-elevated w-full max-w-2xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
              <h2 className="text-xs font-mono uppercase tracking-[0.16em] text-white">
                {editingId ? 'Редактирование карточки техники' : 'Постановка техники на учёт'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-white/[0.06] border border-white/20 text-xs text-white">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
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
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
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
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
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
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Статус допуска к БЗ
                </label>
                <CustomSelect
                  value={status}
                  onChange={(v) => setStatus(v as VehicleStatus)}
                  options={(Object.keys(VEHICLE_STATUS_META) as VehicleStatus[]).map((s) => ({
                    value: s,
                    label: VEHICLE_STATUS_META[s].label,
                  }))}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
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
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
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
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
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
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Инженер
                </label>
                <PlayerPicker
                  players={profiles}
                  value={engineerId}
                  onChange={setEngineerId}
                  placeholder="Выберите инженера"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Точка базирования на карте
                </label>
                <button
                  type="button"
                  onClick={() => setMapPickerOpen(true)}
                  className="tactical-input w-full min-w-0 flex items-center justify-between gap-2 text-left hover:border-white/35 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0 flex-1">
                    <MapPin className="w-4 h-4 text-white shrink-0" />
                    {(() => {
                      const sel = markers.find((m) => m.id === homeMarkerId);
                      return sel ? (
                        <span className="text-sm text-white truncate">
                          {sel.title} ({sel.coord_x}, {sel.coord_z})
                        </span>
                      ) : (
                        <span className="text-sm text-neutral-400 truncate">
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
                      className="p-0.5 rounded hover:bg-white/10 text-neutral-400 hover:text-white shrink-0"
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
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Описание
                </label>
                <textarea
                  rows={3}
                  value={trialNotes}
                  onChange={(e) => setTrialNotes(e.target.value)}
                  placeholder="Характеристики, особенности, вооружение..."
                  className="tactical-input w-full"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Заметки
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ремонт, обслуживание, замечания экипажа..."
                  className="tactical-input w-full"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                Скриншот техники
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... или загрузите файл →"
                  className="tactical-input flex-1 font-mono text-xs"
                />
                <label className="btn-secondary px-3.5 py-2 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Загрузка...' : 'Файл'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="btn-primary px-5 py-2 text-xs disabled:opacity-40 cursor-pointer"
              >
                {saving ? 'Сохранение...' : 'Сохранить'}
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
    </div>
  );
}
