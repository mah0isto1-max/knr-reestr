'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronsUp,
  LogOut,
  Medal,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserRound,
} from 'lucide-react';
import { PERSONNEL_STATUS_META, VEHICLE_STATUS_META } from '@/lib/constants';
import { hasAnyAdminAccess } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/client';
import type { AwardReprimand, Profile, RankHistoryEntry, Vehicle } from '@/types/database';
import type { Skin } from './Skin';
import type { IdentityRecord } from '@/lib/knr-id';
import { AvatarStage } from './AvatarStage';
import { ProfileJournal } from './ProfileJournal';
import { Autograph, birthdayText } from './CharacterSheet';

function date(value: string) {
  return new Date(value).toLocaleDateString('ru-RU');
}

type Records = {
  people: { id: string; minecraft_nick: string }[];
  leads: { name: string }[];
  history: RankHistoryEntry[];
  awards: AwardReprimand[];
  vehicles: Vehicle[];
};

function RecordGroup({
  title,
  icon,
  count,
  children,
}: {
  title: string;
  icon: ReactNode;
  count: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="id-records">
      <summary>
        {icon}
        {title}
        <span>{count}</span>
        <ChevronDown size={16} />
      </summary>
      <ul>{children}</ul>
    </details>
  );
}

function Service({ profile }: { profile: Profile }) {
  const [records, setRecords] = useState<Records | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { id, formation_id, commander_id, deputy_id } = profile;
  useEffect(() => {
    const db = createClient();
    const controller = new AbortController();
    const { signal } = controller;
    const officers = [commander_id, deputy_id].filter((v): v is string => Boolean(v));
    const assignments = ['assigned_profile_id.eq.' + id, 'engineer_id.eq.' + id];
    if (formation_id) assignments.push('crew_formation_id.eq.' + formation_id);
    setFailed(false);
    setRecords(null);
    Promise.all([
      officers.length
        ? db.from('profiles').select('id,minecraft_nick').in('id', officers).abortSignal(signal)
        : { data: [], error: null },
      db.from('formations').select('name').eq('leader_id', id).abortSignal(signal),
      db
        .from('rank_history')
        .select(
          'id,created_at,reason,old_rank:ranks!rank_history_old_rank_id_fkey(name),new_rank:ranks!rank_history_new_rank_id_fkey(name),changer:profiles!rank_history_changed_by_fkey(minecraft_nick)'
        )
        .eq('profile_id', id)
        .order('created_at', { ascending: false })
        .abortSignal(signal),
      db
        .from('awards_reprimands')
        .select(
          'id,kind,title,description,is_active,created_at,issuer:profiles!awards_reprimands_issued_by_fkey(minecraft_nick)'
        )
        .eq('profile_id', id)
        .order('created_at', { ascending: false })
        .abortSignal(signal),
      db
        .from('vehicles')
        .select('id,hull_number,name,status,assigned_profile_id,engineer_id')
        .or(assignments.join(','))
        .order('updated_at', { ascending: false })
        .abortSignal(signal),
    ]).then((results) => {
      if (signal.aborted) return;
      const [people, leads, history, awards, vehicles] = results;
      if (results.some((r) => r.error)) setFailed(true);
      setRecords({
        people: people.data,
        leads: leads.data,
        history: history.data,
        awards: awards.data,
        vehicles: vehicles.data,
      } as unknown as Records);
    });
    return () => controller.abort();
  }, [id, formation_id, commander_id, deputy_id, attempt]);

  const officer = (id: string | null) =>
    !id
      ? 'Не назначен'
      : !records
        ? '…'
        : records.people?.find((p) => p.id === id)?.minecraft_nick || 'Нет данных';
  const facts = [
    ['Позывной', profile.callsign || 'Не указан'],
    ['Звание', profile.rank ? profile.rank.name + ' · ранг ' + profile.rank.rank_order : 'Без звания'],
    ['Профессия', profile.secondary_rank || 'Не указана'],
    ['Формирование', profile.formation?.name || 'Не назначено'],
    ...(records?.leads?.length ? [['Возглавляет', records.leads.map((f) => f.name).join(', ')]] : []),
    ['Командир', officer(commander_id)],
    ['Заместитель', officer(deputy_id)],
    ['Discord', profile.discord_username || profile.discord_id || 'Не привязан'],
    ['В реестре с', date(profile.joined_at)],
  ];
  return (
    <>
      <dl>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {profile.notes && (
        <div className="id-notes">
          <h3>Характеристика</h3>
          <p>{profile.notes}</p>
        </div>
      )}
      {!records && <p role="status">Загрузка досье…</p>}
      {failed && (
        <div>
          <p role="alert">Часть досье не загрузилась.</p>
          <button className="tool-button" onClick={() => setAttempt((v) => v + 1)}>
            Повторить
          </button>
        </div>
      )}
      {records && (
        <div className="id-service">
          {records.awards &&
            (['award', 'reprimand'] as const).map((kind) => {
              const items = records.awards.filter((a) => a.kind === kind);
              const award = kind === 'award';
              return (
                <RecordGroup
                  key={kind}
                  title={award ? 'Награды' : 'Взыскания'}
                  icon={award ? <Medal /> : <ShieldAlert />}
                  count={
                    award ? items.length : 'Действуют · ' + items.filter((a) => a.is_active).length
                  }
                >
                  {!items.length && <li>Записей пока нет</li>}
                  {items.map((a) => (
                    <li key={a.id}>
                      <b>
                        {a.title}
                        {!a.is_active && ' · снято'}
                      </b>
                      {a.description && <p>{a.description}</p>}
                      <p>
                        {[date(a.created_at), a.issuer?.minecraft_nick].filter(Boolean).join(' · ')}
                      </p>
                    </li>
                  ))}
                </RecordGroup>
              );
            })}
          {records.history && (
            <RecordGroup title="История званий" icon={<ChevronsUp />} count={records.history.length}>
              {!records.history.length && <li>Звание ещё не менялось</li>}
              {records.history.map((h) => (
                <li key={h.id}>
                  <b>
                    {h.old_rank?.name || 'Без звания'} → {h.new_rank?.name || 'Без звания'}
                  </b>
                  {h.reason && <p>{h.reason}</p>}
                  <p>{[date(h.created_at), h.changer?.minecraft_nick].filter(Boolean).join(' · ')}</p>
                </li>
              ))}
            </RecordGroup>
          )}
          {records.vehicles && (
            <RecordGroup title="Техника" icon={<Truck />} count={records.vehicles.length}>
              {!records.vehicles.length && <li>Нет закреплённой техники</li>}
              {records.vehicles.map((v) => (
                <li key={v.id}>
                  <b>
                    {v.hull_number} · {v.name}
                  </b>
                  <p>
                    {v.assigned_profile_id === id
                      ? 'Закреплена за вами'
                      : v.engineer_id === id
                        ? 'Вы инженер'
                        : 'Техника формирования'}{' '}
                    · {VEHICLE_STATUS_META[v.status]?.label}
                  </p>
                </li>
              ))}
            </RecordGroup>
          )}
        </div>
      )}
    </>
  );
}

