'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  LoaderCircle,
  Fingerprint,
  UserRound,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { apps, loginDestination } from '@/lib/apps';

function usernameToEmail(username: string): string {
  const clean = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  return `${clean}@knr.local`;
}

function destination() {
  return loginDestination(new URLSearchParams(window.location.search).get('next'));
}

export function LoginForm({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const configured = isSupabaseConfigured();

  const [appName, setAppName] = useState('');
  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [username, setUsername] = useState('');
  const [visible, setVisible] = useState(false);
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
    const next = destination();
    setAppName(
      next === '/?app=profile'
        ? 'KNR ID'
        : (Object.values(apps).find((app) => app.path === next)?.title ?? '')
    );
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
      const callback = new URL('/auth/callback', window.location.origin);
      const next = destination();
      if (next !== '/') callback.searchParams.set('next', next);
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'discord',
        options: {
          redirectTo: callback.href,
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
        setError(
          signInError.code === 'invalid_credentials'
            ? 'Неверный логин или пароль.'
            : signInError.status === 429
              ? 'Слишком много попыток. Попробуйте позже.'
              : 'Не удалось войти. Проверьте подключение и повторите попытку.'
        );
        return;
      }

      if (embedded) {
        window.location.replace(destination());
        return;
      }
      router.replace(destination());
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

      setSuccess(`Аккаунт Верховного командования «${data.username}» создан! Теперь войдите под ним.`);
      setMode('login');
      setVisible(false);
      setBootstrapSecret('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сети');
    } finally {
      setLoading(false);
    }
  }

  function changeMode(next: 'login' | 'bootstrap') {
    setMode(next);
    setError(null);
    setSuccess(null);
    setVisible(false);
    setBootstrapSecret('');
    setPassword('');
  }

  const busy = loading || discordLoading;

  return (
    <>
      {!embedded && (
        <>
          <div className="access-emblem" aria-hidden="true">
            <Fingerprint size={31} strokeWidth={1.6} />
          </div>
          <h1>{mode === 'login' ? 'Вход в систему' : 'Первый запуск'}</h1>
        </>
      )}
      <p className="access-subtitle">
        {mode === 'login'
          ? appName
            ? `Вход в приложение «${appName}»`
            : 'Единый аккаунт KNR ID'
          : 'Создайте первую учётную запись командования.'}
      </p>
      {!configured && (
        <p className="notice" role="status">
          Подключите Supabase по инструкции в README и перезапустите приложение.
        </p>
      )}
      {error && (
        <p role="alert" className="notice warning">
          <AlertTriangle size={18} />
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="notice">
          <CheckCircle2 size={18} />
          {success}
        </p>
      )}

      {mode === 'login' ? (
        <form key="login" onSubmit={handleLogin} className="sign-in">
          <label htmlFor="login">Логин</label>
          <div className="credential">
            <UserRound size={18} />
            <input
              id="login"
              name="username"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Логин или почта"
              className="tactical-input"
            />
          </div>
          <label htmlFor="password">Пароль</label>
          <div className="credential">
            <LockKeyhole size={18} />
            <input
              type={visible ? 'text' : 'password'}
              id="password"
              name="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Введите пароль"
              className="tactical-input"
            />
            <button
              type="button"
              aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <button type="submit" disabled={busy || !configured} className="btn-primary">
            {loading ? (
              <>
                Проверка допуска… <LoaderCircle className="animate-spin" size={18} />
              </>
            ) : (
              <>
                Войти <ArrowRight size={18} />
              </>
            )}
          </button>
          <div className="separator">или</div>
          <button
            type="button"
            disabled={busy || !configured}
            onClick={handleDiscordLogin}
            className="btn-secondary"
          >
            <svg viewBox="0 0 24 24" className="size-5 fill-current shrink-0" aria-hidden="true">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
            </svg>
            {discordLoading ? 'Переход в Discord…' : 'Войти через Discord'}
          </button>
          <p>Впервые здесь? Войдите через Discord, чтобы подать заявку на доступ.</p>
        </form>
      ) : (
        <form key="bootstrap" onSubmit={handleBootstrap} className="space-y-3.5">
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
              BOOTSTRAP_SECRET
            </label>
            <input
              type="password"
              required
              value={bootstrapSecret}
              onChange={(e) => setBootstrapSecret(e.target.value)}
              autoComplete="off"
              placeholder="Секрет из .env.local / Vercel"
              className="tactical-input w-full font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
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
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                Пароль
              </label>
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="tactical-input w-full font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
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
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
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
      {!embedded && (
        <button
          type="button"
          className="change-mode"
          disabled={busy}
          onClick={() => changeMode(mode === 'login' ? 'bootstrap' : 'login')}
        >
          {mode === 'login' ? 'Первый запуск' : '← Вернуться ко входу'}
        </button>
      )}
    </>
  );
}
