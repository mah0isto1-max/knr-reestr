'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(
    null
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(
    () => players.find((p) => p.id === value) ?? null,
    [players, value]
  );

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

  function updatePosition() {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = 290;
    const openUpward = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    setCoords({
      top: openUpward ? Math.max(8, rect.top - estimatedHeight - 6) : rect.bottom + 6,
      left: rect.left,
      width: Math.max(rect.width, 260),
    });
  }

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setQuery('');
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const menu =
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              zIndex: 9999,
            }}
            className="rounded-xl bg-[#111114] border border-white/15 p-2 shadow-[0_24px_60px_rgba(0,0,0,0.88)] space-y-2"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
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
                  setQuery('');
                }}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                  !value
                    ? 'bg-white text-black font-medium'
                    : 'text-neutral-400 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {emptyLabel}
              </button>

              {filtered.length === 0 ? (
                <div className="py-4 text-center text-xs font-mono text-neutral-500">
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
                        setQuery('');
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white text-black'
                          : 'hover:bg-white/[0.08] text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={getMinecraftAvatarUrl(p.minecraft_nick, 28)}
                          alt={p.minecraft_nick}
                          className="w-6 h-6 rounded-md grayscale border border-white/15 shrink-0"
                        />
                        <div className="min-w-0 text-left">
                          <div className="text-xs font-medium truncate">
                            {p.minecraft_nick}
                          </div>
                          {p.callsign && (
                            <div
                              className={`text-[10px] font-mono truncate ${
                                isActive ? 'text-black/60' : 'text-neutral-500'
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
                            isActive
                              ? 'bg-black/15 text-black'
                              : 'bg-white/[0.08] text-neutral-300'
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
    <div className="min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="tactical-input w-full min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        {selected ? (
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={getMinecraftAvatarUrl(selected.minecraft_nick, 24)}
              alt={selected.minecraft_nick}
              className="w-5 h-5 rounded-full grayscale border border-white/15 shrink-0"
            />
            <span className="text-sm text-white truncate">{selected.minecraft_nick}</span>
            {selected.rank?.name && (
              <span className="text-[11px] font-mono text-neutral-500 truncate hidden sm:inline">
                {selected.rank.name}
              </span>
            )}
          </div>
        ) : (
          <span className="text-sm text-neutral-500 truncate">{placeholder}</span>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {selected && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded hover:bg-white/10 text-neutral-400 hover:text-white"
              title="Очистить"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>
      {menu}
    </div>
  );
}
