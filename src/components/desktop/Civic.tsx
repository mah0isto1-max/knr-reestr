'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import type { CivicData, CivicAction } from '@/lib/civic';

export function useCivicState(manager: boolean, revision: number, refresh: () => void, watch: boolean) {
  const [data, setData] = useState<CivicData | null>(null);
  const [loadingError, setLoadingError] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const polling = watch || !!data?.jobs.some((j) => j.state === 'pending' || j.state === 'closing');

  useEffect(() => {
    const cancel = new AbortController();
    async function read() {
      try {
        const response = await fetch('/api/knr-id/civic', { cache: 'no-store', signal: cancel.signal });
        if (!response.ok) throw new Error();
        const next = await response.json();
        if (!cancel.signal.aborted) {
          setData(next);
          setLoadingError(false);
        }
      } catch {
        if (!cancel.signal.aborted) setLoadingError(true);
      }
    }
    void read();
    return () => cancel.abort();
  }, [revision]);
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', update);
    const timer = polling ? window.setInterval(update, 18000) : undefined;
    return () => {
      window.removeEventListener('focus', update);
      window.clearInterval(timer);
    };
  }, [polling, refresh]);

  async function act(command: CivicAction) {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/knr-id/civic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
      });
      const result = await response.json();
      if (response.status === 409) refresh();
      if (!response.ok || !result.ok) {
        setError(result.error || 'Не удалось сохранить. Проверьте права доступа.');
        return false;
      }
      refresh();
      window.dispatchEvent(new Event('knr-inbox'));
      return true;
    } catch {
      setError('Не удалось связаться с сервером. Проверьте соединение.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { manager, data, act, busy, error, setError, loadingError, refresh };
}
export const CivicContext = createContext<ReturnType<typeof useCivicState> | null>(null);
export function useCivic() {
  const value = useContext(CivicContext);
  if (!value) throw new Error('Missing CivicContext');
  return value;
}
