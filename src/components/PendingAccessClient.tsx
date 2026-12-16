'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, LogOut, RefreshCw, Send, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { KnrBoxLogo } from '@/components/Icons';
import type { AccessRequest } from '@/types/database';

interface PendingAccessClientProps {
  initialRequest: AccessRequest | null;
  discordUsername: string;
  discordAvatar: string;
}

export function PendingAccessClient({
  initialRequest,
  discordUsername,
  discordAvatar,
}: PendingAccessClientProps) {
  const router = useRouter();
  const [req, setReq] = useState<AccessRequest | null>(initialRequest);
  const [minecraftNick, setMinecraftNick] = useState(initialRequest?.minecraft_nick ?? '');
  const [callsign, setCallsign] = useState(initialRequest?.callsign ?? '');
  const [comment, setComment] = useState(initialRequest?.comment ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/access-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          minecraft_nick: minecraftNick,
          callsign,
          comment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Не удалось отправить заявку');
        return;
      }
      setReq(data.request as AccessRequest);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сети');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const isPending = req?.status === 'pending';
  const isRejected = req?.status === 'rejected';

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
          <h1 className="text-2xl font-medium tracking-[-0.02em] text-white">
            Доступ в КНР Реестр
          </h1>
        </div>

        <div className="panel p-6 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              {discordAvatar && (
                <img
                  src={discordAvatar}
                  alt={discordUsername}
                  className="w-8 h-8 rounded-full border border-white/15 shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                  Discord
                </div>
                <div className="text-sm text-white font-medium truncate">
                  {discordUsername || 'Авторизован'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Выйти
            </button>
          </div>

          {isPending ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.1] space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium text-white">
                  <Clock className="w-4 h-4 text-neutral-300" />
                  Заявка на рассмотрении
                </div>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  Командование получило вашу заявку. Как только её одобрят, вы автоматически получите
                  доступ к порталу.
                </p>
                <div className="pt-2 border-t border-white/[0.07] text-xs font-mono text-neutral-300 space-y-1">
                  <div>Ник Minecraft: {req.minecraft_nick}</div>
                  {req.callsign && <div>Позывной: {req.callsign}</div>}
                </div>
              </div>

              <button
                type="button"
                onClick={() => router.refresh()}
                className="btn-primary w-full py-2.5 text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Проверить статус
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {isRejected && (
                <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/20 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-medium text-white">
                    <XCircle className="w-4 h-4 text-neutral-400" />
                    Предыдущая заявка отклонена
                  </div>
                  {req.review_comment && (
                    <p className="text-xs text-neutral-400">Причина: {req.review_comment}</p>
                  )}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-white/[0.05] border border-white/20 text-xs text-white">
                  {error}
                </div>
              )}

              <p className="text-xs text-neutral-400 leading-relaxed">
                Заполните данные для подачи заявки в Картонную Народную Республику. После одобрения
                командованием откроется полный доступ.
              </p>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Ник Minecraft *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={minecraftNick}
                  onChange={(e) => setMinecraftNick(e.target.value)}
                  placeholder="Ваш игровой ник"
                  className="tactical-input w-full font-mono"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Позывной
                </label>
                <input
                  type="text"
                  value={callsign}
                  onChange={(e) => setCallsign(e.target.value)}
                  placeholder="Позывной в КНР"
                  className="tactical-input w-full"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Комментарий для командования
                </label>
                <textarea
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="От кого пришли или в какой отряд планируете"
                  className="tactical-input w-full"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Отправка...' : 'Отправить заявку на доступ'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
