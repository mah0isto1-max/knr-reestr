'use client';

import { useMemo } from 'react';
import { usePopup } from './usePopup';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X } from 'lucide-react';
import { getMinecraftAvatarUrl } from '@/lib/constants';

export interface PickablePlayer {
  id: string;
  minecraft_nick: string;
  callsign?: string | null;
  rank?: { name: string; rank_order?: number } | null;
}

interface PlayerPickerProps {
  players: PickablePlayer[];
  value: string;
  onChange: (playerId: string) => void;
  placeholder?: string;
  emptyLabel?: string;
}

export function PlayerPicker({
  players,
  value,
  onChange,
  placeholder = 'Выберите бойца',
  emptyLabel = 'Не назначен',
}: PlayerPickerProps) {
  const { open, setOpen, query, setQuery, triggerRef, menuRef, position } = usePopup(260);

  const selected = useMemo(() => players.find((p) => p.id === value) ?? null, [players, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...players]
      .sort((a, b) => {
        const ra = a.rank?.rank_order ?? 0;
        const rb = b.rank?.rank_order ?? 0;
        if (rb !== ra) return rb - ra;
        return a.minecraft_nick.localeCompare(b.minecraft_nick);
      })
      .filter((p) => {
        if (!q) return true;
        const hay = `${p.minecraft_nick} ${p.callsign ?? ''} ${p.rank?.name ?? ''}`.toLowerCase();
        return hay.includes(q);
      });
  }, [players, query]);

  const menu =
    open && position && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            style={position}
            className="picker-popup flex flex-col overflow-auto rounded-xl bg-raised border border-ink/15 p-2 shadow-xl space-y-2"
          >
            <div className="relative shrink-0">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск по нику, позывному, званию..."
                className="tactical-input w-full pl-9 py-1.5 text-xs"
              />
            </div>

            <div className="max-h-56 overflow-y-auto space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                  triggerRef.current?.focus({ preventScroll: true });
                }}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                  !value
                    ? 'bg-accent text-on-accent font-medium'
                    : 'text-muted hover:bg-ink/[0.08] hover:text-ink'
                }`}
              >
                {emptyLabel}
              </button>

              {filtered.length === 0 ? (
                <div className="py-4 text-center text-xs font-mono text-muted">
                  Никого не найдено
                </div>
              ) : (
                filtered.map((p) => {
                  const isActive = p.id === value;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onChange(p.id);
                        setOpen(false);
                        triggerRef.current?.focus({ preventScroll: true });
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                        isActive ? 'bg-accent text-on-accent' : 'hover:bg-ink/[0.08] text-ink'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={getMinecraftAvatarUrl(p.minecraft_nick, 28)}
                          alt={p.minecraft_nick}
                          className="w-6 h-6 rounded-md border border-ink/15 shrink-0"
                        />
                        <div className="min-w-0 text-left">
                          <div className="text-xs font-medium truncate">{p.minecraft_nick}</div>
                          {p.callsign && (
                            <div
                              className={`text-[10px] font-mono truncate ${
                                isActive ? 'text-on-accent/60' : 'text-muted'
                              }`}
                            >
                              {p.callsign}
                            </div>
                          )}
                        </div>
                      </div>

                      {p.rank?.name && (
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full shrink-0 ${
                            isActive ? 'bg-black/15 text-on-accent' : 'bg-ink/[0.08] text-soft'
                          }`}
                        >
                          {p.rank.name}
                        </span>
                      )}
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
    <div className="min-w-0 relative">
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
        className={`tactical-input w-full min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer ${selected ? 'pr-12' : ''}`}
      >
        {selected ? (
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={getMinecraftAvatarUrl(selected.minecraft_nick, 24)}
              alt={selected.minecraft_nick}
              className="w-5 h-5 rounded-full border border-ink/15 shrink-0"
            />
            <span className="text-sm text-ink truncate">{selected.minecraft_nick}</span>
            {selected.rank?.name && (
              <span className="text-[11px] font-mono text-muted truncate hidden sm:inline">
                {selected.rank.name}
              </span>
            )}
          </div>
        ) : (
          <span className="text-sm text-muted truncate">{placeholder}</span>
        )}

        <ChevronDown
          className={`w-4 h-4 text-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {selected && (
        <button
          type="button"
          aria-label="Очистить выбор"
          title="Очистить"
          onClick={() => {
            setOpen(false);
            onChange('');
            triggerRef.current?.focus();
          }}
          className="absolute top-1/2 -translate-y-1/2 right-2 rounded-lg p-2 text-muted hover:bg-ink/10 hover:text-ink"
        >
          <X size={15} />
        </button>
      )}
      {menu}
    </div>
  );
}