export function PlayerProfile({
  profile,
  skin,
  record,
  studio,
}: {
  profile: Profile;
  skin: Skin | null;
  record: IdentityRecord;
  studio: () => void;
}) {
  const [section, setSection] = useState<'service' | 'posts'>('service');
  const [opened, open] = useState(false);
  const [turn, rotate] = useState<number | null>(null);
  const info = record.character_info;
  const pose = record.avatar_pose;
  useEffect(() => rotate(null), [pose]);
  const [exiting, setExiting] = useState(false);
  const [error, setError] = useState(false);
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
            <small>{PERSONNEL_STATUS_META[profile.status]?.label}</small>
          </div>
          <AvatarStage
            mode="profile"
            skin={skin}
            nick={profile.minecraft_nick}
            pose={turn === null ? pose : { ...pose, spin: false, turn }}
            onTurn={rotate}
          />
          <button className="profile-studio" onClick={studio}>
            Изменить аватар
          </button>
        </div>
        <div className="id-row">
          <h3>{profile.rank?.name || 'Без звания'}</h3>
          <p>@{profile.username}</p>
        </div>
        {info.bio && <p className="id-bio">{info.bio}</p>}
        <dl className="char-facts">
          <div>
            <dt>Гражданство</dt>
            <dd>КНР</dd>
          </div>
          {info.city && (
            <div>
              <dt>Проживание</dt>
              <dd>{info.city}</dd>
            </div>
          )}
          {info.sex && (
            <div>
              <dt>Пол</dt>
              <dd>{info.sex}</dd>
            </div>
          )}
          {info.birthday && (
            <div>
              <dt>Дата рождения</dt>
              <dd>{birthdayText(info.birthday)}</dd>
            </div>
          )}
        </dl>
        {!!info.signature.length && <Autograph value={info.signature} />}
      </div>
      <div className="id-side">
        <div className="id-pills" aria-label="Содержание профиля">
          <button aria-pressed={section === 'service'} onClick={() => setSection('service')}>
            Служба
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
            <ProfileJournal userId={profile.id} />
          </div>
        )}
        <div className="os-account" hidden={section !== 'service'}>
          <Service profile={profile} />
          <Link href={'/personnel/' + profile.id}>
            <UserRound />
            Моё досье
            <ArrowUpRight />
          </Link>
          {hasAnyAdminAccess(profile) && (
            <Link href="/admin">
              <ShieldCheck />
              Управление реестром
              <ArrowUpRight />
            </Link>
          )}
          <button type="button" onClick={logout} disabled={exiting}>
            <LogOut />
            Выйти из аккаунта
          </button>
          {error && <p role="alert">Не удалось выйти. Проверьте соединение и повторите попытку.</p>}
        </div>
      </div>
    </div>
  );
}
