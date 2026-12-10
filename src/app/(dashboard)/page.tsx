import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  MARKER_CATEGORY_META,
  VEHICLE_STATUS_META,
  VEHICLE_TYPE_META,
  getMinecraftAvatarUrl,
} from '@/lib/constants';
import {
  KnrBoxLogo,
  MarkerCategoryIcon,
  VehicleTypeIcon,
} from '@/components/Icons';
import type {
  Formation,
  MarkerCategory,
  VehicleStatus,
  VehicleType,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function DashboardHomePage() {
  const supabase = await createServerSupabaseClient();
  const [
    { data: profiles },
    { data: formationsData },
    { data: vehicles },
    { data: markers },
    { data: recentAwards },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, minecraft_nick, callsign, status, formation_id, is_superadmin, rank:ranks(name, badge_color, rank_order)'
      )
      .order('joined_at', { ascending: false }),
    supabase.from('formations').select('*').order('name', { ascending: true }),
    supabase
      .from('vehicles')
      .select('id, hull_number, name, type, status, role_bz, trial_notes')
      .order('updated_at', { ascending: false }),
    supabase
      .from('map_markers')
      .select('id, title, category, coord_x, coord_y, coord_z, description, updated_at')
      .not('description', 'like', '[[PING:%')
      .order('updated_at', { ascending: false })
      .limit(8),
    supabase
      .from('awards_reprimands')
      .select(
        'id, kind, title, description, created_at, profile:profiles!awards_reprimands_profile_id_fkey(id, minecraft_nick)'
      )
      .order('created_at', { ascending: false })
      .limit(6),
  ]);

  const formations = (formationsData as Formation[]) ?? [];

  const totalPersonnel = profiles?.length ?? 0;
  const activePersonnel = profiles?.filter((p) => p.status === 'active').length ?? 0;
  const activePct = totalPersonnel > 0 ? Math.round((activePersonnel / totalPersonnel) * 100) : 0;

  const totalVehicles = vehicles?.length ?? 0;
  const operationalVehicles = vehicles?.filter((v) => v.status === 'operational').length ?? 0;
  const trialsVehicles = vehicles?.filter((v) => v.status === 'trials').length ?? 0;
  const defectVehicles = vehicles?.filter((v) => v.status === 'suspended_defect').length ?? 0;

  const opPct = totalVehicles > 0 ? Math.round((operationalVehicles / totalVehicles) * 100) : 0;
  const trPct = totalVehicles > 0 ? Math.round((trialsVehicles / totalVehicles) * 100) : 0;
  const defPct = totalVehicles > 0 ? Math.max(0, 100 - opPct - trPct) : 0;

  const totalCapacity = (formations ?? []).reduce((sum, f) => sum + (f.max_members || 0), 0);
  const assignedCount = (profiles ?? []).filter((p) => Boolean(p.formation_id)).length;
  const fillPct = totalCapacity > 0 ? Math.round((assignedCount / totalCapacity) * 100) : 0;

  const groundCount = vehicles?.filter((v) => v.type === 'ground').length ?? 0;
  const airCount = vehicles?.filter((v) => v.type === 'air').length ?? 0;
  const seaCount = vehicles?.filter((v) => v.type === 'sea').length ?? 0;
  const railCount = vehicles?.filter((v) => v.type === 'rail').length ?? 0;
  const maxType = Math.max(1, groundCount, airCount, seaCount, railCount);

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      {/* Hero Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-400">
            <KnrBoxLogo className="w-3.5 h-3.5 text-white" />
            Орган управления • Картонная Народная Республика
          </div>
          <h1 className="text-4xl sm:text-5xl font-medium tracking-[-0.035em] text-white leading-[1.06]">
            Штаб КНР
          </h1>
          <p className="text-sm text-neutral-400 max-w-2xl leading-relaxed">
            Оперативная сводка по укомплектованности формирований, допускам техники к боевым
            задачам, приказам командования и ключевым точкам на карте.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Link href="/map" className="btn-primary px-6 py-3 text-sm tracking-wide">
            Открыть карту
          </Link>
          <Link href="/transport" className="btn-secondary px-6 py-3 text-sm tracking-wide">
            Реестр техники
          </Link>
        </div>
      </div>

      {/* Top 4 KPI Bento Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link href="/personnel" className="panel p-5 hover:border-white/20 transition-colors space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
            <span>Личный состав</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-white">{activePersonnel}</span>
            <span className="text-sm font-mono text-neutral-500">/ {totalPersonnel}</span>
          </div>
          <div className="text-xs text-neutral-400 font-mono">
            {activePct}% на активной службе
          </div>
        </Link>

        <Link href="/admin" className="panel p-5 hover:border-white/20 transition-colors space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
            <span>Укомплектованность</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-white">{fillPct}%</span>
            <span className="text-sm font-mono text-neutral-500">
              ({assignedCount}/{totalCapacity})
            </span>
          </div>
          <div className="text-xs text-neutral-400 font-mono">
            Формирований: {formations?.length ?? 0}
          </div>
        </Link>

        <Link href="/transport" className="panel p-5 hover:border-white/20 transition-colors space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
            <span>Допуск техники к БЗ</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-white">{operationalVehicles}</span>
            <span className="text-sm font-mono text-neutral-500">/ {totalVehicles}</span>
          </div>
          <div className="text-xs text-neutral-400 font-mono">
            Испытания: {trialsVehicles} · Дефект: {defectVehicles}
          </div>
        </Link>

        <Link href="/map" className="panel p-5 hover:border-white/20 transition-colors space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
            <span>Тактические точки</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-white">
              {markers?.length ?? 0}
            </span>
            <span className="mono-pill text-[9px]">LIVE</span>
          </div>
          <div className="text-xs text-neutral-400 font-mono">
            Единая карта сервера КНР
          </div>
        </Link>
      </div>

      {/* Main Operational Bento Grid: Formations + Vehicle Readiness & Trials */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Formations & Manning Breakdown */}
        <div className="panel p-6 lg:col-span-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              Формирования и укомплектованность
            </h2>
            <Link
              href="/personnel"
              className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              Состав <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!formations || formations.length === 0 ? (
            <div className="text-xs font-mono text-neutral-500 py-8 text-center">
              Формирования не созданы.
            </div>
          ) : (
            <div className="space-y-4">
              {formations.map((f) => {
                const members = (profiles ?? []).filter((p) => p.formation_id === f.id);
                const ratio = Math.min(
                  100,
                  Math.round((members.length / Math.max(1, f.max_members)) * 100)
                );
                return (
                  <div
                    key={f.id}
                    className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.07] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-white truncate">{f.name}</div>
                      <span className="mono-pill text-[10px] shrink-0">
                        {members.length} / {f.max_members} бойцов
                      </span>
                    </div>

                    {/* Monochrome fill progress bar */}
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full bg-white rounded-full transition-all"
                        style={{ width: `${ratio}%` }}
                      />
                    </div>

                    {members.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {members.map((m) => (
                          <Link
                            key={m.id}
                            href={`/personnel/${m.id}`}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] text-neutral-200 transition-colors"
                          >
                            <img
                              src={getMinecraftAvatarUrl(m.minecraft_nick, 20)}
                              alt={m.minecraft_nick}
                              className="w-3.5 h-3.5 rounded-full grayscale"
                            />
                            <span>{m.minecraft_nick}</span>
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] font-mono text-neutral-600">
                        Свободные места: {f.max_members}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Vehicle BZ Readiness & Engineering Trial Control */}
        <div className="panel p-6 lg:col-span-7 space-y-5 flex flex-col">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              Контроль техники, испытания и допуск к БЗ
            </h2>
            <Link
              href="/transport"
              className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              Весь парк <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Segmented Monochrome Bar */}
          <div className="space-y-2">
            <div className="h-5 w-full rounded-md overflow-hidden flex gap-1 bg-white/[0.03] p-0.5">
              {operationalVehicles > 0 && (
                <div
                  className="h-full bg-white rounded-xs"
                  style={{ width: `${Math.max(10, opPct)}%` }}
                />
              )}
              {trialsVehicles > 0 && (
                <div
                  className="h-full bg-neutral-500 rounded-xs"
                  style={{ width: `${Math.max(10, trPct)}%` }}
                />
              )}
              {defectVehicles > 0 && (
                <div
                  className="h-full bg-neutral-800 mono-hatch rounded-xs"
                  style={{ width: `${Math.max(10, defPct)}%` }}
                />
              )}
            </div>
            <div className="flex flex-wrap gap-4 text-[10px] font-mono uppercase tracking-[0.12em] text-neutral-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-white" /> Допущено: {opPct}%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-neutral-500" /> Испытания: {trPct}%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs mono-hatch border border-white/25" /> Дефект:{' '}
                {defPct}%
              </span>
            </div>
          </div>

          {/* Detailed Vehicle List with Trial Notes */}
          <div className="space-y-2.5 flex-1">
            {!vehicles || vehicles.length === 0 ? (
              <div className="text-xs font-mono text-neutral-500 py-8 text-center">
                Техника ещё не внесена в реестр.
              </div>
            ) : (
              vehicles.map((v) => {
                const st =
                  VEHICLE_STATUS_META[v.status as VehicleStatus] ??
                  VEHICLE_STATUS_META.reserve;
                const isOp = v.status === 'operational';
                const isDef = v.status === 'suspended_defect';

                return (
                  <div
                    key={v.id}
                    className={`p-4 rounded-xl border space-y-2 ${
                      isDef
                        ? 'bg-white/[0.05] border-white/25'
                        : 'bg-white/[0.02] border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-white/[0.05] border border-white/[0.1] flex items-center justify-center text-white shrink-0">
                          <VehicleTypeIcon type={v.type as VehicleType} className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">
                            <span className="font-mono text-neutral-400 mr-2">
                              {v.hull_number}
                            </span>
                            {v.name}
                          </div>
                          <div className="text-[11px] font-mono text-neutral-500">
                            {VEHICLE_TYPE_META[v.type as VehicleType]?.label}
                            {v.role_bz ? ` · БЗ: ${v.role_bz}` : ''}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] shrink-0 whitespace-nowrap ${
                          isOp
                            ? 'bg-white text-black font-semibold'
                            : isDef
                            ? 'bg-black text-white border border-white/40'
                            : 'bg-white/[0.06] text-neutral-300 border border-white/15'
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>
                    {v.trial_notes && (
                      <p className="text-xs text-neutral-400 leading-relaxed pl-12">
                        {v.trial_notes}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Tactical Map Points + Recent Orders + Fleet Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Tactical Markers */}
        <div className="panel p-6 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              Ключевые точки на карте
            </h2>
            <Link
              href="/map"
              className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              На карту <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!markers || markers.length === 0 ? (
            <div className="text-xs text-neutral-500 font-mono py-8 text-center">
              Меток пока нет.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {markers.slice(0, 5).map((m) => {
                const cat =
                  MARKER_CATEGORY_META[m.category as MarkerCategory] ??
                  MARKER_CATEGORY_META.other;
                return (
                  <Link
                    key={m.id}
                    href={`/map?marker=${m.id}`}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-white/[0.02] -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-white/[0.05] border border-white/[0.1] flex items-center justify-center text-white shrink-0">
                        <MarkerCategoryIcon
                          category={m.category as MarkerCategory}
                          className="w-4 h-4"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm text-white font-medium truncate">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-neutral-500 truncate">
                          {cat.label}
                          {m.description ? ` — ${m.description}` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="mono-pill shrink-0">
                      {m.coord_x}, {m.coord_z}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Awards & Reprimands */}
        <div className="panel p-6 lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              Приказы: награды и взыскания
            </h2>
            <Link
              href="/personnel"
              className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              Все дела <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {!recentAwards || recentAwards.length === 0 ? (
            <div className="text-xs text-neutral-500 font-mono py-8 text-center">
              Приказов пока нет.
            </div>
          ) : (
            <div className="space-y-3">
              {recentAwards.map((a) => {
                const prof = Array.isArray(a.profile) ? a.profile[0] : a.profile;
                const isAward = a.kind === 'award';
                return (
                  <Link
                    key={a.id}
                    href={prof ? `/personnel/${prof.id}` : '/personnel'}
                    className="block p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.07] hover:border-white/20 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-white font-medium">
                        {prof?.minecraft_nick ?? 'Боец'}
                      </span>
                      <span
                        className={`text-[9px] font-mono uppercase px-2 py-0.5 rounded-full ${
                          isAward
                            ? 'bg-white text-black font-semibold'
                            : 'bg-white/[0.06] text-neutral-300 border border-white/20'
                        }`}
                      >
                        {isAward ? 'Награда' : 'Выговор'}
                      </span>
                    </div>
                    <div className="text-xs text-neutral-200 font-medium">{a.title}</div>
                    {a.description && (
                      <div className="text-[11px] text-neutral-500 leading-snug">
                        {a.description}
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Fleet Hatched Chart */}
        <div className="panel p-6 lg:col-span-3 flex flex-col justify-between space-y-5">
          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
            Парк по типам
          </div>

          <div className="grid grid-cols-4 gap-2.5 items-end h-44 pt-2">
            {[
              { type: 'ground' as VehicleType, label: 'Назем', val: groundCount, solid: true },
              { type: 'air' as VehicleType, label: 'Авиа', val: airCount, solid: false },
              { type: 'sea' as VehicleType, label: 'Флот', val: seaCount, solid: false },
              { type: 'rail' as VehicleType, label: 'ЖД', val: railCount, solid: false },
            ].map((bar) => {
              const heightPct = Math.max(18, Math.round((bar.val / maxType) * 100));
              return (
                <div
                  key={bar.type}
                  className="flex flex-col items-center gap-2 h-full justify-end"
                >
                  <span className="text-xs font-mono text-neutral-300">{bar.val}</span>
                  <div
                    className={`w-full rounded-lg border ${
                      bar.solid ? 'bg-white border-white' : 'mono-hatch border-white/15'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <VehicleTypeIcon type={bar.type} className="w-4 h-4 text-neutral-400" />
                  <span className="text-[9px] font-mono text-neutral-500">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
