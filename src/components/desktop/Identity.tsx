'use client';

import { useState } from 'react';
import type { Profile } from '@/types/database';
import { hasPermission } from '@/lib/permissions';
import { PassportBook } from './Passport';
import { PlayerProfile } from './PlayerProfile';
import { useSkin } from './Skin';

const labels = { passport: 'Паспорт', registry: 'Реестр', account: 'Профиль' };
type Tab = keyof typeof labels;

export function Identity({ profile }: { profile: Profile }) {
  const [tab, setTab] = useState<Tab>('passport');
  const [visited, setVisited] = useState<Partial<Record<Tab, boolean>>>({ passport: true });
  const skin = useSkin(profile.id);
  const canBrowse = hasPermission(profile, 'manage_accounts');
  const tabs = (Object.keys(labels) as Tab[]).filter((t) => t !== 'registry' || canBrowse);
  const active = tabs.includes(tab) ? tab : 'passport';
  return (
    <div className="knr-id">
      <div className="os-segments" role="group" aria-label="Разделы KNR ID">
        <span
          aria-hidden
          style={{
            width: 100 / tabs.length + '%',
            transform: 'translateX(' + tabs.indexOf(active) * 100 + '%)',
          }}
        />
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={active === t}
            onClick={() => {
              setVisited((prev) => ({ ...prev, [t]: true }));
              setTab(t);
            }}
          >
            {labels[t]}
          </button>
        ))}
      </div>
      {tabs.map(
        (t) =>
          visited[t] && (
            <div key={t} className="id-pane" hidden={active !== t}>
              {t === 'account' ? (
                <PlayerProfile profile={profile} skin={skin.skin} />
              ) : (
                <PassportBook userId={profile.id} registry={t === 'registry'} skin={skin} />
              )}
            </div>
          )
      )}
    </div>
  );
}
