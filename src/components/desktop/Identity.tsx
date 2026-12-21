'use client';

import { useState, useRef, useReducer, useEffect } from 'react';
import type { Profile } from '@/types/database';
import { hasPermission } from '@/lib/permissions';
import { type Character, type Pose } from '@/lib/knr-id';
import { PassportCard, useDocument } from './Passport';
import { PlayerProfile } from './PlayerProfile';
import { useSkin } from './Skin';
import { AvatarStudio } from './AvatarStudio';

import { CivicContext, useCivicState } from './Civic';
import { Cities } from './Cities';
import { Employment } from './Employment';
import { Registry } from './Registry';

import { useSearchParams } from 'next/navigation';
import {
  IdCard,
  Box,
  BookOpen,
  Building2,
  UsersRound,
  Library,
  UserRound,
  Newspaper,
} from 'lucide-react';
import { Community } from './Community';

const icons = {
  passport: IdCard,
  studio: Box,
  work: BookOpen,
  cities: Building2,
  registry: Library,
  account: UserRound,
  feed: Newspaper,
  people: UsersRound,
};
const labels = {
  passport: 'Паспорт',
  studio: 'Аватар',
  work: 'Работа',
  cities: 'Города',
  account: 'Профиль',
  feed: 'Лента',
  people: 'Игроки',
  registry: 'Реестр',
};
type Tab = keyof typeof labels;
const groups: Partial<Record<Tab, string>> = {
  passport: 'Личное',
  feed: 'Сообщество',
  registry: 'Управление',
};

export function Identity({ profile }: { profile: Profile }) {
  const params = useSearchParams();
  const initial = params.get('section') || '';
  const first =
    Object.hasOwn(labels, initial) &&
    (initial !== 'registry' || hasPermission(profile, 'manage_accounts'))
      ? (initial as Tab)
      : 'passport';
  const [tab, setTab] = useState<Tab>(first);
  const [publicVisit, showPublic] = useReducer((n: number) => n + 1, 0);
  const [visited, setVisited] = useState<Partial<Record<Tab, boolean>>>({ [first]: true });
  const [revision, refresh] = useReducer((n: number) => n + 1, 0);
  const { record, setRecord, placeholder, error: docError } = useDocument(profile.id, revision);
  const root = useRef<HTMLDivElement>(null);
  const skin = useSkin(profile.id);
  const canBrowse = hasPermission(profile, 'manage_accounts');
  const tabs = (Object.keys(labels) as Tab[]).filter((t) => t !== 'registry' || canBrowse);
  const active = tabs.includes(tab) ? tab : 'passport';
  const civic = useCivicState(
    canBrowse,
    revision,
    refresh,
    active === 'registry' || !!record?.requested_city_id
  );
  function open(t: Tab) {
    civic.setError('');
    if (t !== active && ['registry', 'work', 'cities'].includes(t)) refresh();
    setVisited((prev) => ({ ...prev, [t]: true }));
    setTab(t);
    root.current
      ?.querySelector<HTMLButtonElement>('[data-tab="' + t + '"]')
      ?.focus({ preventScroll: true });
  }
  const status = record?.citizenship;
  useEffect(() => {
    const pane = root.current?.querySelector('.id-pane:has(.passport)');
    if (pane) pane.scrollTop = 0;
  }, [status]);
  async function save(field: 'character_info' | 'avatar_pose', value: Character | Pose) {
    const response = await fetch('/api/knr-id', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ field, value }),
    });
    if (!response.ok) throw new Error();
    const result = await response.json();
    setRecord((old) => old && { ...old, [field]: result.value });
  }
  return (
    <CivicContext.Provider value={civic}>
      <div className="knr-id" ref={root}>
        <nav className="id-rail" aria-label="Разделы KNR ID">
          {tabs.map((t) => {
            const Icon = icons[t];
            return (
              <button key={t} data-tab={t} aria-pressed={active === t} onClick={() => open(t)}>
                {groups[t] && (
                  <span className="rail-group" aria-hidden="true">
                    {groups[t]}
                  </span>
                )}
                <Icon aria-hidden size={17} />
                {labels[t]}
                {t === 'registry' && !!civic.data?.requests.length && (
                  <i aria-label={'Заявок ' + civic.data.requests.length} className="civic-dot" />
                )}
              </button>
            );
          })}
        </nav>
        <div className="id-main">
          {(civic.error || civic.loadingError || (record && docError)) && (
            <div className="civic-error id-row" role="alert">
              {civic.error || 'Не удалось обновить документы.'}
              <button
                className="id-edit"
                onClick={() => {
                  civic.setError('');
                  refresh();
                }}
              >
                Обновить
              </button>
            </div>
          )}
          {tabs.map(
            (t) =>
              visited[t] && (
                <div key={t} className="id-pane" hidden={active !== t}>
                  {t === 'registry' ? (
                    <Registry userId={profile.id} own={record} skin={skin} />
                  ) : !record ? (
                    placeholder
                  ) : t === 'feed' || t === 'people' ? (
                    <Community
                      publicVisit={t === 'people' ? publicVisit : 0}
                      start={t}
                      doc={record}
                      active={t === active}
                      deep={t === first ? params.get(t === 'people' ? 'player' : 'post') : null}
                    />
                  ) : t === 'cities' ? (
                    <Cities doc={record} />
                  ) : t === 'work' ? (
                    <Employment doc={record} active={active === t} />
                  ) : t === 'account' ? (
                    <PlayerProfile
                      publicPage={() => {
                        showPublic();
                        open('people');
                      }}
                      passport={() => open('passport')}
                      skin={skin.skin}
                      record={record}
                      studio={() => open('studio')}
                    />
                  ) : t === 'studio' ? (
                    record.citizenship === 'pending' ? (
                      <div className="civic-empty">
                        Редактирование аватара откроется после проверки заявления.
                      </div>
                    ) : (
                      <AvatarStudio
                        initial={record.avatar_pose}
                        nick={profile.minecraft_nick}
                        skin={skin.skin}
                        active={active === t}
                        save={(v) => save('avatar_pose', v)}
                      />
                    )
                  ) : (
                    <PassportCard
                      doc={record}
                      onApply={() => void civic.act({ action: 'apply' })}
                      state={skin}
                      save={(v) => save('character_info', v)}
                      studio={() => open('studio')}
                    />
                  )}
                </div>
              )
          )}
        </div>
      </div>
    </CivicContext.Provider>
  );
}
