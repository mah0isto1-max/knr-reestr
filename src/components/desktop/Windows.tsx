'use client';

import Link from 'next/link';
import { AppIcon } from './AppIcon';
import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bell,
  Check,
  ChevronsUp,
  Clock3,
  Fingerprint,
  LogOut,
  Medal,
  RotateCcw,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { ThemePicker } from '@/components/ThemePicker';
import { apps, appIds, type AppId } from '@/lib/apps';
import { PERSONNEL_STATUS_META } from '@/lib/constants';
import { hasAnyAdminAccess } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/client';
import type { Profile } from '@/types/database';
import { wallpapers, type Preferences, type Wallpaper } from './preferences';

export function Settings({
  prefs,
  save,
  move,
  storageError,
}: {
  prefs: Preferences;
  save: (next: Preferences) => void;
  move: (from: AppId, to: AppId) => void;
  storageError: boolean;
}) {
  const [organize, setOrganize] = useState(false);
  return (
    <div className="os-settings">
      <div className="os-segments">
        <button aria-pressed={!organize} onClick={() => setOrganize(false)}>
          Оформление
        </button>
        <button aria-pressed={organize} onClick={() => setOrganize(true)}>
          Порядок значков
        </button>
      </div>
      {storageError && (
        <p role="alert">Браузер не сохранил изменения. Они действуют до перезагрузки.</p>
      )}
      {organize ? (
        <>
          <ol className="os-order">
            {prefs.order.map((id, index) => (
              <li key={id}>
                <AppIcon id={id} />
                <span>{apps[id].title}</span>
                <button
                  aria-label={apps[id].title + ' выше'}
                  disabled={!index}
                  onClick={() => move(id, prefs.order[index - 1])}
                >
                  <ArrowUp size={17} />
                </button>
                <button
                  aria-label={apps[id].title + ' ниже'}
                  disabled={index === prefs.order.length - 1}
                  onClick={() => move(id, prefs.order[index + 1])}
                >
                  <ArrowDown size={17} />
                </button>
              </li>
            ))}
          </ol>
          <button className="tool-button" onClick={() => save({ ...prefs, order: appIds })}>
            <RotateCcw size={15} />
            Вернуть исходный порядок
          </button>
        </>
      ) : (
        <>
          <h3>Обои</h3>
          <div className="os-walls" role="group" aria-label="Обои">
            {(Object.keys(wallpapers) as Wallpaper[]).map((wallpaper) => (
              <button
                key={wallpaper}
                data-wall={wallpaper}
                aria-pressed={prefs.wallpaper === wallpaper}
                onClick={() => save({ ...prefs, wallpaper })}
              >
                <span>{prefs.wallpaper === wallpaper && <Check size={17} />}</span>
                {wallpapers[wallpaper]}
              </button>
            ))}
          </div>
          <ThemePicker inline />
          <button
            className="os-seconds"
            role="switch"
            aria-checked={prefs.seconds}
            onClick={() => save({ ...prefs, seconds: !prefs.seconds })}
          >
            <Clock3 size={18} /> Показывать секунды
            <span className="motion-switch" />
          </button>
        </>
      )}
    </div>
  );
}

