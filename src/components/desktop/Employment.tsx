'use client';
import { useState, useEffect, useRef, useReducer } from 'react';
import {
  BriefcaseBusiness,
  CircleHelp,
  Plus,
  RotateCw,
  MapPin,
  Clock3,
  Search,
  SlidersHorizontal,
  Building2,
} from 'lucide-react';
import type { IdentityRecord } from '@/lib/knr-id';
import { CivicContext, useCivic, useCivicState } from './Civic';
import { useDocument } from './Passport';
import { hasPermission } from '@/lib/permissions';
import type { Profile } from '@/types/database';
import { useSearchParams } from 'next/navigation';
import { WorkBook } from './WorkBook';

type Vacancy = {
  organization_id: string | null;
  manage: boolean;
  id: string;
  mine: boolean;
  active: boolean;
  title: string;
  employer: string;
  description: string;
  sector: string;
  schedule: string;
  city: string | null;
  pay: string;
  beginners: boolean;
  created_at: string;
};
const states = { accepted: 'Принят', declined: 'Отклонён', pending: 'На рассмотрении' };
type Application = {
  id: string;
  vacancy: string;
  mine: boolean;
  nick: string;
  state: keyof typeof states;
  message: string;
  reason: string;
};
type Board = {
  organizations: { id: string; name: string; sector: string }[];
  vacancies: Vacancy[];
  applications: Application[];
};
const schedules = ['Сменный', 'Свободный', 'По вызову', 'Постоянный'],
  sectors = ['Государственное', 'Частное'];
