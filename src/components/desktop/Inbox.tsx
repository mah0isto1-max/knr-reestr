'use client';
import { useState, useEffect, useReducer } from 'react';
import {
  CheckCheck,
  UserPlus,
  Heart,
  MessageCircle,
  IdCard,
  MapPin,
  BookOpen,
  Inbox as Tray,
} from 'lucide-react';
import { change, social, type Inbox, type Alert } from '@/lib/community';

export function useInbox(user?: string, open = false) {
  const [snapshot, set] = useState<{ id: string; data: Inbox } | null>(null);
  const [error, fail] = useState(false);
  const [revision, refresh] = useReducer((n: number) => n + 1, 0);
  const data = snapshot?.id === user ? snapshot?.data : null;
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    let latest = 0;
    async function load() {
      if (document.hidden || !user) return;
      const id = ++latest;
      try {
        const value = await social<Inbox>('inbox', {}, controller.signal);
        if (id === latest && !controller.signal.aborted) {
          set({ id: user, data: value });
          fail(false);
        }
      } catch {
        if (id === latest && !controller.signal.aborted) fail(true);
      }
    }
    void load();
    const timer = setInterval(load, open ? 18000 : 60000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    window.addEventListener('knr-inbox', load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
      window.removeEventListener('knr-inbox', load);
    };
  }, [user, open, revision]);
  async function read(id?: string) {
    try {
      await change('read', id ? { id } : {});
      refresh();
    } catch {
      fail(true);
    }
  }
  return { data, error, read, refresh, count: (data?.unread || 0) + (data?.requests || 0) };
}

const icons = {
  like: Heart,
  comment: MessageCircle,
  follow: UserPlus,
  passport: IdCard,
  cities: MapPin,
  work: BookOpen,
};
function target(a: Alert) {
  if (a.kind === 'work') {
    if (a.title.startsWith('Организации ·')) return 'organizations';
    if (a.title.startsWith('Новый отклик ·')) return 'employer';
    if (/^(Приняты на работу|Отклик отклонён) ·/.test(a.title)) return 'applications';
  }
  if (a.post) return 'feed&post=' + a.post;
  if (a.sender) return 'people&player=' + a.sender;
  return a.kind;
}
export function InboxList({ inbox }: { inbox: ReturnType<typeof useInbox> }) {
  const { data, error, read, refresh } = inbox;
  const open = (section: string) =>
    window.history.replaceState(
      { desktop: window.history.state?.desktop },
      '',
      section === 'organizations'
        ? '/?app=organizations&section=mine'
        : (section === 'applications' || section === 'employer'
            ? '/?app=employment&section='
            : '/?app=profile&section=') + section
    );
  if (!data && !error) return <p>Загрузка уведомлений…</p>;
  return (
    <div className="knr-inbox">
      {error && (
        <button className="id-edit" onClick={refresh}>
          Не удалось обновить. Повторить
        </button>
      )}
      {!!data?.requests && (
        <button className="inbox-task" onClick={() => open('registry&queue=1')}>
          <Tray size={18} />
          Заявки на проверку · {data.requests}
        </button>
      )}
      {!!data?.unread && (
        <button className="id-edit" onClick={() => void read()}>
          <CheckCheck size={16} />
          Прочитать все · {data.unread}
        </button>
      )}
      {data?.items.map((item) => {
        const Icon = icons[item.kind];
        return (
          <button
            key={item.id}
            className="inbox-item"
            data-new={!item.seen}
            onClick={() => {
              if (!item.seen) void read(item.id);
              open(target(item));
            }}
          >
            <Icon size={18} />
            <span>
              {item.title}
              {item.nick ? ' · ' + item.nick : ''}
              <small>
                {new Date(item.date).toLocaleString('ru-RU', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
