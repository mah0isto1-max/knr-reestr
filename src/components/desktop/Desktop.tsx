'use client';

import { LoginForm } from '@/components/LoginForm';
import { AppIcon } from './AppIcon';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, Image as ImageIcon, Maximize, Minimize, Search, UserRound, X } from 'lucide-react';
import { KnrBoxLogo } from '@/components/Icons';
import { useAuth } from '@/components/AuthProvider';
import { apps, type AppId } from '@/lib/apps';
import { defaults, preferenceKey, readPreferences, type Preferences } from './preferences';
import { Messages } from './Messages';
import { Publications } from './Publications';
import { Organizations } from './Organizations';
import { Employment } from './Employment';
import { useInbox } from './Inbox';
import { Account, Notifications, Settings } from './Windows';

const panels = {
  login: 'Вход в KNR OS',
  profile: 'KNR ID',
  messages: apps.messages.title,
  laws: apps.laws.title,
  news: apps.news.title,
  organizations: apps.organizations.title,
  employment: apps.employment.title,
  settings: 'Настройки',
  notifications: 'Уведомления',
  search: 'Поиск приложений',
};
type Panel = keyof typeof panels;

function Clock({ seconds }: { seconds: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    let timer: number;
    const interval = seconds ? 1000 : 60000;
    function tick() {
      const date = new Date();
      setNow(date);
      timer = window.setTimeout(tick, interval - (date.getTime() % interval));
    }
    tick();
    window.addEventListener('focus', tickOnFocus);
    function tickOnFocus() {
      clearTimeout(timer);
      tick();
    }
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', tickOnFocus);
    };
  }, [seconds]);

  return (
    <div className="os-clock">
      <time dateTime={now?.toISOString()}>
        {now?.toLocaleTimeString('ru-RU', {
          hour: '2-digit',
          minute: '2-digit',
          second: seconds ? '2-digit' : undefined,
        })}
      </time>
      <div>{now?.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    </div>
  );
}

function FullScreen() {
  const [available, setAvailable] = useState(false);
  const [active, setActive] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const sync = () => setActive(Boolean(document.fullscreenElement));
    setAvailable(Boolean(document.fullscreenEnabled));
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!available) return null;
  const label = active ? 'Выйти из полноэкранного режима' : 'На весь экран';
  return (
    <button
      className="os-tool"
      aria-label={label}
      title={label}
      onClick={async () => {
        try {
          if (active) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
          setError(false);
        } catch {
          setError(true);
        }
      }}
      onBlur={() => setError(false)}
    >
      {active ? <Minimize /> : <Maximize />}
      {error && <span role="alert">Браузер запретил полноэкранный режим</span>}
    </button>
  );
}

function WindowFrame({
  panel,
  close,
  children,
}: {
  panel: Panel;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog
      .querySelector<HTMLInputElement | HTMLTextAreaElement>('input[type=search], #login, textarea')
      ?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="os-window"
      aria-labelledby="window-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (
          panel !== 'profile' &&
          panel !== 'employment' &&
          panel !== 'organizations' &&
          panel !== 'laws' &&
          panel !== 'news' &&
          panel !== 'messages' &&
          event.target === event.currentTarget
        )
          close();
      }}
    >
      <div>
        <header>
          <h2 id="window-title">{panels[panel]}</h2>
          <button className="tool-button" aria-label="Закрыть" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div className="os-window-body">{children}</div>
      </div>
    </dialog>
  );
}

function AppSearch({ order, launch }: { order: AppId[]; launch: (id: AppId) => void }) {
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState(0);
  const results = order.filter((id) =>
    [apps[id].title, apps[id].keywords, id].join(' ').toLowerCase().includes(term.trim().toLowerCase())
  );
  return (
    <div className="os-search">
      <input
        type="search"
        className="tactical-input"
        placeholder="Название или раздел"
        aria-label="Название приложения"
        value={term}
        onChange={(event) => {
          setTerm(event.target.value);
          setSelected(0);
        }}
        onKeyDown={(event) => {
          if (!results.length) return;
          if (event.key === 'Enter') launch(results[selected] ?? results[0]);
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const offset = event.key === 'ArrowUp' ? -1 : 1;
            const index = (selected + offset + results.length) % results.length;
            setSelected(index);
            event.currentTarget.parentElement
              ?.querySelectorAll('button')
              [index]?.scrollIntoView({ block: 'nearest' });
          }
        }}
      />
      {results.map((id, index) => (
        <button key={id} data-selected={selected === index} onClick={() => launch(id)}>
          <AppIcon id={id} />
          {apps[id].title}
        </button>
      ))}
      {!results.length && <p role="status">Приложений не найдено</p>}
    </div>
  );
}

