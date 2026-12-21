'use client';
import { Choice } from './Choice';
import { useState, useRef, useEffect, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  FileText,
  Newspaper,
  Pin,
  Plus,
  RotateCw,
  Search,
  Link2,
  Landmark,
  Building2,
} from 'lucide-react';
import type { Profile } from '@/types/database';
import { hasPermission } from '@/lib/permissions';

type Kind = 'news' | 'laws';
type State = 'published' | 'draft' | 'archived';
type Publication = {
  id: string;
  title: string;
  number: string;
  body: string;
  state: State;
  revision: number;
  category: string;
  pinned: boolean;
  updated: string;
  published: string | null;
  source: string | null;
  organization: string | null;
  linked: boolean;
  law: string | null;
  image: boolean;
  edit: boolean;
};
type Option = { id: string; name: string };
type Index = {
  items: Publication[];
  organizations: Option[];
  laws: (Option & { state: State })[];
  selected: string | null;
};
const categories = {
  laws: ['Конституция', 'Кодекс', 'Закон', 'Указ', 'Постановление'],
  news: ['Объявление', 'Событие', 'Обновление', 'Интервью'],
};
const date = (value: string) =>
  new Date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const normalize = (s: string) => s.toLowerCase().replaceAll('ё', 'е');
const heading = /^(?:статья|глава|раздел)\s+[\dIVXLCDM]+/i;