const sections = ['Вакансии', 'Моя работа', 'Мои отклики', 'Кабинет работодателя'];
const options = (values: string[]) => values.map((v) => <option key={v}>{v}</option>);
const api = '/api/knr-id/employment';
function Help({ id, text }: { id: string; text: string }) {
  return (
    <>
      <button
        className="job-help"
        type="button"
        aria-label="Подсказка"
        aria-describedby={id}
        onClick={(e) => e.currentTarget.focus()}
      >
        <CircleHelp size={15} />
      </button>
      <span className="job-tip" role="tooltip" id={id}>
        {text}
      </span>
    </>
  );
}
function Beginners({ checked, onChange }: { checked?: boolean; onChange?: (value: boolean) => void }) {
  const filter = checked !== undefined;
  const id = filter ? 'filter-beginners' : 'vacancy-beginners';
  return (
    <div className="job-hint job-check">
      <label>
        <input
          type="checkbox"
          name="beginners"
          checked={checked}
          onChange={(e) => onChange?.(e.target.checked)}
          aria-describedby={id}
        />
        Для новичков
      </label>
      <Help
        id={id}
        text={
          filter
            ? 'Показать только вакансии, где не требуется опыт.'
            : 'Отметьте, если готовы принять игрока без опыта.'
        }
      />
    </div>
  );
}
function formValues(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form));
}
export function Employment({ profile }: { profile: Profile }) {
  const [revision, refresh] = useReducer((n: number) => n + 1, 0);
  const civic = useCivicState(hasPermission(profile, 'manage_accounts'), revision, refresh, false);
  const { record, placeholder } = useDocument(profile.id, revision);
  return (
    <CivicContext.Provider value={civic}>
      <div className="knr-id">
        <div className="id-pane">
          {(civic.error || civic.loadingError) && (
            <div role="alert" className="civic-error id-row">
              {civic.error || 'Не удалось обновить трудовую книжку.'}
              <button
                className="id-edit"
                onClick={() => {
                  civic.setError('');
                  refresh();
                }}
              >
                Повторить
              </button>
            </div>
          )}
          {record ? <JobBoard doc={record} /> : placeholder}
        </div>
      </div>
    </CivicContext.Provider>
  );
}
function JobBoard({ doc }: { doc: IdentityRecord }) {
  const { manager, data, refresh } = useCivic();
  const params = useSearchParams(),
    section = params.get('section');
  const [orgFilter, filterOrg] = useState(params.get('organization') || '');
  const [org, selectOrg] = useState(params.get('organization') || '');
  const [board, setBoard] = useState<Board | null>(null),
    [tab, setTab] = useState(
      section === 'employer' || section === 'publish' ? 3 : section === 'applications' ? 2 : 0
    ),
    [editing, edit] = useState(section === 'publish' ? 'new' : '');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [revision, reload] = useState(0);
  const [search, query] = useState(''),
    [schedule, plan] = useState(''),
    [sector, industry] = useState(''),
    [beginner, toggle] = useState(false),
    [pay, salary] = useState('');
  const [expanded, expand] = useState(false);
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);
  const version = useRef(0);
  useEffect(() => {
    const seq = ++version.current;
    const controller = new AbortController();
    fetch(api, { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const next = await r.json();
        if (seq === version.current) {
          const managed = next.organizations as Board['organizations'];
          selectOrg((current) =>
            managed.some((o) => o.id === current)
              ? current
              : !manager && managed.length === 1
                ? managed[0].id
                : ''
          );
          if (!manager && !managed.length) {
            setTab((current) => (current === 3 ? 0 : current));
            edit((current) => (current === 'new' ? '' : current));
          }
          setBoard(next);
          setError('');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && seq === version.current)
          setError('Не удалось загрузить вакансии. Обновите список.');
      });
    return () => controller.abort();
  }, [revision, manager]);
  function open(i: number) {
    setTab(i);
    edit('');
    setError('');
    if (i === 1) refresh();
  }
  async function send(action: string, fields: Record<string, unknown>) {
    if (busy) return;
    ++version.current;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, action }),
      });
      const next = await res.json();
      if (!res.ok) {
        setError(next.error);
        return;
      }
      setBoard(next);
      edit('');
      if (action === 'publish') {
        filterOrg(org);
        open(3);
      }
      if (action === 'apply') open(2);
      if (action === 'accept') refresh();
    } catch {
      setError('Проверьте соединение и обновите список.');
    } finally {
      setBusy(false);
    }
  }
  const organizations = board?.organizations ?? [],
    canPublish = manager || organizations.length > 0;
  const jobs = board?.vacancies ?? [],
    responses = board?.applications ?? [];
  const mine = responses.filter((a) => a.mine);
  const visible = jobs.filter((j) =>
    tab === 3
      ? j.active && j.manage && (!orgFilter || j.organization_id === orgFilter)
      : tab === 2
        ? mine.some((a) => a.vacancy === j.id)
        : j.active &&
          (!orgFilter || j.organization_id === orgFilter) &&
          (!beginner || j.beginners) &&
          (!schedule || j.schedule === schedule) &&
          (!sector || j.sector === sector) &&
          (!pay || j.pay === pay) &&
          [j.title, j.employer, j.description, j.city]
            .join(' ')
            .toLowerCase()
            .includes(search.toLowerCase().trim())
  );
  const reset = () => {
    filterOrg('');
    query('');
    toggle(false);
    salary('');
    industry('');
    plan('');
  };
  const filters = (
    <div className="id-side civic-panel job-filters" data-expanded={expanded}>
      <h3>
        <SlidersHorizontal size={16} />
        Фильтры
      </h3>
      {(
        [
          ['Цена', pay, salary, Array.from(new Set(jobs.filter((j) => j.active).map((j) => j.pay)))],
          ['График', schedule, plan, schedules],
          ['Тип предприятия', sector, industry, sectors],
        ] as const
      ).map(([label, value, set, values]) => (
        <label key={label}>
          {label}
          <select className="tactical-input" value={value} onChange={(e) => set(e.target.value)}>
            <option value="">Все варианты</option>
            {options(values)}
          </select>
        </label>
      ))}
      <Beginners checked={beginner} onChange={toggle} />
      <button className="id-edit" title="Очистить поиск и все фильтры" onClick={reset}>
        Сбросить фильтры
      </button>
    </div>
  );
  return (
    <section className="jobs civic-stack">
      <div className="job-row">
        <h2>
          <BriefcaseBusiness size={22} />
          Открытых вакансий · {board ? jobs.filter((j) => j.active).length : '…'}
        </h2>
        <button
          className="tool-button"
          aria-label="Обновить вакансии"
          title="Обновить вакансии и статусы откликов"
          disabled={busy}
          onClick={() => {
            reload((i) => i + 1);
            refresh();
          }}
        >
          <RotateCw size={16} />
        </button>
        {canPublish && editing !== 'new' && (
          <button
            className="btn-primary"
            onClick={() => {
              open(3);
              edit('new');
            }}
          >
            <Plus size={16} />
            Разместить вакансию
          </button>
        )}
      </div>
      <nav>
        {sections.map((s, i) => {
          const count =
            i === 2
              ? mine.length
              : i === 3
                ? responses.filter(
                    (a) =>
                      !a.mine &&
                      a.state === 'pending' &&
                      (!orgFilter ||
                        jobs.some((j) => j.id === a.vacancy && j.organization_id === orgFilter))
                  ).length
                : 0;
          return i !== 3 || canPublish ? (
            <button key={s} aria-pressed={tab === i} onClick={() => open(i)}>
              {s}
              {!!count && <b>{count}</b>}
            </button>
          ) : null;
        })}
      </nav>
      {error && (
        <p ref={alert} className="civic-error" role="alert">
          {error}
        </p>
      )}
      {tab === 1 ? (
        <WorkBook doc={doc} />
      ) : editing === 'new' && canPublish ? (
        <form
          className="id-side civic-panel civic-form"
          onSubmit={(e) => {
            e.preventDefault();
            const values = formValues(e.currentTarget);
            void send('publish', { ...values, beginners: !!values.beginners });
          }}
        >
          <h3>Новая вакансия</h3>
          <div className="civic-pair">
            <label>
              Должность
              <input className="tactical-input" required name="title" maxLength={64} />
            </label>
            {organizations.length > 0 && (
              <label>
                Организация
                <select
                  name="organization"
                  value={org}
                  required={!manager}
                  onChange={(e) => selectOrg(e.target.value)}
                  className="tactical-input"
                >
                  <option value="">{manager ? 'Указать вручную' : 'Выберите организацию'}</option>
                  {organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} · {o.sector}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!org && manager && (
              <>
                <label>
                  Название организации
                  <input className="tactical-input" required name="employer" maxLength={80} />
                </label>
                <label>
                  Тип предприятия
                  <select className="tactical-input" name="sector">
                    {options(sectors)}
                  </select>
                </label>
              </>
            )}
            <label>
              Город
              <select className="tactical-input" name="city">
                <option value="">Вся КНР</option>
                {data?.cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              График
              <select className="tactical-input" name="schedule">
                {options(schedules)}
              </select>
            </label>
            <div className="job-hint job-price">
              <label>
                Цена
                <input
                  name="pay"
                  inputMode="decimal"
                  pattern="[0-9]+([.,][0-9]+)?"
                  aria-describedby="price-help"
                  required
                  className="tactical-input"
                  maxLength={48}
                  placeholder="30"
                />
              </label>
              <Help
                id="price-help"
                text="Введите сумму без валюты. Период оплаты укажите в условиях."
              />
            </div>
          </div>
          <label>
            Обязанности и условия
            <textarea
              className="tactical-input"
              required
              name="description"
              maxLength={600}
              placeholder="Задачи, требования и период оплаты"
            />
          </label>
          <Beginners />
          <div className="skin-actions">
            <button type="button" className="tool-button" onClick={() => edit('')}>
              Отмена
            </button>
            <button className="btn-primary" disabled={busy}>
              Опубликовать
            </button>
          </div>
        </form>
      ) : !board ? (
        !error && <p>Загрузка вакансий…</p>
      ) : (
        <div className={tab === 0 ? 'job-grid' : ''}>
          {tab === 0 && (
            <>
              <button
                className="filter-toggle"
                aria-expanded={expanded}
                onClick={() => expand(!expanded)}
              >
                <SlidersHorizontal size={15} />
                {expanded ? 'Скрыть фильтры' : 'Фильтры'} · Найдено {visible.length}
              </button>
              {filters}
            </>
          )}
          <div className="civic-stack">
            {(tab === 0 || tab === 3) && orgFilter && (
              <button className="id-edit" onClick={() => filterOrg('')}>
                {organizations.find((o) => o.id === orgFilter)?.name ||
                  jobs.find((j) => j.organization_id === orgFilter)?.employer ||
                  'Выбранная организация'}{' '}
                · Показать все ×
              </button>
            )}
            {tab === 0 && (
              <>
                {' '}
                <div className="job-search">
                  <Search size={16} />
                  <input
                    type="search"
                    aria-label="Поиск вакансий"
                    title="Поиск по должности, организации, городу и описанию"
                    className="tactical-input"
                    value={search}
                    placeholder="Должность, организация или город"
                    onChange={(e) => query(e.target.value)}
                  />
                  <span>Найдено {visible.length}</span>
                </div>
              </>
            )}
            {!visible.length && (
              <div className="civic-empty">
                <BriefcaseBusiness />
                <h3>
                  {tab === 2
                    ? 'Вы ещё не откликались'
                    : jobs.some((j) => j.active)
                      ? 'Ничего не найдено'
                      : 'Свободных вакансий пока нет'}
                </h3>
                {tab === 2 ? (
                  <button className="id-edit" onClick={() => open(0)}>
                    Посмотреть вакансии
                  </button>
                ) : tab === 0 && jobs.some((j) => j.active) ? (
                  <button className="id-edit" onClick={reset}>
                    Сбросить фильтры
                  </button>
                ) : null}
              </div>
            )}
            {visible.map((j) => {
              const own = mine.find((a) => a.vacancy === j.id);
              const candidates = responses.filter((a) => a.vacancy === j.id && !a.mine);
              return (
                <article className="id-side civic-panel job-card" key={j.id}>
                  <div className="job-row">
                    <h3>{j.title}</h3>
                    {j.beginners && (
                      <span className="civic-tag" data-ok="true">
                        Для новичков
                      </span>
                    )}
                    <strong>{j.pay}</strong>
                  </div>
                  <div className="job-info">
                    <span>
                      <Building2 />
                      {j.organization_id ? (
                        <a className="id-edit" href={'/?app=organizations&id=' + j.organization_id}>
                          {j.employer} ↗
                        </a>
                      ) : (
                        j.employer
                      )}{' '}
                      · {j.sector}
                    </span>
                    <span>
                      <MapPin />
                      {j.city || 'Вся КНР'}
                    </span>
                    <span>
                      <Clock3 />
                      {j.schedule}
                    </span>
                  </div>
                  <p>{j.description}</p>
                  <div className="job-row">
                    <small>
                      {j.active
                        ? 'Опубликовано ' + new Date(j.created_at).toLocaleDateString('ru-RU')
                        : 'Вакансия закрыта'}
                    </small>
                    {tab === 3 ? (
                      <button
                        className="id-edit"
                        disabled={busy}
                        onClick={() =>
                          editing === j.id ? send('close', { vacancy: j.id }) : edit(j.id)
                        }
                      >
                        {editing === j.id ? 'Подтвердить закрытие' : 'Закрыть вакансию'}
                      </button>
                    ) : own ? (
                      <span className="civic-tag" data-ok={own.state === 'accepted'}>
                        {states[own.state]}
                      </span>
                    ) : j.mine ? (
                      <small>Ваша вакансия</small>
                    ) : doc.citizenship !== 'issued' ? (
                      <small>Для отклика нужен паспорт КНР</small>
                    ) : (
                      editing !== j.id && (
                        <button className="btn-primary" onClick={() => edit(j.id)}>
                          Откликнуться
                        </button>
                      )
                    )}
                  </div>
                  {tab === 0 && editing === j.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void send('apply', { vacancy: j.id, ...formValues(e.currentTarget) });
                      }}
                    >
                      <textarea
                        name="message"
                        aria-label="Сопроводительное письмо"
                        className="tactical-input"
                        maxLength={400}
                        placeholder="Расскажите о себе и своём опыте (необязательно)"
                      />
                      <div className="skin-actions">
                        <button type="button" onClick={() => edit('')}>
                          Отмена
                        </button>
                        <button className="btn-primary" disabled={busy}>
                          Отправить отклик
                        </button>
                      </div>
                    </form>
                  )}
                  {(tab === 3 ? candidates : tab === 2 && own ? [own] : []).map((a) => {
                    const params = { vacancy: j.id, id: a.id };
                    return (
                      <div key={a.id} className="job-review">
                        {!a.mine && (
                          <b>
                            {a.nick} · {states[a.state]}
                          </b>
                        )}
                        {a.message && <p>{a.message}</p>}
                        {a.reason && <p>Причина отказа — {a.reason}</p>}
                        {a.state === 'pending' &&
                          (a.mine ? (
                            <button
                              disabled={busy}
                              className="id-edit"
                              onClick={() => send('withdraw', params)}
                            >
                              Отозвать отклик
                            </button>
                          ) : editing === a.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void send('decline', { ...params, ...formValues(e.currentTarget) });
                              }}
                            >
                              <input
                                className="tactical-input"
                                name="reason"
                                required
                                maxLength={240}
                                placeholder="Причина отказа"
                                aria-label="Причина отказа"
                              />
                              <button disabled={busy} className="id-edit">
                                Подтвердить отказ
                              </button>{' '}
                              <button type="button" onClick={() => edit('')}>
                                Отмена
                              </button>
                            </form>
                          ) : (
                            <div className="skin-actions">
                              <button className="id-edit" onClick={() => edit(a.id)}>
                                Отклонить
                              </button>
                              <button
                                disabled={busy}
                                className="btn-primary"
                                onClick={() => send('accept', params)}
                              >
                                Принять на работу
                              </button>
                            </div>
                          ))}
                      </div>
                    );
                  })}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
