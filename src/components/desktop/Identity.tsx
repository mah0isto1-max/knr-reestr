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
import { WorkBook } from './WorkBook';
import { Registry } from './Registry';

const labels = {
  passport: 'Паспорт',
  studio: 'Аватар',
  work: 'Трудовая',
  cities: 'Города',
  registry: 'Реестр',
  account: 'Профиль',
};
type Tab = keyof typeof labels;

export function Identity({ profile }: { profile: Profile }) {
  const [tab, setTab] = useState<Tab>('passport');
  const [visited, setVisited] = useState<Partial<Record<Tab, boolean>>>({ passport: true });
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
        <div className="os-segments" role="group" aria-label="Разделы KNR ID">
          <span
            aria-hidden
            style={{
              width: 100 / tabs.length + '%',
              transform: 'translateX(' + tabs.indexOf(active) * 100 + '%)',
            }}
          />
          {tabs.map((t) => (
            <button key={t} data-tab={t} aria-pressed={active === t} onClick={() => open(t)}>
              {labels[t]}
              {t === 'registry' && !!civic.data?.requests.length && (
                <i aria-label={'Заявок ' + civic.data.requests.length} className="civic-dot" />
              )}
            </button>
          ))}
        </div>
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
                ) : t === 'cities' ? (
                  <Cities doc={record} />
                ) : t === 'work' ? (
                  <WorkBook doc={record} />
                ) : t === 'account' ? (
                  <PlayerProfile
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
    </CivicContext.Provider>
  );
}
