'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  UserPlus,
  Shield,
  Users,
  Map,
  Trash2,
  KeyRound,
  Save,
  Plus,
  Upload,
  Bell,
  Check,
  XCircle,
  Link2,
  Send,
  Inbox,
  RefreshCw,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import {
  DEFAULT_PERMISSIONS,
  PERMISSION_LABELS,
  hasPermission,
} from '@/lib/permissions';
import { PlayerPicker } from '@/components/PlayerPicker';
import { CustomSelect } from '@/components/CustomSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type {
  AccessRequest,
  DiscordSettings,
  Formation,
  MapLayer,
  PermissionKey,
  Profession,
  Profile,
  Rank,
  RankPermissions,
} from '@/types/database';

interface AdminPanelProps {
  initialProfiles: Profile[];
  initialRanks: Rank[];
  initialFormations: Formation[];
  initialLayers: MapLayer[];
  initialAccessRequests?: AccessRequest[];
  initialDiscordSettings?: DiscordSettings | null;
  initialDefaultPermissions?: Partial<RankPermissions> | null;
  initialProfessions?: Profession[];
}

type AdminTab = 'accounts' | 'requests' | 'ranks' | 'formations' | 'layers' | 'discord';

export function AdminPanel({
  initialProfiles,
  initialRanks,
  initialFormations,
  initialLayers,
  initialAccessRequests = [],
  initialDiscordSettings = null,
  initialDefaultPermissions = null,
  initialProfessions = [],
}: AdminPanelProps) {
  const router = useRouter();
  const { profile: actor, refreshProfile } = useAuth();

  const canAccounts = hasPermission(actor, 'manage_accounts');
  const canRequests = hasPermission(actor, 'manage_access_requests') || canAccounts;
  const canDiscord = hasPermission(actor, 'manage_discord') || canAccounts;
  const canRanks = hasPermission(actor, 'manage_ranks');
  const canFormations = hasPermission(actor, 'manage_formations');
  const canLayers = hasPermission(actor, 'map_manage_layers');

  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [ranks, setRanks] = useState<Rank[]>(initialRanks);
  const [formations, setFormations] = useState<Formation[]>(initialFormations);
  const [layers, setLayers] = useState<MapLayer[]>(initialLayers);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>(initialAccessRequests);
  const [reqRankMap, setReqRankMap] = useState<Record<string, string>>({});
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const [refreshingReqs, setRefreshingReqs] = useState(false);

  const pendingRequestsCount = accessRequests.filter((r) => r.status === 'pending').length;

  const availableTabs: { id: AdminTab; label: string; icon: typeof Shield; allowed: boolean }[] = [
    { id: 'accounts', label: 'Аккаунты', icon: UserPlus, allowed: canAccounts },
    {
      id: 'requests',
      label: pendingRequestsCount > 0 ? `Заявки (${pendingRequestsCount})` : 'Заявки',
      icon: Inbox,
      allowed: canRequests,
    },
    { id: 'ranks', label: 'Звания и права', icon: Shield, allowed: canRanks },
    { id: 'formations', label: 'Формирования', icon: Users, allowed: canFormations },
    { id: 'layers', label: 'Карта сервера', icon: Map, allowed: canLayers },
    { id: 'discord', label: 'Discord', icon: Bell, allowed: canDiscord },
  ];

  const firstAllowed = availableTabs.find((t) => t.allowed)?.id ?? 'accounts';
  const [tab, setTab] = useState<AdminTab>(firstAllowed);

  async function refreshAccessRequests() {
    setRefreshingReqs(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('access_requests')
        .select('*')
        .order('created_at', { ascending: false });
      if (data) setAccessRequests(data as AccessRequest[]);
    } finally {
      setRefreshingReqs(false);
    }
  }

  useEffect(() => {
    if (canRequests) {
      void refreshAccessRequests();
    }
  }, [canRequests]);

  const [discordWebhookUrl, setDiscordWebhookUrl] = useState(
    initialDiscordSettings?.webhook_url ?? ''
  );
  const [discordRoleId, setDiscordRoleId] = useState(
    initialDiscordSettings?.command_role_id ?? ''
  );
  const [discordEnabled, setDiscordEnabled] = useState(
    initialDiscordSettings?.enabled ?? true
  );
  const [savingDiscord, setSavingDiscord] = useState(false);
  const [testingDiscord, setTestingDiscord] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    title: string;
    description?: string;
    confirmLabel?: string;
    inputMode?: { placeholder: string; type?: 'text' | 'password'; minLength?: number };
    onConfirm: (val?: string) => void;
  } | null>(null);

  const tabsContainerRef = useRef<HTMLDivElement | null>(null);
  const tabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [tabSlider, setTabSlider] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ready: boolean;
  }>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    ready: false,
  });

  useLayoutEffect(() => {
    function measure() {
      const container = tabsContainerRef.current;
      const activeBtn = tabBtnRefs.current[tab];
      if (!container || !activeBtn) return;
      const cRect = container.getBoundingClientRect();
      const aRect = activeBtn.getBoundingClientRect();
      if (aRect.width === 0) return;
      setTabSlider({
        left: aRect.left - cRect.left,
        top: aRect.top - cRect.top,
        width: aRect.width,
        height: aRect.height,
        ready: true,
      });
    }
    measure();
    const ro = tabsContainerRef.current ? new ResizeObserver(measure) : null;
    if (ro && tabsContainerRef.current) ro.observe(tabsContainerRef.current);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [tab]);

  const [accUsername, setAccUsername] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [accMcNick, setAccMcNick] = useState('');
  const [accCallsign, setAccCallsign] = useState('');
  const [accRankId, setAccRankId] = useState(initialRanks[initialRanks.length - 1]?.id ?? '');
  const [accFormationId, setAccFormationId] = useState('');
  const [accCommanderId, setAccCommanderId] = useState('');
  const [creatingAcc, setCreatingAcc] = useState(false);

  const [newRankName, setNewRankName] = useState('');
  const [newRankOrder, setNewRankOrder] = useState('20');
  const [newRankDesc, setNewRankDesc] = useState('');
  const [selectedRankId, setSelectedRankId] = useState<string>(initialRanks[0]?.id ?? '__unranked__');
  const [unrankedPermissions, setUnrankedPermissions] = useState<RankPermissions>({
    ...DEFAULT_PERMISSIONS,
    ...(initialDefaultPermissions ?? {}),
  });
  const [savingUnranked, setSavingUnranked] = useState(false);
  const [professions, setProfessions] = useState<Profession[]>(initialProfessions);
  const [newProfName, setNewProfName] = useState('');
  const [newProfDesc, setNewProfDesc] = useState('');

  const [newFormName, setNewFormName] = useState('');
  const [newFormMaxMembers, setNewFormMaxMembers] = useState('3');
  const [newFormDesc, setNewFormDesc] = useState('');
  const [newFormLeaderId, setNewFormLeaderId] = useState('');
  const [uploadingLayerId, setUploadingLayerId] = useState<string | null>(null);

  function showNotice(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(null), 4000);
  }

  async function handleReviewAccessRequest(
    reqItem: AccessRequest,
    action: 'approve' | 'reject',
    reviewComment = ''
  ) {
    setProcessingReqId(reqItem.id);
    try {
      const chosenRankId =
        reqRankMap[reqItem.id] ?? ranks[ranks.length - 1]?.id ?? '';
      const res = await fetch('/api/access-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: reqItem.id,
          action,
          rank_id: chosenRankId || null,
          review_comment: reviewComment,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(`Ошибка: ${data.error || 'не удалось обработать заявку'}`);
        return;
      }
      setAccessRequests((prev) =>
        prev.map((r) =>
          r.id === reqItem.id
            ? { ...r, status: action === 'approve' ? 'approved' : 'rejected', review_comment: reviewComment }
            : r
        )
      );
      if (action === 'approve') {
        const supabase = createClient();
        const { data: freshProfiles } = await supabase
          .from('profiles')
          .select('*, rank:ranks(*), formation:formations!profiles_formation_id_fkey(*)')
          .order('joined_at', { ascending: false });
        if (freshProfiles) setProfiles(freshProfiles as Profile[]);
      }
      showNotice(
        action === 'approve'
          ? `Заявка «${reqItem.minecraft_nick}» одобрена, доступ открыт.`
          : `Заявка «${reqItem.minecraft_nick}» отклонена.`
      );
      router.refresh();
    } finally {
      setProcessingReqId(null);
    }
  }

  function handleSetDiscordId(p: Profile) {
    setDialog({
      title: `Discord ID для ${p.minecraft_nick}`,
      description: 'Вставьте числовой Discord User ID (ПКМ по профилю в Discord → Копировать ID). Оставьте пустым, чтобы отвязать.',
      confirmLabel: 'Сохранить',
      inputMode: {
        placeholder: p.discord_id || '123456789012345678',
        type: 'text',
        minLength: 0,
      },
      onConfirm: async (val) => {
        setDialog(null);
        const clean = (val ?? '').trim();
        const supabase = createClient();
        const { error } = await supabase
          .from('profiles')
          .update({ discord_id: clean })
          .eq('id', p.id);
        if (error) {
          showNotice(`Ошибка: ${error.message}`);
          return;
        }
        setProfiles((prev) =>
          prev.map((item) => (item.id === p.id ? { ...item, discord_id: clean } : item))
        );
        showNotice(clean ? `Discord ID привязан к ${p.minecraft_nick}.` : `Discord ID отвязан.`);
        router.refresh();
      },
    });
  }

  async function handleSaveDiscordSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingDiscord(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('discord_settings')
        .upsert(
          {
            id: 1,
            webhook_url: discordWebhookUrl.trim(),
            command_role_id: discordRoleId.trim(),
            enabled: discordEnabled,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      if (error) {
        showNotice(`Ошибка: ${error.message}`);
      } else {
        showNotice('Настройки Discord сохранены.');
      }
    } finally {
      setSavingDiscord(false);
    }
  }

  async function handleTestDiscordWebhook() {
    setTestingDiscord(true);
    try {
      const res = await fetch('/api/discord/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'test' }),
      });
      const data = await res.json();
      if (data.sent) {
        showNotice('Тестовое уведомление отправлено в Discord.');
      } else {
        showNotice(data.error || 'Webhook не настроен или уведомления выключены.');
      }
    } finally {
      setTestingDiscord(false);
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseConfigured()) {
      showNotice('Демо-режим: подключите Supabase для создания реальных аккаунтов.');
      return;
    }
    setCreatingAcc(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: accUsername,
          password: accPassword,
          minecraft_nick: accMcNick,
          callsign: accCallsign,
          rank_id: accRankId || null,
          formation_id: accFormationId || null,
          commander_id: accCommanderId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotice(data.error || 'Ошибка создания аккаунта');
        return;
      }
      setProfiles((prev) => [data.profile as Profile, ...prev]);
      showNotice(`Аккаунт создан: ${accUsername.trim().toLowerCase()}`);
      setAccUsername('');
      setAccPassword('');
      setAccMcNick('');
      setAccCallsign('');
      router.refresh();
    } finally {
      setCreatingAcc(false);
    }
  }

  function handleResetPassword(p: Profile) {
    setDialog({
      title: `Сброс пароля для @${p.username}`,
      description: `Укажите новый пароль для бойца ${p.minecraft_nick} (минимум 6 символов).`,
      confirmLabel: 'Обновить пароль',
      inputMode: { placeholder: 'Новый пароль (от 6 символов)', type: 'text', minLength: 6 },
      onConfirm: async (newPass) => {
        setDialog(null);
        if (!newPass || newPass.length < 6) return;
        const res = await fetch('/api/admin/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: p.id, new_password: newPass }),
        });
        if (res.ok) showNotice(`Пароль для @${p.username} обновлён.`);
        else showNotice('Не удалось обновить пароль.');
      },
    });
  }

  function handleDeleteAccount(p: Profile) {
    setDialog({
      title: `Удалить аккаунт @${p.username}?`,
      description: `Личное дело бойца ${p.minecraft_nick} и доступ к порталу будут удалены безвозвратно.`,
      confirmLabel: 'Удалить',
      onConfirm: async () => {
        setDialog(null);
        const res = await fetch(`/api/admin/users?id=${encodeURIComponent(p.id)}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          setProfiles((prev) => prev.filter((item) => item.id !== p.id));
          showNotice(`Аккаунт @${p.username} удалён.`);
        }
      },
    });
  }

  function updateLocalRank(id: string, patch: Partial<Rank>) {
    setRanks((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function toggleRankPermission(rank: Rank, key: PermissionKey) {
    const updated: RankPermissions = {
      ...DEFAULT_PERMISSIONS,
      ...rank.permissions,
      [key]: !rank.permissions?.[key],
    };
    updateLocalRank(rank.id, { permissions: updated });
  }

  async function handleSaveRank(rank: Rank) {
    const supabase = createClient();
    const { error } = await supabase
      .from('ranks')
      .update({
        name: rank.name,
        rank_order: rank.rank_order,
        badge_color: rank.badge_color,
        description: rank.description,
        permissions: rank.permissions,
      })
      .eq('id', rank.id);
    if (error) {
      showNotice(`Ошибка сохранения: ${error.message}`);
      return;
    }
    await refreshProfile();
    showNotice(`Звание «${rank.name}» и права всех бойцов с этим званием обновлены.`);
    router.refresh();
  }

  async function handleCreateRank(e: React.FormEvent) {
    e.preventDefault();
    if (!newRankName.trim()) return;
    if (!isSupabaseConfigured()) {
      setRanks((prev) =>
        [
          ...prev,
          {
            id: `demo-rank-${Date.now()}`,
            name: newRankName.trim(),
            rank_order: parseInt(newRankOrder, 10) || 10,
            badge_color: '#ffffff',
            description: newRankDesc.trim(),
            permissions: DEFAULT_PERMISSIONS,
            created_at: new Date().toISOString(),
          },
        ].sort((a, b) => b.rank_order - a.rank_order)
      );
      setNewRankName('');
      setNewRankDesc('');
      return;
    }
    const supabase = createClient();
    const { data } = await supabase
      .from('ranks')
      .insert({
        name: newRankName.trim(),
        rank_order: parseInt(newRankOrder, 10) || 10,
        badge_color: '#ffffff',
        description: newRankDesc.trim(),
        permissions: DEFAULT_PERMISSIONS,
      })
      .select('*')
      .single();
    if (data) {
      setRanks((prev) =>
        [...prev, data as Rank].sort((a, b) => b.rank_order - a.rank_order)
      );
      setNewRankName('');
      setNewRankDesc('');
    }
  }

  async function handleCreateProfession(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newProfName.trim();
    if (!cleanName) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from('professions')
      .insert({
        name: cleanName,
        description: newProfDesc.trim(),
      })
      .select('*')
      .single();
    if (error) {
      showNotice(`Ошибка: ${error.message}`);
      return;
    }
    if (data) {
      setProfessions((prev) =>
        [...prev, data as Profession].sort((a, b) => a.name.localeCompare(b.name))
      );
      setNewProfName('');
      setNewProfDesc('');
      showNotice(`Профессия «${cleanName}» добавлена.`);
      router.refresh();
    }
  }

  function handleDeleteProfession(pr: Profession) {
    setDialog({
      title: `Удалить профессию «${pr.name}»?`,
      description: 'Профессия исчезнет из списка выбора при редактировании личных дел.',
      confirmLabel: 'Удалить',
      onConfirm: async () => {
        setDialog(null);
        const supabase = createClient();
        const { error } = await supabase.from('professions').delete().eq('id', pr.id);
        if (!error) {
          setProfessions((prev) => prev.filter((item) => item.id !== pr.id));
          showNotice(`Профессия «${pr.name}» удалена.`);
          router.refresh();
        }
      },
    });
  }

  function handleDeleteRank(rank: Rank) {
    setDialog({
      title: `Удалить звание «${rank.name}»?`,
      description: 'У бойцов с этим званием поле звания станет пустым.',
      confirmLabel: 'Удалить',
      onConfirm: async () => {
        setDialog(null);
        const supabase = createClient();
        const { error } = await supabase.from('ranks').delete().eq('id', rank.id);
        if (!error) {
          setRanks((prev) => prev.filter((r) => r.id !== rank.id));
          showNotice(`Звание «${rank.name}» удалено.`);
        }
      },
    });
  }

  async function handleCreateFormation(e: React.FormEvent) {
    e.preventDefault();
    if (!newFormName.trim()) return;
    const maxMembers = Math.max(1, parseInt(newFormMaxMembers, 10) || 3);
    if (!isSupabaseConfigured()) {
      setFormations((prev) => [
        ...prev,
        {
          id: `demo-form-${Date.now()}`,
          name: newFormName.trim(),
          max_members: maxMembers,
          description: newFormDesc.trim(),
          parent_formation_id: null,
          created_at: new Date().toISOString(),
        },
      ]);
      setNewFormName('');
      setNewFormMaxMembers('3');
      setNewFormDesc('');
      return;
    }
    const supabase = createClient();
    const { data } = await supabase
      .from('formations')
      .insert({
        name: newFormName.trim(),
        max_members: maxMembers,
        description: newFormDesc.trim(),
        leader_id: newFormLeaderId || null,
      })
      .select('*')
      .single();
    if (data) {
      setFormations((prev) => [...prev, data as Formation]);
      setNewFormName('');
      setNewFormMaxMembers('3');
      setNewFormDesc('');
      setNewFormLeaderId('');
      router.refresh();
    }
  }

  async function handleUpdateFormationLeader(f: Formation, leaderId: string) {
    const nextLeader = leaderId || null;
    const supabase = createClient();
    const { error } = await supabase
      .from('formations')
      .update({ leader_id: nextLeader })
      .eq('id', f.id);
    if (error) {
      showNotice(`Ошибка: ${error.message}`);
      return;
    }
    setFormations((prev) =>
      prev.map((item) => (item.id === f.id ? { ...item, leader_id: nextLeader } : item))
    );
    const leaderProfile = profiles.find((p) => p.id === nextLeader);
    showNotice(
      leaderProfile
        ? `Главой «${f.name}» назначен ${leaderProfile.minecraft_nick}.`
        : `Глава формирования «${f.name}» снят.`
    );
    router.refresh();
  }

  function handleDeleteFormation(f: Formation) {
    setDialog({
      title: `Удалить формирование «${f.name}»?`,
      description: 'Бойцы останутся в реестре, но будут откреплены от этого формирования.',
      confirmLabel: 'Удалить',
      onConfirm: async () => {
        setDialog(null);
        const supabase = createClient();
        const { error } = await supabase.from('formations').delete().eq('id', f.id);
        if (!error) {
          setFormations((prev) => prev.filter((item) => item.id !== f.id));
          showNotice(`Формирование «${f.name}» удалено.`);
          router.refresh();
        }
      },
    });
  }

  function updateLocalLayer(id: string, patch: Partial<MapLayer>) {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  async function handleUploadLayerImage(layerId: string, file: File) {
    if (!isSupabaseConfigured()) {
      updateLocalLayer(layerId, { image_url: URL.createObjectURL(file) });
      return;
    }
    setUploadingLayerId(layerId);
    try {
      const supabase = createClient();
      const ext = file.name.split('.').pop() || 'png';
      const path = `maps/${layerId}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from('knr-media')
        .upload(path, file, { upsert: true });
      if (!error) {
        const { data: pub } = supabase.storage.from('knr-media').getPublicUrl(path);
        updateLocalLayer(layerId, { image_url: pub.publicUrl });
      }
    } finally {
      setUploadingLayerId(null);
    }
  }

  async function handleSaveLayer(layer: MapLayer) {
    if (!isSupabaseConfigured()) {
      showNotice(`Слой «${layer.display_name}» обновлён в демо-режиме.`);
      return;
    }
    const supabase = createClient();
    const { error } = await supabase
      .from('map_layers')
      .update({
        image_url: layer.image_url,
        min_x: layer.min_x,
        max_x: layer.max_x,
        min_z: layer.min_z,
        max_z: layer.max_z,
        updated_at: new Date().toISOString(),
      })
      .eq('id', layer.id);
    if (!error) {
      showNotice(`Слой «${layer.display_name}» сохранён.`);
      router.refresh();
    }
  }

  if (!canAccounts && !canRequests && !canDiscord && !canRanks && !canFormations && !canLayers) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="panel p-8 text-center space-y-2">
          <h1 className="text-lg font-medium text-white">Доступ ограничен</h1>
          <p className="text-xs font-mono text-neutral-400">
            Ваше звание не имеет административных прав Органа управления.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="space-y-1.5">
        <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-neutral-500">
          Орган управления
        </div>
        <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
          Панель управления
        </h1>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/20 text-xs font-mono text-white">
          {notice}
        </div>
      )}

      {/* Pill Tabs with Smooth Sliding Indicator */}
      <div
        ref={tabsContainerRef}
        className="relative inline-flex flex-wrap gap-1 p-1.5 rounded-full bg-white/[0.04] border border-white/[0.08]"
      >
        {tabSlider.ready && (
          <span
            aria-hidden="true"
            style={{
              transform: `translate(${tabSlider.left}px, ${tabSlider.top}px)`,
              width: `${tabSlider.width}px`,
              height: `${tabSlider.height}px`,
            }}
            className="absolute left-0 top-0 rounded-full bg-white transition-[transform,width,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
          />
        )}
        {availableTabs
          .filter((t) => t.allowed)
          .map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                ref={(el) => {
                  tabBtnRefs.current[t.id] = el;
                }}
                onClick={() => setTab(t.id)}
                className={`relative z-10 px-4 py-1.5 rounded-full text-xs font-medium flex items-center gap-2 transition-colors duration-200 cursor-pointer ${
                  active ? 'text-black' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
      </div>

      {/* TAB 1: ACCOUNTS */}
      {tab === 'accounts' && canAccounts && (
        <div className="space-y-6">
          <form onSubmit={handleCreateAccount} className="panel p-6 space-y-4">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              Выдача нового аккаунта
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={accUsername}
                onChange={(e) => setAccUsername(e.target.value)}
                placeholder="Логин *"
                className="tactical-input font-mono"
              />
              <input
                type="text"
                required
                minLength={6}
                value={accPassword}
                onChange={(e) => setAccPassword(e.target.value)}
                placeholder="Пароль *"
                className="tactical-input font-mono"
              />
              <input
                type="text"
                required
                value={accMcNick}
                onChange={(e) => setAccMcNick(e.target.value)}
                placeholder="Ник Minecraft *"
                className="tactical-input font-mono"
              />
              <input
                type="text"
                value={accCallsign}
                onChange={(e) => setAccCallsign(e.target.value)}
                placeholder="Позывной"
                className="tactical-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <CustomSelect
                value={accRankId}
                onChange={setAccRankId}
                placeholder="Начальное звание"
                options={[
                  { value: '', label: 'Без звания' },
                  ...ranks.map((r) => ({
                    value: r.id,
                    label: r.name,
                    sublabel: `ранг ${r.rank_order}`,
                  })),
                ]}
              />
              <CustomSelect
                value={accFormationId}
                onChange={setAccFormationId}
                placeholder="Формирование"
                searchable
                options={[
                  { value: '', label: 'Без формирования' },
                  ...formations.map((f) => ({
                    value: f.id,
                    label: f.name,
                    sublabel: `до ${f.max_members} бойцов`,
                  })),
                ]}
              />
              <PlayerPicker
                players={profiles}
                value={accCommanderId}
                onChange={setAccCommanderId}
                placeholder="Непосредственный командир"
                emptyLabel="Без командира"
              />
            </div>

            <button
              type="submit"
              disabled={creatingAcc}
              className="btn-primary px-5 py-2.5 text-xs disabled:opacity-40 cursor-pointer"
            >
              {creatingAcc ? 'Создание...' : 'Создать аккаунт'}
            </button>
          </form>

          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-500">
                    <th className="py-3.5 px-5">Логин</th>
                    <th className="py-3.5 px-5">Ник Minecraft</th>
                    <th className="py-3.5 px-5">Звание</th>
                    <th className="py-3.5 px-5">Discord ID</th>
                    <th className="py-3.5 px-5 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {profiles.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 font-mono text-neutral-200">@{p.username}</td>
                      <td className="py-3.5 px-5 text-white font-medium">{p.minecraft_nick}</td>
                      <td className="py-3.5 px-5 font-mono text-neutral-400">
                        {p.rank?.name || '—'}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-neutral-400">
                        {p.discord_id ? (
                          <span className="text-neutral-200">{p.discord_id}</span>
                        ) : (
                          <span className="text-neutral-600">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSetDiscordId(p)}
                          className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono cursor-pointer"
                        >
                          <Link2 className="w-3 h-3" /> Discord
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetPassword(p)}
                          className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" /> Пароль
                        </button>
                        {p.id !== actor?.id && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(p)}
                            className="btn-secondary inline-flex items-center p-1.5 text-neutral-400 hover:text-white cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: RANKS */}
      {tab === 'ranks' && canRanks && (() => {
        const allPermKeys = Object.keys(PERMISSION_LABELS) as PermissionKey[];
        const permGroups: { title: string; keys: PermissionKey[] }[] = [
          {
            title: 'Карта',
            keys: [
              'map_place_own',
              'map_ping',
              'map_draw',
              'map_manage_plans',
              'map_moderate_all',
              'map_see_classified',
              'map_manage_layers',
            ],
          },
          {
            title: 'Техника и гранты',
            keys: ['transport_manage', 'transport_approve', 'grants_approve', 'grants_delete'],
          },
          {
            title: 'Личный состав',
            keys: [
              'personnel_promote',
              'personnel_awards',
              'personnel_edit_notes',
              'manage_formations',
            ],
          },
          {
            title: 'Управление ОГ',
            keys: [
              'manage_ranks',
              'manage_accounts',
              'manage_access_requests',
              'manage_discord',
            ],
          },
        ];

        const isUnrankedSelected = selectedRankId === '__unranked__';
        const activeRank = isUnrankedSelected
          ? null
          : ranks.find((r) => r.id === selectedRankId) ?? ranks[0] ?? null;
        const unrankedCount = allPermKeys.filter((k) => Boolean(unrankedPermissions[k])).length;
        const activeCount = isUnrankedSelected
          ? unrankedCount
          : activeRank
          ? allPermKeys.filter((k) => Boolean(activeRank.permissions?.[k])).length
          : 0;

        const setAllPerms = (rank: Rank, enabled: boolean) => {
          const nextPerms: RankPermissions = { ...DEFAULT_PERMISSIONS };
          for (const k of allPermKeys) nextPerms[k] = enabled;
          updateLocalRank(rank.id, { permissions: nextPerms });
        };

        const setAllUnrankedPerms = (enabled: boolean) => {
          const nextPerms: RankPermissions = { ...DEFAULT_PERMISSIONS };
          for (const k of allPermKeys) nextPerms[k] = enabled;
          setUnrankedPermissions(nextPerms);
        };

        const handleSaveUnranked = async () => {
          setSavingUnranked(true);
          try {
            const supabase = createClient();
            const { error } = await supabase
              .from('default_rank_settings')
              .upsert(
                {
                  id: 1,
                  permissions: unrankedPermissions,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'id' }
              );
            if (error) {
              showNotice(`Ошибка сохранения: ${error.message}`);
              return;
            }
            await refreshProfile();
            showNotice('Права доступа для игроков «Без звания» сохранены.');
            router.refresh();
          } finally {
            setSavingUnranked(false);
          }
        };

        return (
          <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Ranks List + Unranked + Create Rank */}
            <div className="lg:col-span-4 space-y-4">
              <div className="panel p-4 space-y-2">
                <div className="flex items-center justify-between px-1 pb-2 border-b border-white/[0.08]">
                  <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-400">
                    Звания КНР
                  </span>
                  <span className="text-[10px] font-mono text-neutral-500">
                    {ranks.length} шт.
                  </span>
                </div>

                <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                  {ranks.map((r) => {
                    const isSelected = !isUnrankedSelected && activeRank?.id === r.id;
                    const count = allPermKeys.filter((k) => Boolean(r.permissions?.[k])).length;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRankId(r.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.02] text-white border-white/[0.07] hover:border-white/25'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{r.name}</div>
                          <div
                            className={`text-[10px] font-mono mt-0.5 ${
                              isSelected ? 'text-black/65' : 'text-neutral-500'
                            }`}
                          >
                            Ранг {r.rank_order}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono shrink-0 ${
                            isSelected
                              ? 'bg-black/10 text-black font-semibold'
                              : 'bg-white/[0.05] text-neutral-400'
                          }`}
                        >
                          {count}/{allPermKeys.length}
                        </span>
                      </button>
                    );
                  })}

                  {/* Special Default Unranked Permissions Item */}
                  <button
                    type="button"
                    onClick={() => setSelectedRankId('__unranked__')}
                    className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 mt-2 ${
                      isUnrankedSelected
                        ? 'bg-white text-black border-white'
                        : 'bg-white/[0.03] text-neutral-200 border-dashed border-white/20 hover:border-white/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">Без звания</div>
                      <div
                        className={`text-[10px] font-mono mt-0.5 ${
                          isUnrankedSelected ? 'text-black/65' : 'text-neutral-500'
                        }`}
                      >
                        Права по умолчанию
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono shrink-0 ${
                        isUnrankedSelected
                          ? 'bg-black/10 text-black font-semibold'
                          : 'bg-white/[0.05] text-neutral-400'
                      }`}
                    >
                      {unrankedCount}/{allPermKeys.length}
                    </span>
                  </button>
                </div>
              </div>

              <form onSubmit={handleCreateRank} className="panel p-4 space-y-3">
                <h2 className="text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-400">
                  Добавить звание
                </h2>
                <input
                  type="text"
                  required
                  value={newRankName}
                  onChange={(e) => setNewRankName(e.target.value)}
                  placeholder="Название звания"
                  className="tactical-input w-full text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    required
                    value={newRankOrder}
                    onChange={(e) => setNewRankOrder(e.target.value)}
                    placeholder="Ранг"
                    className="tactical-input w-full font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="btn-primary px-3 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Создать
                  </button>
                </div>
                <input
                  type="text"
                  value={newRankDesc}
                  onChange={(e) => setNewRankDesc(e.target.value)}
                  placeholder="Краткое описание"
                  className="tactical-input w-full text-xs"
                />
              </form>
            </div>

            {/* Right Column: Selected Rank or Unranked Permissions Matrix */}
            <div className="lg:col-span-8">
              {isUnrankedSelected ? (
                <div className="panel p-6 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
                    <div>
                      <h3 className="text-base font-medium text-white">Игроки «Без звания»</h3>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Эти права применяются автоматически ко всем бойцам, которым ещё не назначено
                        основное звание.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingUnranked}
                      onClick={() => void handleSaveUnranked()}
                      className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />{' '}
                      {savingUnranked ? 'Сохранение...' : 'Сохранить'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-mono text-neutral-400">
                      Активных прав: <span className="text-white">{activeCount}</span> /{' '}
                      {allPermKeys.length}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAllUnrankedPerms(true)}
                        className="btn-secondary px-3 py-1 text-[11px] font-mono cursor-pointer"
                      >
                        Включить все
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllUnrankedPerms(false)}
                        className="btn-secondary px-3 py-1 text-[11px] font-mono cursor-pointer"
                      >
                        Сбросить все
                      </button>
                    </div>
                  </div>

                  <div className="space-y-5">
                    {permGroups.map((group) => (
                      <div key={group.title} className="space-y-2.5">
                        <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
                          {group.title}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {group.keys.map((key) => {
                            const checked = Boolean(unrankedPermissions[key]);
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() =>
                                  setUnrankedPermissions((prev) => ({
                                    ...prev,
                                    [key]: !prev[key],
                                  }))
                                }
                                className={`text-left flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-all cursor-pointer ${
                                  checked
                                    ? 'bg-white/[0.06] border-white/25'
                                    : 'bg-white/[0.015] border-white/[0.06] hover:border-white/15'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-white">
                                    {PERMISSION_LABELS[key].label}
                                  </div>
                                  <div className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                                    {PERMISSION_LABELS[key].hint}
                                  </div>
                                </div>
                                <span
                                  className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                                    checked
                                      ? 'bg-white justify-end'
                                      : 'bg-white/[0.1] justify-start'
                                  }`}
                                >
                                  <span
                                    className={`w-4 h-4 rounded-full transition-colors ${
                                      checked ? 'bg-black' : 'bg-neutral-500'
                                    }`}
                                  />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : !activeRank ? (
                <div className="panel p-10 text-center text-xs font-mono text-neutral-500">
                  Выберите или создайте звание слева.
                </div>
              ) : (
                <div className="panel p-6 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.08]">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500 mb-1">
                          Название звания
                        </label>
                        <input
                          type="text"
                          value={activeRank.name}
                          onChange={(e) =>
                            updateLocalRank(activeRank.id, { name: e.target.value })
                          }
                          className="tactical-input w-full font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500 mb-1">
                          Уровень ранга
                        </label>
                        <input
                          type="number"
                          value={activeRank.rank_order}
                          onChange={(e) =>
                            updateLocalRank(activeRank.id, {
                              rank_order: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="tactical-input w-full font-mono text-center"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSaveRank(activeRank)}
                        className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Сохранить
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRank(activeRank)}
                        title="Удалить звание"
                        className="btn-secondary p-2 text-neutral-400 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Quick Bulk Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-mono text-neutral-400">
                      Активных прав: <span className="text-white">{activeCount}</span> /{' '}
                      {allPermKeys.length}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAllPerms(activeRank, true)}
                        className="btn-secondary px-3 py-1 text-[11px] font-mono cursor-pointer"
                      >
                        Включить все
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllPerms(activeRank, false)}
                        className="btn-secondary px-3 py-1 text-[11px] font-mono cursor-pointer"
                      >
                        Сбросить все
                      </button>
                    </div>
                  </div>

                  {/* Grouped Toggle Switches */}
                  <div className="space-y-5">
                    {permGroups.map((group) => (
                      <div key={group.title} className="space-y-2.5">
                        <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
                          {group.title}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {group.keys.map((key) => {
                            const checked = Boolean(activeRank.permissions?.[key]);
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => toggleRankPermission(activeRank, key)}
                                className={`text-left flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-all cursor-pointer ${
                                  checked
                                    ? 'bg-white/[0.06] border-white/25'
                                    : 'bg-white/[0.015] border-white/[0.06] hover:border-white/15'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-white">
                                    {PERMISSION_LABELS[key].label}
                                  </div>
                                  <div className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                                    {PERMISSION_LABELS[key].hint}
                                  </div>
                                </div>
                                <span
                                  className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                                    checked
                                      ? 'bg-white justify-end'
                                      : 'bg-white/[0.1] justify-start'
                                  }`}
                                >
                                  <span
                                    className={`w-4 h-4 rounded-full transition-colors ${
                                      checked ? 'bg-black' : 'bg-neutral-500'
                                    }`}
                                  />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Professions (visual-only roles, no permissions) */}
          <div className="panel p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
              <div>
                <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-white">
                  Профессии
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Визуальные профессии для личных дел и состава (без прав доступа).
                </p>
              </div>
              <span className="mono-pill text-[10px]">{professions.length} шт.</span>
            </div>

            <form
              onSubmit={handleCreateProfession}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                type="text"
                required
                value={newProfName}
                onChange={(e) => setNewProfName(e.target.value)}
                placeholder="Название профессии"
                className="tactical-input text-xs"
              />
              <input
                type="text"
                value={newProfDesc}
                onChange={(e) => setNewProfDesc(e.target.value)}
                placeholder="Краткое описание"
                className="tactical-input text-xs"
              />
              <button
                type="submit"
                className="btn-primary px-4 py-2 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Добавить профессию
              </button>
            </form>

            {professions.length === 0 ? (
              <div className="text-xs font-mono text-neutral-500 py-4 text-center">
                Профессии пока не созданы.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {professions.map((pr) => (
                  <div
                    key={pr.id}
                    className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.07] flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{pr.name}</div>
                      {pr.description && (
                        <div className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                          {pr.description}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteProfession(pr)}
                      title="Удалить профессию"
                      className="btn-secondary p-1.5 text-neutral-400 hover:text-white shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        );
      })()}

      {/* TAB 3: FORMATIONS */}
      {tab === 'formations' && canFormations && (
        <div className="space-y-6">
          <form onSubmit={handleCreateFormation} className="panel p-6 space-y-3">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-neutral-400">
              Новое воинское формирование
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                required
                value={newFormName}
                onChange={(e) => setNewFormName(e.target.value)}
                placeholder="Название формирования"
                className="tactical-input"
              />
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={newFormMaxMembers}
                  onChange={(e) => setNewFormMaxMembers(e.target.value)}
                  placeholder="Кол-во бойцов"
                  className="tactical-input w-full font-mono pr-20"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-neutral-500 pointer-events-none">
                  бойцов
                </span>
              </div>
              <PlayerPicker
                players={profiles}
                value={newFormLeaderId}
                onChange={setNewFormLeaderId}
                placeholder="Глава формирования"
                emptyLabel="Без главы"
              />
              <input
                type="text"
                value={newFormDesc}
                onChange={(e) => setNewFormDesc(e.target.value)}
                placeholder="Назначение"
                className="tactical-input"
              />
              <button
                type="submit"
                className="btn-primary px-4 py-2 text-xs cursor-pointer"
              >
                Создать
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {formations.map((f) => {
              const memberCount = profiles.filter((p) => p.formation_id === f.id).length;
              return (
                <div
                  key={f.id}
                  className="panel p-5 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="mono-pill text-[10px]">
                        Состав: {memberCount} / {f.max_members} бойцов
                      </span>
                      <div className="text-base font-medium text-white mt-2">{f.name}</div>
                      {f.description && (
                        <p className="text-xs text-neutral-400 mt-1">{f.description}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFormation(f)}
                      className="btn-secondary p-2 text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.07]">
                    <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-500 mb-1.5">
                      Глава формирования
                    </label>
                    <PlayerPicker
                      players={profiles}
                      value={f.leader_id ?? ''}
                      onChange={(val) => void handleUpdateFormationLeader(f, val)}
                      placeholder="Назначить главу"
                      emptyLabel="Не назначен"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: MAP LAYERS */}
      {tab === 'layers' && canLayers && (
        <div className="space-y-4">
          {layers.map((layer) => (
            <div key={layer.id} className="panel p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-500">
                    {layer.dimension}
                  </span>
                  <h3 className="text-base font-medium text-white">{layer.display_name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveLayer(layer)}
                  className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Сохранить калибровку
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={layer.image_url || ''}
                  onChange={(e) => updateLocalLayer(layer.id, { image_url: e.target.value })}
                  placeholder="URL изображения карты или загрузите файл →"
                  className="tactical-input flex-1 font-mono text-xs"
                />
                <label className="btn-secondary px-4 py-2 text-xs font-mono inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingLayerId === layer.id ? 'Загрузка...' : 'Загрузить'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadLayerImage(layer.id, f);
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-500 mb-1">
                    Min X
                  </label>
                  <input
                    type="number"
                    value={layer.min_x}
                    onChange={(e) =>
                      updateLocalLayer(layer.id, { min_x: parseInt(e.target.value, 10) || 0 })
                    }
                    className="tactical-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-500 mb-1">
                    Max X
                  </label>
                  <input
                    type="number"
                    value={layer.max_x}
                    onChange={(e) =>
                      updateLocalLayer(layer.id, { max_x: parseInt(e.target.value, 10) || 0 })
                    }
                    className="tactical-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-500 mb-1">
                    Min Z
                  </label>
                  <input
                    type="number"
                    value={layer.min_z}
                    onChange={(e) =>
                      updateLocalLayer(layer.id, { min_z: parseInt(e.target.value, 10) || 0 })
                    }
                    className="tactical-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-neutral-500 mb-1">
                    Max Z
                  </label>
                  <input
                    type="number"
                    value={layer.max_z}
                    onChange={(e) =>
                      updateLocalLayer(layer.id, { max_z: parseInt(e.target.value, 10) || 0 })
                    }
                    className="tactical-input w-full font-mono"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {/* TAB 1.5: DISCORD ACCESS REQUESTS */}
      {tab === 'requests' && canRequests && (
        <div className="space-y-6">
          <div className="panel p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-white">
                  Заявки на доступ через Discord
                </h2>
                <p className="text-xs text-neutral-500 mt-1">
                  Новые игроки после входа через Discord попадают сюда до одобрения командованием.
                </p>
              </div>
              <button
                type="button"
                disabled={refreshingReqs}
                onClick={() => void refreshAccessRequests()}
                className="btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingReqs ? 'animate-spin' : ''}`} />
                Обновить
              </button>
            </div>

            {accessRequests.filter((r) => r.status === 'pending').length === 0 ? (
              <div className="p-8 rounded-xl bg-white/[0.02] border border-white/[0.07] text-center text-xs font-mono text-neutral-500">
                Ожидающих заявок пока нет.
              </div>
            ) : (
              <div className="space-y-3">
                {accessRequests
                  .filter((r) => r.status === 'pending')
                  .map((reqItem) => {
                    const selectedRankId =
                      reqRankMap[reqItem.id] ?? ranks[ranks.length - 1]?.id ?? '';
                    const busy = processingReqId === reqItem.id;
                    return (
                      <div
                        key={reqItem.id}
                        className="p-4 rounded-xl bg-white/[0.025] border border-white/[0.1] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {reqItem.discord_avatar && (
                            <img
                              src={reqItem.discord_avatar}
                              alt={reqItem.discord_username}
                              className="w-9 h-9 rounded-full border border-white/15 shrink-0"
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-white">
                                {reqItem.minecraft_nick}
                              </span>
                              {reqItem.callsign && (
                                <span className="mono-pill text-[10px]">{reqItem.callsign}</span>
                              )}
                              <span className="text-xs font-mono text-neutral-400">
                                Discord: {reqItem.discord_username || reqItem.discord_id || '—'}
                              </span>
                            </div>
                            {reqItem.comment && (
                              <p className="text-xs text-neutral-400">{reqItem.comment}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <div className="w-48">
                            <CustomSelect
                              value={selectedRankId}
                              onChange={(val) =>
                                setReqRankMap((prev) => ({ ...prev, [reqItem.id]: val }))
                              }
                              placeholder="Начальное звание"
                              options={[
                                { value: '', label: 'Без звания' },
                                ...ranks.map((r) => ({
                                  value: r.id,
                                  label: r.name,
                                  sublabel: `ранг ${r.rank_order}`,
                                })),
                              ]}
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewAccessRequest(reqItem, 'approve')}
                            className="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Одобрить
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setDialog({
                                title: `Отклонить заявку «${reqItem.minecraft_nick}»?`,
                                description: 'Укажите причину отклонения.',
                                confirmLabel: 'Отклонить',
                                inputMode: { placeholder: 'Причина отклонения', minLength: 1 },
                                onConfirm: (reason) => {
                                  setDialog(null);
                                  void handleReviewAccessRequest(reqItem, 'reject', reason ?? '');
                                },
                              })
                            }
                            className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Отклонить
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {accessRequests.filter((r) => r.status !== 'pending').length > 0 && (
            <div className="panel p-6 space-y-3">
              <h3 className="text-[10px] font-mono uppercase tracking-[0.16em] text-neutral-500">
                История рассмотренных заявок
              </h3>
              <div className="space-y-2">
                {accessRequests
                  .filter((r) => r.status !== 'pending')
                  .slice(0, 20)
                  .map((r) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-white font-medium">{r.minecraft_nick}</span>
                        <span className="font-mono text-neutral-500">
                          ({r.discord_username || r.discord_id || 'Discord'})
                        </span>
                        {r.review_comment && (
                          <span className="text-neutral-400">— {r.review_comment}</span>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono ${
                          r.status === 'approved'
                            ? 'bg-white text-black font-semibold'
                            : 'bg-white/[0.05] text-neutral-500 border border-white/10'
                        }`}
                      >
                        {r.status === 'approved' ? 'Одобрена' : 'Отклонена'}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: DISCORD WEBHOOK & MENTIONS */}
      {tab === 'discord' && canDiscord && (
        <form onSubmit={handleSaveDiscordSettings} className="panel p-6 space-y-5 max-w-2xl">
          <div className="space-y-1">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.16em] text-white">
              Уведомления и упоминания в Discord
            </h2>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Сайт автоматически отправляет уведомления и пингует бойцов или командование при
              заявках на доступ, технику, гранты, повышениях, наградах и выговорах.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                Discord Webhook URL
              </label>
              <input
                type="url"
                value={discordWebhookUrl}
                onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="tactical-input w-full font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1.5">
                ID роли командования для пинга
              </label>
              <input
                type="text"
                value={discordRoleId}
                onChange={(e) => setDiscordRoleId(e.target.value)}
                placeholder="123456789012345678"
                className="tactical-input w-full font-mono text-xs"
              />
            </div>

            <button
              type="button"
              onClick={() => setDiscordEnabled((v) => !v)}
              className={`w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                discordEnabled
                  ? 'bg-white/[0.06] border-white/25'
                  : 'bg-white/[0.02] border-white/[0.08]'
              }`}
            >
              <div>
                <div className="text-xs font-medium text-white">Уведомления включены</div>
                <div className="text-[11px] text-neutral-500">
                  Отправка событий в указанный канал Discord
                </div>
              </div>
              <span
                className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                  discordEnabled
                    ? 'bg-white border-white text-black'
                    : 'bg-white/[0.04] border-white/25 text-transparent'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/[0.08]">
            <button
              type="submit"
              disabled={savingDiscord}
              className="btn-primary px-5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingDiscord ? 'Сохранение...' : 'Сохранить'}
            </button>
            <button
              type="button"
              disabled={testingDiscord}
              onClick={handleTestDiscordWebhook}
              className="btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {testingDiscord ? 'Отправка...' : 'Отправить тест'}
            </button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={Boolean(dialog)}
        title={dialog?.title ?? ''}
        description={dialog?.description}
        confirmLabel={dialog?.confirmLabel}
        inputMode={dialog?.inputMode}
        onConfirm={(val) => dialog?.onConfirm(val)}
        onCancel={() => setDialog(null)}
      />
    </div>
  );
}