function excerpt(text: string, term: string) {
  const i = normalize(text).indexOf(term);
  return i > 55 ? '…' + text.slice(i - 40, i + 170) : text.slice(0, 240);
}
function Highlight({ text, term }: { text: string; term: string }) {
  const at = term ? normalize(text).indexOf(term) : -1;
  return at < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length)}
    </>
  );
}
function Reader({ item, law, term }: { item: Publication; law: boolean; term: string }) {
  const [filter, search] = useState(term);
  const lines = item.body
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const target = normalize(filter.trim());
  const links = lines
    .map((line, i) => ({ line, i }))
    .filter(({ line }) => (target ? normalize(line).includes(target) : heading.test(line)));
  return (
    <>
      {law && (
        <div className="press-toc">
          <input
            className="tactical-input"
            type="search"
            value={filter}
            onChange={(e) => search(e.target.value)}
            aria-label="Поиск в документе"
            placeholder="Найти статью или фразу"
          />
          {(target || !!links.length) && (
            <details open={!!target}>
              <summary>
                {target ? 'Совпадения' : 'Оглавление'} · {links.length}
              </summary>
              <div>
                {links.map(({ line, i }) => (
                  <button
                    key={i}
                    onClick={() =>
                      document.getElementById('law-line-' + i)?.scrollIntoView({ block: 'center' })
                    }
                  >
                    <Highlight text={excerpt(line, target)} term={target} />
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      <div className="press-body">
        {lines.map((line, i) => {
          const Tag = law && heading.test(line) ? 'h3' : 'p';
          return (
            <Tag key={i} id={'law-line-' + i}>
              <Highlight text={line} term={target} />
            </Tag>
          );
        })}
      </div>
    </>
  );
}

export function Publications({ kind, profile }: { kind: Kind; profile: Profile }) {
  const law = kind === 'laws',
    manager = hasPermission(profile, 'manage_accounts'),
    params = useSearchParams();
  const api = '/api/publications?kind=' + kind;
  const [data, setData] = useState<Index | null>(null),
    [retry, reload] = useState(0),
    [busy, lock] = useState(false),
    [error, fail] = useState('');
  const [id, select] = useState(params.get('id') || ''),
    [mode, setMode] = useState(''),
    [status, setStatus] = useState<State>('published');
  const [query, search] = useState(''),
    [category, filter] = useState(''),
    [origin, source] = useState(!law ? params.get('organization') || '' : '');
  const [copied, copy] = useState(false);
  const pane = useRef<HTMLDivElement>(null),
    loading = useRef<AbortController | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    loading.current = ctrl;
    fetch(api, { signal: ctrl.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const next = await r.json();
        if (!ctrl.signal.aborted) {
          setData(next);
          fail('');
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('Не удалось загрузить материалы. Попробуйте ещё раз.');
      });
    return () => ctrl.abort();
  }, [api, retry]);
  const items = data?.items ?? [],
    orgs = data?.organizations ?? [],
    canWrite = manager || !!orgs.length;
  const item = items.find((p) => p.id === id);
  const related = data?.laws.find((l) => l.id === item?.law);
  const term = normalize(query.trim());
  const visible = items.filter(
    (p) =>
      p.state === status &&
      (!category || p.category === category) &&
      (!origin ||
        (origin === 'official'
          ? !p.organization
          : origin === 'org'
            ? !!p.organization
            : p.organization === origin)) &&
      normalize([p.title, p.number, p.body, p.source, p.category].join(' ')).includes(term)
  );
  const image = (p: Publication) => api + '&cover=' + p.id + '&v=' + p.revision;
  const Icon = law ? BookOpen : Newspaper;
  const label = (s: State) =>
    s === 'draft' ? 'Черновики' : s === 'archived' ? 'Архив' : law ? 'Действующие' : 'Лента';
  function open(value = '', next = '') {
    if (next !== 'edit') {
      const url = new URL(window.location.href);
      if (value) url.searchParams.set('id', value);
      else url.searchParams.delete('id');
      window.history.replaceState({ desktop: window.history.state?.desktop }, '', url);
    }
    setMode(next);
    select(value);
    copy(false);
    fail('');
    pane.current?.scrollTo(0, 0);
  }
  function reset() {
    filter('');
    search('');
    source('');
  }
  async function send(action: string, form = new FormData()) {
    if (busy) return;
    loading.current?.abort();
    lock(true);
    fail('');
    form.set('action', action);
    if (item) {
      form.set('id', item.id);
      form.set('revision', String(item.revision));
    }
    try {
      const res = await fetch(api, {
        method: 'POST',
        headers: { 'X-KNR-Action': 'publish' },
        body: form,
      });
      const next = await res.json();
      if (!res.ok) {
        fail(next.error);
        pane.current?.scrollTo(0, 0);
        return;
      }
      setData(next);
      reset();
      setStatus(action === 'draft' ? 'draft' : action === 'archive' ? 'archived' : 'published');
      open(next.selected || '');
    } catch {
      fail('Не удалось сохранить. Проверьте соединение.');
      pane.current?.scrollTo(0, 0);
    } finally {
      lock(false);
    }
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const btn = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    void send(btn?.value === 'draft' ? 'draft' : 'publish', new FormData(e.currentTarget));
  }
  const compose = mode === 'edit' && canWrite;
  const publisher = orgs.find((o) => o.id === origin);
  return (
    <div className="knr-id">
      <div ref={pane} className="id-pane">
        <section className="jobs civic-stack press">
          {error && (
            <p role="alert" className="civic-error">
              {error}
            </p>
          )}
          {!data ? (
            <div className="job-row">
              {error ? (
                <button className="id-edit" onClick={() => reload((n) => n + 1)}>
                  Повторить
                </button>
              ) : (
                'Загрузка…'
              )}
            </div>
          ) : compose ? (
            <form className="id-side civic-panel civic-form press-editor" onSubmit={save}>
              <h3>
                <Icon size={20} />
                {item ? 'Редактирование' : law ? 'Новый документ' : 'Новая публикация'}
              </h3>
              <label>
                Заголовок
                <input
                  name="title"
                  required
                  className="tactical-input"
                  defaultValue={item?.title}
                  maxLength={140}
                />
              </label>
              <div className="civic-pair">
                <label>
                  {law ? 'Вид документа' : 'Рубрика'}
                  <Choice
                    name="category"
                    className="tactical-input"
                    defaultValue={item?.category ?? (law ? 'Закон' : 'Объявление')}
                  >
                    {categories[kind].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Choice>
                </label>
                {law ? (
                  <label>
                    Номер документа
                    <input
                      name="number"
                      className="tactical-input"
                      maxLength={40}
                      defaultValue={item?.number}
                      placeholder="Например, 12-КНР"
                    />
                  </label>
                ) : item ? (
                  <label>
                    Издатель<b>{item.source || 'КНР'}</b>
                  </label>
                ) : (
                  <label>
                    Издатель
                    <Choice
                      className="tactical-input"
                      name="organization"
                      required={!manager}
                      defaultValue={publisher?.id ?? (manager ? '' : orgs[0]?.id)}
                    >
                      {manager && <option value="">КНР · Официально</option>}
                      {orgs.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </Choice>
                  </label>
                )}
              </div>
              <label>
                Текст
                <textarea
                  className="tactical-input"
                  required
                  maxLength={80000}
                  defaultValue={item?.body}
                  name="body"
                  placeholder={
                    law
                      ? 'Начинайте каждую статью с новой строки, например «Статья 1. Общие положения».'
                      : 'Что произошло, где и когда?'
                  }
                />
              </label>
              {law ? (
                <p>Строки «Раздел I», «Глава 1» и «Статья 1» автоматически попадут в оглавление.</p>
              ) : (
                <>
                  <label>
                    Обложка · до 3 МБ
                    <input name="cover" type="file" accept="image/png,image/jpeg,image/webp" />
                  </label>
                  {item?.image && (
                    <div className="job-check">
                      <label>
                        <input type="checkbox" name="remove" value="yes" />
                        Убрать обложку
                      </label>
                    </div>
                  )}
                  {!!data.laws.length && (
                    <label>
                      Связанный документ
                      <Choice className="tactical-input" name="law" defaultValue={item?.law || ''}>
                        <option value="">Без документа</option>
                        {data.laws.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                            {l.state === 'archived' ? ' · Архив' : ''}
                          </option>
                        ))}
                      </Choice>
                    </label>
                  )}
                </>
              )}
              <div className="org-tools">
                <button type="button" className="tool-button" disabled={busy} onClick={() => open(id)}>
                  Отмена
                </button>
                {item?.state !== 'published' && (
                  <button className="tool-button" disabled={busy} value="draft">
                    В черновики
                  </button>
                )}
                <button disabled={busy} className="btn-primary" value="publish">
                  {item?.state === 'published' ? 'Сохранить' : 'Опубликовать'}
                </button>
              </div>
            </form>
          ) : id ? (
            <>
              <button className="id-edit press-back" onClick={() => open()}>
                <ArrowLeft size={15} />К списку
              </button>
              {!item ? (
                <p>Материал недоступен или ещё не опубликован.</p>
              ) : (
                <article className="id-side civic-panel press-reader">
                  <div className="press-meta">
                    {item.pinned && <Pin size={14} />}
                    {item.category} {item.number && '№ ' + item.number} ·{' '}
                    {date(item.published || item.updated)}
                    {item.state !== 'published' && (
                      <b>{item.state === 'draft' ? 'Черновик' : law ? 'Утратил силу' : 'В архиве'}</b>
                    )}
                  </div>
                  <h2>{item.title}</h2>
                  <div className="org-tools">
                    {item.linked ? (
                      <a className="id-edit" href={'/?app=organizations&id=' + item.organization}>
                        {item.source} ↗
                      </a>
                    ) : (
                      <small>{item.source || 'КНР · Официально'}</small>
                    )}
                    {item.published && (
                      <button
                        className="id-edit"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              location.origin + '/?app=' + kind + '&id=' + item.id
                            );
                            copy(true);
                          } catch {
                            fail('Браузер не разрешил копирование ссылки.');
                          }
                        }}
                      >
                        <Link2 size={15} />
                        {copied ? 'Скопировано' : 'Ссылка'}
                      </button>
                    )}
                  </div>
                  {item.image && <img className="press-cover" alt="" src={image(item)} />}
                  <Reader key={item.id} item={item} law={law} term={term} />
                  {related && (
                    <a className="press-related" href={'/?app=laws&id=' + related.id}>
                      <BookOpen size={18} />
                      {related.name}
                      {related.state === 'archived' ? ' · Утратил силу' : ''}
                      <ArrowUpRight size={16} />
                    </a>
                  )}
                  {item.edit && (
                    <div className="org-tools press-actions">
                      {mode === 'archive' || mode === 'delete' ? (
                        <>
                          <b>
                            {mode === 'delete'
                              ? 'Удалить «' +
                                item.title +
                                '» навсегда? ' +
                                (law
                                  ? 'Ссылки на документ исчезнут из новостей.'
                                  : 'Восстановить материал будет нельзя.')
                              : law
                                ? 'Перенести документ в архив как утративший силу?'
                                : 'Скрыть публикацию из ленты?'}
                          </b>
                          <button className="tool-button" disabled={busy} onClick={() => setMode('')}>
                            Отмена
                          </button>
                          <button className="btn-primary" disabled={busy} onClick={() => send(mode)}>
                            Подтвердить
                          </button>
                        </>
                      ) : (
                        <>
                          {item.state !== 'archived' && (
                            <button
                              className="tool-button"
                              disabled={busy}
                              onClick={() => open(id, 'edit')}
                            >
                              Изменить
                            </button>
                          )}
                          {item.state !== 'draft' && (
                            <button
                              type="button"
                              className="tool-button press-delete"
                              disabled={busy}
                              onClick={() => setMode('delete')}
                            >
                              Удалить
                            </button>
                          )}
                          {manager && item.state === 'published' && (
                            <button className="tool-button" disabled={busy} onClick={() => send('pin')}>
                              {item.pinned ? 'Открепить' : 'Закрепить'}
                            </button>
                          )}
                          {item.state === 'archived' ? (
                            <button
                              className="tool-button"
                              disabled={busy}
                              onClick={() => send('restore')}
                            >
                              Восстановить
                            </button>
                          ) : (
                            <button
                              className="tool-button"
                              disabled={busy}
                              onClick={() => setMode(item.state === 'draft' ? 'delete' : 'archive')}
                            >
                              {item.state === 'draft' ? 'Удалить черновик' : 'В архив'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </article>
              )}
            </>
          ) : (
            <>
              <div className="job-row">
                <h2>
                  <Icon size={22} />
                  {law ? 'Документы КНР' : 'Пресс-центр'}
                </h2>
                <button
                  className="tool-button"
                  aria-label="Обновить список"
                  onClick={() => reload((n) => n + 1)}
                >
                  <RotateCw size={16} />
                </button>
                {canWrite && (
                  <button className="btn-primary" onClick={() => open('', 'edit')}>
                    <Plus size={16} />
                    {law ? 'Добавить документ' : 'Написать новость'}
                  </button>
                )}
              </div>
              <div className="press-tabs">
                {(['published', 'draft', 'archived'] as const)
                  .filter((s) => canWrite || s === 'published' || (law && s === 'archived'))
                  .map((s) => (
                    <button
                      key={s}
                      aria-pressed={s === status}
                      onClick={() => {
                        setStatus(s);
                        reset();
                      }}
                    >
                      {label(s)} <small>{items.filter((p) => p.state === s).length}</small>
                    </button>
                  ))}
              </div>
              <div className="press-filters">
                <div className="job-search">
                  <Search size={16} />
                  <input
                    type="search"
                    className="tactical-input"
                    aria-label="Поиск публикаций"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    placeholder={
                      law ? 'Название, номер или текст статьи' : 'Заголовок, издатель или текст'
                    }
                  />
                </div>
                <Choice
                  className="tactical-input"
                  aria-label="Категория"
                  value={category}
                  onValue={filter}
                >
                  <option value="">{law ? 'Все виды' : 'Все рубрики'}</option>
                  {categories[kind].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Choice>
                {!law && (
                  <Choice
                    className="tactical-input"
                    aria-label="Источник"
                    value={origin}
                    onValue={source}
                  >
                    <option value="">Все источники</option>
                    <option value="official">Официальные</option>
                    <option value="org">Организации</option>
                    {origin && !['official', 'org'].includes(origin) && (
                      <option value={origin}>
                        {publisher?.name ||
                          items.find((p) => p.organization === origin)?.source ||
                          'Выбранная организация'}
                      </option>
                    )}
                  </Choice>
                )}
              </div>
              {!visible.length && (
                <div className="civic-empty">
                  <Icon />
                  <h3>
                    {term || category || origin
                      ? 'Ничего не найдено'
                      : status === 'draft'
                        ? 'Нет черновиков'
                        : status === 'archived'
                          ? 'Архив пуст'
                          : law
                            ? 'Документы пока не опубликованы'
                            : 'Пока нет новостей'}
                  </h3>
                  {(query || origin || category) && (
                    <button className="id-edit" onClick={reset}>
                      Сбросить фильтры
                    </button>
                  )}
                </div>
              )}
              <div className={law ? 'press-list' : 'press-list press-news'}>
                {visible.map((p) => (
                  <button key={p.id} className="press-card" onClick={() => open(p.id)}>
                    {p.image ? (
                      <img src={image(p)} loading="lazy" alt="" />
                    ) : (
                      <span className="press-symbol">
                        {law ? <FileText /> : p.source ? <Building2 /> : <Landmark />}
                      </span>
                    )}
                    <span className="press-copy">
                      <span className="press-meta">
                        {p.pinned && <Pin size={14} />}
                        {p.category} {p.number && '№ ' + p.number} · {date(p.published || p.updated)}
                      </span>
                      <strong>
                        <Highlight text={p.title} term={term} />
                      </strong>
                      <span className="press-preview">
                        <Highlight text={excerpt(p.body, term)} term={term} />
                      </span>
                      {!law && <small>{p.source || 'КНР · Официально'}</small>}
                    </span>
                    {law && <ChevronRight size={17} />}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
