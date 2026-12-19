'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Map,
  Users,
  Truck,
  Layers,
  Settings2,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { hasAnyAdminAccess } from '@/lib/permissions';
import { getMinecraftAvatarUrl } from '@/lib/constants';
import { KnrBoxLogo } from '@/components/Icons';
import { ThemePicker } from '@/components/ThemePicker';

const pages = [
  { href: '/army', label: 'Штаб', icon: LayoutDashboard },
  { href: '/map', label: 'Карта', icon: Map },
  { href: '/personnel', label: 'Состав', icon: Users },
  { href: '/transport', label: 'Транспорт', icon: Truck },
  { href: '/grants', label: 'Гранты', icon: Layers },
  { href: '/admin', label: 'Управление', icon: Settings2 },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    function close(event: PointerEvent) {
      if (
        !nav.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  async function handleLogout() {
    if (isSupabaseConfigured()) await createClient().auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  return (
    <header className="masthead">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-2">
        <Link href="/" className="brand" title="На рабочий стол" aria-label="На рабочий стол KNR OS">
          <KnrBoxLogo className="size-8 text-accent" />
          KNR OS
        </Link>
        <nav id="navigation" ref={nav} className={open ? 'is-open' : ''} aria-label="Разделы">
          {pages.map(({ href, label, icon: Icon }) => {
            if (href === '/admin' && !hasAnyAdminAccess(profile)) return null;
            const current = pathname === href || pathname.startsWith(href + '/');
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? 'page' : undefined}
                onClick={() => setOpen(false)}
              >
                <Icon size={16} />
                {label}
              </Link>
            );
          })}
          <button type="button" onClick={handleLogout} className="lg:hidden">
            <LogOut size={16} />
            Выйти
          </button>
        </nav>
        <div className="flex items-center gap-2">
          <ThemePicker />
          {profile && (
            <Link className="profile-link" href={`/personnel/${profile.id}`} title="Моё досье">
              <img
                src={getMinecraftAvatarUrl(profile.minecraft_nick, 36)}
                alt={profile.minecraft_nick}
              />
              <span className="hidden xl:block truncate max-w-28">{profile.minecraft_nick}</span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title="Выйти"
            aria-label="Выйти"
            className="tool-button hidden lg:flex"
          >
            <LogOut size={17} />
          </button>
          <button
            type="button"
            className="tool-button lg:hidden"
            aria-label="Меню"
            ref={trigger}
            aria-expanded={open}
            aria-controls="navigation"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
    </header>
  );
}
