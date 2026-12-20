'use client';

import { useState, useRef } from 'react';
import type { Profile } from '@/types/database';
import { hasPermission } from '@/lib/permissions';
import { type Character, type Pose } from '@/lib/knr-id';
import { PassportCard, PassportBook, useDocument } from './Passport';
import { PlayerProfile } from './PlayerProfile';
import { useSkin } from './Skin';
import { AvatarStudio } from './AvatarStudio';

const labels = { passport: 'Паспорт', studio: 'Аватар', registry: 'Реестр', account: 'Профиль' };
type Tab = keyof typeof labels;

export function Identity({ profile }: { profile: Profile }) {
  const [tab, setTab] = useState<Tab>('passport');
  const [visited, setVisited] = useState<Partial<Record<Tab, boolean>>>({ passport: true });
  const { record, setRecord, placeholder } = useDocument(profile.id);
  const root = useRef<HTMLDivElement>(null);
  const skin = useSkin(profile.id);
  const canBrowse = hasPermission(profile, 'manage_accounts');
  const tabs = (Object.keys(labels) as Tab[]).filter((t) => t !== 'registry' || canBrowse);
  const active = tabs.includes(tab) ? tab : 'passport';
  function open(t: Tab) {
    setVisited((prev) => ({ ...prev, [t]: true }));
    setTab(t);
    root.current
      ?.querySelector<HTMLButtonElement>('[data-tab="' + t + '"]')
      ?.focus({ preventScroll: true });
  }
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
          </button>
        ))}
      </div>
      {tabs.map(
        (t) =>
          visited[t] && (
            <div key={t} className="id-pane" hidden={active !== t}>
              {t === 'registry' ? (
                <PassportBook userId={profile.id} own={record} skin={skin} />
              ) : !record ? (
                placeholder
              ) : t === 'account' ? (
                <PlayerProfile
                  passport={() => open('passport')}
                  skin={skin.skin}
                  record={record}
                  studio={() => open('studio')}
                />
              ) : t === 'studio' ? (
                <AvatarStudio
                  initial={record.avatar_pose}
                  nick={profile.minecraft_nick}
                  skin={skin.skin}
                  active={active === t}
                  save={(v) => save('avatar_pose', v)}
                />
              ) : (
                <PassportCard
                  doc={record}
                  state={skin}
                  save={(v) => save('character_info', v)}
                  studio={() => open('studio')}
                />
              )}
            </div>
          )
      )}
    </div>
  );
}
