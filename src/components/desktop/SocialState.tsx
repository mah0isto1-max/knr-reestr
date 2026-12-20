'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { social, type Settings } from '@/lib/community';
export type Page = { name: 'feed' | 'people' | 'settings' } | { name: 'member' | 'thread'; id: string };
export type SocialState = {
  me: string;
  manager: boolean;
  issued: boolean;
  settings: Settings | null;
  busy: boolean;
  revision: number;
  refresh: () => void;
  go: (page: Page) => void;
  back: () => void;
  canPost: () => boolean;
  send: (
    action: string,
    params: FormData | Record<string, string | boolean>,
    after?: () => void
  ) => Promise<void>;
};
export const SocialContext = createContext<SocialState | null>(null);
export const useSocial = () => useContext(SocialContext)!;

export function useResource<T>(
  action: string,
  params: Record<string, string | number>,
  revision: number
): { data?: T; error?: string } {
  const key = JSON.stringify(params);
  const [result, set] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    social<T>(action, JSON.parse(key), controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) set({ key, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) set({ key, error: error.message });
      });
    return () => controller.abort();
  }, [action, key, revision]);
  return result?.key === key ? result : {};
}
export function Loading({ error }: { error?: string }) {
  const { refresh } = useSocial();
  return error ? (
    <div className="civic-empty">
      <p role="alert">{error}</p>
      <button className="id-edit" onClick={refresh}>
        Обновить
      </button>
    </div>
  ) : (
    <div role="status" className="id-loading">
      Загрузка…
    </div>
  );
}
export function Pages({
  offset,
  step,
  more,
  move,
}: {
  offset: number;
  step: number;
  more: boolean;
  move: (n: number) => void;
}) {
  if (!offset && !more) return null;
  return (
    <div className="social-pages">
      <button disabled={!offset} onClick={() => move(offset - step)}>
        Назад
      </button>
      <span>{1 + offset / step}</span>
      <button disabled={!more} onClick={() => move(offset + step)}>
        Далее
      </button>
    </div>
  );
}
export function PictureInput({
  file,
  label,
  set,
}: {
  file: File | null;
  label: string;
  set: (file: File | null) => void;
}) {
  const [error, fail] = useState(false);
  return (
    <>
      <label className="social-file">
        {file ? file.name : label}
        <input
          type="file"
          aria-label={label}
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const next = e.target.files?.[0];
            e.target.value = '';
            if (!next) return;
            const bad =
              next.size > 3 * 1024 * 1024 ||
              !['image/png', 'image/jpeg', 'image/webp'].includes(next.type);
            fail(bad);
            if (!bad) set(next);
          }}
        />
      </label>
      {file && (
        <button
          type="button"
          className="id-edit"
          onClick={() => {
            set(null);
            fail(false);
          }}
        >
          Убрать
        </button>
      )}
      {error && <p role="alert">Выберите PNG, JPG или WebP до 3 МБ.</p>}
    </>
  );
}
export function usePreview(file: File | null) {
  const [url, set] = useState('');
  useEffect(() => {
    if (!file) {
      set('');
      return;
    }
    const next = URL.createObjectURL(file);
    set(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}
