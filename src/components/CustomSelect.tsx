'use client';

import { useMemo } from 'react';
import { usePopup } from './usePopup';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface CustomSelectProps {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  className?: string;
}

export function CustomSelect({
  options,
  value,
  onChange,
  placeholder = 'Выберите...',
  searchable = false,
  className = '',
}: CustomSelectProps) {
  const { open, setOpen, query, setQuery, triggerRef, menuRef, position } = usePopup();

  const selected = useMemo(() => options.find((o) => o.value === value) ?? null, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label} ${o.sublabel ?? ''}`.toLowerCase().includes(q));
  }, [options, query]);

  const menu =
    open && position && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            style={position}
            className="picker-popup flex flex-col overflow-auto rounded-xl bg-raised border border-ink/15 p-1.5 shadow-xl space-y-1.5"
          >
            {searchable && (
              <div className="relative shrink-0">
                <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Поиск..."
                  className="tactical-input w-full pl-8 py-1.5 text-xs"
                />
              </div>
            )}

            <div className="max-h-60 overflow-y-auto space-y-0.5">
              {filtered.length === 0 ? (
                <div className="py-3 text-center text-xs font-mono text-muted">
                  Ничего не найдено
                </div>
              ) : (
                filtered.map((opt) => {
                  const isActive = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                        triggerRef.current?.focus({ preventScroll: true });
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-sm transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-accent text-on-accent font-medium'
                          : 'text-soft hover:bg-ink/[0.08] hover:text-ink'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate">{opt.label}</div>
                        {opt.sublabel && (
                          <div
                            className={`text-[11px] font-mono truncate ${
                              isActive ? 'text-on-accent/60' : 'text-muted'
                            }`}
                          >
                            {opt.sublabel}
                          </div>
                        )}
                      </div>
                      {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className={`min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        aria-expanded={open}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="tactical-input w-full min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <span className={`truncate ${selected ? 'text-ink' : 'text-muted'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {menu}
    </div>
  );
}
