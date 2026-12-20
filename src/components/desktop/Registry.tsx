'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, BriefcaseBusiness, Check, ChevronRight, Inbox, MapPin, IdCard } from 'lucide-react';
import { type Review, shortDate } from '@/lib/civic';
import { PassportBook, PassportCard, useDocument } from './Passport';
import { useSkin } from './Skin';
import { useCivic } from './Civic';
import { JobDates } from './WorkBook';

const labels = { passport: 'Гражданство', job: 'Трудовая', move: 'Прописка' };
const icons = { passport: IdCard, job: BriefcaseBusiness, move: MapPin };
function Decision({ item, back }: { item: Review; back: (message?: string) => void }) {
  const { busy, act } = useCivic();
  const [reject, show] = useState(false);
  const [reason, setReason] = useState('');
  async function decide(approve: boolean) {
    const ok = await act({ action: 'review', id: item.id, kind: item.kind, approve, reason });
    if (ok)
      back(
        approve ? (item.kind === 'passport' ? 'Паспорт выдан' : 'Заявка одобрена') : 'Заявка отклонена'
      );
  }
  return (
    <div className="id-side civic-panel civic-form">
      {reject && (
        <label>
          Причина отказа
          <textarea
            className="tactical-input"
            autoFocus
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={280}
          />
        </label>
      )}
      <div className="skin-actions">
        <button className="tool-button" disabled={busy} onClick={() => show(!reject)}>
          {reject ? 'Отмена' : 'Отклонить'}
        </button>
        {reject ? (
          <button
            disabled={!reason.trim() || busy}
            className="btn-primary"
            onClick={() => void decide(false)}
          >
            Подтвердить отказ
          </button>
        ) : (
          <button className="btn-primary" disabled={busy} onClick={() => void decide(true)}>
            <Check size={16} />
            {item.kind === 'passport' ? 'Выдать паспорт' : 'Одобрить'}
          </button>
        )}
      </div>
    </div>
  );
}
function PassportReview({ item, back }: { item: Review; back: (message?: string) => void }) {
  const { record, placeholder } = useDocument(item.profile_id);
  const state = useSkin(item.profile_id);
  if (!record) return placeholder;
  if (record.review_id !== item.id || record.citizenship !== 'pending')
    return <p>Заявление уже рассмотрено.</p>;
  return (
    <>
      <PassportCard doc={record} state={state} />
      <Decision item={item} back={back} />
    </>
  );
}
function ReviewQueue() {
  const { data, setError } = useCivic();
  const [id, select] = useState('');
  const [status, notify] = useState('');
  if (!data) return <div className="id-loading">Загрузка заявок…</div>;
  const item = data.requests.find((r) => r.id === id);
  function back(message = '') {
    select('');
    setError('');
    notify(message);
  }
  const city = (key: string | null) => data?.cities.find((c) => c.id === key)?.name || 'Без прописки';
  if (item)
    return (
      <div className="civic-stack">
        <div className="id-row">
          <button className="id-edit" onClick={() => back()}>
            <ArrowLeft size={16} />
            Все заявки
          </button>
          <small>{shortDate(item.sent)}</small>
        </div>
        {item.kind === 'passport' ? (
          <PassportReview key={item.id} item={item} back={back} />
        ) : (
          <>
            <section className="id-side civic-panel">
              <h3>
                {item.nick} · {labels[item.kind]}
              </h3>
              {item.job ? (
                <div>
                  <b>
                    {item.job.title} · {item.job.employer}
                  </b>
                  <JobDates job={item.job} />
                </div>
              ) : (
                <b>
                  {city(item.city_id)} → {city(item.requested_city_id)}
                </b>
              )}
            </section>
            <Decision item={item} back={back} />
          </>
        )}
      </div>
    );
  return (
    <div className="civic-stack">
      {status && (
        <p className="id-success" role="status">
          <Check size={16} />
          {status}
        </p>
      )}
      {!data.requests.length ? (
        <div className="civic-empty">
          <Inbox />
          <b>Все заявки рассмотрены</b>
        </div>
      ) : (
        data.requests.map((r) => {
          const Icon = icons[r.kind];
          return (
            <button
              key={r.id}
              className="civic-request"
              onClick={() => {
                select(r.id);
                notify('');
              }}
            >
              <Icon size={20} />
              <span>
                <b>{r.nick}</b>
                <small>
                  {labels[r.kind]}
                  {r.job
                    ? r.job.proposed_end
                      ? ' · Завершение работы'
                      : ' · ' + r.job.title
                    : r.kind === 'move'
                      ? ' · ' + city(r.requested_city_id)
                      : ''}
                </small>
              </span>
              <small>{shortDate(r.sent)}</small>
              <ChevronRight size={16} />
            </button>
          );
        })
      )}
    </div>
  );
}
export function Registry(props: React.ComponentProps<typeof PassportBook>) {
  const { data, setError } = useCivic();
  const params = useSearchParams();
  const [queue, setQueue] = useState(params.get('queue') === '1');
  return (
    <div className="civic-stack">
      <div className="id-pills civic-filter">
        <button
          aria-pressed={!queue}
          onClick={() => {
            setQueue(false);
            setError('');
          }}
        >
          Паспорта
        </button>
        <button
          aria-pressed={queue}
          onClick={() => {
            setQueue(true);
            setError('');
          }}
        >
          Заявки{data ? ' · ' + data.requests.length : ''}
        </button>
      </div>
      {queue ? <ReviewQueue /> : <PassportBook {...props} />}
    </div>
  );
}
