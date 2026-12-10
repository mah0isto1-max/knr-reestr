'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Plus,
  MapPin,
  Edit3,
  Trash2,
  X,
  CheckCircle2,
  Play,
  XCircle,
  Truck,
  Users,
  User,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { hasPermission } from '@/lib/permissions';
import { CustomSelect } from '@/components/CustomSelect';
import { PlayerPicker, type PickablePlayer } from '@/components/PlayerPicker';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { PickableMarker } from '@/components/MapBasePickerModal';
import type {
  Formation,
  MapLayer,
  OperationOrder,
  OperationPriority,
  OperationStatus,
  Vehicle,
} from '@/types/database';

const MapBasePickerModal = dynamic(
  () => import('@/components/MapBasePickerModal').then((m) => m.MapBasePickerModal),
  { ssr: false }
);

const STATUS_META: Record<OperationStatus, { label: string }> = {
  pending: { label: 'Ожидает' },
  in_progress: { label: 'В работе' },
  completed: { label: 'Выполнено' },
  failed: { label: 'Провалено' },
};

const PRIORITY_META: Record<OperationPriority, { label: string }> = {
  critical: { label: 'Критическая' },
  high: { label: 'Высокая' },
  normal: { label: 'Обычная' },
  low: { label: 'Низкая' },
};

interface OperationsBoardProps {
  initialOperations: OperationOrder[];
  profiles: PickablePlayer[];
  formations: Formation[];
  vehicles: Pick<Vehicle, 'id' | 'hull_number' | 'name' | 'status'>[];
  markers: PickableMarker[];
  mapLayer: MapLayer | null;
}

