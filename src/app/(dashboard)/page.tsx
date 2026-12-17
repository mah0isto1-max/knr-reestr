import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { KnrBoxLogo, VehicleTypeIcon } from '@/components/Icons';
import {
  RotatingAwardsCard,
  RotatingFormationsCard,
  RotatingMarkersCard,
  RotatingVehiclesCard,
} from '@/components/HqRotatingBlocks';
import type { Formation, VehicleType } from '@/types/database';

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
      .select('id, hull_number, name, type, status, role_bz, trial_notes, is_museum')
      .eq('is_museum', false)
      .order('updated_at', { ascending: false }),
    supabase
      .from('map_markers')
      .select('id, title, category, coord_x, coord_y, coord_z, description, updated_at')
      .not('description', 'like', '[[PING:%')
      .order('updated_at', { ascending: false }),
    supabase
      .from('awards_reprimands')
      .select(
        'id, kind, title, description, created_at, profile:profiles!awards_reprimands_profile_id_fkey(id, minecraft_nick)'
      )
      .order('created_at', { ascending: false }),
  ]);

  const formations = (formationsData as Formation[]) ?? [];
  const profileList = profiles ?? [];
  const vehicleList = vehicles ?? [];
  const markerList = markers ?? [];
  const awardList = recentAwards ?? [];

  const totalPersonnel = profileList.length;
  const activePersonnel = profileList.filter((p) => p.status === 'active').length;
  const activePct = totalPersonnel > 0 ? Math.round((activePersonnel / totalPersonnel) * 100) : 0;

  const totalVehicles = vehicleList.length;
  const operationalVehicles = vehicleList.filter((v) => v.status === 'operational').length;
  const trialsVehicles = vehicleList.filter((v) => v.status === 'trials').length;
  const defectVehicles = vehicleList.filter((v) => v.status === 'suspended_defect').length;

  const opPct = totalVehicles > 0 ? Math.round((operationalVehicles / totalVehicles) * 100) : 0;
  const trPct = totalVehicles > 0 ? Math.round((trialsVehicles / totalVehicles) * 100) : 0;
  const defPct = totalVehicles > 0 ? Math.max(0, 100 - opPct - trPct) : 0;

  const totalCapacity = formations.reduce((sum, f) => sum + (f.max_members || 0), 0);
  const assignedCount = profileList.filter((p) => Boolean(p.formation_id)).length;
  const fillPct = totalCapacity > 0 ? Math.round((assignedCount / totalCapacity) * 100) : 0;

  const groundCount = vehicleList.filter((v) => v.type === 'ground').length;
  const airCount = vehicleList.filter((v) => v.type === 'air').length;
  const seaCount = vehicleList.filter((v) => v.type === 'sea').length;
  const railCount = vehicleList.filter((v) => v.type === 'rail').length;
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
            задачам, наградам и ключевым точкам на карте.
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
        <Link
          href="/personnel"
          className="panel p-5 hover:border-white/20 transition-colors space-y-3"
        >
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

        <Link
          href="/admin"
          className="panel p-5 hover:border-white/20 transition-colors space-y-3"
        >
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
            Формирований: {formations.length}
          </div>
        </Link>

        <Link
          href="/transport"
          className="panel p-5 hover:border-white/20 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
            <span>Допуск техники к БЗ</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-white">
              {operationalVehicles}
            </span>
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
            <span className="text-4xl font-light font-mono text-white">{markerList.length}</span>
            <span className="mono-pill text-[9px]">LIVE</span>
          </div>
          <div className="text-xs text-neutral-400 font-mono">Единая карта сервера КНР</div>
        </Link>
      </div>

      {/* Main Operational Bento Grid: Rotating Formations (max 5) + Rotating Vehicles (max 2) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <RotatingFormationsCard formations={formations} profiles={profileList} />
        <RotatingVehiclesCard
          vehicles={vehicleList}
          opPct={opPct}
          trPct={trPct}
          defPct={defPct}
          operationalVehicles={operationalVehicles}
          trialsVehicles={trialsVehicles}
          defectVehicles={defectVehicles}
        />
      </div>

      {/* Bottom Row: Rotating Markers (max 5) + Rotating Awards (max 5) + Fleet Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <RotatingMarkersCard markers={markerList} />
        <RotatingAwardsCard awards={awardList} />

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
