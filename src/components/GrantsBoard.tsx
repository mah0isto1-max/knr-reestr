'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Search,
  Check,
  XCircle,
  Trash2,
  X,
  Upload,
  Eye,
  ChevronLeft,
  ChevronRight,
  Layers,
  User,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { hasPermission } from '@/lib/permissions';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ApplicationStatus, GrantProject } from '@/types/database';

interface GrantsBoardProps {
  initialGrants: GrantProject[];
}

const STATUS_META: Record<
  ApplicationStatus,
  { label: string; pillClass: string }
> = {
  pending: {
    label: 'На рассмотрении',
    pillClass: 'border-white/25 bg-white/[0.06] text-neutral-200',
  },
  approved: {
    label: 'Одобрено',
    pillClass: 'border-white bg-white text-black font-medium',
  },
  rejected: {
    label: 'Отклонено',
    pillClass: 'border-white/10 bg-white/[0.02] text-neutral-500 line-through',
  },
};

function parseImageUrls(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
      }
    } catch {
      return [];
    }
  }
  return [trimmed];
}

function serializeImageUrls(urls: string[]): string {
  const clean = urls.map((u) => u.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  return JSON.stringify(clean);
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function GrantsBoard({ initialGrants }: GrantsBoardProps) {
  const router = useRouter();
  const { profile: actor } = useAuth();
  const canApprove = hasPermission(actor, 'grants_approve');
  const canDeleteAny = hasPermission(actor, 'grants_delete');

  const [grants, setGrants] = useState<GrantProject[]>(initialGrants);
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all');
  const [query, setQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [requestedResources, setRequestedResources] = useState('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState('');

  const [viewingGrant, setViewingGrant] = useState<GrantProject | null>(null);
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description?: string;
    confirmLabel: string;
    inputMode?: { placeholder: string; minLength?: number };
    onConfirm: (val?: string) => Promise<void>;
  } | null>(null);

  async function refreshGrants() {
    const supabase = createClient();
    const { data } = await supabase
      .from('grants')
      .select(
        `
          *,
          submitter:profiles!grants_submitted_by_fkey(id, minecraft_nick, callsign),
          reviewer:profiles!grants_reviewed_by_fkey(id, minecraft_nick, callsign)
        `
      )
      .order('created_at', { ascending: false });

    if (data) {
      const list = data as GrantProject[];
      setGrants(list);
      setViewingGrant((prev) => (prev ? list.find((g) => g.id === prev.id) ?? null : null));
    }
  }

  useEffect(() => {
    void refreshGrants();
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
            : null
        );
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const counts = useMemo(() => {
    const pending = grants.filter((g) => g.status === 'pending').length;
    const approved = grants.filter((g) => g.status === 'approved').length;
    const rejected = grants.filter((g) => g.status === 'rejected').length;
    return { all: grants.length, pending, approved, rejected };
  }, [grants]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return grants.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.summary.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.requested_resources.toLowerCase().includes(q) ||
        (g.submitter?.minecraft_nick ?? '').toLowerCase().includes(q) ||
        (g.submitter?.callsign ?? '').toLowerCase().includes(q)
      );
    });
  }, [grants, statusFilter, query]);

  function openCreateModal() {
    setTitle('');
    setSummary('');
    setDescription('');
    setRequestedResources('');
    setImageUrls([]);
    setImageUrlInput('');
    setError(null);
    setModalOpen(true);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setUploading(true);
    setError(null);
    try {
      const supabase = createClient();
      const uploaded: string[] = [];

      for (const file of files) {
        const ext = file.name.split('.').pop() || 'png';
        const path = `grants/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('knr-media')
          .upload(path, file, { upsert: true });

        if (upErr) {
          throw new Error(`Ошибка загрузки файла: ${upErr.message}`);
        }
        const { data: pub } = supabase.storage.from('knr-media').getPublicUrl(path);
        uploaded.push(pub.publicUrl);
      }

      setImageUrls((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить файл');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function addImageUrl() {
    const u = imageUrlInput.trim();
    if (!u) return;
    setImageUrls((prev) => [...prev, u]);
    setImageUrlInput('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Укажите название проекта');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: insErr } = await supabase.from('grants').insert({
        title: title.trim(),
        summary: summary.trim(),
        description: description.trim(),
        requested_resources: requestedResources.trim(),
        image_url: serializeImageUrls(imageUrls),
        submitted_by: actor?.id ?? null,
        status: 'pending',
      });

      if (insErr) {
        setError(insErr.message);
        return;
      }

      setModalOpen(false);
      void fetch('/api/discord/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'grant_created',
          title: title.trim(),
          subtitle: summary.trim(),
        }),
      });
      await refreshGrants();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  function requestApprove(grant: GrantProject) {
    setConfirmState({
      title: `Одобрить проект «${grant.title}»?`,
      description: 'Проект получит статус одобренного гранта КНР.',
      confirmLabel: 'Одобрить',
      inputMode: {
        placeholder: 'Комментарий к одобрению',
        minLength: 0,
      },
      onConfirm: async (comment) => {
        const supabase = createClient();
        await supabase
          .from('grants')
          .update({
            status: 'approved',
            review_comment: (comment ?? '').trim(),
            reviewed_by: actor?.id ?? null,
          })
          .eq('id', grant.id);
        setConfirmState(null);
        void fetch('/api/discord/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'grant_reviewed',
            status: 'approved',
            targetProfileId: grant.submitted_by,
            title: grant.title,
            reason: (comment ?? '').trim(),
          }),
        });
        await refreshGrants();
        router.refresh();
      },
    });
  }

  function requestReject(grant: GrantProject) {
    setConfirmState({
      title: `Отклонить проект «${grant.title}»?`,
      description: 'Укажите причину отклонения заявки.',
      confirmLabel: 'Отклонить',
      inputMode: {
        placeholder: 'Причина отклонения',
        minLength: 1,
      },
      onConfirm: async (reason) => {
        const supabase = createClient();
        await supabase
          .from('grants')
          .update({
            status: 'rejected',
            review_comment: (reason ?? '').trim(),
            reviewed_by: actor?.id ?? null,
          })
          .eq('id', grant.id);
        setConfirmState(null);
        void fetch('/api/discord/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'grant_reviewed',
            status: 'rejected',
            targetProfileId: grant.submitted_by,
            title: grant.title,
            reason: (reason ?? '').trim(),
          }),
        });
        await refreshGrants();
        router.refresh();
      },
    });
  }

  function requestDelete(grant: GrantProject) {
    setConfirmState({
      title: `Удалить проект «${grant.title}»?`,
      description: 'Заявка будет удалена без возможности восстановления.',
      confirmLabel: 'Удалить',
      onConfirm: async () => {
        const supabase = createClient();
        await supabase.from('grants').delete().eq('id', grant.id);
        setConfirmState(null);
        if (viewingGrant?.id === grant.id) setViewingGrant(null);
        await refreshGrants();
        router.refresh();
      },
    });
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="mono-pill">
            <Layers className="w-3 h-3" />
            Проекты и гранты КНР
          </div>
          <h1 className="text-3xl md:text-4xl font-medium tracking-[-0.03em] text-white">
            Гранты
          </h1>
          <p className="text-sm text-neutral-400 max-w-2xl">
            Подача заявок на финансирование, ресурсы и одобрение проектов Картонной Народной Республики.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2 self-start md:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Подать проект
        </button>
      </div>

      {/* Filters + Search */}
      <div className="panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: 'Все', count: counts.all },
              { key: 'pending', label: 'На рассмотрении', count: counts.pending },
              { key: 'approved', label: 'Одобрено', count: counts.approved },
              { key: 'rejected', label: 'Отклонено', count: counts.rejected },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3.5 py-1.5 rounded-full text-xs transition-all cursor-pointer inline-flex items-center gap-2 ${
                  active
                    ? 'bg-white text-black font-medium'
                    : 'bg-white/[0.04] text-neutral-400 hover:text-white hover:bg-white/[0.08]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] ${
                    active ? 'text-black/70' : 'text-neutral-500'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по проектам..."
            className="tactical-input w-full pl-9 text-sm"
          />
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="panel p-12 text-center space-y-3">
          <p className="text-sm text-neutral-400">
            {grants.length === 0
              ? 'Заявок на гранты пока нет. Подайте первый проект.'
              : 'По выбранным фильтрам проекты не найдены.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((grant) => {
            const images = parseImageUrls(grant.image_url);
            const meta = STATUS_META[grant.status] ?? STATUS_META.pending;
            const authorName =
              grant.submitter?.callsign || grant.submitter?.minecraft_nick || 'Неизвестно';
            const canDelete = canDeleteAny || (actor?.id && grant.submitted_by === actor.id);

            return (
              <div
                key={grant.id}
                className="panel overflow-hidden flex flex-col justify-between transition-colors hover:border-white/[0.18]"
              >
                <div>
                  {images.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLightbox({ images, index: 0 })}
                      className="relative w-full aspect-video bg-black/60 border-b border-white/[0.08] overflow-hidden block group cursor-pointer"
                    >
                      <img
                        src={images[0]}
                        alt={grant.title}
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      {images.length > 1 && (
                        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/80 border border-white/15 text-[11px] font-mono text-neutral-200">
                          +{images.length - 1} фото
                        </span>
                      )}
                    </button>
                  )}

                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] ${meta.pillClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[11px] font-mono text-neutral-500">
                        {formatDate(grant.created_at)}
                      </span>
                    </div>

                    <h2 className="text-lg font-medium text-white tracking-[-0.01em] leading-snug">
                      {grant.title}
                    </h2>

                    {grant.summary && (
                      <p className="text-sm text-neutral-300 leading-relaxed line-clamp-3">
                        {grant.summary}
                      </p>
                    )}

                    {!grant.summary && grant.description && (
                      <p className="text-sm text-neutral-400 leading-relaxed line-clamp-3">
                        {grant.description}
                      </p>
                    )}

                    {grant.requested_resources && (
                      <div className="pt-2 border-t border-white/[0.06]">
                        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500 mb-1">
                          Запрашиваемые ресурсы
                        </div>
                        <p className="text-xs text-neutral-300 line-clamp-2">
                          {grant.requested_resources}
                        </p>
                      </div>
                    )}

                    {grant.review_comment && (
                      <div className="pt-2 border-t border-white/[0.06]">
                        <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500 mb-1">
                          Резолюция
                        </div>
                        <p className="text-xs text-neutral-300 line-clamp-2">
                          {grant.review_comment}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-white/[0.07] bg-white/[0.015] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-neutral-400 min-w-0">
                    <User className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                    <span className="truncate">{authorName}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewingGrant(grant)}
                      className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Подробнее
                    </button>

                    {canApprove && grant.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => requestApprove(grant)}
                          title="Одобрить"
                          className="btn-primary p-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestReject(grant)}
                          title="Отклонить"
                          className="btn-secondary p-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => requestDelete(grant)}
                        title="Удалить"
                        className="btn-secondary p-1.5 text-neutral-400 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Grant Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmit}
            className="panel-elevated w-full max-w-2xl my-6 p-6 space-y-5 shadow-[0_30px_80px_rgba(0,0,0,0.9)]"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <h2 className="text-sm font-mono uppercase tracking-[0.14em] text-white">
                Заявка на грант
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-neutral-500 hover:text-white p-1 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl border border-white/20 bg-white/[0.05] text-xs text-white">
                {error}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Название проекта *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Завод боеприпасов, ж/д ветка, аэродром..."
                  className="tactical-input w-full"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Краткая суть
                </label>
                <input
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="В одном предложении о цели проекта"
                  className="tactical-input w-full"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Подробное описание
                </label>
                <textarea
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Опишите что планируется построить, как это будет работать, сроки и пользу для КНР..."
                  className="tactical-input w-full resize-y"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                  Запрашиваемые ресурсы
                </label>
                <textarea
                  rows={2}
                  value={requestedResources}
                  onChange={(e) => setRequestedResources(e.target.value)}
                  placeholder="Материалы, техника, участок на карте, помощь инженеров..."
                  className="tactical-input w-full resize-y"
                />
              </div>

              <div className="space-y-2.5">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400">
                  Изображения проекта
                </label>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addImageUrl();
                      }
                    }}
                    placeholder="Ссылка на изображение"
                    className="tactical-input flex-1 text-sm"
                  />
                  <button
                    type="button"
                    onClick={addImageUrl}
                    className="btn-secondary px-3.5 py-2 text-xs cursor-pointer shrink-0"
                  >
                    + URL
                  </button>
                  <label className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    {uploading ? 'Загрузка...' : 'Файлы'}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploading}
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {imageUrls.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                    {imageUrls.map((url, idx) => (
                      <div
                        key={`${url}-${idx}`}
                        className="relative aspect-video rounded-xl border border-white/10 bg-black/60 overflow-hidden group"
                      >
                        <img
                          src={url}
                          alt={`Превью ${idx + 1}`}
                          className="w-full h-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setImageUrls((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/80 border border-white/20 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="btn-primary px-5 py-2 text-xs disabled:opacity-40 cursor-pointer"
              >
                {saving ? 'Отправка...' : 'Отправить заявку'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Detail Modal */}
      {viewingGrant && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setViewingGrant(null);
          }}
        >
          {(() => {
            const images = parseImageUrls(viewingGrant.image_url);
            const meta = STATUS_META[viewingGrant.status] ?? STATUS_META.pending;
            const authorName =
              viewingGrant.submitter?.callsign ||
              viewingGrant.submitter?.minecraft_nick ||
              'Неизвестно';
            const reviewerName =
              viewingGrant.reviewer?.callsign || viewingGrant.reviewer?.minecraft_nick || null;
            const canDelete =
              canDeleteAny || (actor?.id && viewingGrant.submitted_by === actor.id);

            return (
              <div className="panel-elevated w-full max-w-3xl my-6 p-6 space-y-6 shadow-[0_30px_80px_rgba(0,0,0,0.9)]">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.08]">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] ${meta.pillClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs font-mono text-neutral-500">
                        {formatDate(viewingGrant.created_at)}
                      </span>
                      <span className="text-xs text-neutral-400">• Автор: {authorName}</span>
                    </div>
                    <h2 className="text-2xl font-medium text-white tracking-[-0.02em]">
                      {viewingGrant.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewingGrant(null)}
                    className="text-neutral-500 hover:text-white p-1 transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {images.length > 0 && (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setLightbox({ images, index: 0 })}
                      className="w-full max-h-[420px] rounded-xl border border-white/10 bg-black/60 overflow-hidden flex items-center justify-center cursor-pointer"
                    >
                      <img
                        src={images[0]}
                        alt={viewingGrant.title}
                        className="w-full max-h-[420px] object-contain"
                      />
                    </button>
                    {images.length > 1 && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {images.map((url, i) => (
                          <button
                            key={`${url}-${i}`}
                            type="button"
                            onClick={() => setLightbox({ images, index: i })}
                            className="aspect-video rounded-lg border border-white/10 bg-black/60 overflow-hidden hover:border-white/30 transition-colors cursor-pointer"
                          >
                            <img
                              src={url}
                              alt={`Фото ${i + 1}`}
                              className="w-full h-full object-contain"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {viewingGrant.summary && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                      Краткая суть
                    </div>
                    <p className="text-sm text-neutral-200 leading-relaxed">
                      {viewingGrant.summary}
                    </p>
                  </div>
                )}

                {viewingGrant.description && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                      Описание проекта
                    </div>
                    <p className="text-sm text-neutral-300 leading-relaxed whitespace-pre-wrap">
                      {viewingGrant.description}
                    </p>
                  </div>
                )}

                {viewingGrant.requested_resources && (
                  <div className="p-4 rounded-xl border border-white/[0.08] bg-white/[0.02] space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500">
                      Запрашиваемые ресурсы
                    </div>
                    <p className="text-sm text-neutral-200 whitespace-pre-wrap">
                      {viewingGrant.requested_resources}
                    </p>
                  </div>
                )}

                {(viewingGrant.review_comment || reviewerName) && (
                  <div className="p-4 rounded-xl border border-white/[0.1] bg-white/[0.03] space-y-1.5">
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400">
                      Решение комиссии {reviewerName ? `• ${reviewerName}` : ''}
                    </div>
                    {viewingGrant.review_comment && (
                      <p className="text-sm text-neutral-200 whitespace-pre-wrap">
                        {viewingGrant.review_comment}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/[0.08]">
                  <div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => requestDelete(viewingGrant)}
                        className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 text-neutral-400 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Удалить
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {canApprove && viewingGrant.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => requestApprove(viewingGrant)}
                        className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Одобрить
                      </button>
                    )}
                    {canApprove && viewingGrant.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => requestReject(viewingGrant)}
                        className="btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Отклонить
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewingGrant(null)}
                      className="btn-secondary px-4 py-2 text-xs cursor-pointer"
                    >
                      Закрыть
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[100] bg-black/92 backdrop-blur-md flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setLightbox(null);
          }}
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {lightbox.images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index - 1 + prev.images.length) % prev.images.length,
                        }
                      : null
                  )
                }
                className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setLightbox((prev) =>
                    prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
                  )
                }
                className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          <div className="max-w-[92vw] max-h-[88vh] flex flex-col items-center gap-3">
            <img
              src={lightbox.images[lightbox.index]}
              alt="Просмотр"
              className="max-w-full max-h-[82vh] object-contain rounded-lg"
            />
            {lightbox.images.length > 1 && (
              <div className="text-xs font-mono text-neutral-400">
                {lightbox.index + 1} / {lightbox.images.length}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel}
        inputMode={confirmState?.inputMode}
        onConfirm={(val) => {
          if (confirmState) void confirmState.onConfirm(val);
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
