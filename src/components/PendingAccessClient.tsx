'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, LogOut, RefreshCw, Send, XCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { AccessLayout } from '@/components/AccessLayout';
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
  useEffect(() => setReq(initialRequest), [initialRequest]);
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
    <AccessLayout>
      <h1>Доступ в реестр</h1>
      <div className="space-y-5 mt-6">
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-ink/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            {discordAvatar && (
              <img
                src={discordAvatar}
                alt={discordUsername}
                className="w-8 h-8 rounded-full border border-ink/15 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
                Discord
              </div>
              <div className="text-sm text-ink font-medium truncate">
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
            <div className="p-4 rounded-xl bg-ink/[0.03] border border-ink/[0.1] space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium text-ink">
                <Clock className="w-4 h-4 text-soft" />
                Заявка на рассмотрении
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Командование получило вашу заявку. Как только её одобрят, вы автоматически получите
                доступ к порталу.
              </p>
              <div className="pt-2 border-t border-ink/[0.07] text-xs font-mono text-soft space-y-1">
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
              <div className="p-3.5 rounded-xl bg-ink/[0.04] border border-ink/20 space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-ink">
                  <XCircle className="w-4 h-4 text-muted" />
                  Предыдущая заявка отклонена
                </div>
                {req.review_comment && (
                  <p className="text-xs text-muted">Причина: {req.review_comment}</p>
                )}
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-ink/[0.05] border border-ink/20 text-xs text-ink">
                {error}
              </div>
            )}

            <p className="text-xs text-muted leading-relaxed">
              Заполните данные для подачи заявки в Картонную Народную Республику. После одобрения
              командованием откроется полный доступ.
            </p>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1.5">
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
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1.5">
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
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1.5">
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
    </AccessLayout>
  );
}
