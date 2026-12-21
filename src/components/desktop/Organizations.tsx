'use client';
import { Choice } from './Choice';
import { useEffect, useState, useRef, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Building2,
  Landmark,
  ArrowLeft,
  ArrowUpRight,
  MapPin,
  UsersRound,
  Plus,
  Search,
  BriefcaseBusiness,
  RotateCw,
  Trash2,
  ChevronRight,
  UserRound,
} from 'lucide-react';
import { hasPermission } from '@/lib/permissions';
import type { Profile } from '@/types/database';
import { shortDate } from '@/lib/civic';

type Staff = {
  id: string;
  nick: string;
  title: string;
  starts: string;
  closing: boolean;
  self: boolean;
};
type Org = {
  id: string;
  name: string;
  leader: string | null;
  address: string;
  description: string;
  sector: string;
  logo: string | null;
  state: 'pending' | 'approved' | 'rejected';
  reason: string;
  mine: boolean;
  member: boolean;
  staff: Staff[];
  size: number;
  openings: number;
};
type Directory = { items: Org[]; issued: boolean; selected: string | null };
const api = '/api/knr-id/organizations';
function Mark({ org }: { org: Org }) {
  const Icon = org.sector === 'Частное' ? Building2 : Landmark;
  return (
    <span className="org-mark" data-private={org.sector === 'Частное'}>
      {org.logo ? <img alt="" src={'data:image/webp;base64,' + org.logo} /> : <Icon />}
    </span>
  );
}
function Stats({ org }: { org: Org }) {
  return (
    <div className="job-info">
      <span>
        <UsersRound />
        Сотрудники · {org.size}
      </span>
      <span>
        <BriefcaseBusiness />
        Вакансии · {org.openings}
      </span>
    </div>
  );
}
function Serial({ required = false }: { required?: boolean }) {
  return (
    <label>
      Номер паспорта руководителя
      <input
        required={required}
        className="tactical-input"
        name="serial"
        placeholder={required ? 'KNR-000001' : 'Оставьте пустым для себя'}
        maxLength={24}
      />
    </label>
  );
}
export function Organizations({ profile }: { profile: Profile }) {
  const manager = hasPermission(profile, 'manage_accounts'),
    params = useSearchParams();
  const [data, setData] = useState<Directory | null>(null),
    [id, select] = useState(params.get('id') || ''),
    [tab, setTab] = useState(params.get('section') === 'mine' ? 1 : 0);
  const [mode, edit] = useState(''),
    [query, search] = useState(''),
    [busy, lock] = useState(false),
    [error, fail] = useState(''),
    [revision, reload] = useState(0);
  const reading = useRef<AbortController | null>(null);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    reading.current = ctrl;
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
        if (!ctrl.signal.aborted) fail('Не удалось получить список организаций.');
      });
    return () => ctrl.abort();
  }, [revision]);
  const items = data?.items ?? [],
    org = items.find((o) => o.id === id);
  const pending = items.filter((o) => o.state === 'pending');
  const list = (
    tab === 2 ? pending : items.filter((o) => (tab === 1 ? o.mine || o.member : o.state === 'approved'))
  ).filter((o) =>
    [o.name, o.address, o.leader, o.sector].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  );
  const manage = org?.state === 'approved' && (manager || org.mine);
  function open(value = '', next = '') {
    select(value);
    edit(next);
    fail('');
    pane.current?.scrollTo(0, 0);
  }
  async function send(action: string, form = new FormData()) {
    if (busy) return;
    reading.current?.abort();
    form.set('action', action);
    form.set('id', id);
    if (action === 'archive' && org) form.set('expected', org.state);
    lock(true);
    fail('');
    try {
      const r = await fetch(api, {
        method: 'POST',
        body: form,
        headers: { 'X-KNR-Action': 'organization' },
      });
      const next = await r.json();
      if (!r.ok) {
        fail(next.error);
        pane.current?.scrollTo(0, 0);
        return;
      }
      setData(next);
      open(action === 'reject' ? '' : next.selected || '');
      if (action === 'archive' && params.get('id'))
        window.history.replaceState(window.history.state, '', '/?app=organizations');
      search('');
      if (action === 'create') setTab(manager ? 0 : 1);
      if (action === 'approve') setTab(0);
    } catch {
      fail('Не удалось сохранить. Обновите список и проверьте соединение.');
      pane.current?.scrollTo(0, 0);
    } finally {
      lock(false);
    }
  }
  const submit = (action: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void send(action, new FormData(e.currentTarget));
  };
  const actions = (label: string, back = () => edit('')) => (
    <div className="skin-actions">
      <button className="tool-button" type="button" onClick={back}>
        Отмена
      </button>
      <button className="btn-primary" disabled={busy}>
        {label}
      </button>
    </div>
  );
  const creating = mode === 'create';
  const archiveLabel =
    org?.state === 'pending'
      ? 'Отозвать заявку'
      : org?.state === 'rejected'
        ? 'Удалить заявку'
        : 'Удалить организацию';
  return (
    <div className="knr-id">
      <div className="id-pane" ref={pane}>
        <section className="jobs civic-stack org-app">
          {id || creating ? (
            <button className="id-edit" onClick={() => open()}>
              <ArrowLeft size={16} />К списку
            </button>
          ) : (
            <div className="job-row">
              <h2>
                <Building2 size={22} />
                Каталог · {items.filter((o) => o.state === 'approved').length}
              </h2>
              <button
                className="tool-button"
                aria-label="Обновить организации"
                onClick={() => reload((n) => n + 1)}
              >
                <RotateCw size={16} />
              </button>
              {(manager || data?.issued) && (
                <button className="btn-primary" onClick={() => open('', 'create')}>
                  <Plus size={16} />
                  Зарегистрировать
                </button>
              )}
            </div>
          )}
          {error && (
            <div className="civic-error" role="alert">
              {error}
            </div>
          )}
          {!data ? (
            !error && <p>Загрузка организаций…</p>
          ) : creating || (mode === 'edit' && org) ? (
            <form
              className="id-side civic-panel civic-form"
              onSubmit={submit(creating ? 'create' : 'edit')}
            >
              <h3>{creating ? 'Регистрация организации' : org?.name}</h3>
              {creating && (
                <>
                  <label>
                    Название
                    <input className="tactical-input" name="name" required maxLength={80} />
                  </label>
                  <label>
                    Тип предприятия
                    <Choice className="tactical-input" name="sector">
                      <option>Частное</option>
                      {manager && <option>Государственное</option>}
                    </Choice>
                  </label>
                  {manager ? (
                    <Serial />
                  ) : (
                    <p>Заявку проверит администратор. После одобрения вы станете руководителем.</p>
                  )}
                </>
              )}
              <label>
                Адрес
                <input
                  className="tactical-input"
                  name="address"
                  defaultValue={org?.address}
                  maxLength={120}
                  required
                  placeholder="Город, улица или координаты"
                />
              </label>
              <label>
                Описание
                <textarea
                  className="tactical-input"
                  name="description"
                  defaultValue={org?.description}
                  maxLength={600}
                  required
                />
              </label>
              <label>
                Логотип · PNG, JPEG или WebP до 3 МБ
                <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" />
              </label>
              {org?.logo && (
                <label className="civic-remove">
                  <input type="checkbox" name="remove" value="true" />
                  Убрать логотип
                </label>
              )}
              {actions(creating ? (manager ? 'Создать' : 'Отправить заявку') : 'Сохранить', () =>
                open(id)
              )}
            </form>
          ) : org ? (
            <>
              <article className="id-side civic-panel org-detail">
                <div className="org-line">
                  <Mark org={org} />
                  <div>
                    <small>{org.sector} предприятие</small>
                    <h2>{org.name}</h2>
                  </div>
                </div>
                <p>{org.description}</p>
                <div className="job-info">
                  <span>
                    <MapPin />
                    {org.address}
                  </span>
                  <span>
                    <UserRound />
                    Руководитель · {org.leader || 'Не назначен'}
                  </span>
                </div>
                {org.state === 'approved' ? (
                  <>
                    <Stats org={org} />
                    {(org.mine || org.member) && (
                      <a className="id-edit" href={'/?app=messages&room=g:' + org.id}>
                        Чат организации ↗
                      </a>
                    )}
                    <div className="org-tools">
                      <a className="btn-primary" href={'/?app=employment&organization=' + id}>
                        Вакансии <ArrowUpRight size={16} />
                      </a>
                      <a className="tool-button" href={'/?app=news&organization=' + id}>
                        Новости
                      </a>
                      {manage && (
                        <>
                          <a
                            className="tool-button"
                            href={'/?app=employment&section=publish&organization=' + id}
                          >
                            Разместить вакансию
                          </a>
                          <a
                            className="tool-button"
                            href={'/?app=employment&section=employer&organization=' + id}
                          >
                            Отклики
                          </a>
                          <button className="tool-button" onClick={() => open(id, 'edit')}>
                            Изменить
                          </button>
                          {manager && (
                            <button className="tool-button" onClick={() => edit('transfer')}>
                              Сменить руководителя
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {mode === 'transfer' && (
                      <form className="civic-panel civic-form" onSubmit={submit('transfer')}>
                        <Serial required />
                        {actions('Передать управление')}
                      </form>
                    )}
                  </>
                ) : org.state === 'rejected' ? (
                  <p>Заявка отклонена — {org.reason}</p>
                ) : (
                  <>
                    <b>Заявка на рассмотрении</b>
                    {manager &&
                      (mode === 'reject' ? (
                        <form className="civic-panel civic-form" onSubmit={submit('reject')}>
                          <label>
                            Причина отказа
                            <input required name="reason" maxLength={240} className="tactical-input" />
                          </label>
                          {actions('Подтвердить отказ')}
                        </form>
                      ) : (
                        <div className="org-tools">
                          <button
                            className="btn-primary"
                            disabled={busy}
                            onClick={() => send('approve')}
                          >
                            Одобрить
                          </button>
                          <button className="tool-button" onClick={() => edit('reject')}>
                            Отклонить
                          </button>
                        </div>
                      ))}
                  </>
                )}
                {org.mine && (
                  <div className="org-remove">
                    {mode !== 'archive' ? (
                      <button className="id-edit" disabled={busy} onClick={() => edit('archive')}>
                        <Trash2 size={15} />
                        {archiveLabel}
                      </button>
                    ) : (
                      <div className="civic-panel">
                        <b>
                          {archiveLabel} «{org.name}»?
                        </b>
                        {org.openings > 0 && (
                          <p>
                            Сначала разберите отклики и закройте вакансии.{' '}
                            <a
                              className="id-edit"
                              href={'/?app=employment&section=employer&organization=' + org.id}
                            >
                              К вакансиям ↗
                            </a>
                          </p>
                        )}
                        {org.size > 0 && (
                          <p>
                            В штате ещё есть сотрудники. Сначала завершите их работу и дождитесь решения
                            по заявкам на увольнение.
                          </p>
                        )}
                        {!org.openings && !org.size && (
                          <p>
                            {org.state === 'approved'
                              ? 'Организация уйдёт в архив. Название освободится, записи в трудовых книжках сохранятся.'
                              : 'Заявка исчезнет из списка. Позже можно подать новую.'}
                          </p>
                        )}
                        <div className="org-tools">
                          <button className="tool-button" disabled={busy} onClick={() => edit('')}>
                            Отмена
                          </button>
                          {!org.openings && !org.size && (
                            <button
                              className="tool-button org-confirm"
                              disabled={busy}
                              onClick={() => send('archive')}
                            >
                              {org.state === 'pending' ? 'Подтвердить отзыв' : 'Подтвердить удаление'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
              {manage && (
                <section className="id-side civic-panel">
                  <h3>
                    <UsersRound size={18} />
                    Штат
                  </h3>
                  {!org.staff.length && (
                    <p>
                      Примите игрока через Центр занятости. Его должность появится здесь и в трудовой
                      KNR ID.
                    </p>
                  )}
                  {org.staff.map((j) => (
                    <div className="org-person" key={j.id}>
                      <div className="job-row">
                        <div>
                          <b>{j.nick}</b>
                          <p>
                            {j.title} · с {shortDate(j.starts)}
                          </p>
                        </div>
                        {j.closing ? (
                          <small>На проверке завершения работы</small>
                        ) : (
                          !j.self && (
                            <button className="id-edit" onClick={() => edit(j.id)}>
                              Уволить
                            </button>
                          )
                        )}
                      </div>
                      {mode === j.id && (
                        <form className="civic-panel civic-form" onSubmit={submit('dismiss')}>
                          <input type="hidden" name="job" value={j.id} />
                          <label>
                            Причина увольнения
                            <input name="reason" required maxLength={240} className="tactical-input" />
                          </label>
                          <p>Сегодняшняя дата и причина появятся в трудовой игрока.</p>
                          {actions('Подтвердить увольнение')}
                        </form>
                      )}
                    </div>
                  ))}
                </section>
              )}
            </>
          ) : id ? (
            <p>Организация не найдена или недоступна.</p>
          ) : (
            <>
              <nav>
                {['Все организации', 'Мои организации', ...(manager ? ['Заявки'] : [])].map(
                  (name, i) => (
                    <button
                      key={i}
                      aria-pressed={i === tab}
                      onClick={() => {
                        setTab(i);
                        search('');
                      }}
                    >
                      {name}
                      {i === 2 && !!pending.length && <b>{pending.length}</b>}
                    </button>
                  )
                )}
              </nav>
              <div className="job-search">
                <Search size={16} />
                <input
                  className="tactical-input"
                  type="search"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Название, адрес или руководитель"
                  aria-label="Поиск организаций"
                />
              </div>
              {!data.issued && !manager && <p>Для регистрации организации получите паспорт KNR ID.</p>}
              {!list.length ? (
                <div className="civic-empty">
                  <Building2 />
                  <h3>
                    {query
                      ? 'Ничего не найдено'
                      : tab === 2
                        ? 'Новых заявок нет'
                        : tab === 1
                          ? 'Вы пока не состоите в организациях'
                          : 'В каталоге пока нет организаций'}
                  </h3>
                </div>
              ) : (
                <div className="org-list">
                  {list.map((o) => (
                    <button
                      key={o.id}
                      className="id-side civic-panel org-tile"
                      onClick={() => open(o.id)}
                    >
                      <div className="org-line">
                        <Mark org={o} />
                        <div>
                          <small>
                            {o.sector} ·{' '}
                            {o.state === 'pending'
                              ? 'На проверке'
                              : o.state === 'rejected'
                                ? 'Отклонено'
                                : o.mine
                                  ? 'Вы руководитель'
                                  : o.member
                                    ? 'Вы сотрудник'
                                    : o.leader || 'Нет руководителя'}
                          </small>
                          <h3>{o.name}</h3>
                        </div>
                        <ChevronRight size={17} />
                      </div>
                      <p>{o.description}</p>
                      <div className="job-info">
                        <span>
                          <MapPin />
                          {o.address}
                        </span>
                      </div>
                      <Stats org={o} />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
