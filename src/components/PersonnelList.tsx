'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, ArrowUpRight, List, GitFork } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Formation, PersonnelStatus, Profile, Rank } from '@/types/database';
import { PERSONNEL_STATUS_META, getMinecraftAvatarUrl } from '@/lib/constants';
import { CustomSelect } from '@/components/CustomSelect';
import { useAuth } from '@/components/AuthProvider';

interface PersonnelListProps {
  profiles: Profile[];
  ranks: Rank[];
  formations: Formation[];
}

export function PersonnelList({
  profiles: initialProfiles,
  ranks: initialRanks,
  formations: initialFormations,
}: PersonnelListProps) {
  const { onlineUserIds } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [ranks, setRanks] = useState<Rank[]>(initialRanks);
  const [formations, setFormations] = useState<Formation[]>(initialFormations);
  const [viewMode, setViewMode] = useState<'table' | 'tree'>('table');
  const [search, setSearch] = useState('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [formationFilter, setFormationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [onlyOnline, setOnlyOnline] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadFresh() {
      const supabase = createClient();
      const [pRes, rRes, fRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
          .order('joined_at', { ascending: false }),
        supabase.from('ranks').select('*').order('rank_order', { ascending: false }),
        supabase.from('formations').select('*').order('name', { ascending: true }),
      ]);
      if (!active) return;
      if (pRes.data) setProfiles(pRes.data as Profile[]);
      if (rRes.data) setRanks(rRes.data as Rank[]);
      if (fRes.data) setFormations(fRes.data as Formation[]);
    }
    void loadFresh();
    return () => {
      active = false;
    };
  }, []);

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
            `${p.minecraft_nick} ${p.callsign ?? ''} ${p.username ?? ''} ${p.rank?.name ?? ''} ${p.secondary_rank ?? ''} ${p.formation?.name ?? ''}`.toLowerCase();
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
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="eyebrow">
            Звания и формирования
          </div>
          <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-ink">
            Личный состав
          </h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-ink/[0.04] border border-ink/[0.08]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-accent text-on-accent'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Таблица
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'tree'
                  ? 'bg-accent text-on-accent'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <GitFork className="w-3.5 h-3.5" /> Иерархия
            </button>
          </div>
          <button
            type="button"
            aria-pressed={onlyOnline}
            onClick={() => setOnlyOnline((v) => !v)}
            className={`mono-pill cursor-pointer transition-colors ${
              onlyOnline
                ? '!bg-accent !text-on-accent !border-accent font-semibold'
                : 'hover:border-ink/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                onlyOnline
                  ? 'bg-emerald-600'
                  : 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
              }`}
            />
            Онлайн: {onlineCount}
          </button>
          <div className="mono-pill">
            {filtered.length} / {profiles.length}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Поиск бойцов"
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

      {(search || rankFilter !== 'all' || statusFilter !== 'all' || formationFilter !== 'all' || onlyOnline) && (
        <button type="button" className="text-accent text-sm hover:underline"
          onClick={() => {
            setSearch('');
            setRankFilter('all');
            setStatusFilter('all');
            setFormationFilter('all');
            setOnlyOnline(false);
          }}>
          Сбросить фильтры
        </button>
      )}
      {viewMode === 'tree' ? (
        <CommandHierarchyTree
          profiles={filtered}
          allProfilesById={profileById}
          onlineUserIds={onlineUserIds}
        />
      ) : (
        /* Reflow the table as cards on narrow screens. */
        <div className="panel roster overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-ink/[0.08] text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
                <th className="py-3.5 px-5">Боец / Позывной</th>
                <th className="py-3.5 px-5">Звание</th>
                <th className="py-3.5 px-5">Формирование</th>
                <th className="py-3.5 px-5">Командир</th>
                <th className="py-3.5 px-5">Статус</th>
                <th className="py-3.5 px-5 text-right">Дело</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/[0.06]">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-xs font-mono text-muted"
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
                      className="hover:bg-ink/[0.025] transition-colors group"
                    >
                      <td data-label="Боец" className="py-3.5 px-5">
                        <Link
                          href={`/personnel/${p.id}`}
                          className="flex items-center gap-3"
                        >
                          <div className="relative shrink-0">
                            <img
                              src={getMinecraftAvatarUrl(p.minecraft_nick, 40)}
                              alt={p.minecraft_nick}
                              className="w-9 h-9 rounded-lg border border-ink/15"
                            />
                            <span
                              title={isOnline ? 'Онлайн на сайте' : 'Не в сети'}
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-surface ${
                                isOnline
                                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                                  : 'bg-neutral-600'
                              }`}
                            />
                          </div>
                          <div>
                            <div className="text-sm font-medium text-ink flex flex-wrap items-center gap-2">
                              {p.minecraft_nick}
                              {p.is_superadmin && (
                                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-accent text-on-accent font-semibold">
                                  ОГ
                                </span>
                              )}
                              {isOnline && (
                                <span className="text-[10px] font-mono text-good">
                                  • онлайн
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-muted">
                              {p.callsign || `@${p.username}`}
                            </div>
                          </div>
                        </Link>
                      </td>

                      <td data-label="Звание" className="py-3.5 px-5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mono-pill text-ink">
                            {p.rank?.name || 'Без звания'}
                          </span>
                          {p.secondary_rank && (
                            <span className="mono-pill text-soft border-ink/15">
                              {p.secondary_rank}
                            </span>
                          )}
                        </div>
                      </td>

                      <td data-label="Формирование" className="py-3.5 px-5">
                        {p.formation ? (
                          <div>
                            <div className="text-sm text-soft">{p.formation.name}</div>
                            <div className="text-[11px] font-mono text-muted">
                              Лимит: {p.formation.max_members} бойцов
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs font-mono text-muted">—</span>
                        )}
                      </td>

                      <td data-label="Командир" className="py-3.5 px-5">
                        {commander ? (
                          <Link
                            href={`/personnel/${commander.id}`}
                            className="text-xs font-mono text-soft hover:text-ink transition-colors"
                          >
                            {commander.minecraft_nick}
                          </Link>
                        ) : (
                          <span className="text-xs font-mono text-muted">—</span>
                        )}
                      </td>

                      <td data-label="Статус" className="py-3.5 px-5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-soft whitespace-nowrap">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              p.status === 'active'
                                ? 'bg-good'
                                : 'bg-neutral-600'
                            }`}
                          />
                          {st.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <Link
                          href={`/personnel/${p.id}`}
                          className="inline-flex items-center gap-1 text-xs font-mono text-muted hover:text-ink transition-colors whitespace-nowrap"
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
      )}
    </div>
  );
}

