'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, ArrowUpRight } from 'lucide-react';
import type { Formation, PersonnelStatus, Profile, Rank } from '@/types/database';
import { PERSONNEL_STATUS_META, getMinecraftAvatarUrl } from '@/lib/constants';
import { CustomSelect } from '@/components/CustomSelect';
import { useAuth } from '@/components/AuthProvider';

interface PersonnelListProps {
  profiles: Profile[];
  ranks: Rank[];
  formations: Formation[];
}

export function PersonnelList({ profiles, ranks, formations }: PersonnelListProps) {
  const { onlineUserIds } = useAuth();
  const [search, setSearch] = useState('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [formationFilter, setFormationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [onlyOnline, setOnlyOnline] = useState(false);

  const onlineCount = useMemo(
    () => profiles.filter((p) => onlineUserIds.has(p.id)).length,
    [profiles, onlineUserIds]
  );

  const profileById = useMemo(() => {
    const map: Record<string, Profile> = {};
    for (const p of profiles) map[p.id] = p;
    return map;
  }, [profiles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles
      .filter((p) => {
        if (onlyOnline && !onlineUserIds.has(p.id)) return false;
        if (rankFilter !== 'all' && p.rank_id !== rankFilter) return false;
        if (formationFilter !== 'all' && p.formation_id !== formationFilter) return false;
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (q) {
          const hay =
            `${p.minecraft_nick} ${p.callsign} ${p.username} ${p.rank?.name ?? ''} ${p.formation?.name ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = a.is_superadmin ? 999999 : (a.rank?.rank_order ?? 0);
        const rb = b.is_superadmin ? 999999 : (b.rank?.rank_order ?? 0);
        if (rb !== ra) return rb - ra;
        return a.minecraft_nick.localeCompare(b.minecraft_nick);
      });
  }, [profiles, search, rankFilter, formationFilter, statusFilter, onlyOnline, onlineUserIds]);

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-500">
            Военная иерархия КНР
          </div>
          <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
            Реестр званий и состав
          </h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setOnlyOnline((v) => !v)}
            className={`mono-pill cursor-pointer transition-colors ${
              onlyOnline
                ? '!bg-white !text-black !border-white font-semibold'
                : 'hover:border-white/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                onlyOnline
                  ? 'bg-emerald-600'
                  : 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
              }`}
            />
            Онлайн на сайте: {onlineCount}
          </button>
          <div className="mono-pill">
            Показано {filtered.length} из {profiles.length}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ник, позывной, отряд..."
            className="tactical-input w-full pl-9"
          />
        </div>

        <CustomSelect
          value={rankFilter}
          onChange={setRankFilter}
          options={[
            { value: 'all', label: 'Все звания' },
            ...ranks.map((r) => ({
              value: r.id,
              label: r.name,
              sublabel: `ранг ${r.rank_order}`,
            })),
          ]}
        />

        <CustomSelect
          value={formationFilter}
          onChange={setFormationFilter}
          searchable
          options={[
            { value: 'all', label: 'Все формирования' },
            ...formations.map((f) => ({
              value: f.id,
              label: f.name,
              sublabel: `до ${f.max_members} бойцов`,
            })),
          ]}
        />

        <CustomSelect
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'Любой статус' },
            ...(Object.keys(PERSONNEL_STATUS_META) as PersonnelStatus[]).map((key) => ({
              value: key,
              label: PERSONNEL_STATUS_META[key].label,
            })),
          ]}
        />
      </div>

      {/* Monochrome Table */}
      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                <th className="py-3.5 px-5">Боец / Позывной</th>
                <th className="py-3.5 px-5">Звание</th>
                <th className="py-3.5 px-5">Формирование</th>
                <th className="py-3.5 px-5">Командир</th>
                <th className="py-3.5 px-5">Статус</th>
                <th className="py-3.5 px-5 text-right">Дело</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-xs font-mono text-neutral-500"
                  >
                    Бойцы не найдены.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const st =
                    PERSONNEL_STATUS_META[p.status] ?? PERSONNEL_STATUS_META.active;
                  const commander = p.commander_id ? profileById[p.commander_id] : null;
                  const isOnline = onlineUserIds.has(p.id);

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-white/[0.025] transition-colors group"
                    >
                      <td className="py-3.5 px-5">
                        <Link
                          href={`/personnel/${p.id}`}
                          className="flex items-center gap-3"
                        >
                          <div className="relative shrink-0">
                            <img
                              src={getMinecraftAvatarUrl(p.minecraft_nick, 40)}
                              alt={p.minecraft_nick}
                              className="w-9 h-9 rounded-lg grayscale contrast-110 border border-white/15"
                            />
                            <span
                              title={isOnline ? 'Онлайн на сайте' : 'Не в сети'}
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0e0e10] ${
                                isOnline
                                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                                  : 'bg-neutral-600'
                              }`}
                            />
                          </div>
                          <div>
                            <div className="text-sm font-medium text-white flex items-center gap-2">
                              {p.minecraft_nick}
                              {p.is_superadmin && (
                                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-white text-black font-semibold">
                                  ОГ
                                </span>
                              )}
                              {isOnline && (
                                <span className="text-[10px] font-mono text-emerald-400">
                                  • онлайн
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-neutral-500">
                              {p.callsign || `@${p.username}`}
                            </div>
                          </div>
                        </Link>
                      </td>

                      <td className="py-3.5 px-5">
                        <span className="mono-pill text-white">
                          {p.rank?.name || 'Без звания'}
                        </span>
                      </td>

                      <td className="py-3.5 px-5">
                        {p.formation ? (
                          <div>
                            <div className="text-sm text-neutral-200">{p.formation.name}</div>
                            <div className="text-[11px] font-mono text-neutral-500">
                              Лимит: {p.formation.max_members} бойцов
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs font-mono text-neutral-600">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-5">
                        {commander ? (
                          <Link
                            href={`/personnel/${commander.id}`}
                            className="text-xs font-mono text-neutral-300 hover:text-white transition-colors"
                          >
                            {commander.minecraft_nick}
                          </Link>
                        ) : (
                          <span className="text-xs font-mono text-neutral-600">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-neutral-300 whitespace-nowrap">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              p.status === 'active'
                                ? 'bg-white shadow-[0_0_6px_#fff]'
                                : 'bg-neutral-600'
                            }`}
                          />
                          {st.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <Link
                          href={`/personnel/${p.id}`}
                          className="inline-flex items-center gap-1 text-xs font-mono text-neutral-400 hover:text-white transition-colors whitespace-nowrap"
                        >
                          Открыть <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
