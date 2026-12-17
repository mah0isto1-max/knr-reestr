'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronLeft, ChevronRight, Crown } from 'lucide-react';
import {
  MARKER_CATEGORY_META,
  VEHICLE_STATUS_META,
  VEHICLE_TYPE_META,
  getMinecraftAvatarUrl,
} from '@/lib/constants';
import { MarkerCategoryIcon, VehicleTypeIcon } from '@/components/Icons';
import type { Formation, MarkerCategory, VehicleStatus, VehicleType } from '@/types/database';

function getPageSlice<T>(items: T[], start: number, pageSize: number): T[] {
  return items.slice(start, start + pageSize);
}

function useCarouselPage(
  totalItems: number,
  pageSize: number,
  autoRotateMs: number | null
) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const [page, setPage] = useState(0);
  const [fading, setFading] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const transitionTo = (computeNext: (prev: number) => number) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setFading(true);
    timeoutRef.current = setTimeout(() => {
      setPage((prev) => computeNext(prev));
      setFading(false);
      timeoutRef.current = null;
    }, 200);
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!autoRotateMs || totalPages <= 1) return;
    const id = setInterval(() => {
      transitionTo((prev) => (prev + 1) % totalPages);
    }, autoRotateMs);
    return () => clearInterval(id);
  }, [totalPages, autoRotateMs]);

  const safePage = page % totalPages;
  const start = safePage * pageSize;

  return {
    page: safePage,
    totalPages,
    start,
    fading,
    next: () => transitionTo((p) => (p + 1) % totalPages),
    prev: () => transitionTo((p) => (p - 1 + totalPages) % totalPages),
  };
}

