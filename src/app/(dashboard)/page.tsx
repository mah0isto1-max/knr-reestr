import { OutpostScene } from '@/components/OutpostScene';
import { MetricDial } from '@/components/MetricDial';
import Link from 'next/link';
import { ArrowUpRight, Users, Network, MapPinned, Truck, Map } from 'lucide-react';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { VehicleTypeIcon } from '@/components/Icons';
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
      .or('description.is.null,description.not.like.[[PING:*')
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
  const defPct = totalVehicles > 0 ? Math.round((defectVehicles / totalVehicles) * 100) : 0;

  const totalCapacity = formations.reduce((sum, f) => sum + (f.max_members || 0), 0);
  const assignedCount = profileList.filter((p) => Boolean(p.formation_id)).length;
  const fillPct = totalCapacity > 0 ? Math.round((assignedCount / totalCapacity) * 100) : 0;

  const groundCount = vehicleList.filter((v) => v.type === 'ground').length;
  const airCount = vehicleList.filter((v) => v.type === 'air').length;
  const seaCount = vehicleList.filter((v) => v.type === 'sea').length;
  const railCount = vehicleList.filter((v) => v.type === 'rail').length;
  const maxType = Math.max(1, groundCount, airCount, seaCount, railCount);

  return (
    <div className="hq max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      <section className="hq-banner panel">
        <OutpostScene />
        <div className="eyebrow">Оперативная сводка</div>
        <h1>Штаб КНР</h1>
        <div className="flex gap-2 flex-wrap">
          <Link href="/map" className="btn-primary">
            <Map size={16} /> Открыть карту
          </Link>
          <Link href="/transport" className="btn-secondary">
            <Truck size={16} /> Реестр техники
          </Link>
        </div>
      </section>

      <div className="metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Link
          href="/personnel"
          className="panel p-5 hover:border-ink/20 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-muted">
            <span>
              <Users />
              Личный состав
            </span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-ink">{activePersonnel}</span>
            <span className="text-sm font-mono text-muted">/ {totalPersonnel}</span>
            <MetricDial percent={activePct} />
          </div>
          <div className="text-xs text-muted font-mono">{activePct}% на активной службе</div>
        </Link>

        <Link
          href="/personnel"
          className="panel p-5 hover:border-ink/20 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-muted">
            <span>
              <Network />
              Штат отрядов
            </span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-ink">{fillPct}%</span>
            <span className="text-sm font-mono text-muted">
              ({assignedCount}/{totalCapacity})
            </span>
            <MetricDial percent={fillPct} />
          </div>
          <div className="text-xs text-muted font-mono">Формирований: {formations.length}</div>
        </Link>

        <Link
          href="/transport"
          className="panel p-5 hover:border-ink/20 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-muted">
            <span>
              <Truck />
              Допуск к БЗ
            </span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-ink">{operationalVehicles}</span>
            <span className="text-sm font-mono text-muted">/ {totalVehicles}</span>
            <MetricDial percent={opPct} />
          </div>
          <div className="text-xs text-muted font-mono">
            Испытания: {trialsVehicles} · Дефект: {defectVehicles}
          </div>
        </Link>

        <Link href="/map" className="panel p-5 hover:border-ink/20 transition-colors space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-muted">
            <span>
              <MapPinned />
              Метки карты
            </span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-light font-mono text-ink">{markerList.length}</span>
            <MetricDial />
          </div>
          <div className="text-xs text-muted font-mono">
            Базы: {markerList.filter((m) => m.category === 'base').length}
          </div>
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
          <div className="fleet-title">Парк по типам</div>

          <div className="grid grid-cols-4 gap-2.5 items-end pt-2">
            {[
              { type: 'ground' as VehicleType, label: 'Назем', val: groundCount, solid: true },
              { type: 'air' as VehicleType, label: 'Авиа', val: airCount, solid: false },
              { type: 'sea' as VehicleType, label: 'Флот', val: seaCount, solid: false },
              { type: 'rail' as VehicleType, label: 'ЖД', val: railCount, solid: false },
            ].map((bar) => {
              const heightPct = Math.round((bar.val / maxType) * 100);
              return (
                <div key={bar.type} className="flex flex-col items-center gap-2 h-44 justify-end">
                  <span className="text-xs font-mono text-soft">{bar.val}</span>
                  <div
                    className={`fleet-bar w-full rounded-lg border ${
                      bar.solid ? 'bg-accent border-accent' : 'mono-hatch border-ink/15'
                    }`}
                    style={{
                      height: `${heightPct * 0.55}%`,
                      visibility: bar.val ? 'visible' : 'hidden',
                    }}
                  />
                  <VehicleTypeIcon type={bar.type} className="w-4 h-4 text-muted" />
                  <span className="text-[9px] font-mono text-muted">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
