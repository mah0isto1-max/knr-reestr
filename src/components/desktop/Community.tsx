'use client';
import { useEffect, useLayoutEffect, useRef, useState, useReducer } from 'react';
import { ArrowLeft, RefreshCw, UserRound, Settings2, X } from 'lucide-react';
import { change, type Settings } from '@/lib/community';
import type { IdentityRecord } from '@/lib/knr-id';
import { useCivic } from './Civic';
import { SocialContext, useResource, Loading, type Page, type SocialState } from './SocialState';
import { Directory, MemberCard, PageEditor } from './Members';
import { Feed, Discussion } from './Feed';

export function Community({
  doc,
  start,
  active,
  deep,
  publicVisit,
}: {
  publicVisit: number;
  doc: IdentityRecord;
  start: 'feed' | 'people';
  active: boolean;
  deep: string | null;
}) {
  const me = doc.profile_id,
    issued = doc.citizenship === 'issued';
  const { manager } = useCivic();
  const [revision, refresh] = useReducer((n: number) => n + 1, 0);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [pages, setPages] = useState<Page[]>(() =>
    deep
      ? [{ name: start }, { name: start === 'feed' ? 'thread' : 'member', id: deep }]
      : [{ name: start }]
  );
  const [history] = useState(() => new WeakMap<Page, Map<string, unknown>>());
  const [positions] = useState(() => new WeakMap<Page, number>());
  const page = pages[pages.length - 1];
  const { data: settings, error: loadingError } = useResource<Settings>('settings', {}, revision);
  const handled = useRef(0);
  useEffect(() => {
    if (settings && publicVisit !== handled.current) {
      handled.current = publicVisit;
      setPages([{ name: start }, settings.enabled ? { name: 'member', id: me } : { name: 'settings' }]);
    }
  }, [publicVisit, settings, start, me]);
  const root = useRef<HTMLDivElement>(null);
  function go(next: Page) {
    if (busy || (next.name === 'member' && page.name === 'member' && next.id === page.id)) return;
    positions.set(page, root.current?.closest('.id-pane')?.scrollTop ?? 0);
    fail('');
    setPages((old) => [old[0], ...old.slice(1).slice(-8), next]);
  }
  function back() {
    if (busy) return;
    fail('');
    setPages((old) => (old.length > 1 ? old.slice(0, -1) : old));
  }
  useLayoutEffect(() => {
    const view = root.current,
      pane = view?.closest('.id-pane');
    if (!pane || !view) return;
    const y = positions.get(page) ?? 0;
    pane.scrollTop = y;
    if (!y) return;
    // Thumbnails and the list may arrive after this navigation.
    const observer = new ResizeObserver(() => {
      pane.scrollTop = y;
      if (Math.abs(pane.scrollTop - y) < 1) observer.disconnect();
    });
    const stop = () => observer.disconnect();
    observer.observe(view);
    const timeout = setTimeout(stop, 4500);
    const events = ['wheel', 'pointerdown', 'keydown'];
    events.forEach((name) => pane.addEventListener(name, stop));
    return () => {
      stop();
      clearTimeout(timeout);
      events.forEach((name) => pane.removeEventListener(name, stop));
    };
  }, [page, positions]);
  useEffect(() => {
    if (!active) return;
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [active]);
  function canPost() {
    if (!issued) {
      fail('Сначала получите паспорт гражданина КНР.');
      return false;
    }
    if (!settings?.enabled) {
      go({ name: 'settings' });
      return false;
    }
    return true;
  }
  const send: SocialState['send'] = async (action, fields, after) => {
    if (busy) return;
    fail('');
    setBusy(true);
    try {
      await change(action, fields);
      refresh();
      after?.();
      if (action === 'save') window.dispatchEvent(new Event('knr-inbox'));
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Не удалось выполнить действие.');
    } finally {
      setBusy(false);
    }
  };
  const state = {
    page,
    history,
    manager,
    me,
    issued,
    settings: settings ?? null,
    busy,
    go,
    back,
    refresh,
    revision,
    canPost,
    send,
  };
  const home = pages.length === 1;
  return (
    <SocialContext.Provider value={state}>
      <div ref={root} className="social">
        <div className="social-top">
          {home ? (
            <h3>{start === 'feed' ? 'Лента КНР' : 'Игроки'}</h3>
          ) : (
            <button className="id-edit" onClick={back}>
              <ArrowLeft size={17} />
              Назад
            </button>
          )}
          <div className="social-tools">
            {issued && settings && page.name !== 'settings' && (
              <button
                className="tool-button"
                onClick={() =>
                  go(
                    settings.enabled && !(page.name === 'member' && page.id === me)
                      ? { name: 'member', id: me }
                      : { name: 'settings' }
                  )
                }
              >
                {settings.enabled && !(page.name === 'member' && page.id === me) ? (
                  <>
                    <UserRound size={15} />
                    Моя страница
                  </>
                ) : (
                  <>
                    <Settings2 size={15} />
                    {settings.enabled ? 'Изменить' : 'Открыть профиль'}
                  </>
                )}
              </button>
            )}
            <button className="social-icon" onClick={refresh} aria-label="Обновить раздел">
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
        {error && (
          <div className="social-error" role="alert">
            {error}
            <button aria-label="Закрыть ошибку" onClick={() => fail('')}>
              <X size={16} />
            </button>
          </div>
        )}
        {!settings ? (
          <Loading error={loadingError} />
        ) : (
          <div className="social-view" key={JSON.stringify(page)}>
            {page.name === 'settings' ? (
              <PageEditor
                initial={settings}
                nick={doc.profile.minecraft_nick}
                done={(visible) => {
                  fail('');
                  setPages(visible ? [{ name: start }, { name: 'member', id: me }] : [{ name: start }]);
                }}
              />
            ) : page.name === 'people' ? (
              <Directory />
            ) : page.name === 'member' ? (
              <MemberCard id={page.id} />
            ) : page.name === 'thread' ? (
              <Discussion id={page.id} />
            ) : (
              <Feed />
            )}
          </div>
        )}
      </div>
    </SocialContext.Provider>
  );
}