export function OperationsBoard({
  initialOperations,
  profiles,
  formations,
  vehicles,
  markers,
  mapLayer,
}: OperationsBoardProps) {
  const { profile: actor } = useAuth();
  const canManage =
    hasPermission(actor, 'manage_operations') ||
    hasPermission(actor, 'manage_formations') ||
    hasPermission(actor, 'personnel_promote');

  const [operations, setOperations] = useState<OperationOrder[]>(initialOperations);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OperationOrder | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<OperationPriority>('normal');
  const [status, setStatus] = useState<OperationStatus>('pending');
  const [formationId, setFormationId] = useState('');
  const [profileId, setProfileId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [markerId, setMarkerId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return operations.filter((op) => {
      if (statusFilter !== 'all' && op.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && op.priority !== priorityFilter) return false;
      return true;
    });
  }, [operations, statusFilter, priorityFilter]);

  const activeCount = useMemo(
    () =>
      operations.filter((o) => o.status === 'pending' || o.status === 'in_progress').length,
    [operations]
  );

  function openCreateModal() {
    setEditingId(null);
    const nextNum = String(operations.length + 1).padStart(2, '0');
    setCode(`БЗ-${nextNum}`);
    setTitle('');
    setDescription('');
    setPriority('normal');
    setStatus('pending');
    setFormationId('');
    setProfileId('');
    setVehicleId('');
    setMarkerId('');
    setError(null);
    setEditorOpen(true);
  }

  function openEditModal(op: OperationOrder) {
    setEditingId(op.id);
    setCode(op.code);
    setTitle(op.title);
    setDescription(op.description || '');
    setPriority(op.priority);
    setStatus(op.status);
    setFormationId(op.assigned_formation_id || '');
    setProfileId(op.assigned_profile_id || '');
    setVehicleId(op.vehicle_id || '');
    setMarkerId(op.target_marker_id || '');
    setError(null);
    setEditorOpen(true);
  }

  const selectQuery = `
    *,
    assigned_formation:formations(*),
    assigned_profile:profiles!operations_assigned_profile_id_fkey(id, minecraft_nick, callsign),
    vehicle:vehicles(id, hull_number, name, status),
    target_marker:map_markers(id, title, coord_x, coord_y, coord_z),
    creator:profiles!operations_created_by_fkey(id, minecraft_nick, callsign)
  `;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);

    try {
      const supabase = createClient();
      const payload = {
        code: code.trim().toUpperCase() || 'БЗ',
        title: title.trim(),
        description: description.trim(),
        priority,
        status,
        assigned_formation_id: formationId || null,
        assigned_profile_id: profileId || null,
        vehicle_id: vehicleId || null,
        target_marker_id: markerId || null,
        updated_at: new Date().toISOString(),
      };

      if (editingId) {
        const { data, error: updErr } = await supabase
          .from('operations')
          .update(payload)
          .eq('id', editingId)
          .select(selectQuery)
          .single();

        if (updErr) {
          setError(updErr.message);
          return;
        }
        if (data) {
          setOperations((prev) =>
            prev.map((o) => (o.id === editingId ? (data as OperationOrder) : o))
          );
        }
      } else {
        const { data, error: insErr } = await supabase
          .from('operations')
          .insert({
            ...payload,
            created_by: actor?.id ?? null,
          })
          .select(selectQuery)
          .single();

        if (insErr) {
          setError(insErr.message);
          return;
        }
        if (data) {
          setOperations((prev) => [data as OperationOrder, ...prev]);
        }
      }

      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function quickUpdateStatus(op: OperationOrder, nextStatus: OperationStatus) {
    const supabase = createClient();
    const { error: updErr } = await supabase
      .from('operations')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', op.id);

    if (!updErr) {
      setOperations((prev) =>
        prev.map((item) => (item.id === op.id ? { ...item, status: nextStatus } : item))
      );
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const op = deleteTarget;
    setDeleteTarget(null);
    const supabase = createClient();
    const { error: delErr } = await supabase.from('operations').delete().eq('id', op.id);
    if (!delErr) {
      setOperations((prev) => prev.filter((item) => item.id !== op.id));
    }
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-500">
            Приказы Органа управления КНР
          </div>
          <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
            Боевые задачи (БЗ)
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <span className="mono-pill">Активных БЗ: {activeCount}</span>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs tracking-wide cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Выдать приказ БЗ
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="panel p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
          {[
            { value: 'all', label: `Все (${operations.length})` },
            { value: 'pending', label: 'Ожидает' },
            { value: 'in_progress', label: 'В работе' },
            { value: 'completed', label: 'Выполнено' },
            { value: 'failed', label: 'Провалено' },
          ].map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setStatusFilter(t.value)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                statusFilter === t.value
                  ? 'bg-white text-black'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="w-full sm:w-52">
          <CustomSelect
            value={priorityFilter}
            onChange={setPriorityFilter}
            options={[
              { value: 'all', label: 'Любой приоритет' },
              { value: 'critical', label: 'Критическая' },
              { value: 'high', label: 'Высокая' },
              { value: 'normal', label: 'Обычная' },
              { value: 'low', label: 'Низкая' },
            ]}
          />
        </div>
      </div>

      {/* Operations Cards */}
      {filtered.length === 0 ? (
        <div className="panel p-14 text-center text-xs font-mono text-neutral-500">
          Боевых задач по выбранным фильтрам нет.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((op) => {
            const canAct =
              canManage ||
              op.assigned_profile_id === actor?.id ||
              op.created_by === actor?.id;
            const isCritical = op.priority === 'critical';
            const isHigh = op.priority === 'high';
            const isDone = op.status === 'completed' || op.status === 'failed';

            return (
              <div
                key={op.id}
                className={`panel p-5 flex flex-col space-y-4 transition-colors ${
                  isDone ? 'opacity-70' : 'hover:border-white/20'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-white font-semibold">
                        {op.code}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[10px] ${
                          isCritical
                            ? 'bg-white text-black font-semibold'
                            : isHigh
                            ? 'bg-white/[0.12] text-white border border-white/30'
                            : 'bg-white/[0.05] text-neutral-400 border border-white/10'
                        }`}
                      >
                        {PRIORITY_META[op.priority].label}
                      </span>
                      <span className="mono-pill text-[10px]">
                        {STATUS_META[op.status].label}
                      </span>
                    </div>
                    <h3 className="text-lg font-medium text-white tracking-[-0.01em]">
                      {op.title}
                    </h3>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(op)}
                        className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white hover:text-black text-neutral-300 transition-colors cursor-pointer"
                        title="Редактировать"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(op)}
                        className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white hover:text-black text-neutral-400 transition-colors cursor-pointer"
                        title="Удалить"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {op.description && (
                  <p className="text-sm text-neutral-300 leading-relaxed whitespace-pre-wrap">
                    {op.description}
                  </p>
                )}

                {/* Assignments Grid */}
                <div className="flex flex-wrap gap-2 text-xs font-mono">
                  {op.assigned_formation && (
                    <span className="mono-pill">
                      <Users className="w-3 h-3" /> {op.assigned_formation.name}
                    </span>
                  )}
                  {op.assigned_profile && (
                    <Link
                      href={`/personnel/${op.assigned_profile.id}`}
                      className="mono-pill hover:border-white/35 transition-colors"
                    >
                      <User className="w-3 h-3" /> {op.assigned_profile.minecraft_nick}
                    </Link>
                  )}
                  {op.vehicle && (
                    <Link
                      href="/transport"
                      className="mono-pill hover:border-white/35 transition-colors"
                    >
                      <Truck className="w-3 h-3" /> {op.vehicle.hull_number} · {op.vehicle.name}
                    </Link>
                  )}
                  {op.target_marker && (
                    <Link
                      href={`/map?marker=${op.target_marker.id}`}
                      className="mono-pill text-white hover:bg-white hover:text-black transition-colors"
                    >
                      <MapPin className="w-3 h-3" /> {op.target_marker.title} (
                      {op.target_marker.coord_x}, {op.target_marker.coord_z})
                    </Link>
                  )}
                </div>

                {/* Footer & Quick Status Actions */}
                <div className="mt-auto pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-neutral-500">
                    Приказ: {op.creator?.minecraft_nick ?? 'Штаб ОГ'} •{' '}
                    {new Date(op.created_at).toLocaleDateString('ru-RU')}
                  </span>

                  {canAct && (
                    <div className="flex items-center gap-1.5">
                      {op.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void quickUpdateStatus(op, 'in_progress')}
                          className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3" /> В работу
                        </button>
                      )}
                      {op.status === 'in_progress' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void quickUpdateStatus(op, 'completed')}
                            className="btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Выполнено
                          </button>
                          <button
                            type="button"
                            onClick={() => void quickUpdateStatus(op, 'failed')}
                            className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Провал
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="panel-elevated w-full max-w-2xl p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
              <h2 className="text-xs font-mono uppercase tracking-[0.16em] text-white">
                {editingId ? 'Редактирование боевой задачи' : 'Новый приказ (Боевая задача)'}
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

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Код БЗ
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="БЗ-01"
                  className="tactical-input w-full font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Название задачи *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Захват нефтяного сектора / Разведка переправы"
                  className="tactical-input w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Приоритет
                </label>
                <CustomSelect
                  value={priority}
                  onChange={(v) => setPriority(v as OperationPriority)}
                  options={[
                    { value: 'critical', label: 'Критическая' },
                    { value: 'high', label: 'Высокая' },
                    { value: 'normal', label: 'Обычная' },
                    { value: 'low', label: 'Низкая' },
                  ]}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Статус
                </label>
                <CustomSelect
                  value={status}
                  onChange={(v) => setStatus(v as OperationStatus)}
                  options={[
                    { value: 'pending', label: 'Ожидает' },
                    { value: 'in_progress', label: 'В работе' },
                    { value: 'completed', label: 'Выполнено' },
                    { value: 'failed', label: 'Провалено' },
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Назначенное формирование
                </label>
                <CustomSelect
                  value={formationId}
                  onChange={setFormationId}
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
                  Ответственный командир
                </label>
                <PlayerPicker
                  players={profiles}
                  value={profileId}
                  onChange={setProfileId}
                  placeholder="Выберите ответственного"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Выделенная техника
                </label>
                <CustomSelect
                  value={vehicleId}
                  onChange={setVehicleId}
                  searchable
                  options={[
                    { value: '', label: 'Без техники' },
                    ...vehicles.map((v) => ({
                      value: v.id,
                      label: `${v.hull_number} · ${v.name}`,
                    })),
                  ]}
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Целевая точка на карте
                </label>
                <button
                  type="button"
                  onClick={() => setMapPickerOpen(true)}
                  className="tactical-input w-full min-w-0 flex items-center justify-between gap-2 text-left hover:border-white/35 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0 flex-1">
                    <MapPin className="w-4 h-4 text-white shrink-0" />
                    {(() => {
                      const sel = markers.find((m) => m.id === markerId);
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
                  {markerId && (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMarkerId('');
                      }}
                      className="p-0.5 rounded hover:bg-white/10 text-neutral-400 hover:text-white shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                Подробности приказа
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Маршрут, инженерная разведка, условия выполнения..."
                className="tactical-input w-full"
              />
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
                disabled={saving}
                className="btn-primary px-5 py-2 text-xs disabled:opacity-40 cursor-pointer"
              >
                {saving ? 'Сохранение...' : 'Сохранить приказ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {mapPickerOpen && (
        <MapBasePickerModal
          layer={mapLayer}
          markers={markers}
          selectedId={markerId}
          onSelect={(id) => setMarkerId(id)}
          onClose={() => setMapPickerOpen(false)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Удалить задачу «${deleteTarget.code} ${deleteTarget.title}»?` : ''}
        description="Приказ будет удалён из журнала боевых задач."
        confirmLabel="Удалить"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
