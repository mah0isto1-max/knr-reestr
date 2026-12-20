'use client';
import { Check, Clock3, FilePenLine } from 'lucide-react';
import type { IdentityRecord } from '@/lib/knr-id';
import { useCivic } from './Civic';
import { shortDate } from '@/lib/civic';

export function Citizenship({
  doc,
  apply,
  unsaved,
}: {
  doc: IdentityRecord;
  apply: () => void;
  unsaved: boolean;
}) {
  const { busy } = useCivic();
  const pending = doc.citizenship === 'pending',
    info = doc.character_info;
  const checks: [string, boolean][] = [
    ['Пол', !!info.sex],
    ['Дата рождения', !!info.birthday],
    ['Подпись', !!info.signature.length],
  ];
  const ready = checks.every(([, ok]) => ok);
  return (
    <section className="id-side civic-panel civic-application" aria-label="Гражданство">
      <div className="id-row">
        <div>
          <h3>
            {pending ? <Clock3 /> : <FilePenLine />}
            {pending
              ? 'Заявление на проверке'
              : doc.decision_note
                ? 'Исправьте заявление'
                : 'Гражданство КНР'}
          </h3>
          <p>
            {pending
              ? 'Подано ' +
                shortDate(doc.submitted_at!) +
                '. Паспорт появится здесь после одобрения администратором.'
              : unsaved
                ? 'Сохраните изменения или отмените редактирование.'
                : ready
                  ? 'После отправки анкета будет закрыта для изменений до решения администратора.'
                  : 'Заполните анкету персонажа и добавьте игровую подпись.'}
          </p>
        </div>
        {!pending && (
          <button className="btn-primary" disabled={busy || unsaved || !ready} onClick={apply}>
            {doc.decision_note ? 'Отправить повторно' : 'Подать заявление'}
          </button>
        )}
      </div>
      {doc.decision_note && <p className="civic-note">Причина отказа — {doc.decision_note}</p>}
      {!pending && (
        <div className="civic-checks">
          {checks.map(([label, ok]) => (
            <span key={label} data-ok={ok}>
              {ok ? <Check size={14} /> : <i />}
              {label}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
