'use client';

import { useRef, useState, useEffect } from 'react';
import {
  PenLine,
  Undo2,
  Trash2,
  MapPin,
  CalendarDays,
  UserRound,
  Landmark,
  Check,
  BriefcaseBusiness,
  MessagesSquare,
  CalendarCheck,
} from 'lucide-react';
import { type Character, type Signature, type IdentityRecord } from '@/lib/knr-id';
import { useCivic } from './Civic';
import { ProfessionField } from './ProfessionField';

function path(stroke: number[]) {
  let d = 'M' + stroke[0] + ' ' + stroke[1];
  for (let i = 2; i < stroke.length - 2; i += 2) {
    d +=
      ' Q' +
      stroke[i] +
      ' ' +
      stroke[i + 1] +
      ' ' +
      (stroke[i] + stroke[i + 2]) / 2 +
      ' ' +
      (stroke[i + 1] + stroke[i + 3]) / 2;
  }
  return d + ' L' + stroke.at(-2) + ' ' + stroke.at(-1);
}

export function Autograph({
  value,
  onChange,
}: {
  value: Signature;
  onChange?: (next: Signature) => void;
}) {
  const pointer = useRef<number | null>(null);
  const lines = useRef(value);
  const [full, limit] = useState(false);
  function draw(e: React.PointerEvent<SVGSVGElement>, start: boolean) {
    if (!onChange || !e.isPrimary || (!start && pointer.current !== e.pointerId)) return;
    const svg = e.currentTarget;
    const local = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const x = Math.max(0, Math.min(480, Math.round(local.x))),
      y = Math.max(0, Math.min(144, Math.round(local.y)));
    if (start) {
      if (e.button !== 0) return;
      pointer.current = e.pointerId;
      svg.setPointerCapture(e.pointerId);
      lines.current = value;
    }
    const next = lines.current.slice();
    if (
      (start && next.length >= 48) ||
      next.reduce((n, s) => n + s.length, 0) + (start ? 4 : 2) > 4800
    ) {
      limit(true);
      pointer.current = null;
      return;
    }
    if (start) next.push([x, y, x, y]);
    else {
      const last = next[next.length - 1];
      if (!last || Math.hypot(last[last.length - 2] - x, last[last.length - 1] - y) < 1.7) return;
      next[next.length - 1] = [...last, x, y];
    }
    lines.current = next;
    onChange(next);
  }
  return (
    <>
      <svg
        className={'signature' + (onChange ? ' signing' : '')}
        viewBox="0 0 480 144"
        role="img"
        aria-label={onChange ? 'Поле для игровой подписи' : 'Подпись персонажа'}
        onPointerDown={(e) => draw(e, true)}
        onPointerMove={(e) => draw(e, false)}
        onLostPointerCapture={() => {
          pointer.current = null;
        }}
      >
        {value.map((stroke, i) => (
          <path
            key={i}
            d={path(stroke)}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      {onChange && (
        <>
          <div className="sign-tools">
            <button
              type="button"
              disabled={!value.length}
              onClick={() => {
                onChange(value.slice(0, -1));
                limit(false);
              }}
            >
              <Undo2 size={15} />
              Отменить штрих
            </button>
            <button
              type="button"
              disabled={!value.length}
              onClick={() => {
                onChange([]);
                limit(false);
              }}
            >
              <Trash2 size={15} />
              Очистить
            </button>
          </div>
          {full && <p role="alert">Поле заполнено. Уберите несколько штрихов.</p>}
        </>
      )}
    </>
  );
}

function birthdayText(birthday: string) {
  return birthday ? birthday.split('-').reverse().join('.') : 'Не указана';
}
type Citizen = IdentityRecord['profile'];

export function CitizenFacts({
  profile,
  info,
  doc,
}: {
  profile: Citizen;
  info: Character;
  doc: IdentityRecord;
}) {
  const { data } = useCivic();
  const city = data?.cities.find((c) => c.id === doc.city_id);
  const facts = [
    {
      icon: Landmark,
      name: 'Гражданство',
      value: doc.citizenship === 'issued' ? 'КНР' : 'Не оформлено',
    },
    { icon: BriefcaseBusiness, name: 'Профессия', value: info.profession || 'Не указана' },
    {
      icon: MapPin,
      name: 'Прописка',
      value: city?.name || (doc.city_id ? 'Загрузка…' : 'Не оформлена'),
    },
    { icon: UserRound, name: 'Пол', value: info.sex || 'Не указан' },
    { icon: CalendarDays, name: 'Дата рождения', value: birthdayText(info.birthday) },
    {
      icon: MessagesSquare,
      name: 'Discord',
      value: profile.discord_username || profile.discord_id || 'Не привязан',
    },
    {
      icon: CalendarCheck,
      name: 'В реестре с',
      value: new Date(profile.joined_at).toLocaleDateString('ru-RU'),
    },
  ];
  return (
    <dl className="char-facts">
      {facts.map(({ icon: Icon, name, value }) => (
        <div key={name}>
          <dt>
            <Icon />
            {name}
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CharacterSheet({
  info,
  profile,
  doc,
  onEditing,
  save,
}: {
  info: Character;
  profile: Citizen;
  doc: IdentityRecord;
  onEditing: (editing: boolean) => void;
  save?: (value: Character) => Promise<void>;
}) {
  const [draft, set] = useState<Character | null>(null);
  const [busy, busySet] = useState(false);
  const [message, notify] = useState('');
  const [signOnly, sign] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const editing = !!draft;
  useEffect(() => {
    if (editing) form.current?.scrollIntoView({ block: 'nearest' });
  }, [editing]);
  function edit(onlySignature: boolean) {
    onEditing(true);
    sign(onlySignature);
    set(onlySignature ? { ...info, signature: [] } : info);
    notify('');
  }
  if (!draft)
    return (
      <div className="character-sheet id-side">
        <div className="id-row">
          <h3>{doc.citizenship === 'issued' ? 'Данные гражданина' : 'Данные заявителя'}</h3>
          {save && (
            <button className="id-edit" onClick={() => edit(false)}>
              <PenLine size={15} />
              Изменить
            </button>
          )}
        </div>
        <CitizenFacts profile={profile} info={info} doc={doc} />
        <div className="id-row">
          <h3>Подпись</h3>
          {save && info.signature.length > 0 && (
            <button className="id-edit" onClick={() => edit(true)}>
              <PenLine size={15} />
              Изменить подпись
            </button>
          )}
        </div>
        {info.signature.length ? (
          <Autograph value={info.signature} />
        ) : save ? (
          <button onClick={() => edit(true)} className="empty-sign">
            <PenLine size={23} />
            Добавить подпись
          </button>
        ) : (
          <p>Пока нет подписи</p>
        )}
        {info.bio && (
          <div className="char-bio">
            <h3>О себе</h3>
            <p>{info.bio}</p>
          </div>
        )}
        {message && (
          <p className="id-success" role="status">
            <Check size={16} />
            {message}
          </p>
        )}
      </div>
    );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !save || busy || (signOnly && !draft.signature.length)) return;
    busySet(true);
    notify('');
    try {
      await save(draft);
      set(null);
      onEditing(false);
      notify(signOnly ? 'Подпись сохранена' : 'Данные сохранены');
    } catch {
      notify('Не удалось сохранить данные. Проверьте поля и повторите попытку.');
    } finally {
      busySet(false);
    }
  }
  return (
    <form ref={form} onSubmit={submit} className="id-side character-sheet">
      <h3>{signOnly ? 'Игровая подпись' : 'Анкета персонажа'}</h3>
      <p>
        {signOnly
          ? 'Распишитесь мышью или пальцем. Изменения появятся в паспорте после сохранения.'
          : 'Указывайте только вымышленные данные персонажа.'}
      </p>
      <fieldset disabled={busy}>
        {!signOnly && (
          <>
            <div className="char-inputs">
              <label>
                Пол
                <select
                  className="tactical-input"
                  value={draft.sex}
                  onChange={(e) => set({ ...draft, sex: e.target.value })}
                >
                  <option value="">Не указан</option>
                  <option>Мужской</option>
                  <option>Женский</option>
                </select>
              </label>
              <label>
                Дата рождения
                <input
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  className="tactical-input"
                  value={draft.birthday}
                  onChange={(e) => set({ ...draft, birthday: e.target.value })}
                />
              </label>
            </div>

            <ProfessionField
              value={draft.profession}
              onChange={(profession) => set({ ...draft, profession })}
            />
            <label>
              О себе
              <textarea
                className="tactical-input"
                placeholder="Коротко о персонаже"
                rows={2}
                maxLength={300}
                value={draft.bio}
                onChange={(e) => set({ ...draft, bio: e.target.value })}
              />
            </label>
          </>
        )}
        <div>
          {!signOnly && <h3>Игровая подпись</h3>}
          <Autograph value={draft.signature} onChange={(signature) => set({ ...draft, signature })} />
        </div>
        {message && <p role="alert">{message}</p>}
        <div className="skin-actions">
          <button
            type="button"
            className="tool-button"
            onClick={() => {
              set(null);
              onEditing(false);
              notify('');
            }}
          >
            Отмена
          </button>
          <button type="submit" className="btn-primary" disabled={signOnly && !draft.signature.length}>
            {busy ? 'Сохраняем…' : signOnly ? 'Сохранить подпись' : 'Сохранить данные'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