function CommandHierarchyTree({
  profiles,
  allProfilesById,
  onlineUserIds,
}: {
  profiles: Profile[];
  allProfilesById: Record<string, Profile>;
  onlineUserIds: Set<string>;
}) {
  const { roots, childrenMap, hasDirectLinks, unlinked } = useMemo(() => {
    const idSet = new Set(profiles.map((p) => p.id));
    const cMap: Record<string, Profile[]> = {};
    const rList: Profile[] = [];
    let linksCount = 0;

    for (const p of profiles) {
      // Explicit commander OR leader of player's formation
      const parentId =
        p.commander_id && idSet.has(p.commander_id) && p.commander_id !== p.id
          ? p.commander_id
          : p.formation?.leader_id &&
            idSet.has(p.formation.leader_id) &&
            p.formation.leader_id !== p.id
          ? p.formation.leader_id
          : null;

      if (parentId) {
        if (!cMap[parentId]) cMap[parentId] = [];
        cMap[parentId].push(p);
        linksCount++;
      } else {
        rList.push(p);
      }
    }
    // Cyclic commander assignments have no root. Keep those players visible
    // without inventing a superior or repeating a subtree.
    const seen = new Set<string>();
    const queue = [...rList];
    for (const p of queue) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      queue.push(...(cMap[p.id] ?? []));
    }
    const unlinked = profiles.filter(p => !seen.has(p.id));
    return { roots: rList, childrenMap: cMap, hasDirectLinks: linksCount > 0, unlinked };
  }, [profiles]);

  const [treeMode, setTreeMode] = useState<'ranks' | 'commanders'>(() =>
    hasDirectLinks ? 'commanders' : 'ranks'
  );

  // Group profiles into hierarchy tiers by rank_order (descending)
  const rankTiers = useMemo(() => {
    const buckets = new Map<
      string,
      { label: string; order: number; members: Profile[] }
    >();
    for (const p of profiles) {
      const order = p.rank?.rank_order ?? 0;
      const label = p.rank?.name || 'Без звания';
      const key = `${order}::${label}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.members.push(p);
      } else {
        buckets.set(key, { label, order, members: [p] });
      }
    }
    return Array.from(buckets.values()).sort((a, b) => b.order - a.order);
  }, [profiles]);

  function renderCard(node: Profile, subsCount = 0, compact = false) {
    const isOnline = onlineUserIds.has(node.id);
    const deputy = node.deputy_id ? allProfilesById[node.deputy_id] : null;
    return (
      <Link
        href={`/personnel/${node.id}`}
        className={`flex items-center justify-between gap-3 p-3.5 rounded-xl bg-ink/[0.03] hover:bg-ink/[0.07] border border-ink/[0.1] hover:border-ink/30 transition-all ${
          compact ? 'min-w-[220px] max-w-[290px]' : 'min-w-[260px] max-w-xl w-full'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <img
              src={getMinecraftAvatarUrl(node.minecraft_nick, 40)}
              alt={node.minecraft_nick}
              className="w-9 h-9 rounded-lg border border-ink/15"
            />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-surface ${
                isOnline ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-neutral-600'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink flex items-center gap-1.5">
              <span className="truncate">{node.minecraft_nick}</span>
              {node.is_superadmin && (
                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-accent text-on-accent font-semibold shrink-0">
                  ОГ
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono text-muted mt-0.5 truncate">
              {node.secondary_rank
                ? node.secondary_rank
                : node.formation
                ? node.formation.name
                : node.callsign || 'Без формирования'}
              {deputy ? ` · Зам: ${deputy.minecraft_nick}` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="mono-pill text-ink text-[10px]">
            {node.rank?.name || 'Без звания'}
          </span>
          {subsCount > 0 && (
            <span className="text-[10px] font-mono text-muted">↓ {subsCount}</span>
          )}
        </div>
      </Link>
    );
  }

  function renderBranch(node: Profile, depth: number, visited: Set<string>) {
    if (visited.has(node.id)) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(node.id);
    const subs = childrenMap[node.id] ?? [];

    return (
      <div key={node.id} className={depth > 0 ? 'relative pl-6 sm:pl-9 pt-3' : 'pt-2'}>
        {depth > 0 && (
          <>
            <span
              aria-hidden="true"
              className="absolute left-2 sm:left-3.5 top-0 bottom-0 w-px bg-ink/15"
            />
            <span
              aria-hidden="true"
              className="absolute left-2 sm:left-3.5 top-9 w-4 sm:w-5 h-px bg-ink/20"
            />
          </>
        )}

        {renderCard(node, subs.length, false)}

        {subs.length > 0 && (
          <div className="space-y-1">
            {subs.map((child) => renderBranch(child, depth + 1, nextVisited))}
          </div>
        )}
      </div>
    );
  }

  if (profiles.length === 0) {
    return (
      <div className="panel p-12 text-center text-xs font-mono text-muted">
        Нет бойцов для отображения дерева.
      </div>
    );
  }

  return (
    <div className="panel p-6 space-y-6 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.08] pb-3.5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-soft">
            Дерево командования
          </div>
          <div className="text-[11px] font-mono text-muted mt-0.5">
            {treeMode === 'ranks'
              ? 'Иерархия по ступеням званий сверху вниз'
              : 'Связи по полю «Непосредственный командир» и главам формирований'}
          </div>
        </div>

        <div className="inline-flex gap-1 p-1 rounded-full bg-ink/[0.04] border border-ink/[0.08]">
          <button
            type="button"
            onClick={() => setTreeMode('ranks')}
            className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
              treeMode === 'ranks'
                ? 'bg-accent text-on-accent'
                : 'text-muted hover:text-ink'
            }`}
          >
            По званиям
          </button>
          <button
            type="button"
            onClick={() => setTreeMode('commanders')}
            className={`px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
              treeMode === 'commanders'
                ? 'bg-accent text-on-accent'
                : 'text-muted hover:text-ink'
            }`}
          >
            По командирам
          </button>
        </div>
      </div>

      {treeMode === 'ranks' ? (
        <div className="flex flex-col items-center py-2">
          {rankTiers.map((tier, tierIdx) => (
            <div key={`${tier.order}-${tier.label}`} className="w-full flex flex-col items-center">
              {tierIdx > 0 && (
                <div className="flex flex-col items-center" aria-hidden="true">
                  <div className="w-px h-6 bg-ink/25" />
                  <div className="w-2 h-2 rotate-45 border-r border-b border-ink/40 -mt-1.5 mb-2" />
                </div>
              )}

              <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-muted mb-2.5">
                {tier.label} · {tier.members.length}
              </div>

              <div className="relative flex flex-wrap justify-center gap-3 w-full max-w-5xl">
                {tier.members.length > 1 && (
                  <div
                    aria-hidden="true"
                    className="hidden sm:block absolute -top-2 left-1/4 right-1/4 h-px bg-ink/15"
                  />
                )}
                {tier.members.map((member) => (
                  <div key={member.id}>{renderCard(member, 0, true)}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {roots.map((root) => renderBranch(root, 0, new Set()))}
          {unlinked.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-wait">Проверьте связи командования. В этой группе есть замкнутая цепочка.</p>
              {unlinked.map(p => <div key={p.id}>{renderCard(p)}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
