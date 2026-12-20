'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plus,
  Search,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { bucket, labels, type AtlasImage, type Draft, type Place, type Point } from './model';

const Canvas = dynamic(() => import('./Canvas').then((mod) => mod.Canvas), { ssr: false });
const formats: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};
const columns = 'id, name, description, u, v, status, created_by, creator:profiles(minecraft_nick)';

async function loadPlaces() {
  const db = createClient();
  const pins: Place[] = [];
  for (;;) {
    const page = await db
      .from('civil_places')
      .select(columns)
      .order('id')
      .range(pins.length, pins.length + 499);
    if (page.error) throw page.error;
    pins.push(...(page.data as unknown as Place[]));
    if (page.data.length < 500) return pins;
  }
}

export function Atlas({ canEdit, viewerId }: { canEdit: boolean; viewerId: string }) {
  const [requests, setRequests] = useState(false);
  const [image, setImage] = useState<AtlasImage | null>(null);
  const [url, setUrl] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [selected, select] = useState<number>();
  const [draft, setDraft] = useState<Draft>();
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const fail = useCallback(() => setLoadFailed(true), []);
  const current = places.find((place) => place.id === selected);
  const published = places.filter((item) => item.status === 'approved');
  const queue = places.filter((item) =>
    canEdit ? item.status === 'pending' : item.created_by === viewerId
  );
  const visible = requests ? queue : published;
  const results = visible.filter((place) =>
    [place.name, place.description, place.id]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );

  useEffect(() => {
    const db = createClient();
    let disposed = false;
    async function load() {
      const layer = await db
        .from('civil_atlas')
        .select('image_path, width, height')
        .eq('id', 1)
        .maybeSingle();
      if (layer.error) throw layer.error;
      if (!layer.data || disposed) return;
      const file = await db.storage.from(bucket).download(layer.data.image_path);
      if (file.error) throw file.error;
      const pins = await loadPlaces();
      if (disposed) return;
      setImage(layer.data);
      setUrl(URL.createObjectURL(file.data));
      setPlaces(pins);
      const linked = Number(new URLSearchParams(window.location.search).get('place'));
      if (pins.some((p) => p.id === linked && p.status === 'approved')) select(linked);
    }
    load()
      .catch(() => {
        if (!disposed) fail();
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [fail]);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );

  // Drop the journal deep link once the player leaves its marker.
  useEffect(() => {
    if (loading) return;
    const page = new URL(window.location.href);
    if (!page.searchParams.has('place') || Number(page.searchParams.get('place')) === selected) return;
    page.searchParams.delete('place');
    window.history.replaceState(null, '', page.href);
  }, [loading, selected]);

  const reset = useCallback(() => {
    setDraft(undefined);
    setChoosing(false);
    select(undefined);
    setError('');
  }, []);

  useEffect(() => {
    function cancel(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) reset();
    }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [busy, reset]);

  const pick = useCallback((point: Point) => {
    setChoosing(false);
    setDraft((prev) => ({ name: '', description: '', ...prev, ...point }));
  }, []);

  async function refreshPlaces() {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      setPlaces(await loadPlaces());
    } catch {
      setError('Не удалось обновить метки. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File) {
    if (!canEdit || busy) return;
    setError('');
    const ext = formats[file.type];
    if (!ext || file.size > 25 * 1024 * 1024) {
      setError('Выберите PNG, JPG или WebP размером до 25 МБ.');
      return;
    }
    if (
      image &&
      !window.confirm(
        'Заменить изображение карты? Метки сохранят своё положение относительно границ изображения.'
      )
    )
      return;
    setBusy(true);
    setUploading(true);
    const preview = URL.createObjectURL(file);
    try {
      const picture = new Image();
      picture.src = preview;
      await picture.decode();
      const width = picture.naturalWidth;
      const height = picture.naturalHeight;
      if (!width || !height || Math.max(width, height) > 32768) {
        setError('Максимальная сторона изображения — 32 768 пикселей.');
        return;
      }
      const db = createClient();
      const storage = db.storage.from(bucket);
      const image_path = crypto.randomUUID() + '.' + ext;
      const sent = await storage.upload(image_path, file, { contentType: file.type });
      if (sent.error) throw sent.error;
      const next = { image_path, width, height };
      const table = db.from('civil_atlas');
      const saved = image
        ? await table.update(next).eq('id', 1).eq('image_path', image.image_path).select('id').single()
        : await table
            .insert({ id: 1, ...next })
            .select('id')
            .single();
      if (saved.error) {
        await storage.remove([image_path]);
        throw saved.error;
      }
      reset();
      setImage(next);
      setUrl(URL.createObjectURL(file));
      if (image) await storage.remove([image.image_path]);
    } catch {
      setError(
        'Не удалось загрузить карту. Проверьте изображение и подключение, затем обновите страницу.'
      );
    } finally {
      URL.revokeObjectURL(preview);
      setUploading(false);
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy || (draft.id && !canEdit) || !draft.name.trim()) return;
    setBusy(true);
    setError('');
    const { id, u, v, name, description } = draft;
    const values = { u, v, name: name.trim(), description: description.trim() };
    try {
      const table = createClient().from('civil_places');
      const request = id
        ? table.update(values).eq('id', id)
        : table.insert({ ...values, status: canEdit ? 'approved' : 'pending' });
      const { data, error } = await request.select(columns).single();
      if (error) throw error;
      const saved = data as unknown as Place;
      setPlaces((prev) => (id ? prev.map((p) => (p.id === id ? saved : p)) : [...prev, saved]));
      setRequests(saved.status !== 'approved');
      setQuery('');
      setDraft(undefined);
      select(data.id);
    } catch {
      setError('Не удалось сохранить метку. Проверьте доступ и повторите попытку.');
    } finally {
      setBusy(false);
    }
  }

  async function review(place: Place, status: 'approved' | 'rejected') {
    if (!canEdit || busy || place.status !== 'pending') return;
    if (status === 'rejected' && !window.confirm('Отклонить заявку «' + place.name + '»?')) return;
    setBusy(true);
    try {
      const { error } = await createClient()
        .from('civil_places')
        .update({ status })
        .eq('id', place.id)
        .eq('status', 'pending')
        .select('id')
        .single();
      if (error) throw error;
      setPlaces((prev) => prev.map((row) => (row.id === place.id ? { ...row, status } : row)));
      reset();
      if (status === 'approved') {
        setRequests(false);
        setQuery('');
        select(place.id);
      }
    } catch {
      setError('Заявка могла измениться. Обновите список и повторите попытку.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(place: Place) {
    if (
      (!canEdit && place.status === 'approved') ||
      busy ||
      !window.confirm('Удалить метку «' + place.name + '»?')
    )
      return;
    setBusy(true);
    try {
      const { error } = await createClient()
        .from('civil_places')
        .delete()
        .eq('id', place.id)
        .eq('status', place.status)
        .select('id')
        .single();
      if (error) throw error;
      setPlaces((prev) => prev.filter((p) => p.id !== place.id));
      reset();
    } catch {
      setError('Не удалось удалить метку. Обновите карту.');
    } finally {
      setBusy(false);
    }
  }

  const uploadButton = canEdit && (
    <button
      className={image ? 'tool-button' : 'btn-primary'}
      disabled={busy || choosing || !!draft}
      onClick={() => input.current?.click()}
    >
      <Upload size={17} />
      {uploading ? 'Загрузка…' : image ? 'Заменить карту' : 'Загрузить карту'}
    </button>
  );

  return (
    <main className="atlas">
      <header>
        <Link className="tool-button" href="/" aria-label="На рабочий стол KNR OS">
          <ArrowLeft size={17} />
          <span>KNR OS</span>
        </Link>
        <h1>Гражданская карта</h1>
        {canEdit && (
          <input
            hidden
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
        )}
        {image && !loadFailed && uploadButton}
      </header>
      {error && (
        <p className="atlas-error" role="alert">
          {error}
        </p>
      )}
      {loading || loadFailed || !image ? (
        <div className="atlas-empty">
          <MapIcon size={46} strokeWidth={1.4} />
          {loading ? (
            <p role="status">Загрузка карты…</p>
          ) : loadFailed ? (
            <>
              <h2>Не удалось открыть карту</h2>
              <button className="tool-button" onClick={() => window.location.reload()}>
                Попробовать снова
              </button>
            </>
          ) : (
            <>
              <h2>Карта ещё не загружена</h2>
              <p>
                {canEdit
                  ? 'PNG, JPG или WebP до 25 МБ. После загрузки можно будет добавить постоянные метки.'
                  : 'Карта появится здесь после загрузки администратором.'}
              </p>
              {uploadButton}
            </>
          )}
        </div>
      ) : (
        <div className="atlas-workspace">
          <div className="atlas-view">
            <Canvas
              image={image}
              url={url}
              places={places}
              selected={selected}
              choosing={choosing}
              draft={draft}
              onPick={pick}
              onSelect={select}
              onError={fail}
            />
            {choosing && (
              <div className="atlas-tip" role="status">
                Нажмите на точку на карте
              </div>
            )}
          </div>
          <aside key={choosing ? 'choose' : draft ? 'edit' : (selected ?? 'list')}>
            {choosing ? (
              <>
                <h2>{draft ? 'Новое положение' : 'Новая метка'}</h2>
                <p>Выберите место на изображении.</p>
                <button className="tool-button" onClick={() => (draft ? setChoosing(false) : reset())}>
                  Отмена
                </button>
              </>
            ) : draft ? (
              <form onSubmit={save}>
                <h2>{draft.id ? 'Изменить метку' : 'Новая метка'}</h2>
                <label>
                  Название
                  <input
                    className="tactical-input"
                    required
                    maxLength={72}
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </label>
                <label>
                  Описание
                  <textarea
                    className="tactical-input"
                    maxLength={500}
                    rows={3}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                </label>
                <button
                  className="atlas-move"
                  type="button"
                  disabled={busy}
                  onClick={() => setChoosing(true)}
                >
                  <MapPin size={16} /> Изменить положение
                </button>
                {!canEdit && <p>Метка появится на общей карте после одобрения администратором.</p>}
                <div className="atlas-actions">
                  <button className="btn-primary" disabled={!draft.name.trim() || busy}>
                    <Check size={16} />
                    {canEdit ? 'Сохранить' : 'Отправить заявку'}
                  </button>
                  <button type="button" className="tool-button" disabled={busy} onClick={reset}>
                    Отмена
                  </button>
                </div>
              </form>
            ) : current ? (
              <>
                <div className="atlas-row">
                  <h2>Метка № {current.id}</h2>
                  <button className="tool-button" aria-label="К списку меток" onClick={reset}>
                    <X size={17} />
                  </button>
                </div>
                <strong>{current.name}</strong>
                {current.description && <p>{current.description}</p>}
                <div className="atlas-status" data-status={current.status}>
                  {labels[current.status]}
                </div>
                {canEdit && current.creator && <p>Автор — {current.creator.minecraft_nick}</p>}
                {canEdit && current.status === 'pending' && (
                  <div className="atlas-actions">
                    <button
                      className="btn-primary"
                      disabled={busy}
                      onClick={() => review(current, 'approved')}
                    >
                      <Check size={16} />
                      Принять
                    </button>
                    <button
                      className="tool-button"
                      disabled={busy}
                      onClick={() => review(current, 'rejected')}
                    >
                      Отклонить
                    </button>
                  </div>
                )}
                {!canEdit && current.status !== 'approved' && (
                  <div className="atlas-actions">
                    <button className="tool-button" disabled={busy} onClick={() => remove(current)}>
                      {current.status === 'pending' ? 'Отозвать заявку' : 'Убрать из списка'}
                    </button>
                  </div>
                )}
                {canEdit && current.status === 'approved' && (
                  <div className="atlas-actions">
                    <button className="tool-button" disabled={busy} onClick={() => setDraft(current)}>
                      <Pencil size={16} />
                      Изменить
                    </button>
                    <button
                      className="tool-button"
                      aria-label="Удалить метку"
                      disabled={busy}
                      onClick={() => remove(current)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="atlas-row">
                  <button className="btn-primary" disabled={busy} onClick={() => setChoosing(true)}>
                    <Plus size={16} />
                    {canEdit ? 'Добавить метку' : 'Предложить метку'}
                  </button>
                  <button
                    className="tool-button"
                    aria-label="Обновить метки"
                    title="Обновить метки"
                    disabled={busy}
                    onClick={refreshPlaces}
                  >
                    <RefreshCw size={16} />
                  </button>
                </div>
                <div className="atlas-tabs">
                  <button
                    aria-pressed={!requests}
                    onClick={() => {
                      setRequests(false);
                      setQuery('');
                      void refreshPlaces();
                    }}
                  >
                    На карте · {published.length}
                  </button>
                  <button
                    aria-pressed={requests}
                    onClick={() => {
                      setRequests(true);
                      setQuery('');
                      void refreshPlaces();
                    }}
                  >
                    {canEdit ? 'Заявки' : 'Мои заявки'} · {queue.length}
                  </button>
                </div>
                <div className="credential">
                  <Search size={17} />
                  <input
                    className="tactical-input"
                    type="search"
                    aria-label="Поиск мест"
                    placeholder="Поиск мест"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                {!results.length && (
                  <p>
                    {visible.length
                      ? 'Ничего не найдено'
                      : requests
                        ? 'Нет заявок'
                        : 'На карте пока нет меток'}
                  </p>
                )}
                {results.map((item) => (
                  <button className="atlas-place" key={item.id} onClick={() => select(item.id)}>
                    <span>{item.id}</span>
                    <div>
                      {item.name}
                      {requests && <small>{labels[item.status]}</small>}
                    </div>
                  </button>
                ))}
              </>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
