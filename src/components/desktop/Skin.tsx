'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, RefreshCw, Upload, UserRound } from 'lucide-react';

export type Skin = {
  source: 'mojang' | 'elyby' | 'custom';
  cached?: boolean;
  png?: string;
  model?: 'classic' | 'slim';
  missing?: boolean;
  unavailable?: boolean;
};

const providers = { mojang: 'Mojang', elyby: 'Ely.by' } as const;
const endpoint = '/api/knr-id/skin';

async function getSkin(url: string, signal?: AbortSignal): Promise<Skin> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error('Skin unavailable');
  return res.json();
}

export function useSkin(id: string) {
  const pending = useRef<AbortController | null>(null);
  const [skin, setSkin] = useState<Skin | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    pending.current = controller;
    setFailed(false);
    setSkin(null);
    getSkin(endpoint + '?profile=' + encodeURIComponent(id), controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSkin(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id, attempt]);
  function savedSkin(result: Skin) {
    // A slow lookup must not overwrite a newer local upload.
    pending.current?.abort();
    setFailed(false);
    setSkin(result);
  }
  return { skin, failed, retry: () => setAttempt((v) => v + 1), setSkin: savedSkin };
}

export type SkinState = ReturnType<typeof useSkin>;

// Project the front, top and side of each body part from its own UV region.
// The second layer contains the hat, jacket and sleeves. Old 64×32 skins
// mirror the first arm and leg instead of providing a separate left side.
function drawPortrait(canvas: HTMLCanvasElement, image: HTMLImageElement, slim: boolean) {
  const ctx = canvas.getContext('2d')!;
  ctx.resetTransform();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.scale(12, 12);
  ctx.translate(10, 4);
  const legacy = image.height === 32;
  const arm = slim ? 3 : 4;
  function part(
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    u: number,
    v: number,
    overlay = false,
    mirror = false
  ) {
    const c = ctx!;
    const scale = y === 0 ? 0.93 : 0.88;
    const depth = y === 0 ? 0.36 : 0.46;
    const padding = overlay ? (y === 0 ? 0.35 : 0.15) : 0;
    const left = x - padding,
      front = d / 2 + padding;
    const width = w + 2 * padding,
      height = h + 2 * padding,
      length = d + 2 * padding;
    const dx = left * scale - front * depth,
      dy = y - padding + left * 0.078 + front * 0.19;
    c.save();
    c.translate(dx, dy);
    function face(u: number, v: number, w: number, h: number, dw: number, dh: number, shade: number) {
      c.drawImage(image, u, v, w, h, 0, 0, dw, dh);
      if (shade && !overlay) {
        c.fillStyle = 'rgba(5,13,37,' + shade + ')';
        c.fillRect(0, 0, dw, dh);
      }
    }
    c.save();
    c.transform(scale, 0.078, depth, -0.19, 0, 0);
    c.translate(0, length);
    c.scale(1, -1);
    if (mirror) {
      c.translate(width, 0);
      c.scale(-1, 1);
    }
    face(u + d, v, w, d, width, length, 0);
    c.restore();
    c.save();
    c.translate(scale * width, 0.078 * width);
    c.transform(depth, -0.19, 0, 1, 0, 0);
    if (mirror) {
      c.translate(length, 0);
      c.scale(-1, 1);
    }
    face(mirror ? u : u + d + w, v + d, d, h, length, height, 0.28);
    c.restore();
    c.transform(scale, 0.078, 0, 1, 0, 0);
    if (mirror) {
      c.translate(width, 0);
      c.scale(-1, 1);
    }
    face(u + d, v + d, w, h, width, height, 0);
    c.restore();
  }
  for (const layer of [false, true]) {
    if (layer && legacy) break;
    part(-4, 20, 4, 12, 4, 0, layer ? 32 : 16, layer);
    part(0, 20, 4, 12, 4, legacy || layer ? 0 : 16, legacy ? 16 : 48, layer, legacy);
  }
  for (const layer of [false, true]) {
    if (layer && legacy) break;
    part(-4 - arm, 8, arm, 12, 4, 40, layer ? 32 : 16, layer);
    part(-4, 8, 8, 12, 4, 16, layer ? 32 : 16, layer);
    part(4, 8, arm, 12, 4, legacy ? 40 : layer ? 48 : 32, legacy ? 16 : 48, layer, legacy);
  }
  part(-4, 0, 8, 8, 8, 0, 0);
  if (legacy) {
    const sample = document.createElement('canvas').getContext('2d')!;
    sample.drawImage(image, 32, 0, 32, 16, 0, 0, 32, 16);
    if (!sample.getImageData(0, 0, 32, 16).data.some((a, i) => i % 4 === 3 && a < 128)) return;
  }
  part(-4, 0, 8, 8, 8, 32, 0, true);
}

