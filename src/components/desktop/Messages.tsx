'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  MessageCircle,
  Search,
  Send,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
type Person = { id: string; name: string; visible: boolean };
type Room = {
  key: string;
  name: string;
  visible: boolean;
  unread: number;
  date: string | null;
  last: string | null;
};
type Line = { id: number; mine: boolean; body: string; sent_at: string; nick: string };
type Data = { rooms: Room[]; messages: Line[]; people: Person[] };
const api = '/api/messages';
const time = (s: string) =>
  new Date(s).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const day = (s: string) =>
  new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const notify = () => window.dispatchEvent(new Event('knr-chat'));
function Badge({ room }: { room: Room }) {
  const { onlineUserIds } = useAuth();
  return (
    <span className="chat-avatar" data-group={room.key.startsWith('g:')}>
      {room.key.startsWith('g:') ? <Building2 size={20} /> : room.name.slice(0, 1).toUpperCase()}
      {room.visible && onlineUserIds.has(room.key.slice(2)) && <i />}
    </span>
  );
}

export function Messages({ me }: { me: string }) {
  const { onlineUserIds } = useAuth();
  const params = useSearchParams();
  const [key, select] = useState(params.get('room') || ''),
    [rooms, setRooms] = useState<Room[] | null>(null);
  const [term, search] = useState(''),
    [tab, filter] = useState(0),
    [data, setData] = useState<Data | null>(null);
  const [drafts, write] = useState<Record<string, string>>({}),
    [busy, lock] = useState(false),
    [error, fail] = useState(''),
    [members, show] = useState(false);
  const [older, extend] = useState<Line[]>([]),
    [end, stop] = useState(false),
    [paging, page] = useState(false);
  const [away, move] = useState(false);
  const stream = useRef<HTMLDivElement>(null),
    field = useRef<HTMLTextAreaElement>(null);
  const version = useRef(0),
    view = useRef(0),
    near = useRef(true),
    sending = useRef(false);
  const nonce = useRef<{ key: string; body: string; id: string } | null>(null);
  const current = rooms?.find((r) => r.key === key),
    group = key.startsWith('g:'),
    draft = drafts[key] || '';
  const latest = data?.messages.at(-1)?.id;
  const history = [...older, ...(data?.messages ?? [])];
  const visible = rooms?.filter(
    (r) =>
      (tab === 0 || r.key.startsWith(tab === 1 ? 'u:' : 'g:')) &&
      r.name.toLowerCase().includes(term.trim().toLowerCase())
  );
  function open(next: string) {
    if (next === key) return;
    view.current++;
    version.current++;
    select(next);
    setData(null);
    extend([]);
    stop(false);
    page(false);
    show(false);
    fail('');
    move(false);
    near.current = true;
    const url = new URL(location.href);
    if (next) url.searchParams.set('room', next);
    else url.searchParams.delete('room');
    window.history.replaceState({ desktop: window.history.state?.desktop }, '', url);
  }

  function update(next: Data) {
    setRooms(next.rooms);
    setData((old) => {
      if (
        old?.messages.length &&
        next.messages.length &&
        old.messages.at(-1)!.id >= next.messages[0].id
      )
        return {
          ...next,
          messages: [...old.messages.filter((m) => m.id < next.messages[0].id), ...next.messages],
        };
      return next;
    });
  }
  useEffect(() => {
    const ctrl = new AbortController();
    let pending = false;
    async function poll() {
      if (document.hidden || pending || sending.current) return;
      const seq = ++version.current;
      pending = true;
      try {
        const res = await fetch(api + '?room=' + encodeURIComponent(key), {
          signal: ctrl.signal,
          cache: 'no-store',
        });
        const next = await res.json();
        if (seq !== version.current || ctrl.signal.aborted) return;
        if (!res.ok) {
          if ((res.status === 400 || res.status === 403) && key) {
            open('');
            setRooms(null);
          }
          fail(next.error);
          return;
        }
        fail((previous) => (previous.startsWith('Нет связи') ? '' : previous));
        update(next);
      } catch {
        if (!ctrl.signal.aborted && seq === version.current) fail('Нет связи. Повторяем подключение…');
      } finally {
        pending = false;
      }
    }
    void poll();
    const timer = setInterval(poll, key ? 4000 : 9000);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('focus', poll);
    return () => {
      clearInterval(timer);
      ctrl.abort();
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('focus', poll);
    };
  }, [key]);
  useLayoutEffect(() => {
    if (stream.current && near.current) stream.current.scrollTop = stream.current.scrollHeight;
  }, [latest, key, members]);
  useEffect(() => {
    if (!current?.unread || !latest || away) return;
    const ctrl = new AbortController();
    async function read() {
      if (document.hidden || !document.hasFocus() || !near.current || !stream.current) return;
      try {
        const res = await fetch(api, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ room: key, action: 'read', through: latest }),
          signal: ctrl.signal,
        });
        if (res.ok && !ctrl.signal.aborted) {
          setRooms((prev) => prev?.map((r) => (r.key === key ? { ...r, unread: 0 } : r)) ?? null);
          notify();
        }
      } catch {}
    }
    void read();
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      ctrl.abort();
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [key, latest, current?.unread, away, data]);
  async function loadOlder() {
    const token = view.current;
    page(true);
    try {
      const res = await fetch(api + '?room=' + encodeURIComponent(key) + '&before=' + history[0].id, {
        cache: 'no-store',
      });
      if (!res.ok) throw Error();
      const more: Data = await res.json();
      if (token !== view.current) return;
      const box = stream.current!,
        height = box.scrollHeight;
      extend((old) => [...more.messages, ...old]);
      stop(more.messages.length < 60);
      requestAnimationFrame(() => {
        if (box === stream.current) box.scrollTop += box.scrollHeight - height;
      });
    } catch {
      if (token === view.current) fail('Не удалось загрузить историю.');
    } finally {
      if (token === view.current) page(false);
    }
  }
  async function send() {
    const body = draft.trim();
    if (!body || sending.current || !key) return;
    const token = view.current;
    if (nonce.current?.key !== key || nonce.current.body !== body)
      nonce.current = { key, body, id: crypto.randomUUID() };
    sending.current = true;
    lock(true);
    fail('');
    version.current++;
    try {
      const res = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: key, action: 'send', body, nonce: nonce.current.id }),
      });
      const next = await res.json();
      if (!res.ok) {
        if (token === view.current) fail(next.error);
        return;
      }
      nonce.current = null;
      write((old) => (old[key] === draft ? { ...old, [key]: '' } : old));
      if (token === view.current) {
        near.current = true;
        move(false);
        update(next);
        field.current?.focus();
      }
      notify();
    } catch {
      if (token === view.current) fail('Сообщение не отправлено. Повторите попытку.');
    } finally {
      sending.current = false;
      lock(false);
    }
  }
  return (
    <div className="knr-id">
      <div className="messenger" data-open={!!key}>
        <aside>
          <div className="chat-search">
            <Search size={16} />
            <input
              type="search"
              value={term}
              onChange={(e) => search(e.target.value)}
              className="tactical-input"
              aria-label="Найти чат"
              placeholder="Игрок или организация"
            />
          </div>
          <div className="chat-tabs">
            {['Все', 'Личные', 'Организации'].map((t, i) => (
              <button key={i} aria-pressed={tab === i} onClick={() => filter(i)}>
                {t}
              </button>
            ))}
          </div>
          <div className="chat-rooms">
            {visible?.map((r) => (
              <button key={r.key} aria-pressed={key === r.key} onClick={() => open(r.key)}>
                <Badge room={r} />
                <span>
                  <b>{r.name}</b>
                  <small>
                    {r.last || (r.key.startsWith('g:') ? 'Чат организации' : 'Написать сообщение')}
                  </small>
                </span>
                <span>
                  {r.date && (
                    <time>
                      {day(r.date) === day(new Date().toISOString())
                        ? time(r.date)
                        : new Date(r.date).toLocaleDateString('ru-RU', {
                            day: '2-digit',
                            month: '2-digit',
                          })}
                    </time>
                  )}
                  {!!r.unread && <i>{r.unread}</i>}
                </span>
              </button>
            ))}
            {!visible?.length && (
              <p>
                {!rooms
                  ? 'Загрузка…'
                  : term
                    ? 'Ничего не найдено'
                    : tab === 2
                      ? 'Чаты появятся после трудоустройства.'
                      : 'Нет доступных чатов'}
              </p>
            )}
          </div>
          {!key && error && <p role="alert">{error}</p>}
        </aside>
        <section className="chat-conversation">
          {!current ? (
            <div className="chat-empty">
              <MessageCircle size={34} />
              <h3>{key ? 'Открываем чат…' : 'Выберите диалог'}</h3>
              <p>Найдите игрока по нику или откройте чат своей организации.</p>
              {key && (
                <button className="id-edit" onClick={() => open('')}>
                  К списку
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="chat-heading">
                <button
                  className="chat-back tool-button"
                  aria-label="К списку чатов"
                  onClick={() => open('')}
                >
                  <ArrowLeft size={16} />
                </button>
                <Badge room={current} />
                <div>
                  <b>{current.name}</b>
                  <small>
                    {group
                      ? 'Участники · ' + (data?.people.length ?? 0)
                      : current.visible
                        ? onlineUserIds.has(key.slice(2))
                          ? 'В сети'
                          : 'Не в сети'
                        : 'Личная переписка'}
                  </small>
                </div>
                {group && (
                  <button
                    className="tool-button"
                    aria-label="Участники"
                    aria-expanded={members}
                    onClick={() => show(!members)}
                  >
                    <UsersRound size={17} />
                  </button>
                )}
              </div>
              {members && (
                <div className="chat-members">
                  {data?.people.map((p) => (
                    <span key={p.id}>
                      {p.name}
                      {p.id === me ? ' · Вы' : p.visible && onlineUserIds.has(p.id) ? ' · В сети' : ''}
                    </span>
                  ))}
                </div>
              )}
              <div
                className="chat-stream"
                ref={stream}
                onScroll={(e) => {
                  const b = e.currentTarget;
                  near.current = b.scrollHeight - b.scrollTop - b.clientHeight < 55;
                  move(!near.current);
                }}
              >
                {history.length >= 60 && !end && (
                  <button className="id-edit" disabled={paging} onClick={loadOlder}>
                    Ранее
                  </button>
                )}
                {!history.length && (
                  <div className="chat-empty">
                    <MessageCircle size={30} />
                    <h3>{data ? 'Начните разговор' : 'Загрузка…'}</h3>
                    <p>
                      {group
                        ? 'Чат видят руководитель и сотрудники организации.'
                        : 'Сообщения видны только вам и собеседнику.'}
                    </p>
                  </div>
                )}
                {history.map((m, i) => (
                  <div key={m.id}>
                    {(!i || day(m.sent_at) !== day(history[i - 1].sent_at)) && (
                      <div className="chat-day">{day(m.sent_at)}</div>
                    )}
                    <div className="chat-line" data-mine={m.mine}>
                      {group && !m.mine && <b>{m.nick}</b>}
                      <div>{m.body}</div>
                      <time>
                        {time(m.sent_at)}
                        {m.mine && <Check size={13} />}
                      </time>
                    </div>
                  </div>
                ))}
              </div>
              {away && (
                <button
                  className="chat-bottom tool-button"
                  onClick={() => {
                    const b = stream.current!;
                    b.scrollTop = b.scrollHeight;
                  }}
                  aria-label="К последним сообщениям"
                >
                  <ChevronDown size={17} />
                  {current.unread || ''}
                </button>
              )}
              {error && <p role="alert">{error}</p>}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
              >
                <textarea
                  ref={field}
                  aria-label="Сообщение"
                  rows={1}
                  value={draft}
                  placeholder="Сообщение…"
                  maxLength={2000}
                  onChange={(e) => write({ ...drafts, [key]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <button aria-label="Отправить" disabled={!draft.trim() || busy} className="btn-primary">
                  <Send size={18} />
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
