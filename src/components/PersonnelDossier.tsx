'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Award, AlertOctagon, Save, Plus, Check, Copy, Shield, Crown } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { canManageTarget, getRankOrder, hasPermission } from '@/lib/permissions';
import {
  PERSONNEL_STATUS_META,
  VEHICLE_STATUS_META,
  getMinecraftAvatarUrl,
} from '@/lib/constants';
import { PlayerPicker } from '@/components/PlayerPicker';
import { CustomSelect } from '@/components/CustomSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type {
  AwardReprimand,
  Formation,
  PersonnelStatus,
  Profession,
  Profile,
  Rank,
  RankHistoryEntry,
  Vehicle,
} from '@/types/database';

interface PersonnelDossierProps {
  target: Profile;
  allProfiles: Profile[];
  ranks: Rank[];
  formations: Formation[];
  professions?: Profession[];
  history: RankHistoryEntry[];
  awards: AwardReprimand[];
  vehicles: Vehicle[];
}

export function PersonnelDossier({
  target,
  allProfiles,
  ranks,
  formations,
  professions = [],
  history: initialHistory,
  awards: initialAwards,
  vehicles,
}: PersonnelDossierProps) {
  const router = useRouter();
  const { profile: actor, onlineUserIds, refreshProfile } = useAuth();
  const isTargetOnline = onlineUserIds.has(target.id);
  const [elevateOpen, setElevateOpen] = useState(false);
  const [elevateMsg, setElevateMsg] = useState<string | null>(null);

  const isSelf = actor?.id === target.id;
  const canPromote =
    hasPermission(actor, 'personnel_promote') && canManageTarget(actor, target);
  const canManageFormations =
    hasPermission(actor, 'manage_formations') && (canManageTarget(actor, target) || isSelf);
  const canEditNotes =
    hasPermission(actor, 'personnel_edit_notes') && canManageTarget(actor, target);
  const canIssueAwards =
    hasPermission(actor, 'personnel_awards') && canManageTarget(actor, target);
  const canEditDossier =
    canPromote || canManageFormations || canEditNotes || actor?.is_superadmin;

  const actorRankOrder = getRankOrder(actor);
  const assignableRanks = ranks.filter(
    (r) => actor?.is_superadmin || r.rank_order < actorRankOrder
  );

  const [callsign, setCallsign] = useState(target.callsign || '');
  const [minecraftNick, setMinecraftNick] = useState(target.minecraft_nick);
  const [rankId, setRankId] = useState(target.rank_id || '');
  const [secondaryRank, setSecondaryRank] = useState(target.secondary_rank || '');
  const [formationId, setFormationId] = useState(target.formation_id || '');
  const [commanderId, setCommanderId] = useState(target.commander_id || '');
  const [deputyId, setDeputyId] = useState(target.deputy_id || '');
  const [status, setStatus] = useState<PersonnelStatus>(target.status);
  const [notes, setNotes] = useState(target.notes || '');
  const [discordUsername, setDiscordUsername] = useState(target.discord_username || '');
  const [discordId, setDiscordId] = useState(target.discord_id || '');
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [linkingDiscord, setLinkingDiscord] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [rankReason, setRankReason] = useState('');

  async function handleLinkDiscord() {
    setLinkError(null);
    setLinkingDiscord(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.linkIdentity({
        provider: 'discord',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/personnel/${target.id}`,
        },
      });
      if (error) {
        setLinkError(
          error.message.includes('Manual linking')
            ? 'Включите «Allow manual linking» в Supabase → Authentication → Settings'
            : error.message
        );
        setLinkingDiscord(false);
      }
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Не удалось привязать Discord');
      setLinkingDiscord(false);
    }
  }
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [awards, setAwards] = useState<AwardReprimand[]>(initialAwards);
  const [history, setHistory] = useState<RankHistoryEntry[]>(initialHistory);
  const [newRecordKind, setNewRecordKind] = useState<'award' | 'reprimand'>('award');
  const [newRecordTitle, setNewRecordTitle] = useState('');
  const [newRecordDesc, setNewRecordDesc] = useState('');
  const [addingRecord, setAddingRecord] = useState(false);
  const [showAllVehicles, setShowAllVehicles] = useState(false);

  const MAX_VISIBLE_VEHICLES = 5;
  const visibleVehicles = showAllVehicles
    ? vehicles
    : vehicles.slice(0, MAX_VISIBLE_VEHICLES);
  const hiddenVehiclesCount = Math.max(0, vehicles.length - MAX_VISIBLE_VEHICLES);

  function pluralizeTransport(n: number): string {
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return 'Транспортов';
    if (mod10 === 1) return 'Транспорт';
    if (mod10 >= 2 && mod10 <= 4) return 'Транспорта';
    return 'Транспортов';
  }

  const commander = allProfiles.find((p) => p.id === target.commander_id);
  const deputy = allProfiles.find((p) => p.id === target.deputy_id);
  const ledFormations = formations.filter((f) => f.leader_id === target.id);
  const st = PERSONNEL_STATUS_META[target.status] ?? PERSONNEL_STATUS_META.active;

  async function handleSaveDossier(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    if (!isSupabaseConfigured()) {
      setFeedback('Сохранено в демо-сессии.');
      setSaving(false);
      return;
    }

    try {
      const supabase = createClient();
      const rankChanged = rankId !== (target.rank_id || '');

      const updatePayload: Record<string, unknown> = {
        callsign: callsign.trim(),
        minecraft_nick: minecraftNick.trim(),
        secondary_rank: secondaryRank.trim(),
        formation_id: formationId || null,
        commander_id: commanderId || null,
        deputy_id: deputyId || null,
        status,
        notes: notes.trim(),
        discord_username: discordUsername.trim(),
        discord_id: discordId.trim(),
        updated_at: new Date().toISOString(),
      };

      if (canPromote || actor?.is_superadmin) {
        updatePayload.rank_id = rankId || null;
      }

      const { error } = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', target.id);

      if (error) {
        setFeedback(`Ошибка: ${error.message}`);
        return;
      }

      if (rankChanged && (canPromote || actor?.is_superadmin)) {
        const { data: histRow } = await supabase
          .from('rank_history')
          .insert({
            profile_id: target.id,
            old_rank_id: target.rank_id,
            new_rank_id: rankId || null,
            changed_by: actor?.id ?? null,
            reason: rankReason.trim() || 'Приказ командования',
          })
          .select(
            '*, old_rank:ranks!rank_history_old_rank_id_fkey(*), new_rank:ranks!rank_history_new_rank_id_fkey(*), changer:profiles!rank_history_changed_by_fkey(id, minecraft_nick, callsign)'
          )
          .single();

        if (histRow) {
          setHistory((prev) => [histRow as RankHistoryEntry, ...prev]);
        }
        const oldRankName = ranks.find((r) => r.id === target.rank_id)?.name ?? 'Без звания';
        const newRankName = ranks.find((r) => r.id === rankId)?.name ?? 'Без звания';
        void fetch('/api/discord/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'rank_changed',
            targetProfileId: target.id,
            oldRank: oldRankName,
            newRank: newRankName,
            reason: rankReason.trim() || 'Приказ командования',
          }),
        });
        setRankReason('');
      }

      setFeedback('Личное дело обновлено.');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleAddAwardReprimand(e: React.FormEvent) {
    e.preventDefault();
    if (!newRecordTitle.trim()) return;
    setAddingRecord(true);

    if (!isSupabaseConfigured()) {
      setAwards((prev) => [
        {
          id: `demo-aw-${Date.now()}`,
          profile_id: target.id,
          kind: newRecordKind,
          title: newRecordTitle.trim(),
          description: newRecordDesc.trim(),
          issued_by: actor?.id ?? null,
          is_active: true,
          created_at: new Date().toISOString(),
          issuer: actor,
        },
        ...prev,
      ]);
      setNewRecordTitle('');
      setNewRecordDesc('');
      setAddingRecord(false);
      return;
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('awards_reprimands')
        .insert({
          profile_id: target.id,
          kind: newRecordKind,
          title: newRecordTitle.trim(),
          description: newRecordDesc.trim(),
          issued_by: actor?.id ?? null,
          is_active: true,
        })
        .select('*, issuer:profiles!awards_reprimands_issued_by_fkey(id, minecraft_nick, callsign)')
        .single();

      if (!error && data) {
        setAwards((prev) => [data as AwardReprimand, ...prev]);
        void fetch('/api/discord/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'award_issued',
            targetProfileId: target.id,
            kind: newRecordKind,
            title: newRecordTitle.trim(),
            reason: newRecordDesc.trim(),
          }),
        });
        setNewRecordTitle('');
        setNewRecordDesc('');
      }
    } finally {
      setAddingRecord(false);
    }
  }

  async function toggleRecordActive(rec: AwardReprimand) {
    const nextState = !rec.is_active;
    if (!isSupabaseConfigured()) {
      setAwards((prev) =>
        prev.map((item) => (item.id === rec.id ? { ...item, is_active: nextState } : item))
      );
      return;
    }
    const supabase = createClient();
    const { error } = await supabase
      .from('awards_reprimands')
      .update({ is_active: nextState })
      .eq('id', rec.id);

    if (!error) {
      setAwards((prev) =>
        prev.map((item) => (item.id === rec.id ? { ...item, is_active: nextState } : item))
      );
    }
  }

  const awardsOnly = awards.filter((a) => a.kind === 'award');
  const reprimandsOnly = awards.filter((a) => a.kind === 'reprimand');

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      <Link
        href="/personnel"
        className="inline-flex items-center gap-1.5 text-xs font-mono text-neutral-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Назад к личному составу
      </Link>

      {/* Dossier Header */}
      <div className="panel p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <img
            src={getMinecraftAvatarUrl(target.minecraft_nick, 96)}
            alt={target.minecraft_nick}
            className="w-20 h-20 rounded-2xl grayscale contrast-110 border border-white/15 shrink-0"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-white">
                {target.minecraft_nick}
              </h1>
              {target.callsign && (
                <span className="font-mono text-sm text-neutral-400">«{target.callsign}»</span>
              )}
              {target.is_superadmin && (
                <span className="px-2 py-0.5 rounded-full bg-white text-black text-[10px] font-mono font-semibold">
                  ВЫСШЕЕ ОГ
                </span>
              )}
              {ledFormations.map((lf) => (
                <span
                  key={lf.id}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-black text-[10px] font-mono font-semibold"
                >
                  <Crown className="w-3 h-3" />
                  Глава: {lf.name}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-2.5">
              <span className="mono-pill">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isTargetOnline
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                      : 'bg-neutral-600'
                  }`}
                />
                {isTargetOnline ? 'Онлайн на сайте' : 'Не в сети'}
              </span>
              <span className="mono-pill text-white">
                {target.rank?.name || 'Без звания'} (ранг {target.rank?.rank_order ?? 0})
              </span>
              {secondaryRank && (
                <span className="mono-pill border-white/25 bg-white/[0.06] text-neutral-100">
                  {secondaryRank}
                </span>
              )}
              <span className="mono-pill">{st.label}</span>
              {target.formation && (
                <span className="mono-pill">
                  {target.formation.name}
                </span>
              )}
              {(discordUsername || discordId) ? (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(discordUsername || discordId);
                    setCopiedDiscord(true);
                    setTimeout(() => setCopiedDiscord(false), 1600);
                  }}
                  title="Нажмите, чтобы скопировать Discord"
                  className="mono-pill hover:border-white/35 hover:text-white transition-colors cursor-pointer"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5 fill-current shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                  </svg>
                  <span>{discordUsername || discordId}</span>
                  {copiedDiscord ? (
                    <Check className="w-3 h-3 text-white" />
                  ) : (
                    <Copy className="w-3 h-3 text-neutral-500" />
                  )}
                </button>
              ) : isSelf ? (
                <button
                  type="button"
                  disabled={linkingDiscord}
                  onClick={handleLinkDiscord}
                  className="mono-pill !bg-white !text-black !border-white font-medium hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-3.5 h-3.5 fill-current shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                  </svg>
                  <span>{linkingDiscord ? 'Переход...' : 'Привязать Discord'}</span>
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-4 mt-3 text-xs font-mono text-neutral-500">
              <span>@{target.username}</span>
              {commander && (
                <Link
                  href={`/personnel/${commander.id}`}
                  className="hover:text-white transition-colors"
                >
                  Командир: {commander.minecraft_nick}
                </Link>
              )}
              {deputy && (
                <Link
                  href={`/personnel/${deputy.id}`}
                  className="hover:text-white transition-colors"
                >
                  Заместитель: {deputy.minecraft_nick}
                </Link>
              )}
              {isSelf && !actor?.is_superadmin && (
                <button
                  type="button"
                  onClick={() => {
                    setElevateMsg(null);
                    setElevateOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-neutral-600 hover:text-neutral-200 transition-colors cursor-pointer"
                >
                  <Shield className="w-3 h-3" /> Права ОГ
                </button>
              )}
              {elevateMsg && <span className="text-white">{elevateMsg}</span>}
              {linkError && <span className="text-neutral-300">{linkError}</span>}
            </div>
          </div>
        </div>

        <div className="flex gap-3 shrink-0">
          <div className="px-5 py-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-center">
            <div className="text-2xl font-light font-mono text-white">{awardsOnly.length}</div>
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
              Наград
            </div>
          </div>
          <div className="px-5 py-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-center">
            <div className="text-2xl font-light font-mono text-neutral-300">
              {reprimandsOnly.filter((r) => r.is_active).length}
            </div>
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
              Выговоров
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6 lg:col-span-2">
          {canEditDossier ? (
            <form onSubmit={handleSaveDossier} className="panel p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
                  Редактирование личного дела
                </h2>
                {feedback && <span className="text-xs font-mono text-white">{feedback}</span>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Ник Minecraft
                  </label>
                  <input
                    type="text"
                    value={minecraftNick}
                    onChange={(e) => setMinecraftNick(e.target.value)}
                    className="tactical-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Позывной
                  </label>
                  <input
                    type="text"
                    value={callsign}
                    onChange={(e) => setCallsign(e.target.value)}
                    className="tactical-input w-full"
                  />
                </div>

                {(canPromote || actor?.is_superadmin) && (
                  <div className="min-w-0">
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                      Основное звание
                    </label>
                    <CustomSelect
                      value={rankId}
                      onChange={setRankId}
                      options={[
                        { value: '', label: 'Без звания' },
                        ...assignableRanks.map((r) => ({
                          value: r.id,
                          label: r.name,
                          sublabel: `ранг ${r.rank_order}`,
                        })),
                      ]}
                    />
                  </div>
                )}

                <div className="min-w-0">
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Профессия
                  </label>
                  <CustomSelect
                    value={secondaryRank}
                    onChange={setSecondaryRank}
                    options={[
                      { value: '', label: 'Без профессии' },
                      ...professions.map((pr) => ({
                        value: pr.name,
                        label: pr.name,
                        sublabel: pr.description || undefined,
                      })),
                      ...(secondaryRank && !professions.some((pr) => pr.name === secondaryRank)
                        ? [{ value: secondaryRank, label: secondaryRank }]
                        : []),
                    ]}
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Статус службы
                  </label>
                  <CustomSelect
                    value={status}
                    onChange={(v) => setStatus(v as PersonnelStatus)}
                    options={(Object.keys(PERSONNEL_STATUS_META) as PersonnelStatus[]).map((k) => ({
                      value: k,
                      label: PERSONNEL_STATUS_META[k].label,
                    }))}
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Формирование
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

                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Непосредственный командир
                  </label>
                  <PlayerPicker
                    players={allProfiles.filter((p) => p.id !== target.id)}
                    value={commanderId}
                    onChange={setCommanderId}
                    placeholder="Выберите командира"
                    emptyLabel="Не указан"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Доверенный заместитель
                  </label>
                  <PlayerPicker
                    players={allProfiles.filter((p) => p.id !== target.id)}
                    value={deputyId}
                    onChange={setDeputyId}
                    placeholder="Выберите заместителя"
                    emptyLabel="Не назначен"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Discord ник
                  </label>
                  <input
                    type="text"
                    value={discordUsername}
                    onChange={(e) => setDiscordUsername(e.target.value)}
                    placeholder="username"
                    className="tactical-input w-full font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Discord ID
                  </label>
                  <input
                    type="text"
                    value={discordId}
                    onChange={(e) => setDiscordId(e.target.value)}
                    placeholder="123456789012345678"
                    className="tactical-input w-full font-mono"
                  />
                </div>

                {rankId !== (target.rank_id || '') && (
                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-white mb-1">
                      Основание смены звания
                    </label>
                    <input
                      type="text"
                      value={rankReason}
                      onChange={(e) => setRankReason(e.target.value)}
                      placeholder="За выполнение БЗ..."
                      className="tactical-input w-full"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Служебные заметки
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="tactical-input w-full"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:opacity-40 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Сохранение...' : 'Сохранить изменения'}
              </button>
            </form>
          ) : (
            target.notes && (
              <div className="panel p-6">
                <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400 mb-2">
                  Характеристика
                </h2>
                <p className="text-sm text-neutral-300 whitespace-pre-wrap">{target.notes}</p>
              </div>
            )
          )}

          {/* Awards & Reprimands */}
          <div className="panel p-6 space-y-4">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              Награды и взыскания
            </h2>

            {canIssueAwards && (
              <form
                onSubmit={handleAddAwardReprimand}
                className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.08] space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <CustomSelect
                    value={newRecordKind}
                    onChange={(v) => setNewRecordKind(v as 'award' | 'reprimand')}
                    options={[
                      { value: 'award', label: 'Награда' },
                      { value: 'reprimand', label: 'Взыскание' },
                    ]}
                  />
                  <input
                    type="text"
                    required
                    value={newRecordTitle}
                    onChange={(e) => setNewRecordTitle(e.target.value)}
                    placeholder="Название награды или выговора"
                    className="tactical-input sm:col-span-2"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={newRecordDesc}
                    onChange={(e) => setNewRecordDesc(e.target.value)}
                    placeholder="Основание приказа..."
                    className="tactical-input flex-1"
                  />
                  <button
                    type="submit"
                    disabled={addingRecord}
                    className="btn-primary px-4 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Внести
                  </button>
                </div>
              </form>
            )}

            {awards.length === 0 ? (
              <div className="text-xs font-mono text-neutral-500 py-4 text-center">
                Записей нет.
              </div>
            ) : (
              <div className="space-y-2.5">
                {awards.map((rec) => {
                  const isAward = rec.kind === 'award';
                  return (
                    <div
                      key={rec.id}
                      className={`p-4 rounded-xl border flex items-start justify-between gap-3 ${
                        rec.is_active
                          ? 'bg-white/[0.03] border-white/[0.12]'
                          : 'bg-white/[0.01] border-white/[0.05] opacity-50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {isAward ? (
                          <Award className="w-4 h-4 text-white mt-0.5 shrink-0" />
                        ) : (
                          <AlertOctagon className="w-4 h-4 text-neutral-400 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <div className="text-sm font-medium text-white flex items-center gap-2">
                            {rec.title}
                            {!isAward && !rec.is_active && (
                              <span className="mono-pill text-[9px]">СНЯТО</span>
                            )}
                          </div>
                          {rec.description && (
                            <p className="text-xs text-neutral-400 mt-1">{rec.description}</p>
                          )}
                          <div className="text-[11px] font-mono text-neutral-500 mt-1.5">
                            {rec.issuer?.minecraft_nick ?? 'Штаб ОГ'} •{' '}
                            {new Date(rec.created_at).toLocaleDateString('ru-RU')}
                          </div>
                        </div>
                      </div>
                      {canIssueAwards && !isAward && (
                        <button
                          type="button"
                          onClick={() => toggleRecordActive(rec)}
                          className="text-[11px] font-mono text-neutral-400 hover:text-white shrink-0 cursor-pointer"
                        >
                          {rec.is_active ? 'Снять' : 'Вернуть'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          <div className="panel p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
                Закреплённая техника
              </h2>
              {vehicles.length > 0 && (
                <span className="text-[11px] font-mono text-neutral-500">
                  {vehicles.length}
                </span>
              )}
            </div>
            {vehicles.length === 0 ? (
              <div className="text-xs font-mono text-neutral-500 py-2">
                Техника не закреплена.
              </div>
            ) : (
              <div className="space-y-2">
                {visibleVehicles.map((v) => {
                  const vst = VEHICLE_STATUS_META[v.status] ?? VEHICLE_STATUS_META.reserve;
                  const roles: string[] = [];
                  if (v.assigned_profile_id === target.id) roles.push('Ответственный');
                  if (v.engineer_id === target.id) roles.push('Инженер');
                  if (target.formation_id && v.crew_formation_id === target.formation_id) {
                    roles.push('Формирование');
                  }
                  return (
                    <Link
                      key={v.id}
                      href="/transport"
                      className="block p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.08] hover:border-white/25 transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-white">{v.hull_number}</span>
                        <span className="mono-pill text-[9px]">{vst.label}</span>
                      </div>
                      <div className="text-sm text-neutral-200">{v.name}</div>
                      {roles.length > 0 && (
                        <div className="text-[10px] font-mono text-neutral-500">
                          {roles.join(' · ')}
                        </div>
                      )}
                    </Link>
                  );
                })}

                {hiddenVehiclesCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllVehicles((prev) => !prev)}
                    className="btn-secondary w-full py-2 text-xs font-mono text-neutral-200 hover:text-white cursor-pointer"
                  >
                    {showAllVehicles
                      ? 'Свернуть список'
                      : `+${hiddenVehiclesCount} ${pluralizeTransport(hiddenVehiclesCount)}`}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="panel p-6 space-y-3">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              История повышений
            </h2>
            {history.length === 0 ? (
              <div className="text-xs font-mono text-neutral-500 py-2">
                Изменений звания нет.
              </div>
            ) : (
              <div className="space-y-2.5">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.08] text-xs space-y-1"
                  >
                    <div className="font-mono text-white">
                      <span className="text-neutral-500">{h.old_rank?.name || '—'}</span>
                      {' → '}
                      <span>{h.new_rank?.name || '—'}</span>
                    </div>
                    {h.reason && <div className="text-neutral-400">{h.reason}</div>}
                    <div className="text-[10px] font-mono text-neutral-500">
                      {h.changer?.minecraft_nick ?? 'Штаб'} •{' '}
                      {new Date(h.created_at).toLocaleDateString('ru-RU')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={elevateOpen}
        title="Выдача полных прав ОГ"
        description="Введите BOOTSTRAP_SECRET сервера, чтобы выдать вашему аккаунту все права."
        confirmLabel="Активировать права"
        inputMode={{
          placeholder: 'BOOTSTRAP_SECRET',
          type: 'password',
          minLength: 1,
        }}
        onConfirm={async (secret) => {
          setElevateOpen(false);
          const res = await fetch('/api/admin/elevate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secret }),
          });
          const data = await res.json();
          if (!res.ok) {
            setElevateMsg(data.error || 'Неверный секрет');
            return;
          }
          setElevateMsg('Полные права ОГ активированы');
          await refreshProfile();
          router.refresh();
        }}
        onCancel={() => setElevateOpen(false)}
      />
    </div>
  );
}
