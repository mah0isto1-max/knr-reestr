'use client';
import { useState, useEffect } from 'react';
import { Building2, Plus, Users, MapPin, MapPinned, PenLine } from 'lucide-react';
import type { IdentityRecord } from '@/lib/knr-id';
import { createClient } from '@/lib/supabase/client';
import { type City, shortDate } from '@/lib/civic';
import { useCivic } from './Civic';

function CityForm({ city, back }: { city: City | null; back: () => void }) {
  const [places, setPlaces] = useState<{ id: number; name: string }[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { refresh } = useCivic();
  useEffect(() => {
    const controller = new AbortController();
    createClient()
      .from('civil_places')
      .select('id,name')
      .eq('status', 'approved')
      .order('name')
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) setError('Не удалось загрузить метки карты. Откройте форму ещё раз.');
        else setPlaces(data);
      });
    return () => controller.abort();
  }, []);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || !places) return;
    const form = new FormData(e.currentTarget);
    if (city) form.set('id', city.id);
    let bytes = 0;
    for (const item of form.values()) {
      if (item instanceof File) {
        bytes += item.size;
        if (item.size > 3 * 1024 * 1024 || bytes > 4 * 1024 * 1024) {
          setError('До 3 МБ на изображение, до 4 МБ в сумме.');
          return;
        }
      }
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/knr-id/cities', {
        method: 'POST',
        headers: { 'X-KNR-City': '1' },
        body: form,
      });
      if (!response.ok) {
        setError((await response.json()).error || 'Не удалось сохранить город.');
        return;
      }
      refresh();
      back();
    } catch {
      setError('Не удалось сохранить город. Проверьте соединение.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="id-side civic-panel civic-form" onSubmit={submit}>
      <h3>
        <Building2 />
        {city ? 'Редактировать город' : 'Новый город'}
      </h3>
      <div className="civic-pair">
        <label>
          Название
          <input
            name="name"
            defaultValue={city?.name}
            required
            className="tactical-input"
            maxLength={48}
          />
        </label>
        <label>
          Мэр
          <input
            name="mayor"
            defaultValue={city?.mayor}
            placeholder="Ник Minecraft"
            className="tactical-input"
            maxLength={32}
          />
        </label>
      </div>
      <label>
        О городе
        <textarea
          className="tactical-input"
          defaultValue={city?.description}
          rows={2}
          name="description"
          maxLength={320}
        />
      </label>
      <label>
        Метка на гражданской карте
        {places ? (
          <select name="place" defaultValue={city?.place_id ?? ''} className="tactical-input">
            <option value="">Без привязки</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : (
          <small>Загрузка меток…</small>
        )}
      </label>
      {places?.length === 0 && (
        <p>
          Опубликованных меток пока нет. Город можно связать с{' '}
          <a className="id-edit" href="/atlas" target="_blank" rel="noopener">
            картой
          </a>{' '}
          позже.
        </p>
      )}
      <div className="civic-pair">
        {(['photo', 'crest'] as const).map((field) => (
          <div key={field}>
            <label>
              {field === 'photo' ? 'Панорама' : 'Герб'}
              <input
                type="file"
                name={field}
                className="tactical-input"
                accept="image/png,image/jpeg,image/webp"
              />
            </label>
            {city?.[field] && (
              <label className="civic-remove">
                <input type="checkbox" name={'remove_' + field} />
                Убрать {field === 'photo' ? 'панораму' : 'герб'}
              </label>
            )}
          </div>
        ))}
      </div>
      <p>PNG, JPG или WebP · до 3 МБ на файл и 4 МБ в сумме.</p>
      {error && (
        <p role="alert" className="civic-note">
          {error}
        </p>
      )}
      <div className="skin-actions">
        <button type="button" disabled={saving} className="tool-button" onClick={back}>
          Отмена
        </button>
        <button className="btn-primary" disabled={saving || !places}>
          {saving ? 'Сохранение…' : 'Сохранить город'}
        </button>
      </div>
    </form>
  );
}
// Fallback for a city without a panorama. Everything inherits the active OS theme.
function Skyline() {
  return (
    <svg
      aria-hidden="true"
      className="civic-skyline"
      viewBox="0 0 440 110"
      preserveAspectRatio="xMidYMax slice"
    >
      <circle cx="288" cy="37" r="20" fill="currentColor" opacity=".42" />
      <path
        d="M0 70 48 44 75 57 126 28 174 54 204 40 248 62 320 35 354 54 389 38 440 60V110H0Z"
        fill="currentColor"
        opacity=".13"
      />
      <path
        d="M0 85 64 55 124 78 176 56 228 76 294 49 346 70 394 58 440 80V110H0Z"
        fill="currentColor"
        opacity=".19"
      />
      <path
        d="M0 80H18V66H35V77H82V64H99V72H124V57H142V79H158V60H177V44H196V75H212V63H237V77H264V53H281V59H303V69H344V52H359V65H377V74H392V64H420V81H440V110H0Z"
        fill="currentColor"
        opacity=".29"
      />
      <g fill="var(--raised)" opacity=".92">
        <path d="M0 94H59V81L74 72 89 81V90H103V79H118V85H143V63H164V88H189V67H200V58H219V68H230V84H247V74H268V92H283V78H302V60H310V49H319V35L326 19 333 35V49H341V60H349V84H365V77L382 66 399 77V92H440V110H0Z" />
        <path d="M326 20V9h18l-4 4 4 4h-16v5Z" />
      </g>
      <g fill="currentColor" opacity=".72">
        {[149, 156, 206, 213, 316, 324, 332].map((x) => (
          <path key={x} d={'M' + x + ' 69h3v4h-3zm0 9h3v4h-3zm0 9h3v4h-3z'} />
        ))}
        <circle cx="326" cy="42" r="3" />
      </g>
    </svg>
  );
}
function artwork(city: City, field: 'photo' | 'crest') {
  return (
    "url('/api/knr-id/cities?id=" +
    city.id +
    '&image=' +
    field +
    '&v=' +
    encodeURIComponent(city.updated_at) +
    "')"
  );
}
export function Cities({ doc }: { doc: IdentityRecord }) {
  const { data, busy, act, manager, setError } = useCivic();
  const [editing, edit] = useState<City | null | undefined>(undefined);
  const [query, search] = useState('');
  if (!data) return <div className="id-loading">Загрузка городов…</div>;
  const cities = data.cities;
  const current = cities.find((c) => c.id === doc.city_id);
  const destination = cities.find((c) => c.id === doc.requested_city_id);
  const issued = doc.citizenship === 'issued';
  if (manager && editing !== undefined)
    return (
      <CityForm
        city={editing}
        back={() => {
          edit(undefined);
          search('');
        }}
      />
    );
  const list = cities.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="civic-stack">
      <div className="id-side civic-panel civic-head">
        <div className="id-row">
          <div>
            <h3>
              <MapPin />
              {current ? 'Прописка · ' + current.name : 'Прописка'}
            </h3>
            <p>
              {!issued
                ? 'Для прописки получите паспорт КНР.'
                : current && doc.registered_at
                  ? 'С ' + shortDate(doc.registered_at)
                  : 'Вы пока не прописаны. Выберите город и подайте заявку.'}
            </p>
          </div>
          {manager && (
            <button
              className="btn-primary"
              onClick={() => {
                setError('');
                edit(null);
              }}
            >
              <Plus size={16} />
              Добавить город
            </button>
          )}
        </div>
        {destination && doc.review_id && (
          <div className="id-row">
            <p>
              Заявка на проверке · {destination.name}
              {current && '. Текущая прописка сохранится до одобрения.'}
            </p>
            <button
              className="id-edit"
              disabled={busy}
              onClick={() =>
                void act({ action: 'cancelMove', id: doc.review_id!, city: destination.id })
              }
            >
              Отозвать заявку
            </button>
          </div>
        )}
        {doc.move_note && <p className="civic-note">Прописка отклонена — {doc.move_note}</p>}
      </div>
      {cities.length > 4 && (
        <input
          className="tactical-input"
          aria-label="Поиск города"
          type="search"
          placeholder="Название города"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {!cities.length ? (
        <div className="civic-empty">
          <Skyline />
          <b>Здесь появятся города КНР</b>
          <p>
            {manager
              ? 'Добавьте первый город. Герб и метку на карте можно указать позже.'
              : 'Администратор ещё не добавил города.'}
          </p>
        </div>
      ) : !list.length ? (
        <div className="civic-empty">Город не найден</div>
      ) : (
        <div className="civic-cities">
          {list.map((city) => (
            <article key={city.id} className="id-side civic-panel civic-city">
              <div
                className="civic-panorama"
                style={city.photo ? { backgroundImage: artwork(city, 'photo') } : undefined}
              >
                {!city.photo && <Skyline />}
                <div
                  className="civic-crest"
                  style={city.crest ? { backgroundImage: artwork(city, 'crest') } : undefined}
                >
                  {!city.crest && city.name.slice(0, 1)}
                </div>
                {manager && (
                  <button aria-label={'Изменить город ' + city.name} onClick={() => edit(city)}>
                    <PenLine size={16} />
                  </button>
                )}
              </div>
              <div className="id-row">
                <h3>{city.name}</h3>
                {current?.id === city.id && (
                  <span className="civic-tag" data-ok>
                    Мой город
                  </span>
                )}
              </div>
              <div className="civic-checks">
                <span>
                  <Users size={15} />
                  Жителей · {city.population}
                </span>
                <span>Мэр · {city.mayor || 'не указан'}</span>
              </div>
              {city.description && <p>{city.description}</p>}
              <div className="id-row civic-foot">
                {city.place_id && (
                  <a
                    className="id-edit"
                    target="_blank"
                    rel="noopener"
                    href={'/atlas?place=' + city.place_id}
                  >
                    <MapPinned size={16} />
                    На карте
                  </a>
                )}
                {issued && !doc.requested_city_id && current?.id !== city.id && (
                  <button
                    disabled={busy}
                    className="tool-button"
                    onClick={() => void act({ action: 'move', city: city.id })}
                  >
                    {current ? 'Сменить прописку' : 'Подать заявку'}
                  </button>
                )}
                {destination?.id === city.id && <span className="civic-tag">На проверке</span>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
