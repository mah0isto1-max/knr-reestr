'use client';

import { Check, ChevronDown, Palette } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { themes, defaultTheme, themeKey } from '@/lib/themes';

export function ThemePicker({ expanded = false }: { expanded?: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>(defaultTheme);
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function apply(id: string) {
    const theme = themes.find((t) => t.id === id)?.id ?? defaultTheme;
    document.documentElement.dataset.theme = theme;
    setSelected(theme);
  }

  useEffect(() => {
    apply(document.documentElement.dataset.theme || defaultTheme);
    function sync(event: StorageEvent) {
      if (event.key === themeKey || event.key === null) apply(event.newValue || defaultTheme);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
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
      {open && (
        <div className="theme-options panel-elevated" role="group" aria-label="Выбор темы">
          {themes.map((theme) => (
            <button
              key={theme.id}
              type="button"
              aria-pressed={selected === theme.id}
              onClick={() => {
                apply(theme.id);
                try {
                  localStorage.setItem(themeKey, theme.id);
                } catch {
                  /* Private browsing */
                }
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <span data-theme={theme.id} className="swatch" />
              {theme.name}
              {selected === theme.id && <Check size={16} className="ml-auto text-accent" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
