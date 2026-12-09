'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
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

  const showAdmin = hasAnyAdminAccess(profile);

  const navItems = [
    { href: '/', label: 'Штаб' },
    { href: '/map', label: 'Карта' },
    { href: '/personnel', label: 'Состав' },
    { href: '/transport', label: 'Транспорт' },
    ...(showAdmin ? [{ href: '/admin', label: 'Управление' }] : []),
  ];

  async function handleLogout() {
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push('/login');
    router.refresh();
  }

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-[#070708]/80 border-b border-white/[0.07]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[72px] flex items-center justify-between gap-4">
        {/* Brand — Open White Cardboard Box Logo */}
        <Link href="/" className="flex items-center gap-3 group shrink-0">
          <KnrBoxLogo className="w-7 h-7 text-white transition-transform duration-200 group-hover:scale-105" />
          <span className="text-base font-semibold tracking-[-0.02em] text-white">
            КНР Реестр
          </span>
        </Link>

        {/* Centered Pill Navigation */}
        <nav className="hidden md:flex items-center gap-1 p-1.5 rounded-full bg-white/[0.04] border border-white/[0.09]">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                  active
                    ? 'bg-white text-black shadow-sm'
                    : 'text-neutral-300 hover:text-white'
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
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.1] text-white cursor-pointer"
            aria-label="Меню"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/[0.08] bg-[#0a0a0c] px-4 py-4 space-y-2">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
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
