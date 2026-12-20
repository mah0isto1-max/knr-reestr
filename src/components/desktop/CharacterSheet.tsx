'use client';

import { useRef, useState } from 'react';
import { PenLine, Undo2, Trash2, MapPin, CalendarDays, UserRound, Landmark, Check } from 'lucide-react';
import { type Character, type Signature } from '@/lib/knr-id';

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

export function birthdayText(birthday: string) {
  return birthday ? birthday.split('-').reverse().join('.') : 'Не указана';
}
export function CharacterSheet({
  info,
  save,
}: {
  info: Character;
  save?: (value: Character) => Promise<void>;
}) {
  const [draft, set] = useState<Character | null>(null);
  const [busy, busySet] = useState(false);
  const [message, notify] = useState('');
  function edit() {
    set(info);
    notify('');
  }
  if (!draft)
    return (
      <div className="character-sheet id-side">
        <div className="id-row">
          <h3>Данные персонажа</h3>
          {save && (
            <button className="id-edit" onClick={edit}>
              <PenLine size={15} />
              Изменить
            </button>
          )}
        </div>
        <dl className="char-facts">
          <div>
            <dt>
              <Landmark />
              Гражданство
            </dt>
            <dd>КНР</dd>
          </div>
          <div>
            <dt>
              <MapPin />
              Проживание
            </dt>
            <dd>{info.city || 'Не указано'}</dd>
          </div>
          <div>
            <dt>
              <UserRound />
              Пол
            </dt>
            <dd>{info.sex || 'Не указан'}</dd>
          </div>
          <div>
            <dt>
              <CalendarDays />
              Дата рождения
            </dt>
            <dd>{birthdayText(info.birthday)}</dd>
          </div>
        </dl>
        <h3>Подпись персонажа</h3>
        {info.signature.length ? (
          <Autograph value={info.signature} />
        ) : save ? (
          <button onClick={edit} className="empty-sign">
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
    if (!draft || !save || busy) return;
    busySet(true);
    notify('');
    try {
      await save(draft);
      set(null);
      notify('Данные сохранены');
    } catch {
      notify('Не удалось сохранить данные. Проверьте поля и повторите попытку.');
    } finally {
      busySet(false);
    }
  }
  return (
    <form onSubmit={submit} className="id-side character-sheet">
      <h3>Анкета персонажа</h3>
      <p>Используйте вымышленные данные и подпись для игры.</p>
      <fieldset disabled={busy}>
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
        <label>
          Город проживания
          <input
            autoComplete="off"
            className="tactical-input"
            placeholder="Название города"
            maxLength={48}
            value={draft.city}
            onChange={(e) => set({ ...draft, city: e.target.value })}
          />
        </label>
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
        <div>
          <h3>Нарисуйте игровую подпись</h3>
          <Autograph value={draft.signature} onChange={(signature) => set({ ...draft, signature })} />
        </div>
        {message && <p role="alert">{message}</p>}
        <div className="skin-actions">
          <button
            type="button"
            className="tool-button"
            onClick={() => {
              set(null);
              notify('');
            }}
          >
            Отмена
          </button>
          <button type="submit" className="btn-primary">
            {busy ? 'Сохраняем…' : 'Сохранить данные'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