export function Notes({ userId }: { userId?: string }) {
  const key = 'knr.note.v1.' + (userId || 'guest');
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<'ready' | 'saved' | 'error'>('ready');
  useEffect(() => {
    try {
      setValue(localStorage.getItem(key) || '');
    } catch {
      setStatus('error');
    }
  }, [key]);

  function write(next: string) {
    setValue(next);
    try {
      if (next) localStorage.setItem(key, next);
      else localStorage.removeItem(key);
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }
  return (
    <div className="os-notes">
      <textarea
        className="tactical-input"
        aria-label="Текст заметки"
        rows={10}
        maxLength={20000}
        value={value}
        onChange={(event) => write(event.target.value)}
        placeholder="Запишите идею или координаты…"
      />
      <p role="status">
        {status === 'error'
          ? 'Хранилище недоступно. Скопируйте текст перед закрытием.'
          : status === 'saved'
            ? 'Сохранено в этом браузере'
            : 'Автосохранение в этом браузере'}
        {!userId && ' · Гостевая заметка'}
      </p>
    </div>
  );
}

export function Account({ profile, login }: { profile: Profile | null; login: () => void }) {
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

  if (!profile)
    return (
      <div className="os-guest">
        <Fingerprint size={48} strokeWidth={1.4} />
        <h3>Единый аккаунт KNR ID</h3>
        <p>Войдите, чтобы открыть свой профиль, военный реестр и другие приложения КНР.</p>
        <button className="btn-primary" onClick={login}>
          Войти в KNR OS <ArrowUpRight size={17} />
        </button>
      </div>
    );

  const facts = [
    ['Позывной', profile.callsign || 'Не указан'],
    ['Звание', profile.rank?.name || 'Без звания'],
    ['Формирование', profile.formation?.name || 'Не назначено'],
    ['Discord', profile.discord_username || 'Не привязан'],
    ['В реестре с', new Date(profile.joined_at).toLocaleDateString('ru-RU')],
  ];
  return (
    <div className="os-account">
      <section>
        <span className="os-monogram" aria-hidden="true">
          {profile.minecraft_nick.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <h3>{profile.minecraft_nick}</h3>
          <p>{PERSONNEL_STATUS_META[profile.status]?.label}</p>
        </div>
      </section>
      <dl>
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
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
  );
}

type Activity = { id: string; date: string; title: string; rank?: boolean };

export function Notifications({ userId }: { userId?: string }) {
  const [rows, setRows] = useState<Activity[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const controller = new AbortController();
    const awards = supabase
      .from('awards_reprimands')
      .select('id, title, kind, created_at')
      .eq('profile_id', userId)
      .order('created_at', { ascending: false })
      .limit(10)
      .abortSignal(controller.signal);
    const changes = supabase
      .from('rank_history')
      .select('id, created_at, new_rank:ranks!rank_history_new_rank_id_fkey(name)')
      .eq('profile_id', userId)
      .order('created_at', { ascending: false })
      .limit(10)
      .abortSignal(controller.signal);
    Promise.all([awards, changes]).then(([issued, ranks]) => {
      if (controller.signal.aborted) return;
      if (issued.error || ranks.error) {
        setFailed(true);
        return;
      }
      const items = [
        ...issued.data.map((a) => ({
          id: a.id,
          date: a.created_at,
          title: (a.kind === 'award' ? 'Награда «' : 'Взыскание «') + a.title + '»',
        })),
        ...ranks.data.map((r) => {
          const rank = Array.isArray(r.new_rank) ? r.new_rank[0] : r.new_rank;
          return {
            id: r.id,
            date: r.created_at,
            rank: true,
            title: rank?.name ? 'Новое звание «' + rank.name + '»' : 'Звание снято',
          };
        }),
      ];
      setRows(items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 10));
    });
    return () => controller.abort();
  }, [userId]);

  if (!userId) return <p>Для просмотра уведомлений войдите в KNR OS.</p>;
  if (failed) return <p role="alert">Не удалось загрузить уведомления. Откройте их повторно.</p>;
  if (!rows) return <p role="status">Загрузка уведомлений…</p>;
  if (!rows.length)
    return (
      <div className="os-guest">
        <Bell size={36} />
        <h3>Пока нет уведомлений</h3>
        <p>Здесь появятся изменения звания, награды и взыскания из реестра.</p>
      </div>
    );
  return (
    <div className="os-notifications">
      {rows.map((row) => (
        <Link key={row.id} href={'/personnel/' + userId}>
          {row.rank ? <ChevronsUp /> : <Medal />}
          <div>
            {row.title}
            <p>{new Date(row.date).toLocaleDateString('ru-RU', { dateStyle: 'long' })}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
