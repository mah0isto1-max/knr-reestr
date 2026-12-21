'use client';

import { InboxList, type useInbox } from './Inbox';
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
  Medal,
  RotateCcw,
} from 'lucide-react';
import { ThemePicker } from '@/components/ThemePicker';
import { apps, appIds, type AppId } from '@/lib/apps';
import { Identity } from './Identity';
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

export function Account({ profile, login }: { profile: Profile | null; login: () => void }) {
  if (!profile)
    return (
      <div className="os-guest">
        <Fingerprint size={48} strokeWidth={1.4} />
        <h3>Паспорт КНР</h3>
        <p>Войдите в KNR ID, чтобы увидеть свой игровой паспорт и данные профиля.</p>
        <button className="btn-primary" onClick={login}>
          Войти в KNR OS <ArrowUpRight size={17} />
        </button>
      </div>
    );

  return <Identity key={profile.id} profile={profile} />;
}

type Activity = { id: string; date: string; title: string; rank?: boolean };

export function Notifications({
  userId,
  inbox,
}: {
  userId?: string;
  inbox: ReturnType<typeof useInbox>;
}) {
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
  const civil = <InboxList inbox={inbox} />;
  if (failed)
    return (
      <>
        {civil}
        <p role="alert">Не удалось загрузить события армии.</p>
      </>
    );
  if (!rows) return <p role="status">Загрузка уведомлений…</p>;
  if (
    !rows.length &&
    (inbox.messages || inbox.data?.items.length || inbox.data?.requests || !inbox.data)
  )
    return civil;
  if (!rows.length)
    return (
      <div className="os-guest">
        <Bell size={36} />
        <h3>Пока нет уведомлений</h3>
        <p>Здесь появятся решения по заявкам, события профиля и новости службы.</p>
      </div>
    );
  return (
    <>
      {civil}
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
    </>
  );
}
