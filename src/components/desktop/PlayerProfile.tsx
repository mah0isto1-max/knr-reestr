'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, IdCard, LogOut, UsersRound } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Skin } from './Skin';
import type { IdentityRecord } from '@/lib/knr-id';
import { AvatarStage } from './AvatarStage';
import { ProfileJournal } from './ProfileJournal';
import { Autograph, CitizenFacts } from './CharacterSheet';
import { passportNumber } from './Passport';

export function PlayerProfile({
  skin,
  record,
  studio,
  passport,
  publicPage,
}: {
  skin: Skin | null;
  record: IdentityRecord;
  studio: () => void;
  passport: () => void;
  publicPage: () => void;
}) {
  const [section, setSection] = useState<'citizen' | 'posts'>('citizen');
  const [opened, open] = useState(false);
  const [turn, rotate] = useState<number | null>(null);
  const [exiting, setExiting] = useState(false);
  const [error, setError] = useState(false);
  const { profile, character_info: info, avatar_pose: pose } = record;
  useEffect(() => rotate(null), [pose]);
  async function logout() {
    setExiting(true);
    try {
      const result = await createClient().auth.signOut({ scope: 'local' });
      if (result.error) throw result.error;
      window.location.replace('/');
    } catch {
      setError(true);
      setExiting(false);
    }
  }
  return (
    <div className="id-grid id-profile">
      <div className="profile-person">
        <div className="studio-view" data-background={pose.backdrop}>
          <div className="id-scene-name">
            <span>{profile.minecraft_nick}</span>
            <small>
              <IdCard size={16} />
              {record.citizenship === 'issued' ? passportNumber(record.serial) : 'Заявитель'}
            </small>
          </div>
          <AvatarStage
            mode="profile"
            skin={skin}
            nick={profile.minecraft_nick}
            pose={turn === null ? pose : { ...pose, spin: false, turn }}
            onTurn={rotate}
          />
          {record.citizenship !== 'pending' && (
            <button className="profile-studio" onClick={studio}>
              Изменить аватар
            </button>
          )}
        </div>
        {info.bio && (
          <div className="char-bio">
            <h3>О себе</h3>
            <p>{info.bio}</p>
          </div>
        )}
        {!!info.signature.length && <Autograph value={info.signature} />}
      </div>
      <div className="id-side">
        <div className="id-pills" aria-label="Содержание профиля">
          <button aria-pressed={section === 'citizen'} onClick={() => setSection('citizen')}>
            Сведения
          </button>
          <button
            aria-pressed={section === 'posts'}
            onClick={() => {
              open(true);
              setSection('posts');
            }}
          >
            Мой дневник
          </button>
        </div>
        {opened && (
          <div hidden={section !== 'posts'}>
            <ProfileJournal userId={record.profile_id} />
          </div>
        )}
        <div className="os-account" hidden={section !== 'citizen'}>
          <CitizenFacts doc={record} info={info} profile={profile} />
          <button type="button" className="citizen-link" onClick={passport}>
            <IdCard />
            {record.citizenship === 'issued' ? 'Открыть паспорт' : 'Открыть заявление'}
            <ArrowUpRight />
          </button>
          {record.citizenship === 'issued' && (
            <button type="button" className="citizen-link" onClick={publicPage}>
              <UsersRound />
              Публичная страница
              <ArrowUpRight />
            </button>
          )}
          <button type="button" disabled={exiting} onClick={logout}>
            <LogOut />
            Выйти из аккаунта
          </button>
          {error && <p role="alert">Не удалось выйти. Проверьте соединение и повторите попытку.</p>}
        </div>
      </div>
    </div>
  );
}
