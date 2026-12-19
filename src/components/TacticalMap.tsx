'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import L from 'leaflet';
import { motionEnabled } from '@/lib/themes';
import {
  Crosshair,
  ChevronDown,
  Plus,
  Copy,
  Check,
  Trash2,
  Edit3,
  Search,
  Lock,
  X,
  MousePointer2,
  MoveUpRight,
  Spline,
  Pentagon,
  Circle as CircleIcon,
  Undo2,
  Pencil,
  Eraser,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { getRankOrder, hasPermission } from '@/lib/permissions';
import { MARKER_CATEGORY_META } from '@/lib/constants';
import { MarkerCategoryIcon, getMarkerSvgInner } from '@/components/Icons';
import { CustomSelect } from '@/components/CustomSelect';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type {
  DrawingKind,
  MapDrawing,
  MapLayer,
  MapMarker,
  MapPlan,
  MarkerCategory,
  Rank,
} from '@/types/database';

interface TacticalMapProps {
  initialLayers: MapLayer[];
  initialMarkers: MapMarker[];
  initialDrawings: MapDrawing[];
  initialPlans: MapPlan[];
  ranks: Rank[];
}

const DRAW_COLORS = [
  { hex: '#ffffff', name: 'Белый' },
  { hex: '#ef4444', name: 'Красный (враг / удар)' },
  { hex: '#3b82f6', name: 'Синий (КНР / союзники)' },
  { hex: '#f59e0b', name: 'Янтарный (БЗ)' },
  { hex: '#22c55e', name: 'Зелёный (маршрут)' },
];

const DRAW_KIND_LABELS: Record<DrawingKind, string> = {
  arrow: 'Стрелка наступления',
  line: 'Линия / Фронт',
  polygon: 'Зона / Граница',
  circle: 'Радиус / Сектор',
  freehand: 'Карандаш',
};

type MapToolMode = 'select' | 'eraser' | DrawingKind;

interface ParsedPing {
  expiresAt: number;
  author: string;
}

const PING_REGEX = /^\[\[PING:(\d+)\|([^\]]*)\]\]$/;

function encodePingDescription(expiresAt: number, author: string): string {
  return `[[PING:${expiresAt}|${author.replace(/[\[\]|]/g, '')}]]`;
}

