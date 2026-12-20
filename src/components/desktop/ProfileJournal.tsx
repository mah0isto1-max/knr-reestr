'use client';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { ImagePlus, MapPin, Trash2, X, Camera } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type Place = { id: number; name: string; status: string };
type Post = {
  id: string;
  body: string;
  image_webp: string | null;
  created_at: string;
  place: Place | null;
};
const pageSize = 5;
export function ProfileJournal({ userId }: { userId: string }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [page, showPage] = useState(0);
  const [more, setMore] = useState(false);
  const [attempt, reload] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, load] = useState(true);
  const [body, text] = useState('');
  const [place, tag] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const [photo, pick] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, wait] = useState(false);
  const [error, notify] = useState('');
  const [remove, confirm] = useState('');
  useEffect(() => {
    if (!photo) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  useEffect(() => {
    const abort = new AbortController();
    const db = createClient();
    db.from('civil_places')
      .select('id,name,status')
      .eq('status', 'approved')
      .order('name')
      .abortSignal(abort.signal)
      .then(({ data }) => {
        if (!abort.signal.aborted && data) setPlaces(data.filter((p) => p.status === 'approved'));
      });
    return () => abort.abort();
  }, [userId]);
  useEffect(() => {
    const abort = new AbortController();
    load(true);
    setFailed(false);
    createClient()
      .from('knr_id_posts')
      .select('id,body,image_webp,created_at,place:civil_places(id,name,status)')
      .eq('profile_id', userId)
      .order('created_at', { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize)
      .abortSignal(abort.signal)
      .then(({ data, error }) => {
        if (abort.signal.aborted) return;
        load(false);
        if (error || !data) {
          setFailed(true);
          return;
        }
        const rows = data.slice(0, pageSize) as unknown as Post[];
        setPosts((prev) => (page ? prev.concat(rows) : rows));
        setMore(data.length > pageSize);
      });
    return () => abort.abort();
  }, [page, userId, attempt]);
  function refresh() {
    showPage(0);
    reload((n) => n + 1);
  }
  async function publish(e: FormEvent) {
    e.preventDefault();
    if (busy || (!body.trim() && !photo)) return;
    wait(true);
    notify('');
    const form = new FormData();
    form.append('body', body);
    if (photo) form.append('photo', photo);
    if (place) form.append('place', place);
    try {
      const r = await fetch('/api/knr-id/posts', {
        method: 'POST',
        headers: { 'X-KNR-Journal': '1' },
        body: form,
      });
      if (r.status !== 201) {
        notify(
          r.status === 400
            ? 'Проверьте выбранное место и фото. Подойдут PNG, JPG или WebP до 3 МБ.'
            : 'Запись не сохранена. Попробуйте снова.'
        );
        return;
      }
      text('');
      tag('');
      pick(null);
      refresh();
    } catch {
      notify('Не удалось добавить запись. Проверьте соединение.');
    } finally {
      wait(false);
    }
  }
  async function erase(id: string) {
    if (busy) return;
    wait(true);
    notify('');
    try {
      const { error } = await createClient()
        .from('knr_id_posts')
        .delete()
        .eq('id', id)
        .eq('profile_id', userId)
        .select('id')
        .single();
      if (error) throw error;
      confirm('');
      refresh();
    } catch {
      notify('Не удалось удалить запись.');
    } finally {
      wait(false);
    }
  }
  return (
    <div className="journal">
      <p>Личный дневник виден только вам.</p>
      <form onSubmit={publish}>
        <fieldset disabled={busy}>
          <textarea
            rows={3}
            maxLength={800}
            className="tactical-input"
            aria-label="Текст записи"
            value={body}
            onChange={(e) => text(e.target.value)}
            placeholder="Что произошло в игре?"
          />
          {preview && (
            <div className="id-attachment">
              <img alt="Прикреплённое фото" src={preview} />
              <button type="button" aria-label="Убрать фото" onClick={() => pick(null)}>
                <X size={16} />
              </button>
            </div>
          )}
          <input
            hidden
            type="file"
            ref={file}
            accept="image/png,image/jpeg,image/webp"
            aria-label="Прикрепить фото"
            onChange={(e) => {
              const next = e.target.files?.[0];
              e.target.value = '';
              if (!next) return;
              if (
                next.size > 3 * 1024 * 1024 ||
                !['image/jpeg', 'image/png', 'image/webp'].includes(next.type)
              ) {
                notify('Нужен PNG, JPG или WebP до 3 МБ.');
                return;
              }
              notify('');
              pick(next);
            }}
          />
          <div className="journal-tools">
            <button
              type="button"
              className="tool-button"
              onClick={() => file.current?.click()}
              aria-label="Добавить фото"
              title="Фото до 3 МБ"
            >
              <ImagePlus size={18} />
            </button>
            <select
              className="tactical-input"
              aria-label="Метка на карте"
              value={place}
              onChange={(e) => tag(e.target.value)}
            >
              <option value="">Без метки</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button className="btn-primary" type="submit" disabled={!body.trim() && !photo}>
              Добавить
            </button>
          </div>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {!loading && !failed && !posts.length && (
        <div className="id-empty">
          <Camera size={28} />
          <p>Здесь появятся ваши фотографии и записи.</p>
        </div>
      )}
      {posts.map((p) => (
        <div className="journal-post" key={p.id}>
          <div className="id-row">
            <p>
              {new Date(p.created_at).toLocaleString('ru-RU', {
                dateStyle: 'long',
                timeStyle: 'short',
              })}
            </p>
            {remove !== p.id ? (
              <button aria-label="Удалить запись" onClick={() => confirm(p.id)}>
                <Trash2 size={16} />
              </button>
            ) : (
              <div className="id-row">
                <button disabled={busy} onClick={() => confirm('')}>
                  Отмена
                </button>
                <button disabled={busy} onClick={() => erase(p.id)}>
                  Удалить
                </button>
              </div>
            )}
          </div>
          {p.body && <div>{p.body}</div>}
          {p.image_webp && (
            <img alt="Фотография из игры" src={'data:image/webp;base64,' + p.image_webp} />
          )}
          {p.place?.status === 'approved' && (
            <a
              className="id-edit"
              href={'/atlas?place=' + p.place.id}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MapPin size={15} />
              {p.place.name}
            </a>
          )}
        </div>
      ))}
      {loading ? (
        <p role="status">Загружаем записи…</p>
      ) : failed ? (
        <button className="tool-button" onClick={refresh}>
          Загрузить снова
        </button>
      ) : (
        more && (
          <button className="tool-button" onClick={() => showPage((n) => n + 1)}>
            Показать ещё
          </button>
        )
      )}
    </div>
  );
}