export function Desktop() {
  const router = useRouter();
  const { profile } = useAuth();
  const params = useSearchParams();
  const query = params.get('app');
  const panel =
    query === 'login' && profile
      ? 'profile'
      : query && Object.hasOwn(panels, query)
        ? (query as Panel)
        : null;
  const inbox = useInbox(profile?.id, panel === 'notifications');
  const [prefs, setPrefs] = useState(defaults);
  const [storageError, setStorageError] = useState(false);
  const [dragging, setDragging] = useState<AppId | null>(null);

  function open(name: Panel, next?: string) {
    const url = '/?app=' + name + (next ? '&next=' + encodeURIComponent(next) : '');
    if (panel) window.history.replaceState({ desktop: window.history.state?.desktop }, '', url);
    else window.history.pushState({ desktop: true }, '', url);
  }

  function close() {
    if (window.history.state?.desktop) window.history.back();
    else window.history.replaceState(null, '', '/');
  }

  function launch(id: AppId) {
    const path = apps[id].path;
    if (path) {
      if (!profile) open('login', path);
      else if (
        id === 'employment' ||
        id === 'organizations' ||
        id === 'laws' ||
        id === 'news' ||
        id === 'messages'
      )
        open(id);
      else if (panel) router.replace(path);
      else router.push(path);
    } else if (id === 'settings' || id === 'profile') {
      open(id);
    }
  }

  useLayoutEffect(() => {
    const sync = () => setPrefs(readPreferences());
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useEffect(() => {
    if (panel) return;
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        open('search');
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [panel]);

  function save(next: Preferences) {
    setPrefs(next);
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  function move(from: AppId, to: AppId) {
    const order = [...prefs.order];
    order.splice(order.indexOf(from), 1);
    order.splice(prefs.order.indexOf(to), 0, from);
    save({ ...prefs, order });
  }

  return (
    <main className="knr-desktop" data-wall={prefs.wallpaper}>
      <div className="os-sky" aria-hidden="true" />
      <header className="os-bar">
        <h1>
          <KnrBoxLogo className="size-9" />
          KNR OS
        </h1>
        <div>
          <FullScreen />
          <button
            className="os-tool"
            title="Обои и оформление"
            aria-label="Обои и оформление"
            onClick={() => open('settings')}
          >
            <ImageIcon />
          </button>
          {profile && (
            <button
              className="os-tool"
              title="Уведомления"
              aria-label="Уведомления"
              onClick={() => open('notifications')}
            >
              <Bell />
              {!!inbox.count && <i className="id-bell-dot">{inbox.count > 99 ? '99+' : inbox.count}</i>}
            </button>
          )}
          {profile ? (
            <button className="os-user" onClick={() => open('profile')} title="Профиль KNR ID">
              <span className="os-monogram" aria-hidden="true">
                {profile.minecraft_nick.slice(0, 1).toUpperCase()}
              </span>
              <span>{profile.minecraft_nick}</span>
            </button>
          ) : (
            <button className="os-user" onClick={() => open('login')}>
              <UserRound size={17} /> Войти
            </button>
          )}
        </div>
      </header>

      <div className="os-center">
        <Clock seconds={prefs.seconds} />
        <nav className="os-grid" aria-label="Приложения">
          {prefs.order.map((id, index) => (
            <button
              key={id}
              className="os-app"
              style={{ animationDelay: index * 35 + 'ms' }}
              onClick={() => launch(id)}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', id);
                event.dataTransfer.effectAllowed = 'move';
                setDragging(id);
              }}
              onDragOver={(event) => {
                if (dragging) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging && dragging !== id) move(dragging, id);
                setDragging(null);
              }}
              onDragEnd={() => setDragging(null)}
            >
              <AppIcon id={id} />
              {id === 'messages' && inbox.messages > 0 && (
                <i className="id-bell-dot">{inbox.messages > 99 ? '99+' : inbox.messages}</i>
              )}
              {apps[id].title}
            </button>
          ))}
        </nav>
        <button className="os-find" onClick={() => open('search')} aria-keyshortcuts="Control+k Meta+k">
          <Search size={18} />
          Поиск приложений <kbd>Ctrl K</kbd>
        </button>
      </div>
      {panel && (
        <WindowFrame key={panel} panel={panel} close={close}>
          {panel === 'login' && <LoginForm embedded />}
          {panel === 'profile' && (
            <Account profile={profile} login={() => open('login', '/?app=profile')} />
          )}
          {panel === 'messages' &&
            (profile ? (
              <Messages key={profile.id} me={profile.id} />
            ) : (
              <div className="os-guest">
                <p>Войдите, чтобы открыть переписку.</p>
                <button className="btn-primary" onClick={() => open('login', apps.messages.path)}>
                  Войти в KNR OS
                </button>
              </div>
            ))}
          {(panel === 'laws' || panel === 'news') &&
            (profile ? (
              <Publications kind={panel} key={profile.id} profile={profile} />
            ) : (
              <div className="os-guest">
                <p>Войдите, чтобы читать публикации.</p>
                <button
                  className="btn-primary"
                  onClick={() =>
                    open(
                      'login',
                      apps[panel].path +
                        (params.get('id') ? '&id=' + encodeURIComponent(params.get('id')!) : '')
                    )
                  }
                >
                  Войти в KNR OS
                </button>
              </div>
            ))}
          {panel === 'organizations' &&
            (profile ? (
              <Organizations key={profile.id} profile={profile} />
            ) : (
              <div className="os-guest">
                <p>Войдите, чтобы открыть каталог организаций.</p>
                <button className="btn-primary" onClick={() => open('login', apps.organizations.path)}>
                  Войти в KNR OS
                </button>
              </div>
            ))}
          {panel === 'employment' &&
            (profile ? (
              <Employment key={profile.id} profile={profile} />
            ) : (
              <div className="os-guest">
                <p>Войдите, чтобы посмотреть вакансии и свои отклики.</p>
                <button className="btn-primary" onClick={() => open('login', apps.employment.path)}>
                  Войти в KNR OS
                </button>
              </div>
            ))}
          {panel === 'settings' && (
            <Settings prefs={prefs} save={save} move={move} storageError={storageError} />
          )}
          {panel === 'notifications' && (
            <Notifications inbox={inbox} key={profile?.id} userId={profile?.id} />
          )}
          {panel === 'search' && <AppSearch order={prefs.order} launch={launch} />}
        </WindowFrame>
      )}
    </main>
  );
}
