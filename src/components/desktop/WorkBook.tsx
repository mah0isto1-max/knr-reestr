'use client';
import { useState } from 'react';
import { BriefcaseBusiness, BookOpen, Plus, ArrowLeft } from 'lucide-react';
import type { IdentityRecord } from '@/lib/knr-id';
import { type Job, shortDate, today, experience } from '@/lib/civic';
import { useCivic } from './Civic';

export function JobDates({ job }: { job: Job }) {
  return (
    <p>
      {shortDate(job.starts)} — {job.ends ? shortDate(job.ends) : 'по настоящее время'}
      {job.proposed_end && ' · Завершение с ' + shortDate(job.proposed_end)}
    </p>
  );
}
function JobForm({ job, back }: { job: Job | null; back: () => void }) {
  const { act, busy } = useCivic();
  const closing = job?.state === 'approved';
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const read = (name: string) => String(form.get(name) || '').trim();
    const ends = read('ends');
    if (
      await act(
        closing
          ? { action: 'closeJob', id: job.id, ends }
          : {
              action: 'job',
              employer: read('employer'),
              title: read('title'),
              starts: read('starts'),
              ends,
            }
      )
    )
      back();
  }
  const [start, change] = useState(job?.starts || '');
  return (
    <form className="id-side civic-panel civic-form" onSubmit={submit}>
      <h3>
        <BriefcaseBusiness />
        {closing ? 'Завершить работу' : 'Запись в трудовой'}
      </h3>
      {closing ? (
        <div>
          <b>
            {job.title} · {job.employer}
          </b>
          <JobDates job={job} />
        </div>
      ) : (
        <>
          <label>
            Организация
            <input
              required
              className="tactical-input"
              name="employer"
              maxLength={80}
              defaultValue={job?.employer}
            />
          </label>
          <label>
            Должность
            <input
              required
              className="tactical-input"
              name="title"
              maxLength={64}
              defaultValue={job?.title}
            />
          </label>
          <label>
            Начало работы
            <input
              required
              type="date"
              name="starts"
              className="tactical-input"
              value={start}
              onChange={(e) => change(e.target.value)}
              max={today()}
            />
          </label>
        </>
      )}
      <label>
        Последний рабочий день
        <input
          className="tactical-input"
          type="date"
          name="ends"
          min={start}
          max={today()}
          defaultValue={job?.ends || ''}
          required={closing}
        />
      </label>
      <p>
        {closing
          ? 'До подтверждения запись останется действующей.'
          : 'Если вы ещё работаете здесь, оставьте последнюю дату пустой. Администратор проверит запись.'}
      </p>
      <div className="skin-actions">
        <button className="tool-button" type="button" disabled={busy} onClick={back}>
          <ArrowLeft size={15} />
          Назад
        </button>
        <button className="btn-primary" disabled={busy}>
          На проверку
        </button>
      </div>
    </form>
  );
}
export function WorkBook({ doc }: { doc: IdentityRecord }) {
  const { data, setError } = useCivic();
  const [editing, edit] = useState<Job | null | undefined>(undefined);
  if (!data) return <div className="id-loading">Загрузка трудовой…</div>;
  const jobs = data.jobs;
  const issued = doc.citizenship === 'issued';
  function open(job?: Job | null) {
    edit(job);
    setError('');
  }
  if (editing !== undefined && issued) return <JobForm job={editing} back={() => open()} />;
  const days = experience(jobs);
  const unit = new Intl.PluralRules('ru').select(days);
  return (
    <div className="civic-stack">
      <div className="id-side civic-panel civic-head">
        <div className="id-row">
          <div>
            <h3>
              <BookOpen />
              Трудовая книжка
            </h3>
            <p>
              Подтверждённый стаж · {days} {unit === 'one' ? 'день' : unit === 'few' ? 'дня' : 'дней'}
            </p>
          </div>
          {issued && (
            <button className="btn-primary" onClick={() => open(null)}>
              <Plus size={16} />
              Добавить запись
            </button>
          )}
        </div>
      </div>
      {!jobs.length ? (
        <div className="civic-empty">
          <BriefcaseBusiness />
          <b>Записей пока нет</b>
          <p>
            {issued
              ? 'Добавьте текущее или прошлое место работы персонажа.'
              : 'Для записи о работе получите паспорт КНР.'}
          </p>
        </div>
      ) : (
        jobs.map((job) => (
          <section key={job.id} className="id-side civic-panel">
            <div className="id-row">
              <div>
                <h3>{job.title}</h3>
                {job.organization_id ? (
                  <a className="id-edit" href={'/?app=organizations&id=' + job.organization_id}>
                    {job.employer} ↗
                  </a>
                ) : (
                  <p>{job.employer}</p>
                )}
              </div>
              <span className="civic-tag" data-ok={job.state === 'approved' && !job.ends}>
                {
                  {
                    pending: 'На проверке',
                    rejected: 'Отклонено',
                    approved: job.ends ? 'Завершена' : 'Сейчас',
                    closing: 'Завершение на проверке',
                  }[job.state]
                }
              </span>
            </div>
            <JobDates job={job} />
            {job.dismissal && <p className="civic-note">Причина увольнения — {job.dismissal}</p>}
            {job.note && (
              <p className="civic-note">
                {job.state === 'approved' ? 'Завершение отклонено' : 'Причина отказа'} — {job.note}
              </p>
            )}
            {(job.state === 'rejected' || (job.state === 'approved' && !job.ends)) && (
              <button className="id-edit" onClick={() => open(job)}>
                {job.state === 'rejected' ? 'Исправить и подать заново' : 'Завершить работу'}
              </button>
            )}
          </section>
        ))
      )}
    </div>
  );
}
