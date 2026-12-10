'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import L from 'leaflet';
import {
  Crosshair,
  Plus,
  Copy,
  Check,
  Trash2,
  Edit3,
  Search,
  Lock,
  X,
} from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { getRankOrder, hasPermission } from '@/lib/permissions';
import { MARKER_CATEGORY_META } from '@/lib/constants';
import { MarkerCategoryIcon, getMarkerSvgMarkup } from '@/components/Icons';
import { CustomSelect } from '@/components/CustomSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { MapLayer, MapMarker, MarkerCategory, Rank } from '@/types/database';

interface TempPing {
  id: string;
  title: string;
  coord_x: number;
  coord_z: number;
  author: string;
  expiresAt: number;
}

const QUICK_PING_PRESETS = [
  'Враг здесь',
  'Сбор',
  'Опасность',
  'Нужна помощь',
  'Техника противника',
  'Огонь сюда',
];

const PING_DURATIONS = [
  { label: '15с', seconds: 15 },
  { label: '30с', seconds: 30 },
  { label: '60с', seconds: 60 },
  { label: '2м', seconds: 120 },
  { label: '3м', seconds: 180 },
];

interface TacticalMapProps {
  initialLayers: MapLayer[];
  initialMarkers: MapMarker[];
  ranks: Rank[];
}

function mcToLatLng(x: number, z: number): [number, number] {
  return [-z, x];
}

function latLngToMc(lat: number, lng: number): { x: number; z: number } {
  return { x: Math.round(lng), z: Math.round(-lat) };
}