function CarouselPager({
  page,
  totalPages,
  onPrev,
  onNext,
}: {
  page: number;
  totalPages: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="inline-flex items-center gap-1 text-[10px] font-mono text-neutral-400">
      <button
        type="button"
        onClick={onPrev}
        className="p-1 rounded-full hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        aria-label="Назад"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>
      <span className="min-w-[28px] text-center">
        {page + 1}/{totalPages}
      </span>
      <button
        type="button"
        onClick={onNext}
        className="p-1 rounded-full hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        aria-label="Вперёд"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function RotatingFormationsCard({
  formations,
  profiles,
}: {
  formations: Formation[];
  profiles: { id: string; minecraft_nick: string; formation_id: string | null }[];
}) {
  const pager = useCarouselPage(formations.length, 3, null);
  const visible = getPageSlice(formations, pager.start, 3);

  return (
    <div className="panel p-6 lg:col-span-5 space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
          Формирования и укомплектованность
        </h2>
        <div className="flex items-center gap-2">
          <CarouselPager
            page={pager.page}
            totalPages={pager.totalPages}
            onPrev={pager.prev}
            onNext={pager.next}
          />
          <Link
            href="/personnel"
            className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            Состав <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {formations.length === 0 ? (
        <div className="text-xs font-mono text-neutral-500 py-8 text-center">
          Формирования не созданы.
        </div>
      ) : (
        <div
          key={pager.page}
          className={`space-y-3.5 transition-all duration-300 ease-out knr-rotate-in ${
            pager.totalPages > 1 ? 'min-h-[340px]' : ''
          } ${pager.fading ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'}`}
        >
          {visible.map((f) => {
            const members = profiles.filter((p) => p.formation_id === f.id);
            const leader = f.leader_id ? profiles.find((p) => p.id === f.leader_id) : null;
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
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{f.name}</div>
                    {leader && (
                      <div className="inline-flex items-center gap-1 text-[10px] font-mono text-neutral-400 mt-0.5">
                        <Crown className="w-2.5 h-2.5 text-white" />
                        Глава: {leader.minecraft_nick}
                      </div>
                    )}
                  </div>
                  <span className="mono-pill text-[10px] shrink-0">
                    {members.length} / {f.max_members} бойцов
                  </span>
                </div>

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
  );
}

export function RotatingVehiclesCard({
  vehicles,
  opPct,
  trPct,
  defPct,
  operationalVehicles,
  trialsVehicles,
  defectVehicles,
}: {
  vehicles: {
    id: string;
    hull_number: string;
    name: string;
    type: string;
    status: string;
    role_bz: string;
    trial_notes: string;
  }[];
  opPct: number;
  trPct: number;
  defPct: number;
  operationalVehicles: number;
  trialsVehicles: number;
  defectVehicles: number;
}) {
  const pager = useCarouselPage(vehicles.length, 2, 5500);
  const visible = getPageSlice(vehicles, pager.start, 2);

  return (
    <div className="panel p-6 lg:col-span-7 space-y-5 flex flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
          Контроль техники, испытания и допуск к БЗ
        </h2>
        <div className="flex items-center gap-2">
          <CarouselPager
            page={pager.page}
            totalPages={pager.totalPages}
            onPrev={pager.prev}
            onNext={pager.next}
          />
          <Link
            href="/transport"
            className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            Весь парк <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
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

      {/* Max 2 Vehicles Rotating Smoothly — Fixed Min Height Prevents Any Layout Shift */}
      <div className="flex-1 min-h-[300px]">
        {vehicles.length === 0 ? (
          <div className="text-xs font-mono text-neutral-500 py-8 text-center">
            Техника ещё не внесена в реестр.
          </div>
        ) : (
          <div
            key={pager.page}
            className={`space-y-3 transition-all duration-300 ease-out knr-rotate-in ${
              pager.fading ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'
            }`}
          >
            {visible.map((v, idx) => {
              const st =
                VEHICLE_STATUS_META[v.status as VehicleStatus] ?? VEHICLE_STATUS_META.reserve;
              const isOp = v.status === 'operational';
              const isDef = v.status === 'suspended_defect';

              return (
                <Link
                  key={`${v.id}-${idx}`}
                  href="/transport"
                  className={`block p-4 rounded-xl border space-y-2 h-[142px] overflow-hidden transition-colors hover:border-white/25 ${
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
                        <div className="text-[11px] font-mono text-neutral-500 truncate">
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
                    <p className="text-xs text-neutral-400 leading-relaxed pl-12 line-clamp-3">
                      {v.trial_notes}
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function RotatingMarkersCard({
  markers,
}: {
  markers: {
    id: string;
    title: string;
    category: string;
    coord_x: number;
    coord_y: number;
    coord_z: number;
    description: string;
  }[];
}) {
  const pager = useCarouselPage(markers.length, 7, null);
  const visible = getPageSlice(markers, pager.start, 7);

  return (
    <div className="panel p-6 lg:col-span-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
          Ключевые точки на карте
        </h2>
        <div className="flex items-center gap-2">
          <CarouselPager
            page={pager.page}
            totalPages={pager.totalPages}
            onPrev={pager.prev}
            onNext={pager.next}
          />
          <Link
            href="/map"
            className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            На карту <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {markers.length === 0 ? (
        <div className="text-xs text-neutral-500 font-mono py-8 text-center">
          Меток пока нет.
        </div>
      ) : (
        <div
          key={pager.page}
          className={`divide-y divide-white/[0.06] transition-all duration-300 ease-out knr-rotate-in ${
            pager.totalPages > 1 ? 'min-h-[430px]' : ''
          } ${pager.fading ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'}`}
        >
          {visible.map((m) => {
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
                    <div className="text-sm text-white font-medium truncate">{m.title}</div>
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
  );
}

export function RotatingAwardsCard({
  awards,
}: {
  awards: {
    id: string;
    kind: string;
    title: string;
    description: string;
    profile:
      | { id: string; minecraft_nick: string }
      | { id: string; minecraft_nick: string }[]
      | null;
  }[];
}) {
  const pager = useCarouselPage(awards.length, 5, null);
  const visible = getPageSlice(awards, pager.start, 5);

  return (
    <div className="panel p-6 lg:col-span-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
          Награды и взыскания
        </h2>
        <div className="flex items-center gap-2">
          <CarouselPager
            page={pager.page}
            totalPages={pager.totalPages}
            onPrev={pager.prev}
            onNext={pager.next}
          />
          <Link
            href="/personnel"
            className="text-xs font-mono text-neutral-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            Все дела <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {awards.length === 0 ? (
        <div className="text-xs text-neutral-500 font-mono py-8 text-center">
          Наград и взысканий пока нет.
        </div>
      ) : (
        <div
          key={pager.page}
          className={`space-y-3 transition-all duration-300 ease-out knr-rotate-in ${
            pager.totalPages > 1 ? 'min-h-[430px]' : ''
          } ${pager.fading ? 'opacity-0 translate-y-1.5' : 'opacity-100 translate-y-0'}`}
        >
          {visible.map((a) => {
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
                  <div className="text-[11px] text-neutral-500 leading-snug line-clamp-2">
                    {a.description}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
