import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

// Shared by the two pickers. A portal lets the options escape scrolling panels.
export function usePopup(minWidth = 0) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      setQuery('');
      return;
    }

    const viewport = window.visualViewport;
    function update() {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const width = Math.min(window.innerWidth - 16, Math.max(rect.width, minWidth));
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const above = rect.top - top - 14;
      const below = bottom - rect.bottom - 14;
      const upward = below < 300 && above > below;
      setPosition({
        position: 'fixed',
        zIndex: 9999,
        width,
        left,
        maxHeight: Math.max(0, upward ? above : below),
        ...(upward ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      });
    }

    function scroll(e: Event) {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      update();
    }
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', scroll, true);
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', scroll, true);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
    };
  }, [open, minWidth]);

  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  const mounted = position !== null;
  useLayoutEffect(() => {
    if (mounted && !menuRef.current?.contains(document.activeElement)) {
      menuRef.current?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    }
  }, [mounted]);

  return { open, setOpen, query, setQuery, triggerRef, menuRef, position };
}
