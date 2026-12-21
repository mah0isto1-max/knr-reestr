'use client';
import { useState, useEffect, type CSSProperties } from 'react';
import {
  Check,
  Pause,
  Play,
  RotateCcw,
  Rotate3d,
  Search,
  Repeat,
  PersonStanding,
  Footprints,
  Hand,
  Shield,
  Crown,
  Activity,
  ArrowUp,
  Music,
  Flag,
  MoveRight,
  Focus,
} from 'lucide-react';
import { defaultPose, motions, colors, type Motion, type Pose } from '@/lib/knr-id';
import type { Skin } from './Skin';
import { AvatarStage } from './AvatarStage';

function fill(value: number) {
  return { '--fill': value * 100 + '%' } as CSSProperties;
}
function usePreviews(skin: Skin | null) {
  const [images, setImages] = useState<Partial<Record<Motion, string>>>({});
  const png = skin?.png,
    slim = skin?.model === 'slim';
  useEffect(() => {
    let cancelled = false;
    async function render() {
      const { createScene } = await import('./avatar-scene');
      const image = png ? new Image() : null;
      if (image) {
        image.src = 'data:image/png;base64,' + png;
        await image.decode();
      }
      if (cancelled) return;
      const canvas = document.createElement('canvas');
      const scene = createScene(canvas, image, slim);
      try {
        const previews: Partial<Record<Motion, string>> = {};
        for (const motion of ids) {
          scene.draw({ ...defaultPose, motion }, motions[motion].still, -0.38, 96);
          previews[motion] = canvas.toDataURL();
        }
        setImages(previews);
      } finally {
        scene.dispose();
      }
    }
    void render().catch(() => {
      if (!cancelled) setImages({});
    });
    return () => {
      cancelled = true;
    };
  }, [png, slim]);
  return images;
}
const icons = {
  idle: PersonStanding,
  watch: Focus,
  wave: Hand,
  march: Footprints,
  run: Activity,
  jump: ArrowUp,
  bow: Flag,
  cheer: Crown,
  guard: Shield,
  dance: Music,
  point: MoveRight,
  nod: Check,
  relax: Focus,
  stretch: Activity,
  balance: PersonStanding,
};
const ids = Object.keys(motions) as Motion[];
export function AvatarStudio({
  skin,
  nick,
  initial,
  save,
  active,
}: {
  skin: Skin | null;
  nick: string;
  initial: Pose;
  save: (pose: Pose) => Promise<void>;
  active: boolean;
}) {
  const images = usePreviews(skin);
  const [pose, setPose] = useState(initial);
  const [query, filter] = useState('');
  const [scope, setScope] = useState('Все');
  const [playing, play] = useState(
    () =>
      typeof window !== 'undefined' &&
      !initial.freeze &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      document.documentElement.dataset.motion !== 'off'
  );
  const [frame, setFrame] = useState(initial.frame);
  const [seek, setSeek] = useState({ frame: initial.frame });
  const [busy, setBusy] = useState(false);
  const [status, message] = useState('');
  const action = motions[pose.motion];
  const matches = ids.filter(
    (m) =>
      motions[m].label.toLowerCase().includes(query.toLowerCase().trim()) &&
      (scope === 'Все' || motions[m].loop === (scope === 'Циклы'))
  );
  function update(p: Partial<Pose>) {
    message('');
    setPose((old) => ({ ...old, ...p }));
  }
  function scrub(v: number) {
    setFrame(v);
    setSeek({ frame: v });
  }
  function choose(m: Motion) {
    const animate =
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      document.documentElement.dataset.motion !== 'off';
    update({ motion: m, freeze: false });
    scrub(animate ? 0 : motions[m].still);
    play(animate);
  }
  function reset() {
    setPose(initial);
    scrub(initial.frame);
    play(false);
    message('');
    filter('');
    setScope('Все');
  }
  async function store() {
    setBusy(true);
    message('');
    try {
      const result = { ...pose, frame: playing ? action.still : frame };
      await save(result);
      message('Аватар сохранён');
    } catch {
      message('Не удалось сохранить аватар. Повторите попытку.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="id-grid studio">
      <div className="studio-preview">
        <div className="studio-view" data-background={pose.backdrop}>
          <div className="id-scene-name">
            <span>{nick}</span>
            <small>
              <Rotate3d size={16} />
              360°
            </small>
          </div>
          <AvatarStage
            mode="studio"
            pose={pose}
            nick={nick}
            skin={skin}
            playing={active && playing}
            seek={seek}
            onFrame={(time, turn) => {
              setFrame(time);
              if (pose.spin) setPose((old) => (old.spin ? { ...old, turn } : old));
            }}
            onTurn={(turn) => update({ turn, spin: false })}
            onEnd={() => play(false)}
          />
          <div className="studio-label">{action.label}</div>
        </div>
        <div className="id-controls">
          <button
            aria-label={playing ? 'Пауза' : 'Воспроизвести'}
            onClick={() => {
              if (playing) scrub(frame);
              else {
                if (frame >= 0.999) scrub(0);
                update({ freeze: false });
              }
              play(!playing);
            }}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button
            aria-label="С начала"
            onClick={() => {
              scrub(0);
              update({ freeze: false });
              play(true);
            }}
          >
            <RotateCcw />
          </button>
          <input
            aria-label="Кадр анимации"
            type="range"
            min="0"
            max="1"
            step=".001"
            style={fill(frame)}
            value={frame}
            onChange={(e) => {
              play(false);
              scrub(+e.target.value);
              message('');
            }}
          />
          <output>
            {(action.duration * frame).toFixed(1)} / {action.duration.toFixed(1)} с
          </output>
        </div>
        <div className="studio-rotation">
          <label>
            Ракурс
            <input
              aria-label="Ракурс"
              type="range"
              min="-180"
              max="180"
              style={fill((pose.turn + 180) / 360)}
              value={pose.turn}
              onChange={(e) => update({ turn: +e.target.value, spin: false })}
            />
            <output>{pose.turn}°</output>
          </label>
          <label>
            Скорость
            <input
              aria-label="Скорость"
              type="range"
              min=".25"
              max="2"
              step=".25"
              style={fill((pose.speed - 0.25) / 1.75)}
              value={pose.speed}
              onChange={(e) => update({ speed: +e.target.value })}
            />
            <output>{pose.speed}×</output>
          </label>
        </div>
        {!skin?.png && (
          <p>
            {skin ? 'Показана форма КНР. Свой скин можно выбрать в паспорте.' : 'Загружаем ваш скин…'}
          </p>
        )}
      </div>
      <div className="id-side studio-settings">
        <div className="id-row">
          <h3>Анимации</h3>
          <small>
            {matches.length} из {ids.length}
          </small>
        </div>
        <div className="credential">
          <Search size={16} />
          <input
            className="tactical-input"
            type="search"
            placeholder="Поиск движений"
            aria-label="Поиск движений"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
        <div className="id-pills">
          {['Все', 'Циклы', 'Разовые'].map((label) => (
            <button key={label} aria-pressed={scope === label} onClick={() => setScope(label)}>
              {label}
            </button>
          ))}
        </div>
        <div className="pose-list">
          {matches.map((id) => {
            const Icon = icons[id],
              option = motions[id];
            return (
              <button
                key={id}
                aria-label={option.label}
                aria-pressed={id === pose.motion}
                onClick={() => choose(id)}
              >
                {images[id] ? (
                  <img alt="" className="pose-thumb" src={images[id]} />
                ) : (
                  <Icon size={18} />
                )}
                <span>
                  {option.label}
                  <small>
                    {option.loop ? <Repeat size={11} /> : null}
                    {option.duration} с
                  </small>
                </span>
              </button>
            );
          })}
          {!matches.length && <p>Ничего не найдено</p>}
        </div>
        <div className="id-row">
          <h3>Фон</h3>
          <div className="id-colors">
            {(Object.keys(colors) as Pose['backdrop'][]).map((id) => (
              <button
                key={id}
                data-background={id}
                title={colors[id]}
                aria-label={colors[id]}
                aria-pressed={pose.backdrop === id}
                onClick={() => update({ backdrop: id })}
              >
                {pose.backdrop === id && <Check size={15} />}
              </button>
            ))}
          </div>
        </div>
        <div className="pose-options">
          <label>
            <input
              type="checkbox"
              checked={pose.look}
              onChange={(e) => update({ look: e.target.checked })}
            />
            Взгляд в камеру
          </label>
          <label>
            <input
              type="checkbox"
              disabled={pose.freeze}
              checked={pose.spin}
              onChange={(e) => {
                update({ spin: e.target.checked });
                if (e.target.checked && !playing) {
                  if (frame >= 0.999) scrub(0);
                  play(true);
                }
              }}
            />
            Вращение
          </label>
          <label>
            <input
              type="checkbox"
              checked={pose.freeze}
              onChange={(e) => {
                update({ freeze: e.target.checked, spin: false });
                play(false);
                scrub(frame);
              }}
            />
            Стоп-кадр в профиле
          </label>
        </div>
        <p>
          {playing
            ? 'Для паспорта выбран ключевой кадр. Нажмите паузу, чтобы выбрать другой.'
            : 'Этот кадр появится в паспорте.'}
        </p>
        <div className="skin-actions">
          <button className="tool-button" onClick={reset} disabled={busy}>
            Сбросить
          </button>
          <button className="btn-primary" onClick={store} disabled={busy}>
            {busy ? 'Сохраняем…' : 'Сохранить аватар'}
          </button>
        </div>
        {status && <p role={status.includes('удалось') ? 'alert' : 'status'}>{status}</p>}
      </div>
    </div>
  );
}