export function Portrait({ skin, nick }: { skin: Skin | null; nick: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const png = skin?.png;
  const slim = skin?.model === 'slim';
  useEffect(() => {
    if (!png) return;
    const img = new Image();
    img.onload = () => {
      if (ref.current) drawPortrait(ref.current, img, slim);
    };
    img.src = 'data:image/png;base64,' + png;
    return () => {
      img.onload = null;
    };
  }, [png, slim]);
  if (!png) return <UserRound className="id-placeholder" strokeWidth={1.25} aria-hidden />;
  return (
    <canvas
      className="id-portrait"
      ref={ref}
      width={240}
      height={456}
      role="img"
      aria-label={'Скин игрока ' + nick}
    />
  );
}

async function readSkin(file: File) {
  if (file.size > 1024 * 1024) throw new Error('Размер файла больше 1 МБ.');
  const head = new DataView(await file.slice(0, 24).arrayBuffer());
  if (
    head.byteLength < 24 ||
    head.getUint32(0) !== 0x89504e47 ||
    head.getUint32(4) !== 0x0d0a1a0a ||
    head.getUint32(16) !== 64 ||
    ![32, 64].includes(head.getUint32(20))
  )
    throw new Error('Выберите PNG со скином 64×64 или 64×32 пикселя.');
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    if (!ctx.getImageData(8, 8, 8, 8).data.some((a, i) => i % 4 === 3 && a > 0))
      throw new Error('На скине не видно лица игрока.');
    return { png: canvas.toDataURL('image/png').split(',')[1], legacy: canvas.height === 32 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function SkinEditor({
  state,
  draft,
  preview,
}: {
  state: SkinState;
  draft: Skin | null;
  preview: (skin: Skin | null) => void;
}) {
  const { skin, failed, retry, setSkin } = state;
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [legacy, setLegacy] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(false);
  const active = draft || skin;
  const provider = skin && skin.source !== 'custom' ? providers[skin.source] : '';
  async function select(choice: File | keyof typeof providers) {
    setBusy(true);
    setMessage('');
    setSaved(false);
    try {
      if (typeof choice !== 'string') {
        const result = await readSkin(choice);
        setLegacy(result.legacy);
        preview({ png: result.png, source: 'custom', model: 'classic' });
      } else {
        const result = await getSkin(endpoint + '?preview=' + choice);
        if (result.png) preview(result);
        else
          setMessage(
            result.missing
              ? 'Для этого ника нет скина ' + providers[choice] + '.'
              : 'Сервис ' + providers[choice] + ' временно недоступен.'
          );
      }
    } catch (error) {
      setMessage(
        typeof choice !== 'string'
          ? error instanceof Error && error.name === 'Error'
            ? error.message
            : 'Не удалось прочитать PNG.'
          : 'Не удалось загрузить скин ' + providers[choice] + '.'
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!draft) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft.source === 'custom' ? draft : { source: draft.source }),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      setSkin(result);
      preview(null);
      setSaved(true);
    } catch {
      setMessage('Не удалось сохранить скин. Повторите попытку.');
    } finally {
      setBusy(false);
    }
  }
  if (failed && !draft)
    return (
      <div className="skin-editor">
        <p role="alert">Не удалось загрузить скин.</p>
        <button className="tool-button" onClick={retry}>
          Повторить
        </button>
      </div>
    );
  return (
    <div className="skin-editor">
      <div className="id-row">
        <h3>Скин игрока</h3>
        <p role="status">
          {busy
            ? 'Подождите…'
            : draft
              ? 'Предпросмотр'
              : saved
                ? 'Сохранено'
                : !skin
                  ? 'Загрузка…'
                  : skin.cached
                    ? 'Сохранённая копия'
                    : skin.png
                      ? ''
                      : skin.missing
                        ? 'Скин не найден'
                        : provider + ' недоступен'}
        </p>
      </div>
      <input
        hidden
        type="file"
        accept="image/png,.png"
        ref={file}
        aria-label="Выбрать PNG"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void select(f);
        }}
      />
      <div className="skin-sources">
        {(Object.keys(providers) as (keyof typeof providers)[]).map((source) => (
          <button
            key={source}
            disabled={busy}
            aria-pressed={active?.source === source}
            onClick={() => {
              if (skin?.source === source) {
                if (draft) preview(null);
                else retry();
                setMessage('');
                setSaved(false);
              } else void select(source);
            }}
          >
            {active?.source === source && (active.png ? <Check /> : <RefreshCw />)}
            {providers[source]}
          </button>
        ))}
        <button
          disabled={busy}
          aria-pressed={active?.source === 'custom'}
          onClick={() => file.current?.click()}
        >
          {active?.source === 'custom' ? <Check /> : <Upload />}Свой PNG
        </button>
      </div>
      {draft?.source === 'custom' && !legacy && (
        <label className="id-slim">
          <input
            type="checkbox"
            disabled={busy}
            checked={draft.model === 'slim'}
            onChange={(e) => preview({ ...draft, model: e.target.checked ? 'slim' : 'classic' })}
          />{' '}
          Узкие руки
        </label>
      )}
      {message && <p role="alert">{message}</p>}
      {draft ? (
        <>
          {draft.source !== 'custom' && skin?.source === 'custom' && (
            <p>Скин {providers[draft.source]} заменит загруженный PNG при сохранении.</p>
          )}
          <div className="skin-actions">
            <button
              className="tool-button"
              disabled={busy}
              onClick={() => {
                preview(null);
                setMessage('');
              }}
            >
              Отмена
            </button>
            <button className="btn-primary" disabled={busy} onClick={save}>
              Сохранить скин
            </button>
          </div>
        </>
      ) : (
        <p>
          {skin?.source === 'custom'
            ? 'Нажмите «Свой PNG», чтобы заменить скин.'
            : skin?.cached
              ? 'Ely.by недоступен. Показана сохранённая копия скина.'
              : 'Mojang и Ely.by ищут скин по нику Minecraft. Свой PNG — 64×64 или 64×32, до 1 МБ.'}
        </p>
      )}
    </div>
  );
}
