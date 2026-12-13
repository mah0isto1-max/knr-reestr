'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { hasAnyAdminAccess } from '@/lib/permissions';
import { getMinecraftAvatarUrl } from '@/lib/constants';
import { KnrBoxLogo } from '@/components/Icons';

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { profile } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  const showAdmin = hasAnyAdminAccess(profile);

  const navItems = useMemo(
    () => [
      { href: '/', label: 'Штаб' },
      { href: '/map', label: 'Карта' },
      { href: '/personnel', label: 'Состав' },
      { href: '/transport', label: 'Транспорт' },
      { href: '/grants', label: 'Гранты' },
      ...(showAdmin ? [{ href: '/admin', label: 'Управление' }] : []),
    ],
    [showAdmin]
  );

  // Clear optimistic selection once pathname catches up
  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const activeHref = useMemo(() => {
    if (optimisticHref) return optimisticHref;
    const match = navItems.find((item) =>
      item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
    );
    return match?.href ?? '/';
  }, [optimisticHref, navItems, pathname]);

  // Sliding pill measurement
  const navRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [slider, setSlider] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  useLayoutEffect(() => {
    function measure() {
      const container = navRef.current;
      const activeEl = itemRefs.current[activeHref];
      if (!container || !activeEl) return;
      const cRect = container.getBoundingClientRect();
      const aRect = activeEl.getBoundingClientRect();
      if (aRect.width === 0) return;
      setSlider({
        left: aRect.left - cRect.left,
        width: aRect.width,
        ready: true,
      });
    }
    measure();
    const ro = navRef.current ? new ResizeObserver(measure) : null;
    if (ro && navRef.current) ro.observe(navRef.current);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [activeHref, navItems]);

  async function handleLogout() {
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push('/login');
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-[#070708]/80 border-b border-white/[0.07]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-4">
        {/* Brand — Open White Cardboard Box Logo */}
        <Link
          href="/"
          prefetch={true}
          onClick={() => setOptimisticHref('/')}
          className="flex items-center gap-3 group shrink-0"
        >
          <KnrBoxLogo className="w-7 h-7 text-white transition-transform duration-200 group-hover:scale-105" />
          <span className="text-base font-semibold tracking-[-0.02em] text-white">
            КНР Реестр
          </span>
        </Link>

        {/* Centered Pill Navigation with Smooth Sliding Indicator */}
        <nav
          ref={navRef}
          className="hidden lg:flex relative items-center gap-0.5 xl:gap-1 p-1.5 rounded-full bg-white/[0.04] border border-white/[0.09] min-w-0"
        >
          {slider.ready && (
            <span
              aria-hidden="true"
              style={{
                transform: `translateX(${slider.left}px)`,
                width: `${slider.width}px`,
              }}
              className="absolute left-0 top-1.5 bottom-1.5 rounded-full bg-white shadow-sm transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
            />
          )}

          {navItems.map((item) => {
            const active = activeHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                ref={(el) => {
                  itemRefs.current[item.href] = el;
                }}
                onClick={() => setOptimisticHref(item.href)}
                className={`relative z-10 px-3 xl:px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
                  active ? 'text-black' : 'text-neutral-300 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          {profile && (
            <Link
              href={`/personnel/${profile.id}`}
              prefetch={true}
              className="hidden sm:flex items-center gap-2.5 pl-2 pr-3.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] transition-colors"
            >
              <img
                src={getMinecraftAvatarUrl(profile.minecraft_nick, 36)}
                alt={profile.minecraft_nick}
                className="w-7 h-7 rounded-full grayscale contrast-110 border border-white/15"
              />
              <span className="text-sm text-neutral-100 font-medium max-w-[140px] truncate">
                {profile.minecraft_nick}
              </span>
            </Link>
          )}

          <button
            type="button"
            onClick={handleLogout}
            title="Выйти"
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.04] hover:bg-white hover:text-black text-neutral-300 border border-white/[0.09] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.1] text-white cursor-pointer"
            aria-label="Меню"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile / High-Zoom Dropdown */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/[0.08] bg-[#0a0a0c] px-4 py-4 space-y-2">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onClick={() => {
                    setOptimisticHref(item.href);
                    setMobileOpen(false);
                  }}
                  className={`px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                    active ? 'bg-white text-black' : 'text-neutral-300 hover:bg-white/[0.06]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
          <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
            {profile && (
              <Link
                href={`/personnel/${profile.id}`}
                onClick={() => setMobileOpen(false)}
                className="text-xs text-neutral-300 font-mono"
              >
                {profile.minecraft_nick} • {profile.rank?.name || '—'}
              </Link>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="text-xs font-mono text-neutral-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Выйти
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
