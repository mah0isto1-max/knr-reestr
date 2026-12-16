'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { KnrBoxLogo } from '@/components/Icons';

function usernameToEmail(username: string): string {
  const clean = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return `${clean}@knr.local`;
}

export default function LoginPage() {
  const router = useRouter();
  const configured = isSupabaseConfigured();

  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [minecraftNick, setMinecraftNick] = useState('');
  const [callsign, setCallsign] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [discordLoading, setDiscordLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get('error_description') || params.get('error');
    if (errParam) {
      setError(`Ошибка Discord: ${errParam}`);
    }
  }, []);

  async function handleDiscordLogin() {
    setError(null);
    setSuccess(null);
    setDiscordLoading(true);
    try {
      const supabase = createClient();
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'discord',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (oauthErr) {
        setError(oauthErr.message);
        setDiscordLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка входа через Discord');
      setDiscordLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const supabase = createClient();
      const email = username.includes('@') ? username.trim() : usernameToEmail(username);
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        setError('Неверный логин или пароль. Доступ только для личного состава КНР.');
        return;
      }

      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка подключения');
    } finally {
      setLoading(false);
    }
  }

  async function handleBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: bootstrapSecret,
          username,
          password,
          minecraft_nick: minecraftNick,
          callsign,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Ошибка инициализации');
        return;
      }

      setSuccess(
        `Аккаунт Верховного командования «${data.username}» создан! Теперь войдите под ним.`
      );
      setMode('login');
      setBootstrapSecret('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сети');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen mono-ambient-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/[0.12]">
            <KnrBoxLogo className="w-8 h-8 text-white" />
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-neutral-500">
            Закрытый контур ОГ
          </div>
          <h1 className="text-3xl font-medium tracking-[-0.03em] text-white">
            КНР Реестр
          </h1>
          <p className="text-xs text-neutral-400">
            Картонная Народная Республика • Авторизация личного состава
          </p>
        </div>

        <div className="panel p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
            <span className="text-xs font-mono uppercase tracking-[0.14em] text-neutral-300">
              {mode === 'login' ? 'Вход в систему' : 'Инициализация ОГ'}
            </span>
            {mode === 'bootstrap' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="text-[11px] font-mono text-neutral-500 hover:text-white transition-colors cursor-pointer"
              >
                ← К входу
              </button>
            )}
          </div>

          {!configured && (
            <div className="p-3.5 rounded-lg bg-white/[0.04] border border-white/[0.12] text-xs text-neutral-300 space-y-1.5">
              <div className="font-medium text-white">Требуется подключение Supabase</div>
              <p className="text-neutral-400 leading-relaxed">
                Добавьте переменные <code className="font-mono text-white">NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
                <code className="font-mono text-white">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{' '}
                <code className="font-mono text-white">SUPABASE_SERVICE_ROLE_KEY</code> и{' '}
                <code className="font-mono text-white">BOOTSTRAP_SECRET</code> в{' '}
                <code className="font-mono text-white">.env.local</code> или в настройки Vercel, затем выполните{' '}
                <code className="font-mono text-white">supabase/schema.sql</code>.
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-white/[0.05] border border-white/20 text-xs text-white flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-neutral-300" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 rounded-lg bg-white/[0.08] border border-white/25 text-xs text-white flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-white" />
              <span>{success}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Логин
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ruslan"
                  className="tactical-input w-full font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Пароль
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="tactical-input w-full font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={loading || discordLoading || !configured}
                className="btn-primary w-full py-2.5 text-sm disabled:opacity-40 cursor-pointer"
              >
                {loading ? 'Проверка допуска...' : 'Войти в систему'}
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/[0.08]" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-[#101012] px-3 text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
                    или
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={loading || discordLoading || !configured}
                  onClick={handleDiscordLogin}
                  className="btn-secondary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2.5 disabled:opacity-40 cursor-pointer"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4 fill-current shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                  </svg>
                  {discordLoading ? 'Переход в Discord...' : 'Войти через Discord'}
                </button>
                <p className="text-[11px] text-center text-neutral-500">
                  Новые участники подают заявку и ждут одобрения командования
                </p>
              </div>
            </form>
          ) : (
            <form onSubmit={handleBootstrap} className="space-y-3.5">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  BOOTSTRAP_SECRET
                </label>
                <input
                  type="password"
                  required
                  value={bootstrapSecret}
                  onChange={(e) => setBootstrapSecret(e.target.value)}
                  placeholder="Секрет из .env.local / Vercel"
                  className="tactical-input w-full font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Логин
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="tactical-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Пароль
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="tactical-input w-full font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Ник Minecraft
                  </label>
                  <input
                    type="text"
                    required
                    value={minecraftNick}
                    onChange={(e) => setMinecraftNick(e.target.value)}
                    className="tactical-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                    Позывной
                  </label>
                  <input
                    type="text"
                    value={callsign}
                    onChange={(e) => setCallsign(e.target.value)}
                    className="tactical-input w-full"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading || !configured}
                className="btn-primary w-full py-2.5 text-sm disabled:opacity-40 cursor-pointer"
              >
                {loading ? 'Создание...' : 'Создать Верховное командование'}
              </button>
            </form>
          )}
        </div>

        {/* Discreet first-launch bootstrap button */}
        {mode === 'login' && (
          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => {
                setMode('bootstrap');
                setError(null);
              }}
              className="text-[11px] font-mono text-neutral-600/55 hover:text-neutral-300 transition-colors cursor-pointer select-none"
            >
              Первый запуск?
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