function parsePingMeta(description: string | null | undefined): ParsedPing | null {
  if (!description) return null;
  const match = description.trim().match(PING_REGEX);
  if (!match) return null;
  return {
    expiresAt: Number(match[1]),
    author: match[2] || 'Боец',
  };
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

const MARKER_TOKEN_ACCENT: Record<MarkerCategory, string> = {
  hq: '#ffffff',
  base: '#38bdf8',
  bz: '#f59e0b',
  enemy: '#ef4444',
  aa: '#fb7185',
  recon: '#a78bfa',
  airfield: '#60a5fa',
  resource: '#34d399',
  other: '#a1a1aa',
};

const HEX_TOKEN_COLORS: { hex: string; label: string }[] = [
  { hex: '#ffffff', label: 'Белый' },
  { hex: '#38bdf8', label: 'Голубой' },
  { hex: '#3b82f6', label: 'Синий' },
  { hex: '#ef4444', label: 'Красный' },
  { hex: '#f59e0b', label: 'Янтарный' },
  { hex: '#34d399', label: 'Зелёный' },
  { hex: '#a78bfa', label: 'Фиолетовый' },
  { hex: '#fb7185', label: 'Алый' },
];

function mcToLatLng(x: number, z: number): [number, number] {
  return [-z, x];
}

function latLngToMc(lat: number, lng: number): { x: number; z: number } {
  return { x: Math.round(lng), z: Math.round(-lat) };
}

export function TacticalMap({
  initialLayers,
  initialMarkers,
  initialDrawings,
  initialPlans,
  ranks,
}: TacticalMapProps) {
  const router = useRouter();
  const [panelOpen, setPanelOpen] = useState(false);
  const searchParams = useSearchParams();
  const focusMarkerId = searchParams.get('marker');
  const { profile } = useAuth();

  const [layers, setLayers] = useState<MapLayer[]>(initialLayers);
  const [allMarkers, setAllMarkers] = useState<MapMarker[]>(initialMarkers);
  const [drawings, setDrawings] = useState<MapDrawing[]>(initialDrawings);
  const [plans, setPlans] = useState<MapPlan[]>(initialPlans);
  const [activePlanId, setActivePlanId] = useState<string>('');
  const [createPlanOpen, setCreatePlanOpen] = useState(false);
  const [deletePlanOpen, setDeletePlanOpen] = useState(false);
  const activeLayer = layers[0] ?? null;

  // Squad / Iron Nest Tactical Drawing State
  const [drawTool, setDrawTool] = useState<MapToolMode>('select');
  const [drawColor, setDrawColor] = useState<string>('#ffffff');
  const [drawDashed, setDrawDashed] = useState<boolean>(false);
  const [drawLabel, setDrawLabel] = useState<string>('');
  const [draftPoints, setDraftPoints] = useState<[number, number][]>([]);
  const [hoverPoint, setHoverPoint] = useState<[number, number] | null>(null);
  const [selectedDrawing, setSelectedDrawing] = useState<MapDrawing | null>(null);
  const [savingDrawing, setSavingDrawing] = useState(false);
  const [clearAllOpen, setClearAllOpen] = useState(false);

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
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [pingMenu, setPingMenu] = useState<{
    screenX: number;
    screenY: number;
    mcX: number;
    mcZ: number;
  } | null>(null);
  const [pingDuration, setPingDuration] = useState<number>(60);
  const [customPingText, setCustomPingText] = useState('');
  const [pingError, setPingError] = useState<string | null>(null);

  const [editingMarkerId, setEditingMarkerId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<MarkerCategory>('base');
  const [formX, setFormX] = useState('0');
  const [formY, setFormY] = useState('64');
  const [formZ, setFormZ] = useState('0');
  const [formDesc, setFormDesc] = useState('');
  const [formColor, setFormColor] = useState('#38bdf8');
  const [formMinRank, setFormMinRank] = useState('0');
  const [savingMarker, setSavingMarker] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const pingsGroupRef = useRef<L.LayerGroup | null>(null);
  const drawingsGroupRef = useRef<L.LayerGroup | null>(null);
  const draftGroupRef = useRef<L.LayerGroup | null>(null);
  const placingModeRef = useRef(placingMode);
  placingModeRef.current = placingMode;
  const drawToolRef = useRef(drawTool);
  drawToolRef.current = drawTool;
  const draftPointsRef = useRef(draftPoints);
  draftPointsRef.current = draftPoints;
  const isFreehandActiveRef = useRef(false);
  const freehandPointsRef = useRef<[number, number][]>([]);
  const lastFreehandPxRef = useRef<{ x: number; y: number } | null>(null);
  const finishDrawingRef = useRef<((pts: [number, number][]) => Promise<void>) | null>(null);
  const deleteDrawingRef = useRef<((d: MapDrawing) => Promise<void>) | null>(null);
  const moveMarkerRef = useRef<((m: MapMarker, x: number, z: number) => Promise<void>) | null>(null);
  const cleanedIdsRef = useRef<Set<string>>(new Set());

  const canPlace =
    hasPermission(profile, 'map_place_own') || hasPermission(profile, 'map_moderate_all');
  const canPing =
    hasPermission(profile, 'map_ping') || hasPermission(profile, 'map_moderate_all');
  const canDraw =
    hasPermission(profile, 'map_draw') || hasPermission(profile, 'map_moderate_all');
  const canManagePlans =
    hasPermission(profile, 'map_manage_plans') || hasPermission(profile, 'map_moderate_all');
  const canModerateAll = hasPermission(profile, 'map_moderate_all');
  const canPingRef = useRef(canPing);
  canPingRef.current = canPing;
  const myRankOrder = getRankOrder(profile);

  // Split permanent markers vs active temporary timed pings
  const { permanentMarkers, activePings } = useMemo(() => {
    const perm: MapMarker[] = [];
    const pings: { marker: MapMarker; meta: ParsedPing }[] = [];

    for (const m of allMarkers) {
      if (activeLayer && m.layer_id !== activeLayer.id) continue;
      const pingMeta = parsePingMeta(m.description);
      if (pingMeta) {
        if (pingMeta.expiresAt > nowTick) {
          pings.push({ marker: m, meta: pingMeta });
        }
      } else {
        perm.push(m);
      }
    }
    return { permanentMarkers: perm, activePings: pings };
  }, [allMarkers, activeLayer, nowTick]);

  const visibleMarkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return permanentMarkers.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (q) {
        const hay = `${m.title} ${m.description} ${m.coord_x} ${m.coord_z}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [permanentMarkers, categoryFilter, search]);

  // 1. Always fetch fresh markers & layers on mount (bypasses Next.js client router cache!)
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    async function loadFresh() {
      const [
        { data: freshLayers },
        { data: freshMarkers },
        { data: freshDrawings },
        { data: freshPlans },
      ] = await Promise.all([
        supabase.from('map_layers').select('*').eq('dimension', 'overworld'),
        supabase.from('map_markers').select('*').order('updated_at', { ascending: false }),
        supabase.from('map_drawings').select('*').order('created_at', { ascending: true }),
        supabase.from('map_plans').select('*').order('created_at', { ascending: true }),
      ]);
      if (cancelled) return;
      if (freshLayers && freshLayers.length > 0) {
        setLayers(freshLayers as MapLayer[]);
      }
      if (freshMarkers) {
        setAllMarkers(freshMarkers as MapMarker[]);
      }
      if (freshDrawings) {
        setDrawings(freshDrawings as MapDrawing[]);
      }
      if (freshPlans) {
        setPlans(freshPlans as MapPlan[]);
      }
    }

    void loadFresh();

    const channel = supabase
      .channel('knr-tactical-map-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'map_markers' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as MapMarker;
            setNowTick(Date.now());
            setAllMarkers((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [incoming, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as MapMarker;
            setAllMarkers((prev) =>
              prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
            );
            setSelectedMarker((cur) => (cur?.id === updated.id ? { ...cur, ...updated } : cur));
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string }).id;
            setAllMarkers((prev) => prev.filter((m) => m.id !== deletedId));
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'map_drawings' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const inc = payload.new as MapDrawing;
            setDrawings((prev) =>
              prev.some((d) => d.id === inc.id) ? prev : [...prev, inc]
            );
          } else if (payload.eventType === 'DELETE') {
            const delId = (payload.old as { id: string }).id;
            setDrawings((prev) => prev.filter((d) => d.id !== delId));
            setSelectedDrawing((cur) => (cur?.id === delId ? null : cur));
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('live');
        else if (status === 'CLOSED' || status === 'CHANNEL_ERROR')
          setRealtimeStatus('offline');
      });

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, []);

  // 2. Tick every second for active timed pings & clean up expired DB rows owned by us
  useEffect(() => {
    const hasAnyPingRow = allMarkers.some((m) => parsePingMeta(m.description) !== null);
    if (!hasAnyPingRow) return;

    const timer = setInterval(() => {
      const now = Date.now();
      setNowTick(now);

      const expiredOwn = allMarkers.filter((m) => {
        const meta = parsePingMeta(m.description);
        if (!meta || meta.expiresAt > now) return false;
        if (cleanedIdsRef.current.has(m.id)) return false;
        return m.created_by === profile?.id || canModerateAll;
      });

      if (expiredOwn.length > 0) {
        const supabase = createClient();
        for (const item of expiredOwn) {
          cleanedIdsRef.current.add(item.id);
          void supabase.from('map_markers').delete().eq('id', item.id);
        }
        setAllMarkers((prev) =>
          prev.filter((m) => !expiredOwn.some((ex) => ex.id === m.id))
        );
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [allMarkers, profile?.id, canModerateAll]);

  // 3. Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -5,
      maxZoom: 3,
      zoomSnap: 0.25,
      zoomDelta: 0.25,
      wheelPxPerZoomLevel: 90,
      zoomAnimation: false,
      markerZoomAnimation: false,
      fadeAnimation: false,
      attributionControl: false,
      center: [0, 0],
      zoom: -2,
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    drawingsGroupRef.current = L.layerGroup().addTo(map);
    draftGroupRef.current = L.layerGroup().addTo(map);
    markersGroupRef.current = L.layerGroup().addTo(map);
    pingsGroupRef.current = L.layerGroup().addTo(map);

    const finishFreehandStroke = () => {
      if (!isFreehandActiveRef.current) return;
      isFreehandActiveRef.current = false;
      lastFreehandPxRef.current = null;
      const finalPts = freehandPointsRef.current;
      freehandPointsRef.current = [];
      if (finalPts.length >= 2) {
        void finishDrawingRef.current?.(finalPts);
      } else {
        setDraftPoints([]);
      }
    };

    map.on('mousedown', (e: L.LeafletMouseEvent) => {
      if (drawToolRef.current !== 'freehand' || e.originalEvent.button !== 0) return;
      L.DomEvent.preventDefault(e.originalEvent);
      const mc = latLngToMc(e.latlng.lat, e.latlng.lng);
      isFreehandActiveRef.current = true;
      lastFreehandPxRef.current = { x: e.containerPoint.x, y: e.containerPoint.y };
      freehandPointsRef.current = [[mc.x, mc.z]];
      setDraftPoints([[mc.x, mc.z]]);
    });

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      const mc = latLngToMc(e.latlng.lat, e.latlng.lng);
      setCursorCoords(mc);

      if (drawToolRef.current === 'freehand' && isFreehandActiveRef.current) {
        // If left button was released outside map or over UI, stop drawing immediately
        if ((e.originalEvent.buttons & 1) !== 1) {
          finishFreehandStroke();
          return;
        }
        const prevPx = lastFreehandPxRef.current;
        const dx = prevPx ? e.containerPoint.x - prevPx.x : 999;
        const dy = prevPx ? e.containerPoint.y - prevPx.y : 999;
        if (Math.hypot(dx, dy) >= 5) {
          lastFreehandPxRef.current = { x: e.containerPoint.x, y: e.containerPoint.y };
          const updated: [number, number][] = [...freehandPointsRef.current, [mc.x, mc.z]];
          freehandPointsRef.current = updated;
          setDraftPoints(updated);
        }
        return;
      }

      if (
        drawToolRef.current !== 'select' &&
        drawToolRef.current !== 'eraser' &&
        drawToolRef.current !== 'freehand' &&
        draftPointsRef.current.length > 0
      ) {
        setHoverPoint([mc.x, mc.z]);
      }
    });

    const onWindowMouseUp = () => finishFreehandStroke();
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('blur', onWindowMouseUp);

    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      L.DomEvent.preventDefault(e.originalEvent);
      if (drawToolRef.current !== 'select') {
        isFreehandActiveRef.current = false;
        freehandPointsRef.current = [];
        setDraftPoints([]);
        setHoverPoint(null);
        return;
      }
      if (!canPingRef.current) return;
      const coords = latLngToMc(e.latlng.lat, e.latlng.lng);
      const menuW = 288;
      const menuH = 290;
      const x = Math.min(window.innerWidth - menuW - 12, Math.max(12, e.originalEvent.clientX));
      const y = Math.min(window.innerHeight - menuH - 12, Math.max(12, e.originalEvent.clientY));
      setCustomPingText('');
      setPingError(null);
      setPingMenu({ screenX: x, screenY: y, mcX: coords.x, mcZ: coords.z });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      setPingMenu(null);
      const coords = latLngToMc(e.latlng.lat, e.latlng.lng);

      // Ignore click for eraser & freehand (handled by hitboxes / mousedown-mouseup)
      if (drawToolRef.current === 'eraser' || drawToolRef.current === 'freehand') {
        return;
      }

      // Tactical drawing click handler
      if (drawToolRef.current !== 'select') {
        const nextPts: [number, number][] = [...draftPointsRef.current, [coords.x, coords.z]];
        if (drawToolRef.current === 'circle' && nextPts.length === 2) {
          void finishDrawingRef.current?.(nextPts);
        } else {
          setDraftPoints(nextPts);
        }
        return;
      }

      if (!placingModeRef.current) return;
      setEditingMarkerId(null);
      setFormTitle('');
      setFormCategory('base');
      setFormX(String(coords.x));
      setFormY('64');
      setFormZ(String(coords.z));
      setFormDesc('');
      setFormColor(MARKER_TOKEN_ACCENT.base);
      setFormMinRank('0');
      setFormError(null);
      setEditorOpen(true);
      setPlacingMode(false);
    });

    mapRef.current = map;
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(mapContainerRef.current);

    return () => {
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('blur', onWindowMouseUp);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      drawingsGroupRef.current = null;
      draftGroupRef.current = null;
      markersGroupRef.current = null;
      pingsGroupRef.current = null;
    };
  }, []);

  // 4. Render map image + coordinate grid (only re-runs if layer image/bounds change)
  const layerSignature = activeLayer
    ? `${activeLayer.id}|${activeLayer.image_url}|${activeLayer.min_x}|${activeLayer.max_x}|${activeLayer.min_z}|${activeLayer.max_z}`
    : '';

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
      L.imageOverlay(activeLayer.image_url, bounds, { opacity: 0.92 }).addTo(baseGroup);
    }

    const span = Math.max(
      activeLayer.max_x - activeLayer.min_x,
      activeLayer.max_z - activeLayer.min_z
    );
    const step = span > 6000 ? 1000 : span > 2000 ? 500 : 250;

    const gridStyle: L.PolylineOptions = {
      color: activeLayer.image_url ? '#ffffff' : 'var(--ink)',
      weight: 1,
      opacity: activeLayer.image_url ? 0.1 : 0.08,
      interactive: false,
    };
    const axisStyle: L.PolylineOptions = {
      color: activeLayer.image_url ? '#ffffff' : 'var(--ink)',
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
      opacity: 0.2,
      interactive: false,
    }).addTo(baseGroup);

    map.fitBounds(bounds, { padding: [32, 32] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerSignature]);

  moveMarkerRef.current = async (m: MapMarker, newX: number, newZ: number) => {
    const updatedAt = new Date().toISOString();
    setAllMarkers((prev) =>
      prev.map((item) =>
        item.id === m.id ? { ...item, coord_x: newX, coord_z: newZ, updated_at: updatedAt } : item
      )
    );
    setSelectedMarker((prev) =>
      prev && prev.id === m.id
        ? { ...prev, coord_x: newX, coord_z: newZ, updated_at: updatedAt }
        : prev
    );

    const supabase = createClient();
    await supabase
      .from('map_markers')
      .update({ coord_x: newX, coord_z: newZ, updated_at: updatedAt })
      .eq('id', m.id);
  };

  // 5. Render permanent Iron Nest tactical token counters & active timed pings
  useEffect(() => {
    const group = markersGroupRef.current;
    if (group) {
      group.clearLayers();
      for (const m of visibleMarkers) {
        const isSelected = selectedMarker?.id === m.id;
        const isClassified = m.min_rank_order > 0;
        const rawColor = (m.color || '').trim();
        const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : '';
        const accent = safeColor || MARKER_TOKEN_ACCENT[m.category] || '#ffffff';
        const iconColor = isSelected ? '#ffffff' : accent;
        const iconInner = getMarkerSvgInner(m.category, iconColor);
        const canDragMarker =
          drawTool === 'select' &&
          (canModerateAll || (canPlace && m.created_by === profile?.id));
        const hexW = isSelected ? 48 : 42;
        const hexH = isSelected ? 54 : 48;

        const icon = L.divIcon({
          className: 'knr-custom-marker',
          html: `
            <div style="
              position:relative;
              display:flex;
              flex-direction:column;
              align-items:center;
              transform:translate(-50%, -${Math.round(hexH / 2)}px);
              cursor:${canDragMarker ? 'grab' : 'pointer'};
              user-select:none;
            ">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 100 114"
                width="${hexW}"
                height="${hexH}"
                style="display:block;overflow:visible;filter:${
                  isSelected
                    ? `drop-shadow(0 0 10px ${accent}) drop-shadow(0 6px 14px rgba(0,0,0,0.9))`
                    : 'drop-shadow(0 5px 12px rgba(0,0,0,0.85))'
                };"
              >
                <polygon
                  points="50,3 96,29 96,85 50,111 4,85 4,29"
                  fill="${isSelected ? '#1a1a22' : '#0d0d11'}"
                  stroke="${isSelected ? '#ffffff' : accent}"
                  stroke-width="${isSelected ? '6.5' : '5.5'}"
                  stroke-linejoin="round"
                />
                <polygon
                  points="50,11 89,33.5 89,80.5 50,103 11,80.5 11,33.5"
                  fill="${accent}"
                  fill-opacity="${isSelected ? '0.24' : '0.14'}"
                  stroke="${accent}"
                  stroke-opacity="0.45"
                  stroke-width="2"
                  stroke-linejoin="round"
                />
                <g transform="translate(24, 31) scale(2.16)">
                  ${iconInner}
                </g>
              </svg>
              <div style="
                margin-top:3px;
                padding:2px 8px;
                border-radius:6px;
                background:rgba(10,10,13,0.94);
                border:1px solid ${isSelected ? '#ffffff' : `${accent}66`};
                color:#fafafa;
                font-size:10px;
                font-weight:600;
                font-family:monospace;
                white-space:nowrap;
                max-width:155px;
                overflow:hidden;
                text-overflow:ellipsis;
                box-shadow:0 4px 12px rgba(0,0,0,0.75);
              ">${isClassified ? '🔒 ' : ''}${escapeHtml(m.title)}</div>
            </div>
          `,
          iconSize: [0, 0],
        });

        const leafletMarker = L.marker(mcToLatLng(m.coord_x, m.coord_z), {
          icon,
          draggable: canDragMarker,
        });
        leafletMarker.on('click', () => {
          setSelectedMarker(m);
        });
        if (canDragMarker) {
          leafletMarker.on('dragstart', () => {
            setSelectedMarker(m);
          });
          leafletMarker.on('dragend', () => {
            const pos = leafletMarker.getLatLng();
            const nextCoords = latLngToMc(pos.lat, pos.lng);
            void moveMarkerRef.current?.(m, nextCoords.x, nextCoords.z);
          });
        }
        leafletMarker.addTo(group);
      }
    }

    const pingGroup = pingsGroupRef.current;
    if (pingGroup) {
      pingGroup.clearLayers();
      for (const { marker: p, meta } of activePings) {
        const secLeft = Math.max(0, Math.ceil((meta.expiresAt - nowTick) / 1000));
        if (secLeft <= 0) continue;
        const mins = Math.floor(secLeft / 60);
        const secs = String(secLeft % 60).padStart(2, '0');

        const pingInner = getMarkerSvgInner('bz', '#ffffff');
        const pingIcon = L.divIcon({
          className: 'knr-temp-ping',
          html: `
            <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-21px);pointer-events:none;user-select:none;">
              <div style="position:relative;width:38px;height:42px;display:flex;align-items:center;justify-content:center;">
                <span class="knr-ping-ring"></span>
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 100 114"
                  width="38"
                  height="42"
                  style="display:block;overflow:visible;filter:drop-shadow(0 0 10px rgba(255,255,255,0.55)) drop-shadow(0 5px 12px rgba(0,0,0,0.85));"
                >
                  <polygon
                    points="50,3 96,29 96,85 50,111 4,85 4,29"
                    fill="#141418"
                    stroke="#ffffff"
                    stroke-width="6"
                    stroke-linejoin="round"
                  />
                  <polygon
                    points="50,11 89,33.5 89,80.5 50,103 11,80.5 11,33.5"
                    fill="#ffffff"
                    fill-opacity="0.18"
                    stroke="#ffffff"
                    stroke-opacity="0.5"
                    stroke-width="2"
                    stroke-linejoin="round"
                  />
                  <g transform="translate(24, 31) scale(2.16)">
                    ${pingInner}
                  </g>
                </svg>
              </div>
              <div style="
                margin-top:3px;
                padding:3px 8px;
                border-radius:6px;
                background:rgba(10,10,13,0.94);
                border:1px solid rgba(255,255,255,0.4);
                box-shadow:0 6px 18px rgba(0,0,0,0.8);
                display:flex;
                flex-direction:column;
                align-items:center;
                gap:1px;
                white-space:nowrap;
              ">
                <div style="display:flex;align-items:center;gap:6px;">
                  <span style="font-size:10px;font-weight:600;font-family:monospace;color:#fafafa;">${escapeHtml(p.title)}</span>
                  <span style="font-size:9px;font-family:monospace;color:#070708;background:#ffffff;font-weight:700;padding:0.5px 5px;border-radius:9999px;">${mins}:${secs}</span>
                </div>
                <div style="font-size:9px;font-family:monospace;color:rgba(255,255,255,0.55);">
                  ${escapeHtml(meta.author)} · ${p.coord_x}, ${p.coord_z}
                </div>
              </div>
            </div>
          `,
          iconSize: [0, 0],
        });

        L.marker(mcToLatLng(p.coord_x, p.coord_z), { icon: pingIcon, interactive: false }).addTo(
          pingGroup
        );
      }
    }
  }, [visibleMarkers, selectedMarker, activePings, nowTick, drawTool, canModerateAll, canPlace, profile?.id]);

  // Disable map dragging while Pencil (freehand) is active so dragging draws smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (drawTool === 'freehand') {
      map.dragging.disable();
    } else {
      map.dragging.enable();
    }
  }, [drawTool]);

  const planDrawings = useMemo(
    () =>
      drawings.filter((d) => {
        if (activeLayer && d.layer_id !== activeLayer.id) return false;
        return activePlanId ? d.plan_id === activePlanId : !d.plan_id;
      }),
    [drawings, activeLayer, activePlanId]
  );

  // 5b. Render saved tactical drawings + live draft preview (Squad / Iron Nest style)
  useEffect(() => {
    const drawGroup = drawingsGroupRef.current;
    if (drawGroup) {
      drawGroup.clearLayers();
      for (const d of planDrawings) {
        if (!Array.isArray(d.points) || d.points.length < 2) continue;

        const isSel = selectedDrawing?.id === d.id;
        const latLngs = d.points.map(([x, z]) => mcToLatLng(x, z));
        const commonOpts: L.PathOptions = {
          color: d.color || '#ffffff',
          weight: isSel ? 4 : 2.8,
          opacity: isSel ? 1 : 0.9,
          dashArray: d.dashed ? '10 8' : undefined,
          lineCap: 'round',
          lineJoin: 'round',
        };

        const bindInteraction = (layer: L.Layer) => {
          layer.on('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            if (drawToolRef.current === 'eraser') {
              if (canModerateAll || d.created_by === profile?.id) {
                void deleteDrawingRef.current?.(d);
              }
              return;
            }
            if (drawToolRef.current !== 'select') return;
            setSelectedMarker(null);
            setSelectedDrawing(d);
          });
        };

        if (d.kind === 'circle') {
          const [cx, cz] = d.points[0];
          const [ex, ez] = d.points[1];
          const radius = Math.max(5, Math.hypot(ex - cx, ez - cz));
          const circle = L.circle(mcToLatLng(cx, cz), {
            ...commonOpts,
            radius,
            fillColor: d.color || '#ffffff',
            fillOpacity: isSel ? 0.2 : 0.1,
          });
          bindInteraction(circle);
          circle.addTo(drawGroup);
        } else if (d.kind === 'polygon' && latLngs.length >= 3) {
          const poly = L.polygon(latLngs, {
            ...commonOpts,
            fillColor: d.color || '#ffffff',
            fillOpacity: isSel ? 0.22 : 0.11,
          });
          bindInteraction(poly);
          poly.addTo(drawGroup);
        } else {
          // line, arrow, or freehand — add a wide 22px invisible hitbox so clicking/erasing is effortless!
          const hitLine = L.polyline(latLngs, {
            color: '#ffffff',
            weight: 22,
            opacity: 0.001,
            interactive: true,
          });
          bindInteraction(hitLine);
          hitLine.addTo(drawGroup);

          const line = L.polyline(latLngs, { ...commonOpts, interactive: false });
          line.addTo(drawGroup);

          if (d.kind === 'arrow' && latLngs.length >= 2) {
            const p1 = latLngs[latLngs.length - 2];
            const p2 = latLngs[latLngs.length - 1];
            const arrowPts = computeArrowHead(p1, p2);
            const head = L.polygon(arrowPts, {
              color: d.color || '#ffffff',
              weight: 1.5,
              fillColor: d.color || '#ffffff',
              fillOpacity: 0.95,
            });
            bindInteraction(head);
            head.addTo(drawGroup);
          }
        }

        // Optional tactical text label at centroid / midpoint
        if (d.label) {
          const mid = latLngs[Math.floor(latLngs.length / 2)];
          const labelIcon = L.divIcon({
            className: 'knr-drawing-label',
            html: `<div style="transform:translate(-50%,-50%);padding:2px 8px;border-radius:9999px;background:rgba(8,8,10,0.88);border:1px solid ${d.color}88;color:${d.color};font-size:10px;font-family:monospace;white-space:nowrap;pointer-events:none;">${escapeHtml(d.label)}</div>`,
            iconSize: [0, 0],
          });
          L.marker(mid, { icon: labelIcon, interactive: false }).addTo(drawGroup);
        }
      }
    }

    const draftGroup = draftGroupRef.current;
    if (draftGroup) {
      draftGroup.clearLayers();
      if (drawTool !== 'select' && drawTool !== 'eraser' && draftPoints.length > 0) {
        const previewPts =
          drawTool === 'freehand'
            ? draftPoints
            : hoverPoint
            ? [...draftPoints, hoverPoint]
            : draftPoints;
        const latLngs = previewPts.map(([x, z]) => mcToLatLng(x, z));
        const opts: L.PathOptions = {
          color: drawColor,
          weight: 2.8,
          opacity: 0.92,
          dashArray: drawTool === 'freehand' ? (drawDashed ? '10 8' : undefined) : '6 6',
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        };

        if (drawTool === 'circle' && previewPts.length >= 2) {
          const [cx, cz] = previewPts[0];
          const [ex, ez] = previewPts[1];
          const r = Math.max(5, Math.hypot(ex - cx, ez - cz));
          L.circle(mcToLatLng(cx, cz), {
            ...opts,
            radius: r,
            fillColor: drawColor,
            fillOpacity: 0.1,
          }).addTo(draftGroup);
        } else if (drawTool === 'polygon' && latLngs.length >= 3) {
          L.polygon(latLngs, { ...opts, fillColor: drawColor, fillOpacity: 0.1 }).addTo(
            draftGroup
          );
        } else if (latLngs.length >= 2) {
          L.polyline(latLngs, opts).addTo(draftGroup);
          if (drawTool === 'arrow') {
            const arrowPts = computeArrowHead(
              latLngs[latLngs.length - 2],
              latLngs[latLngs.length - 1]
            );
            L.polygon(arrowPts, {
              color: drawColor,
              fillColor: drawColor,
              fillOpacity: 0.9,
              weight: 1,
              interactive: false,
            }).addTo(draftGroup);
          }
        }

        if (drawTool !== 'freehand') {
          for (const [x, z] of draftPoints) {
            L.circleMarker(mcToLatLng(x, z), {
              radius: 4,
              color: drawColor,
              fillColor: '#070708',
              fillOpacity: 1,
              weight: 2,
              interactive: false,
            }).addTo(draftGroup);
          }
        }
      }
    }
  }, [
    planDrawings,
    selectedDrawing,
    drawTool,
    draftPoints,
    hoverPoint,
    drawColor,
    drawDashed,
    canModerateAll,
    profile?.id,
  ]);

  // Save drawing handler
  async function saveDrawing(pointsToSave: [number, number][]) {
    if (!activeLayer || drawTool === 'select' || drawTool === 'eraser') return;
    const minPts = drawTool === 'polygon' ? 3 : 2;
    if (pointsToSave.length < minPts) return;

    setSavingDrawing(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('map_drawings')
        .insert({
          layer_id: activeLayer.id,
          plan_id: activePlanId || null,
          kind: drawTool,
          label: drawLabel.trim(),
          color: drawColor,
          dashed: drawDashed,
          points: pointsToSave,
          created_by: profile?.id ?? null,
        })
        .select('*')
        .single();

      if (!error && data) {
        setDrawings((prev) =>
          prev.some((d) => d.id === (data as MapDrawing).id)
            ? prev
            : [...prev, data as MapDrawing]
        );
      }
      setDraftPoints([]);
      setHoverPoint(null);
      setDrawLabel('');
    } finally {
      setSavingDrawing(false);
    }
  }

  finishDrawingRef.current = saveDrawing;

  async function handleDeleteDrawing(d: MapDrawing) {
    const supabase = createClient();
    const { error } = await supabase.from('map_drawings').delete().eq('id', d.id);
    if (!error) {
      setDrawings((prev) => prev.filter((item) => item.id !== d.id));
      if (selectedDrawing?.id === d.id) setSelectedDrawing(null);
    }
  }

  deleteDrawingRef.current = handleDeleteDrawing;

  async function confirmClearAllDrawings() {
    setClearAllOpen(false);
    if (!activeLayer) return;
    const supabase = createClient();
    let query = supabase.from('map_drawings').delete().eq('layer_id', activeLayer.id);
    if (activePlanId) {
      query = query.eq('plan_id', activePlanId);
    } else {
      query = query.is('plan_id', null);
    }
    const { error } = await query;
    if (!error) {
      setDrawings((prev) =>
        prev.filter((d) => (activePlanId ? d.plan_id !== activePlanId : Boolean(d.plan_id)))
      );
      setSelectedDrawing(null);
    }
  }

  async function handleCreatePlan(name?: string) {
    setCreatePlanOpen(false);
    const clean = (name || '').trim();
    if (!clean) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from('map_plans')
      .insert({ name: clean, created_by: profile?.id ?? null })
      .select('*')
      .single();
    if (!error && data) {
      const created = data as MapPlan;
      setPlans((prev) => [...prev, created]);
      setActivePlanId(created.id);
    }
  }

  async function confirmDeletePlan() {
    setDeletePlanOpen(false);
    if (!activePlanId) return;
    const supabase = createClient();
    const { error } = await supabase.from('map_plans').delete().eq('id', activePlanId);
    if (!error) {
      setPlans((prev) => prev.filter((p) => p.id !== activePlanId));
      setDrawings((prev) => prev.filter((d) => d.plan_id !== activePlanId));
      setActivePlanId('');
      setSelectedDrawing(null);
    }
  }

  // 6. Focus marker if opened via ?marker=ID (pan cleanly without over-zooming!)
  const focusedOnceRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focusMarkerId || !mapRef.current || focusedOnceRef.current === focusMarkerId) return;
    const target = permanentMarkers.find((m) => m.id === focusMarkerId);
    if (target) {
      focusedOnceRef.current = focusMarkerId;
      setSelectedMarker(target);
      mapRef.current.panTo(mcToLatLng(target.coord_x, target.coord_z), { animate: motionEnabled() });
    }
  }, [focusMarkerId, permanentMarkers]);

  async function sendTempPing(title: string) {
    if (!pingMenu || !activeLayer || !title.trim()) return;
    setPingError(null);

    const expiresAt = Date.now() + pingDuration * 1000;
    const author = profile?.minecraft_nick ?? 'Боец';
    const supabase = createClient();

    const { data, error } = await supabase
      .from('map_markers')
      .insert({
        layer_id: activeLayer.id,
        title: title.trim(),
        category: 'other',
        coord_x: pingMenu.mcX,
        coord_y: 64,
        coord_z: pingMenu.mcZ,
        description: encodePingDescription(expiresAt, author),
        min_rank_order: 0,
        created_by: profile?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error) {
      setPingError(`Нет прав или ошибка БД: ${error.message}`);
      return;
    }

    if (data) {
      setNowTick(Date.now());
      setAllMarkers((prev) =>
        prev.some((m) => m.id === (data as MapMarker).id)
          ? prev
          : [data as MapMarker, ...prev]
      );
    }

    setPingMenu(null);
    setCustomPingText('');
  }

  function openNewMarkerModal() {
    setEditingMarkerId(null);
    setFormTitle('');
    setFormCategory('base');
    setFormX('0');
    setFormY('64');
    setFormZ('0');
    setFormDesc('');
    setFormColor(MARKER_TOKEN_ACCENT.base);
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
    setFormColor((m.color && m.color.trim()) || MARKER_TOKEN_ACCENT[m.category] || '#ffffff');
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
        color: formColor,
        min_rank_order: parseInt(formMinRank, 10) || 0,
        updated_at: new Date().toISOString(),
      };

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
          setAllMarkers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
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
          setAllMarkers((prev) =>
            prev.some((m) => m.id === created.id) ? prev : [created, ...prev]
          );
          setSelectedMarker(created);
          // Pan gently to the new marker WITHOUT over-zooming into empty void!
          mapRef.current?.panTo(mcToLatLng(created.coord_x, created.coord_z), {
            animate: motionEnabled(),
          });
        }
      }

      setEditorOpen(false);
      router.refresh();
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
      setAllMarkers((prev) => prev.filter((item) => item.id !== m.id));
      if (selectedMarker?.id === m.id) setSelectedMarker(null);
      router.refresh();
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

  function panToMarker(m: MapMarker) {
    setPanelOpen(false);
    setSelectedMarker(m);
    mapRef.current?.panTo(mcToLatLng(m.coord_x, m.coord_z), { animate: motionEnabled() });
  }

  const canModifySelected =
    selectedMarker && (canModerateAll || selectedMarker.created_by === profile?.id);

  return (
    <div className="map-workspace flex flex-col lg:flex-row h-[calc(100dvh-73px)] max-h-[calc(100dvh-73px)] w-full overflow-hidden">
      {/* Left Panel */}
      <button type="button" className="map-toggle lg:hidden" aria-expanded={panelOpen}
        aria-controls="map-panel" onClick={() => setPanelOpen(!panelOpen)}>
        <Search size={16} /> Поиск и метки ({visibleMarkers.length})
        <ChevronDown size={16} className={panelOpen ? 'ml-auto rotate-180' : 'ml-auto'} />
      </button>
      <div id="map-panel" className={`${panelOpen ? 'flex' : 'hidden'} lg:flex w-full lg:w-80 xl:w-96 bg-surface border-b lg:border-b-0 lg:border-r border-ink/[0.08] flex-col shrink-0 min-h-0 lg:h-full`}>
        <div className="p-4 border-b border-ink/[0.08] space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-xs font-mono uppercase tracking-[0.16em] text-ink font-medium">
              Командная карта
            </h1>
            <span className="mono-pill text-[10px]">
              <span className={`w-1.5 h-1.5 rounded-full ${realtimeStatus === 'live' ? 'bg-good' : 'bg-wait'}`} />
              {realtimeStatus === 'live' ? 'LIVE' : 'SYNC'}
            </span>
          </div>

          {/* Operation Plan Selector (Squad/Iron Nest Tactical Layers) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
              <span>План операции</span>
              <span>{planDrawings.length} эл.</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CustomSelect
                className="flex-1"
                value={activePlanId}
                onChange={(v) => {
                  setActivePlanId(v);
                  setSelectedDrawing(null);
                }}
                options={[
                  { value: '', label: 'Общий слой' },
                  ...plans.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              {canManagePlans && (
                <button
                  type="button"
                  onClick={() => { setPanelOpen(false); setCreatePlanOpen(true); }}
                  className="btn-secondary p-2 text-soft hover:text-ink shrink-0 cursor-pointer"
                  title="Создать план операции"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
              {activePlanId && canManagePlans && (
                <button
                  type="button"
                  onClick={() => { setPanelOpen(false); setDeletePlanOpen(true); }}
                  className="btn-secondary p-2 text-muted hover:text-ink shrink-0 cursor-pointer"
                  title="Удалить текущий план"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {canPlace && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setPanelOpen(false); setPlacingMode((v) => !v); }}
                className={`py-2 px-2.5 rounded-lg text-xs font-mono flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  placingMode ? 'btn-primary' : 'btn-secondary'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                {placingMode ? 'Клик на карту' : 'Точка кликом'}
              </button>
              <button
                type="button"
                onClick={() => { setPanelOpen(false); openNewMarkerModal(); }}
                className="btn-secondary py-2 px-2.5 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Координаты
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Поиск по карте"
                placeholder="Метка или координаты"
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
        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto p-3 space-y-1.5">
          {visibleMarkers.length === 0 ? (
            <div className="text-center text-sm text-muted py-8">
              Меток пока нет.
            </div>
          ) : (
            visibleMarkers.map((m) => {
              const cat = MARKER_CATEGORY_META[m.category] ?? MARKER_CATEGORY_META.other;
              const isSelected = selectedMarker?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => panToMarker(m)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-ink/[0.08] border-ink/35'
                      : 'bg-ink/[0.02] border-ink/[0.06] hover:border-ink/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-ink/[0.08] text-ink flex items-center justify-center shrink-0">
                        <MarkerCategoryIcon category={m.category} className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-xs font-medium text-ink truncate">
                        {m.title}
                      </span>
                    </div>
                    {m.min_rank_order > 0 && (
                      <Lock className="w-3 h-3 text-muted shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[10px] font-mono text-muted">
                    <span>{cat.label}</span>
                    <span className="text-soft">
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
      <div
        className={`flex-1 relative min-h-0 min-w-0 isolate ${
          placingMode || drawTool !== 'select'
            ? '[&_.leaflet-container]:!cursor-crosshair'
            : ''
        }`}
      >
        <div ref={mapContainerRef} className="w-full h-full" />

        {/* Squad / Iron Nest Tactical Drawing Toolbar */}
        {canDraw && (
          <div className="draw-tools absolute top-4 left-1/2 -translate-x-1/2 z-[1000] flex flex-col items-center gap-2 max-w-[calc(100%-2rem)]">
            <div className="flex flex-wrap items-center justify-center gap-1 px-2 py-1.5 rounded-full bg-surface/92 border border-ink/15 backdrop-blur-md shadow-2xl">
              {(
                [
                  { id: 'select', label: 'Курсор', icon: MousePointer2 },
                  { id: 'freehand', label: 'Карандаш', icon: Pencil },
                  { id: 'arrow', label: 'Стрелка', icon: MoveUpRight },
                  { id: 'line', label: 'Линия', icon: Spline },
                  { id: 'polygon', label: 'Граница', icon: Pentagon },
                  { id: 'circle', label: 'Радиус', icon: CircleIcon },
                  { id: 'eraser', label: 'Ластик', icon: Eraser },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = drawTool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setDrawTool(t.id);
                      setPlacingMode(false);
                      setDraftPoints([]);
                      setHoverPoint(null);
                      isFreehandActiveRef.current = false;
                      freehandPointsRef.current = [];
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-accent text-on-accent'
                        : 'text-soft hover:text-ink hover:bg-ink/[0.08]'
                    }`}
                    title={t.label}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{t.label}</span>
                  </button>
                );
              })}

              {canModerateAll && planDrawings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setClearAllOpen(true)}
                  className="px-2.5 py-1.5 rounded-full text-xs font-mono text-muted hover:text-ink hover:bg-ink/[0.08] flex items-center gap-1 transition-colors cursor-pointer"
                  title="Очистить рисунки текущего плана"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}

              {drawTool !== 'select' && drawTool !== 'eraser' && (
                <>
                  <span className="w-px h-5 bg-ink/15 mx-1" />
                  <div className="flex items-center gap-1.5 px-1">
                    {DRAW_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setDrawColor(c.hex)}
                        title={c.name}
                        style={{ backgroundColor: c.hex }}
                        className={`w-4 h-4 rounded-full transition-transform cursor-pointer ${
                          drawColor === c.hex
                            ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface scale-110'
                            : 'opacity-65 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawDashed((v) => !v)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-mono border transition-colors cursor-pointer ${
                      drawDashed
                        ? 'bg-accent text-on-accent border-accent'
                        : 'text-muted border-ink/15 hover:text-ink'
                    }`}
                    title="Пунктирная линия"
                  >
                    - - -
                  </button>
                </>
              )}
            </div>

            {/* Active Tool Hint / Draft Controls */}
            {drawTool === 'eraser' && (
              <div className="px-3.5 py-1.5 rounded-full bg-surface/92 border border-ink/15 backdrop-blur-md text-xs font-mono text-soft shadow-xl">
                Кликните по любому рисунку или линии — он сразу удалится
              </div>
            )}

            {drawTool === 'freehand' && (
              <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface/92 border border-ink/15 backdrop-blur-md text-xs font-mono text-soft shadow-xl">
                <span>Зажмите ЛКМ и рисуйте на карте</span>
              </div>
            )}

            {drawTool !== 'select' && drawTool !== 'eraser' && drawTool !== 'freehand' && (
              <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full bg-surface/92 border border-ink/15 backdrop-blur-md text-xs shadow-xl">
                <input
                  type="text"
                  value={drawLabel}
                  onChange={(e) => setDrawLabel(e.target.value)}
                  placeholder="Подпись"
                  className="bg-transparent text-xs text-ink placeholder:text-muted focus:outline-none w-36 font-mono"
                />
                <span className="text-[11px] font-mono text-muted">
                  {drawTool === 'circle'
                    ? draftPoints.length === 0
                      ? 'Клик 1: центр'
                      : 'Клик 2: край радиуса'
                    : `Точек: ${draftPoints.length}`}
                </span>
                {draftPoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDraftPoints((p) => p.slice(0, -1))}
                    className="p-1 rounded-full hover:bg-ink/10 text-soft cursor-pointer"
                    title="Убрать последнюю точку"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {drawTool !== 'circle' &&
                  draftPoints.length >= (drawTool === 'polygon' ? 3 : 2) && (
                    <button
                      type="button"
                      disabled={savingDrawing}
                      onClick={() => void saveDrawing(draftPoints)}
                      className="btn-primary px-3 py-1 text-[11px] cursor-pointer"
                    >
                      {savingDrawing ? '...' : 'Готово'}
                    </button>
                  )}
                {draftPoints.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPoints([]);
                      setHoverPoint(null);
                    }}
                    className="text-muted hover:text-ink p-1 cursor-pointer"
                    title="Сбросить"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {placingMode && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 z-[1000] px-4 py-2 rounded-full bg-accent text-on-accent font-mono text-xs font-medium shadow-2xl flex items-center gap-3">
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
        <div className="absolute bottom-5 left-5 z-[1000] px-3.5 py-1.5 rounded-full bg-surface/90 border border-ink/15 font-mono text-xs text-ink backdrop-blur-md pointer-events-none flex items-center gap-2">
          <span className="text-muted">MC</span>
          <span>X {cursorCoords.x}</span>
          <span className="text-muted">/</span>
          <span>Z {cursorCoords.z}</span>
          <span className="text-muted hidden sm:inline">•</span>
          <span className="text-muted text-[10px] hidden sm:inline">
            ПКМ — временная точка
          </span>
        </div>

        {/* Selected Drawing Floating Card */}
        {selectedDrawing && !selectedMarker && (
          <div className="absolute bottom-5 right-5 z-[1000] w-72 max-w-[calc(100%-2.5rem)] max-h-[calc(100%-2.5rem)] overflow-auto panel-elevated p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: selectedDrawing.color }}
                  />
                  <span>{DRAW_KIND_LABELS[selectedDrawing.kind]}</span>
                </div>
                <h3 className="text-sm font-medium text-ink mt-1 truncate">
                  {selectedDrawing.label || 'Без подписи'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDrawing(null)}
                className="text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedDrawing.kind === 'circle' && selectedDrawing.points.length >= 2 && (
              <div className="text-xs font-mono text-muted">
                Радиус:{' '}
                <span className="text-ink">
                  {Math.round(
                    Math.hypot(
                      selectedDrawing.points[1][0] - selectedDrawing.points[0][0],
                      selectedDrawing.points[1][1] - selectedDrawing.points[0][1]
                    )
                  )}{' '}
                  блоков
                </span>
              </div>
            )}

            {(canModerateAll || selectedDrawing.created_by === profile?.id) && (
              <button
                type="button"
                onClick={() => void handleDeleteDrawing(selectedDrawing)}
                className="btn-secondary w-full py-1.5 text-xs font-mono flex items-center justify-center gap-1.5 text-soft hover:text-ink cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Удалить рисунок
              </button>
            )}
          </div>
        )}

        {/* Selected Marker Floating Card */}
        {selectedMarker && (
          <div className="absolute bottom-5 right-5 z-[1000] w-80 max-w-[calc(100%-2.5rem)] max-h-[calc(100%-2.5rem)] overflow-auto panel-elevated p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.14em] text-muted">
                  <MarkerCategoryIcon
                    category={selectedMarker.category}
                    className="w-3.5 h-3.5 text-ink"
                  />
                  <span>{MARKER_CATEGORY_META[selectedMarker.category]?.label}</span>
                  {selectedMarker.min_rank_order > 0
                    ? ` • Секретная (${selectedMarker.min_rank_order}+)`
                    : ''}
                </div>
                <h3 className="text-base font-medium text-ink mt-0.5">
                  {selectedMarker.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMarker(null)}
                className="text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedMarker.description && (
              <p className="text-xs text-soft leading-relaxed whitespace-pre-wrap break-words">
                {selectedMarker.description}
              </p>
            )}

            <div className="p-2.5 rounded-xl bg-base border border-ink/[0.08] flex flex-wrap gap-2 items-center justify-between font-mono text-xs">
              <span className="text-ink">
                {selectedMarker.coord_x} / {selectedMarker.coord_y} / {selectedMarker.coord_z}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => copyCoords(selectedMarker, false)}
                  className="px-2 py-1 rounded-md bg-ink/[0.06] hover:bg-accent hover:text-on-accent text-[10px] text-soft flex items-center gap-1 transition-colors cursor-pointer"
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
                  className="px-2 py-1 rounded-md bg-ink/[0.06] hover:bg-accent hover:text-on-accent text-[10px] text-soft flex items-center gap-1 transition-colors cursor-pointer"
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
              <div className="flex items-center gap-2 pt-2 border-t border-ink/[0.08]">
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
                  className="btn-secondary py-1.5 px-3 text-xs font-mono text-soft hover:text-ink cursor-pointer"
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
            <div className="flex items-center justify-between border-b border-ink/[0.08] pb-3">
              <h2 className="text-xs font-mono uppercase tracking-[0.16em] text-ink">
                {editingMarkerId ? 'Редактирование метки' : 'Новая тактическая метка'}
              </h2>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-lg bg-ink/[0.06] border border-ink/20 text-xs text-ink">
                {formError}
              </div>
            )}

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                Название метки
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Штаб, база, позиция ПВО..."
                className="tactical-input w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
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
                <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                  Видимость
                </label>
                <CustomSelect
                  value={formMinRank}
                  onChange={setFormMinRank}
                  options={[
                    { value: '0', label: 'Обычная' },
                    ...ranks
                      .filter((r) => r.rank_order <= myRankOrder)
                      .map((r) => ({
                        value: String(r.rank_order),
                        label: `Секретная: ${r.name}+`,
                        sublabel: `ранг ${r.rank_order}+ или право «Секретные метки»`,
                      })),
                  ]}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-muted mb-1">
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
                <label className="block text-[10px] font-mono uppercase text-muted mb-1">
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
                <label className="block text-[10px] font-mono uppercase text-muted mb-1">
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
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1.5">
                Цвет фишки
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {HEX_TOKEN_COLORS.map((c) => {
                  const active = formColor === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      onClick={() => setFormColor(c.hex)}
                      className={`p-1 rounded-lg border transition-all cursor-pointer ${
                        active
                          ? 'border-accent bg-ink/10 scale-110'
                          : 'border-ink/10 hover:border-ink/30 bg-ink/[0.02]'
                      }`}
                    >
                      <svg viewBox="0 0 100 114" className="w-6 h-7 block">
                        <polygon
                          points="50,4 95,29 95,85 50,110 5,85 5,29"
                          fill={`${c.hex}33`}
                          stroke={c.hex}
                          strokeWidth="8"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted mb-1">
                Описание
              </label>
              <textarea
                rows={3}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="tactical-input w-full"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-ink/[0.08]">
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

      {/* Right-Click Quick Temporary Ping Menu (saved to DB so everyone sees it & survives tab switches!) */}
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
          <div className="flex items-center justify-between border-b border-ink/[0.08] pb-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-ink">
                Временная точка
              </div>
              <div className="text-[10px] font-mono text-muted">
                X: {pingMenu.mcX} / Z: {pingMenu.mcZ}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPingMenu(null)}
              className="text-muted hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {pingError && (
            <div className="p-2 rounded-lg bg-ink/[0.06] border border-ink/20 text-[11px] text-ink">
              {pingError}
            </div>
          )}

          {/* Duration Pills */}
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-muted">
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
                        ? 'bg-accent text-on-accent font-semibold'
                        : 'bg-ink/[0.05] text-soft hover:bg-ink/[0.12]'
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
                onClick={() => void sendTempPing(preset)}
                className="px-2.5 py-1.5 rounded-lg bg-ink/[0.04] hover:bg-accent hover:text-on-accent border border-ink/[0.09] text-left text-xs text-soft transition-colors truncate cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Custom Text */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendTempPing(customPingText);
            }}
            className="flex gap-1.5 pt-1 border-t border-ink/[0.08]"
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

      <ConfirmDialog
        open={clearAllOpen}
        title="Очистить рисунки этого плана?"
        description="Все стрелки, линии, границы, круги и карандашные пометки в выбранном плане будут удалены."
        confirmLabel="Очистить"
        onConfirm={confirmClearAllDrawings}
        onCancel={() => setClearAllOpen(false)}
      />

      <ConfirmDialog
        open={createPlanOpen}
        title="Новый план операции"
        description="Создайте отдельный план для стрелок и границ."
        confirmLabel="Создать план"
        inputMode={{ placeholder: 'Название плана операции', type: 'text', minLength: 2 }}
        onConfirm={(val) => void handleCreatePlan(val)}
        onCancel={() => setCreatePlanOpen(false)}
      />

      <ConfirmDialog
        open={deletePlanOpen}
        title="Удалить выбранный план операции?"
        description="План и все рисунки внутри него будут удалены без возможности восстановления."
        confirmLabel="Удалить план"
        onConfirm={confirmDeletePlan}
        onCancel={() => setDeletePlanOpen(false)}
      />
    </div>
  );
}

function computeArrowHead(
  p1: [number, number],
  p2: [number, number]
): [number, number][] {
  const dLat = p2[0] - p1[0];
  const dLng = p2[1] - p1[1];
  const segLen = Math.hypot(dLat, dLng);
  const headLen = Math.max(22, Math.min(110, segLen * 0.22));
  const angle = Math.atan2(dLat, dLng);
  const spread = (28 * Math.PI) / 180;
  const wing1: [number, number] = [
    p2[0] - headLen * Math.sin(angle - spread),
    p2[1] - headLen * Math.cos(angle - spread),
  ];
  const wing2: [number, number] = [
    p2[0] - headLen * Math.sin(angle + spread),
    p2[1] - headLen * Math.cos(angle + spread),
  ];
  return [p2, wing1, wing2];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
