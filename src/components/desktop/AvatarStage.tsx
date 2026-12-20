'use client';

import { useEffect, useRef, useState } from 'react';
import { motions, type Pose } from '@/lib/knr-id';
import { Portrait, type Skin } from './Skin';

type Props = {
  skin: Skin | null;
  pose: Pose;
  nick: string;
  mode: 'card' | 'studio' | 'profile';
  playing?: boolean;
  seek?: { frame: number };
  onFrame?: (v: number, angle: number) => void;
  onTurn?: (degrees: number) => void;
  onEnd?: () => void;
};
export function AvatarStage(props: Props) {
  const { skin, nick, pose, mode, onTurn } = props;
  const view = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; turn: number; id: number } | null>(null);
  const latest = useRef(props);
  const angle = useRef(pose.turn);
  const refresh = useRef<() => void>(() => {});
  const [failed, setFailed] = useState(false);

  const png = skin?.png,
    slim = skin?.model === 'slim';
  useEffect(() => {
    latest.current = props;
    refresh.current();
  });
  useEffect(() => {
    const el = view.current!;
    let gone = false,
      visible = false,
      raf = 0;
    let scene: ReturnType<typeof import('./avatar-scene').createScene> | undefined;
    let time = 0,
      spin: number | undefined,
      then = 0,
      progress = 0;
    let previous: Props['seek'],
      motion = '';
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    setFailed(false);
    function render(now: number) {
      raf = 0;
      if (!scene || gone || !visible || document.hidden) {
        then = 0;
        return;
      }
      const { pose, mode, seek, playing, onFrame, onEnd } = latest.current;
      const motionOff = reduce.matches || document.documentElement.dataset.motion === 'off';
      const studio = mode === 'studio';
      const moving = mode !== 'card' && (studio ? playing : !pose.freeze && !motionOff);
      if (previous !== seek || motion !== pose.motion) {
        time = seek?.frame ?? 0;
        previous = seek;
        motion = pose.motion;
        spin = undefined;
        then = 0;
      }
      const dt = then ? Math.min(0.09, (now - then) / 1000) : 0;
      then = now;
      if (moving) {
        time += (dt * pose.speed) / motions[pose.motion].duration;
        if (time >= 1) {
          if (!motions[pose.motion].loop && studio) {
            time = 1;
            onEnd?.();
          } else time %= 1;
        }
      }
      spin = moving && pose.spin ? (((spin ?? pose.turn) + dt * 41 + 540) % 360) - 180 : undefined;
      angle.current = spin ?? pose.turn;
      scene.draw(pose, studio || moving ? time : pose.frame, (angle.current * Math.PI) / 180);
      if (moving && onFrame && (now - progress > 55 || time === 1)) {
        onFrame(time, Math.round(angle.current));
        progress = now;
      }
      if (moving) raf = requestAnimationFrame(render);
      else then = 0;
    }
    const redraw = () => {
      if (!raf && visible && scene && !gone) raf = requestAnimationFrame(render);
    };
    refresh.current = redraw;
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) redraw();
      else then = 0;
    });
    const resize = new ResizeObserver(redraw);
    const motionChange = new MutationObserver(redraw);
    intersection.observe(el);
    resize.observe(el);
    motionChange.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-motion'],
    });
    document.addEventListener('visibilitychange', redraw);
    reduce.addEventListener('change', redraw);
    const canvas = document.createElement('canvas');
    const fallback = () => {
      if (!gone) {
        setFailed(true);
        visible = false;
      }
    };
    canvas.addEventListener('webglcontextlost', fallback);
    async function init() {
      try {
        const image = png ? new Image() : null;
        if (image) image.src = 'data:image/png;base64,' + png;
        const [{ createScene }] = await Promise.all([import('./avatar-scene'), image?.decode()]);
        if (gone) return;
        scene = createScene(canvas, image, slim);
        el.appendChild(canvas);

        redraw();
      } catch {
        fallback();
      }
    }
    void init();
    return () => {
      gone = true;
      refresh.current = () => {};
      cancelAnimationFrame(raf);
      intersection.disconnect();
      resize.disconnect();
      motionChange.disconnect();
      reduce.removeEventListener('change', redraw);
      document.removeEventListener('visibilitychange', redraw);
      canvas.removeEventListener('webglcontextlost', fallback);
      canvas.remove();
      scene?.dispose();
    };
  }, [png, slim]);
  return (
    <div
      className={'id-stage stage-' + mode}
      data-background={pose.backdrop}
      data-draggable={!!onTurn}

      onPointerDown={(e) => {
        if (!onTurn || !e.isPrimary || e.button !== 0) return;
        drag.current = { x: e.clientX, turn: angle.current, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const angle =
          start.turn + ((e.clientX - start.x) * 300) / Math.max(160, e.currentTarget.clientWidth);
        onTurn?.(Math.round((((angle % 360) + 540) % 360) - 180));
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
    >
      <div
        className="id-render"
        role="img"
        aria-label={'Скин игрока ' + nick}
        ref={view}
        hidden={failed}
      />
      {failed && (
        <>
          <Portrait skin={skin} nick={nick} />
          {mode === 'studio' && <small>3D недоступно в этом браузере</small>}
        </>
      )}
    </div>
  );
}
