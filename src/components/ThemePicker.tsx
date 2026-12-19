'use client';

import { Check, ChevronDown, Palette, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  themes,
  defaultTheme,
  themeKey,
  motionKey,
  motionEnabled,
  reducedMotionQuery,
} from '@/lib/themes';

export function ThemePicker({
  expanded = false,
  inline = false,
}: {
  expanded?: boolean;
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>(defaultTheme);
  const [animated, setAnimated] = useState(true);
  const [reduced, setReduced] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function apply(id: string) {
    const theme = themes.find((t) => t.id === id)?.id ?? defaultTheme;
    document.documentElement.dataset.theme = theme;
    setSelected(theme);
  }

  function chooseTheme(id: string) {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
    if (id === selected) return;
    try {
      localStorage.setItem(themeKey, id);
    } catch {
      /* The choice still applies in this tab. */
    }

    if (!document.startViewTransition || !motionEnabled()) {
      apply(id);
      return;
    }
    const origin = trigger.current?.getBoundingClientRect();
    if (origin) {
      const root = document.documentElement;
      root.style.setProperty('--reveal-x', `${origin.x + origin.width / 2}px`);
      root.style.setProperty('--reveal-y', `${origin.y + origin.height / 2}px`);
    }
    document.startViewTransition(() => apply(id));
  }

  function applyMotion(enabled: boolean) {
    document.documentElement.dataset.motion = enabled ? 'on' : 'off';
    setAnimated(enabled);
  }

  useEffect(() => {
    setAnimated(document.documentElement.dataset.motion !== 'off');
    const media = window.matchMedia(reducedMotionQuery);
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener('change', update);
    apply(document.documentElement.dataset.theme || defaultTheme);
    function sync(event: StorageEvent) {
      if (event.key === motionKey || event.key === null) applyMotion(event.newValue !== 'off');
      if (event.key === themeKey || event.key === null) apply(event.newValue || defaultTheme);
    }
    window.addEventListener('storage', sync);
    return () => {
      media.removeEventListener('change', update);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!control.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div
      className="theme-control"
      ref={control}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      {!inline && (
        <button
          ref={trigger}
          type="button"
          title="Тема оформления"
          aria-label="Тема оформления"
          className="tool-button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Palette size={18} />
          {expanded && (
            <>
              Тема <ChevronDown size={14} />
            </>
          )}
        </button>
      )}
      {(inline || open) && (
        <div
          className={inline ? 'theme-options theme-inline' : 'theme-options panel-elevated'}
          role="group"
          aria-label="Выбор темы"
        >
          <div className="theme-title">
            {inline ? 'Тема приложений' : 'Оформление'} <span>{themes.length} тем</span>
          </div>
          <div className="theme-grid">
            {themes.map((theme) => (
              <button
                key={theme.id}
                type="button"
                data-theme={theme.id}
                className="theme-tile"
                aria-pressed={selected === theme.id}
                onClick={() => chooseTheme(theme.id)}
              >
                <span className="theme-preview" aria-hidden="true" />
                <span className="theme-label">{theme.name}</span>
                {selected === theme.id && (
                  <span className="theme-check" aria-hidden="true">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
              </button>
            ))}
          </div>
          <hr />
          <button
            type="button"
            role="switch"
            aria-checked={animated && !reduced}
            aria-label="Анимации"
            disabled={reduced}
            onClick={() => {
              applyMotion(!animated);
              try {
                localStorage.setItem(motionKey, animated ? 'off' : 'on');
              } catch {
                /* Session only */
              }
            }}
          >
            <Sparkles size={18} />
            Анимации
            <span className="motion-switch" />
          </button>
          {reduced && <p className="motion-hint">Движение ограничено в настройках устройства</p>}
        </div>
      )}
    </div>
  );
}