export function TacticalMap({
  initialLayers,
  initialMarkers,
  ranks,
}: TacticalMapProps) {
  const searchParams = useSearchParams();
  const focusMarkerId = searchParams.get('marker');
  const { profile } = useAuth();

  const [layers, setLayers] = useState<MapLayer[]>(initialLayers);
  const [markers, setMarkers] = useState<MapMarker[]>(initialMarkers);
  const [activeLayerId, setActiveLayerId] = useState<string>(() => {
    if (focusMarkerId) {
      const target = initialMarkers.find((m) => m.id === focusMarkerId);
      if (target) return target.layer_id;
    }
    return initialLayers[0]?.id ?? '';
  });

  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'live' | 'offline'>(
    'connecting'
  );
  const [cursorCoords, setCursorCoords] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [placingMode, setPlacingMode] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedMarker, setSelectedMarker] = useState<MapMarker | null>(() =>
    focusMarkerId ? initialMarkers.find((m) => m.id === focusMarkerId) ?? null : null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MapMarker | null>(null);
  const [tempPings, setTempPings] = useState<TempPing[]>([]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [pingMenu, setPingMenu] = useState<{
    screenX: number;
    screenY: number;
    mcX: number;
    mcZ: number;
  } | null>(null);
  const [pingDuration, setPingDuration] = useState<number>(60);
  const [customPingText, setCustomPingText] = useState('');
  const [editingMarkerId, setEditingMarkerId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<MarkerCategory>('base');
  const [formX, setFormX] = useState('0');
  const [formY, setFormY] = useState('64');
  const [formZ, setFormZ] = useState('0');
  const [formDesc, setFormDesc] = useState('');
  const [formMinRank, setFormMinRank] = useState('0');
  const [savingMarker, setSavingMarker] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const pingsGroupRef = useRef<L.LayerGroup | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const placingModeRef = useRef(placingMode);
  placingModeRef.current = placingMode;

  const canPlace =
    hasPermission(profile, 'map_place_own') || hasPermission(profile, 'map_moderate_all');
  const canModerateAll = hasPermission(profile, 'map_moderate_all');
  const myRankOrder = getRankOrder(profile);

  const activeLayer = useMemo(
    () => layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null,
    [layers, activeLayerId]
  );

  const visibleMarkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return markers.filter((m) => {
      if (m.layer_id !== activeLayer?.id) return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (q) {
        const hay = `${m.title} ${m.description} ${m.coord_x} ${m.coord_z}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [markers, activeLayer, categoryFilter, search]);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setRealtimeStatus('live');
      return;
    }
    const supabase = createClient();
    const channel = supabase
      .channel('knr-tactical-map-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'map_markers' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as MapMarker;
            setMarkers((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [incoming, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as MapMarker;
            setMarkers((prev) =>
              prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
            );
            setSelectedMarker((cur) => (cur?.id === updated.id ? { ...cur, ...updated } : cur));
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string }).id;
            setMarkers((prev) => prev.filter((m) => m.id !== deletedId));
            setSelectedMarker((cur) => (cur?.id === deletedId ? null : cur));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'map_layers' },
        (payload) => {
          const updated = payload.new as MapLayer;
          setLayers((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
        }
      )
      .on('broadcast', { event: 'temp_ping' }, ({ payload }) => {
        const incoming = payload as TempPing;
        if (!incoming?.id || incoming.expiresAt <= Date.now()) return;
        setTempPings((prev) =>
          prev.some((p) => p.id === incoming.id) ? prev : [...prev, incoming]
        );
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('live');
        else if (status === 'CLOSED' || status === 'CHANNEL_ERROR')
          setRealtimeStatus('offline');
      });

    channelRef.current = channel;

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, []);

  // Tick every second while temporary pings exist to update countdown & auto-expire
  useEffect(() => {
    if (tempPings.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      setTempPings((prev) => prev.filter((p) => p.expiresAt > now));
    }, 1000);
    return () => clearInterval(timer);
  }, [tempPings.length]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -4,
      maxZoom: 4,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      attributionControl: false,
      center: [0, 0],
      zoom: -1,
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    markersGroupRef.current = L.layerGroup().addTo(map);
    pingsGroupRef.current = L.layerGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords(latLngToMc(e.latlng.lat, e.latlng.lng));
    });

    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      L.DomEvent.preventDefault(e.originalEvent);
      const coords = latLngToMc(e.latlng.lat, e.latlng.lng);
      const menuW = 280;
      const menuH = 260;
      const x = Math.min(window.innerWidth - menuW - 12, Math.max(12, e.originalEvent.clientX));
      const y = Math.min(window.innerHeight - menuH - 12, Math.max(12, e.originalEvent.clientY));
      setCustomPingText('');
      setPingMenu({ screenX: x, screenY: y, mcX: coords.x, mcZ: coords.z });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      setPingMenu(null);
      if (!placingModeRef.current) return;
      const coords = latLngToMc(e.latlng.lat, e.latlng.lng);
      setEditingMarkerId(null);
      setFormTitle('');
      setFormCategory('base');
      setFormX(String(coords.x));
      setFormY('64');
      setFormZ(String(coords.z));
      setFormDesc('');
      setFormMinRank('0');
      setFormError(null);
      setEditorOpen(true);
      setPlacingMode(false);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markersGroupRef.current = null;
      pingsGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const baseGroup = layerGroupRef.current;
    if (!map || !baseGroup || !activeLayer) return;

    baseGroup.clearLayers();

    const bounds: L.LatLngBoundsExpression = [
      mcToLatLng(activeLayer.min_x, activeLayer.max_z),
      mcToLatLng(activeLayer.max_x, activeLayer.min_z),
    ];

    if (activeLayer.image_url) {
      L.imageOverlay(activeLayer.image_url, bounds, { opacity: 0.9 }).addTo(baseGroup);
    }

    const span = Math.max(
      activeLayer.max_x - activeLayer.min_x,
      activeLayer.max_z - activeLayer.min_z
    );
    const step = span > 6000 ? 1000 : span > 2000 ? 500 : 250;

    const gridStyle: L.PolylineOptions = {
      color: '#ffffff',
      weight: 1,
      opacity: activeLayer.image_url ? 0.1 : 0.08,
      interactive: false,
    };
    const axisStyle: L.PolylineOptions = {
      color: '#ffffff',
      weight: 1,
      opacity: 0.28,
      dashArray: '4 6',
      interactive: false,
    };

    const startX = Math.ceil(activeLayer.min_x / step) * step;
    for (let x = startX; x <= activeLayer.max_x; x += step) {
      L.polyline(
        [mcToLatLng(x, activeLayer.min_z), mcToLatLng(x, activeLayer.max_z)],
        x === 0 ? axisStyle : gridStyle
      ).addTo(baseGroup);
    }

    const startZ = Math.ceil(activeLayer.min_z / step) * step;
    for (let z = startZ; z <= activeLayer.max_z; z += step) {
      L.polyline(
        [mcToLatLng(activeLayer.min_x, z), mcToLatLng(activeLayer.max_x, z)],
        z === 0 ? axisStyle : gridStyle
      ).addTo(baseGroup);
    }

    L.rectangle(bounds, {
      color: '#ffffff',
      weight: 1,
      fill: false,
      opacity: 0.18,
      interactive: false,
    }).addTo(baseGroup);

    map.fitBounds(bounds, { padding: [32, 32] });
  }, [activeLayer]);

  useEffect(() => {
    const group = markersGroupRef.current;
    if (!group) return;

    group.clearLayers();

    for (const m of visibleMarkers) {
      const isSelected = selectedMarker?.id === m.id;
      const isClassified = m.min_rank_order > 0;
      const svgIcon = getMarkerSvgMarkup(m.category, isSelected ? 15 : 13);

      const icon = L.divIcon({
        className: 'knr-custom-marker',
        html: `
          <div style="
            display:flex;
            flex-direction:column;
            align-items:center;
            transform:translate(-50%,-50%);
            cursor:pointer;
          ">
            <div style="
              width:${isSelected ? '32px' : '28px'};
              height:${isSelected ? '32px' : '28px'};
              border-radius:9999px;
              background:${isSelected ? '#ffffff' : '#111114'};
              border:1.5px solid ${isSelected ? '#ffffff' : 'rgba(255,255,255,0.7)'};
              box-shadow:0 0 ${isSelected ? '18px rgba(255,255,255,0.55)' : '10px rgba(0,0,0,0.85)'};
              color:${isSelected ? '#070708' : '#ffffff'};
              display:flex;
              align-items:center;
              justify-content:center;
            ">${svgIcon}</div>
            <div style="
              margin-top:4px;
              padding:2px 8px;
              border-radius:9999px;
              background:rgba(10,10,12,0.92);
              border:1px solid ${isSelected ? 'rgba(255,255,255,0.65)' : 'rgba(255,255,255,0.14)'};
              color:#fafafa;
              font-size:10px;
              font-family:monospace;
              white-space:nowrap;
              max-width:155px;
              overflow:hidden;
              text-overflow:ellipsis;
            ">${isClassified ? '• ' : ''}${escapeHtml(m.title)}</div>
          </div>
        `,
        iconSize: [0, 0],
      });

      const leafletMarker = L.marker(mcToLatLng(m.coord_x, m.coord_z), { icon });
      leafletMarker.on('click', () => {
        setSelectedMarker(m);
      });
      leafletMarker.addTo(group);
    }
    // Render temporary timed pings with live countdown
    const pingGroup = pingsGroupRef.current;
    if (pingGroup) {
      pingGroup.clearLayers();
      for (const p of tempPings) {
        const secLeft = Math.max(0, Math.ceil((p.expiresAt - nowTick) / 1000));
        if (secLeft <= 0) continue;
        const mins = Math.floor(secLeft / 60);
        const secs = String(secLeft % 60).padStart(2, '0');

        const pingIcon = L.divIcon({
          className: 'knr-temp-ping',
          html: `
            <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);pointer-events:none;">
              <div style="position:relative;width:14px;height:14px;">
                <span class="knr-ping-ring"></span>
                <div style="position:absolute;inset:0;border-radius:9999px;background:#ffffff;box-shadow:0 0 16px rgba(255,255,255,0.95);"></div>
              </div>
              <div style="
                margin-top:8px;
                padding:3px 9px;
                border-radius:9999px;
                background:rgba(255,255,255,0.96);
                color:#070708;
                font-size:10px;
                font-weight:600;
                font-family:monospace;
                white-space:nowrap;
                box-shadow:0 6px 20px rgba(0,0,0,0.65);
              ">${escapeHtml(p.title)} · ${mins}:${secs}</div>
              <div style="
                margin-top:2px;
                font-size:9px;
                font-family:monospace;
                color:rgba(255,255,255,0.75);
                text-shadow:0 1px 4px #000;
                white-space:nowrap;
              ">${escapeHtml(p.author)} (${p.coord_x}, ${p.coord_z})</div>
            </div>
          `,
          iconSize: [0, 0],
        });

        L.marker(mcToLatLng(p.coord_x, p.coord_z), { icon: pingIcon, interactive: false }).addTo(
          pingGroup
        );
      }
    }
  }, [visibleMarkers, selectedMarker, tempPings, nowTick]);

  function sendTempPing(title: string) {
    if (!pingMenu || !title.trim()) return;
    const ping: TempPing = {
      id: `ping-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      coord_x: pingMenu.mcX,
      coord_z: pingMenu.mcZ,
      author: profile?.minecraft_nick ?? 'Боец',
      expiresAt: Date.now() + pingDuration * 1000,
    };
    setNowTick(Date.now());
    setTempPings((prev) => [...prev, ping]);
    setPingMenu(null);
    setCustomPingText('');

    if (channelRef.current) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'temp_ping',
        payload: ping,
      });
    }
  }

  useEffect(() => {
    if (!focusMarkerId || !mapRef.current) return;
    const target = markers.find((m) => m.id === focusMarkerId);
    if (target) {
      setActiveLayerId(target.layer_id);
      setSelectedMarker(target);
      setTimeout(() => {
        mapRef.current?.flyTo(mcToLatLng(target.coord_x, target.coord_z), 1, {
          duration: 0.7,
        });
      }, 150);
    }
  }, [focusMarkerId, markers]);

  function openNewMarkerModal() {
    setEditingMarkerId(null);
    setFormTitle('');
    setFormCategory('base');
    setFormX('0');
    setFormY('64');
    setFormZ('0');
    setFormDesc('');
    setFormMinRank('0');
    setFormError(null);
    setEditorOpen(true);
  }

  function openEditMarkerModal(m: MapMarker) {
    setEditingMarkerId(m.id);
    setFormTitle(m.title);
    setFormCategory(m.category);
    setFormX(String(m.coord_x));
    setFormY(String(m.coord_y));
    setFormZ(String(m.coord_z));
    setFormDesc(m.description || '');
    setFormMinRank(String(m.min_rank_order ?? 0));
    setFormError(null);
    setEditorOpen(true);
  }

  async function handleSaveMarker(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLayer || !formTitle.trim()) return;
    setSavingMarker(true);
    setFormError(null);

    try {
      const payload = {
        layer_id: activeLayer.id,
        title: formTitle.trim(),
        category: formCategory,
        coord_x: parseInt(formX, 10) || 0,
        coord_y: parseInt(formY, 10) || 64,
        coord_z: parseInt(formZ, 10) || 0,
        description: formDesc.trim(),
        min_rank_order: parseInt(formMinRank, 10) || 0,
        updated_at: new Date().toISOString(),
      };

      if (!isSupabaseConfigured()) {
        if (editingMarkerId) {
          setMarkers((prev) =>
            prev.map((m) => (m.id === editingMarkerId ? { ...m, ...payload } : m))
          );
          setSelectedMarker((cur) =>
            cur?.id === editingMarkerId ? { ...cur, ...payload } : cur
          );
        } else {
          const demoCreated: MapMarker = {
            ...payload,
            id: `demo-${Date.now()}`,
            created_by: profile?.id ?? null,
            created_at: new Date().toISOString(),
          };
          setMarkers((prev) => [demoCreated, ...prev]);
          setSelectedMarker(demoCreated);
          mapRef.current?.flyTo(mcToLatLng(demoCreated.coord_x, demoCreated.coord_z), 0.5, {
            duration: 0.6,
          });
        }
        setEditorOpen(false);
        return;
      }

      const supabase = createClient();

      if (editingMarkerId) {
        const { data, error } = await supabase
          .from('map_markers')
          .update(payload)
          .eq('id', editingMarkerId)
          .select('*')
          .single();

        if (error) {
          setFormError(error.message);
          return;
        }
        if (data) {
          const updated = data as MapMarker;
          setMarkers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          setSelectedMarker(updated);
        }
      } else {
        const { data, error } = await supabase
          .from('map_markers')
          .insert({
            ...payload,
            created_by: profile?.id ?? null,
          })
          .select('*')
          .single();

        if (error) {
          setFormError(error.message);
          return;
        }
        if (data) {
          const created = data as MapMarker;
          setMarkers((prev) =>
            prev.some((m) => m.id === created.id) ? prev : [created, ...prev]
          );
          setSelectedMarker(created);
          mapRef.current?.flyTo(mcToLatLng(created.coord_x, created.coord_z), 0.5, {
            duration: 0.6,
          });
        }
      }

      setEditorOpen(false);
    } finally {
      setSavingMarker(false);
    }
  }

  function handleDeleteMarker(m: MapMarker) {
    setDeleteTarget(m);
  }

  async function confirmDeleteMarker() {
    if (!deleteTarget) return;
    const m = deleteTarget;
    setDeleteTarget(null);
    const supabase = createClient();
    const { error } = await supabase.from('map_markers').delete().eq('id', m.id);
    if (!error) {
      setMarkers((prev) => prev.filter((item) => item.id !== m.id));
      if (selectedMarker?.id === m.id) setSelectedMarker(null);
    }
  }

  function copyCoords(m: MapMarker, asTp = false) {
    const text = asTp
      ? `/tp @s ${m.coord_x} ${m.coord_y} ${m.coord_z}`
      : `${m.coord_x} ${m.coord_y} ${m.coord_z}`;
    void navigator.clipboard.writeText(text);
    setCopiedId(`${m.id}-${asTp ? 'tp' : 'xyz'}`);
    setTimeout(() => setCopiedId(null), 1600);
  }

  function flyToMarker(m: MapMarker) {
    setSelectedMarker(m);
    mapRef.current?.flyTo(mcToLatLng(m.coord_x, m.coord_z), 1, { duration: 0.6 });
  }

  const canModifySelected =
    selectedMarker && (canModerateAll || selectedMarker.created_by === profile?.id);

  return (
    <div className="flex flex-col lg:flex-row flex-1 h-[calc(100vh-6rem)] w-full overflow-hidden">
      {/* Left Minimal Monochrome Panel */}
      <div className="w-full lg:w-80 xl:w-96 bg-[#0a0a0c] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col shrink-0 max-h-[42vh] lg:max-h-none">
        <div className="p-4 border-b border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-xs font-mono uppercase tracking-[0.16em] text-white font-medium">
              Командная карта
            </h1>
            <span className="mono-pill text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_6px_#fff]" />
              {realtimeStatus === 'live' ? 'LIVE' : 'SYNC'}
            </span>
          </div>

          {canPlace && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPlacingMode((v) => !v)}
                className={`py-2 px-2.5 rounded-lg text-xs font-mono flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  placingMode ? 'btn-primary' : 'btn-secondary'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                {placingMode ? 'Клик на карту' : 'Точка кликом'}
              </button>
              <button
                type="button"
                onClick={openNewMarkerModal}
                className="btn-secondary py-2 px-2.5 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Координаты
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск метки или координат..."
                className="tactical-input w-full pl-9 py-1.5 text-xs"
              />
            </div>
            <CustomSelect
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { value: 'all', label: `Все категории (${visibleMarkers.length})` },
                ...(Object.keys(MARKER_CATEGORY_META) as MarkerCategory[]).map((cat) => ({
                  value: cat,
                  label: MARKER_CATEGORY_META[cat].label,
                })),
              ]}
            />
          </div>
        </div>

        {/* Markers List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {visibleMarkers.length === 0 ? (
            <div className="text-center text-xs font-mono text-neutral-600 py-8">
              В этом измерении меток нет.
            </div>
          ) : (
            visibleMarkers.map((m) => {
              const cat = MARKER_CATEGORY_META[m.category] ?? MARKER_CATEGORY_META.other;
              const isSelected = selectedMarker?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => flyToMarker(m)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white/[0.08] border-white/35'
                      : 'bg-white/[0.02] border-white/[0.06] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-white/[0.08] text-white flex items-center justify-center shrink-0">
                        <MarkerCategoryIcon category={m.category} className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-xs font-medium text-white truncate">
                        {m.title}
                      </span>
                    </div>
                    {m.min_rank_order > 0 && (
                      <Lock className="w-3 h-3 text-neutral-400 shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[10px] font-mono text-neutral-500">
                    <span>{cat.label}</span>
                    <span className="text-neutral-300">
                      {m.coord_x} / {m.coord_z}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Map Viewport */}
      <div className="flex-1 relative min-h-[320px]">
        <div
          ref={mapContainerRef}
          className={`w-full h-full ${placingMode ? 'cursor-crosshair' : ''}`}
        />

        {placingMode && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] px-4 py-2 rounded-full bg-white text-black font-mono text-xs font-medium shadow-2xl flex items-center gap-3">
            <Crosshair className="w-3.5 h-3.5" />
            Кликните на карту для постановки метки
            <button
              type="button"
              onClick={() => setPlacingMode(false)}
              className="p-0.5 rounded-full hover:bg-black/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Coordinate HUD */}
        <div className="absolute bottom-5 left-5 z-[1000] px-3.5 py-1.5 rounded-full bg-[#0a0a0c]/90 border border-white/15 font-mono text-xs text-white backdrop-blur-md pointer-events-none flex items-center gap-2">
          <span className="text-neutral-500">MC</span>
          <span>X {cursorCoords.x}</span>
          <span className="text-neutral-600">/</span>
          <span>Z {cursorCoords.z}</span>
          <span className="text-neutral-600 hidden sm:inline">•</span>
          <span className="text-neutral-400 text-[10px] hidden sm:inline">
            ПКМ — временная точка
          </span>
        </div>

        {/* Selected Marker Floating Card */}
        {selectedMarker && (
          <div className="absolute bottom-5 right-5 z-[1000] w-80 max-w-[calc(100%-2.5rem)] panel-elevated p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400">
                  <MarkerCategoryIcon category={selectedMarker.category} className="w-3.5 h-3.5 text-white" />
                  <span>{MARKER_CATEGORY_META[selectedMarker.category]?.label}</span>
                  {selectedMarker.min_rank_order > 0
                    ? ` • Допуск ${selectedMarker.min_rank_order}+`
                    : ''}
                </div>
                <h3 className="text-base font-medium text-white mt-0.5">
                  {selectedMarker.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMarker(null)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedMarker.description && (
              <p className="text-xs text-neutral-300 leading-relaxed whitespace-pre-wrap">
                {selectedMarker.description}
              </p>
            )}

            <div className="p-2.5 rounded-xl bg-black/50 border border-white/[0.08] flex items-center justify-between font-mono text-xs">
              <span className="text-white">
                {selectedMarker.coord_x} / {selectedMarker.coord_y} / {selectedMarker.coord_z}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => copyCoords(selectedMarker, false)}
                  className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white hover:text-black text-[10px] text-neutral-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  {copiedId === `${selectedMarker.id}-xyz` ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  XYZ
                </button>
                <button
                  type="button"
                  onClick={() => copyCoords(selectedMarker, true)}
                  className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white hover:text-black text-[10px] text-neutral-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  {copiedId === `${selectedMarker.id}-tp` ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  /tp
                </button>
              </div>
            </div>

            {canModifySelected && (
              <div className="flex items-center gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => openEditMarkerModal(selectedMarker)}
                  className="btn-secondary flex-1 py-1.5 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Изменить
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMarker(selectedMarker)}
                  className="btn-secondary py-1.5 px-3 text-xs font-mono text-neutral-300 hover:text-white cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Marker Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-[2000] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMarker}
            className="panel-elevated w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h2 className="text-xs font-mono uppercase tracking-[0.16em] text-white">
                {editingMarkerId ? 'Редактирование метки' : 'Новая тактическая метка'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-lg bg-white/[0.06] border border-white/20 text-xs text-white">
                {formError}
              </div>
            )}

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                Название метки
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Точка БЗ / Понтонная переправа"
                className="tactical-input w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Категория
                </label>
                <CustomSelect
                  value={formCategory}
                  onChange={(v) => setFormCategory(v as MarkerCategory)}
                  options={(Object.keys(MARKER_CATEGORY_META) as MarkerCategory[]).map((cat) => ({
                    value: cat,
                    label: MARKER_CATEGORY_META[cat].label,
                  }))}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                  Уровень допуска
                </label>
                <CustomSelect
                  value={formMinRank}
                  onChange={setFormMinRank}
                  options={[
                    { value: '0', label: 'Все бойцы КНР' },
                    ...ranks
                      .filter((r) => r.rank_order <= myRankOrder)
                      .map((r) => ({
                        value: String(r.rank_order),
                        label: `От «${r.name}»`,
                        sublabel: `ранг ${r.rank_order}+`,
                      })),
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                  X
                </label>
                <input
                  type="number"
                  required
                  value={formX}
                  onChange={(e) => setFormX(e.target.value)}
                  className="tactical-input w-full font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                  Y
                </label>
                <input
                  type="number"
                  required
                  value={formY}
                  onChange={(e) => setFormY(e.target.value)}
                  className="tactical-input w-full font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-neutral-400 mb-1">
                  Z
                </label>
                <input
                  type="number"
                  required
                  value={formZ}
                  onChange={(e) => setFormZ(e.target.value)}
                  className="tactical-input w-full font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-neutral-400 mb-1">
                Описание
              </label>
              <textarea
                rows={3}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="tactical-input w-full"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={savingMarker}
                className="btn-primary px-5 py-2 text-xs disabled:opacity-40 cursor-pointer"
              >
                {savingMarker ? 'Сохранение...' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Right-Click Quick Temporary Ping Menu */}
      {pingMenu && (
        <div
          style={{
            position: 'fixed',
            top: `${pingMenu.screenY}px`,
            left: `${pingMenu.screenX}px`,
            zIndex: 9999,
          }}
          className="w-72 panel-elevated p-3.5 space-y-3 shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-white">
                Временная точка
              </div>
              <div className="text-[10px] font-mono text-neutral-500">
                X: {pingMenu.mcX} / Z: {pingMenu.mcZ}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPingMenu(null)}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Duration Pills */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-neutral-500">
              Длительность
            </div>
            <div className="grid grid-cols-5 gap-1">
              {PING_DURATIONS.map((d) => {
                const active = pingDuration === d.seconds;
                return (
                  <button
                    key={d.seconds}
                    type="button"
                    onClick={() => setPingDuration(d.seconds)}
                    className={`py-1 rounded-md text-[11px] font-mono transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-black font-semibold'
                        : 'bg-white/[0.05] text-neutral-300 hover:bg-white/[0.12]'
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Presets */}
          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_PING_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => sendTempPing(preset)}
                className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white hover:text-black border border-white/[0.09] text-left text-xs text-neutral-200 transition-colors truncate cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Custom Text */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendTempPing(customPingText);
            }}
            className="flex gap-1.5 pt-1 border-t border-white/[0.08]"
          >
            <input
              type="text"
              value={customPingText}
              onChange={(e) => setCustomPingText(e.target.value)}
              placeholder="Своё название..."
              className="tactical-input flex-1 py-1.5 px-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={!customPingText.trim()}
              className="btn-primary px-3 py-1.5 text-xs disabled:opacity-40 cursor-pointer"
            >
              Ок
            </button>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Удалить метку «${deleteTarget.title}»?` : ''}
        description="Метка исчезнет с карты у всех участников КНР."
        confirmLabel="Удалить"
        onConfirm={confirmDeleteMarker}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
