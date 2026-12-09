'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Check, MapPin, X } from 'lucide-react';
import { getMarkerSvgMarkup } from '@/components/Icons';
import type { MapLayer, MapMarker } from '@/types/database';

export type PickableMarker = Pick<
  MapMarker,
  'id' | 'title' | 'category' | 'coord_x' | 'coord_y' | 'coord_z' | 'layer_id'
>;

interface MapBasePickerModalProps {
  layer: MapLayer | null;
  markers: PickableMarker[];
  selectedId: string;
  onSelect: (markerId: string) => void;
  onClose: () => void;
}

function mcToLatLng(x: number, z: number): [number, number] {
  return [-z, x];
}

export function MapBasePickerModal({
  layer,
  markers,
  selectedId,
  onSelect,
  onClose,
}: MapBasePickerModalProps) {
  const [hoveredOrSelected, setHoveredOrSelected] = useState<PickableMarker | null>(
    () => markers.find((m) => m.id === selectedId) ?? null
  );
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -4,
      maxZoom: 4,
      zoomSnap: 0.25,
      attributionControl: false,
      center: [0, 0],
      zoom: -1,
    });

    const minX = layer?.min_x ?? -2500;
    const maxX = layer?.max_x ?? 2500;
    const minZ = layer?.min_z ?? -2500;
    const maxZ = layer?.max_z ?? 2500;

    const bounds: L.LatLngBoundsExpression = [
      mcToLatLng(minX, maxZ),
      mcToLatLng(maxX, minZ),
    ];

    if (layer?.image_url) {
      L.imageOverlay(layer.image_url, bounds, { opacity: 0.9 }).addTo(map);
    }

    const span = Math.max(maxX - minX, maxZ - minZ);
    const step = span > 6000 ? 1000 : span > 2000 ? 500 : 250;

    const gridStyle: L.PolylineOptions = {
      color: '#ffffff',
      weight: 1,
      opacity: 0.08,
      interactive: false,
    };
    const axisStyle: L.PolylineOptions = {
      color: '#ffffff',
      weight: 1,
      opacity: 0.26,
      dashArray: '4 6',
      interactive: false,
    };

    for (let x = Math.ceil(minX / step) * step; x <= maxX; x += step) {
      L.polyline([mcToLatLng(x, minZ), mcToLatLng(x, maxZ)], x === 0 ? axisStyle : gridStyle).addTo(
        map
      );
    }
    for (let z = Math.ceil(minZ / step) * step; z <= maxZ; z += step) {
      L.polyline([mcToLatLng(minX, z), mcToLatLng(maxX, z)], z === 0 ? axisStyle : gridStyle).addTo(
        map
      );
    }

    L.rectangle(bounds, {
      color: '#ffffff',
      weight: 1,
      fill: false,
      opacity: 0.2,
      interactive: false,
    }).addTo(map);

    markersGroupRef.current = L.layerGroup().addTo(map);
    map.fitBounds(bounds, { padding: [28, 28] });
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersGroupRef.current = null;
    };
  }, [layer]);

  useEffect(() => {
    const group = markersGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const m of markers) {
      const isSelected = hoveredOrSelected?.id === m.id;
      const svgIcon = getMarkerSvgMarkup(m.category, isSelected ? 15 : 13);

      const icon = L.divIcon({
        className: 'knr-picker-marker',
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
              box-shadow:0 0 ${isSelected ? '18px rgba(255,255,255,0.6)' : '10px rgba(0,0,0,0.85)'};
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
              border:1px solid ${isSelected ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.16)'};
              color:#fafafa;
              font-size:10px;
              font-family:monospace;
              white-space:nowrap;
            ">${m.title.replace(/</g, '&lt;')}</div>
          </div>
        `,
        iconSize: [0, 0],
      });

      const lm = L.marker(mcToLatLng(m.coord_x, m.coord_z), { icon });
      lm.on('click', () => {
        setHoveredOrSelected(m);
      });
      lm.on('dblclick', () => {
        onSelect(m.id);
        onClose();
      });
      lm.addTo(group);
    }
  }, [markers, hoveredOrSelected, onSelect, onClose]);

  return (
    <div className="fixed inset-0 z-[2500] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="panel-elevated w-full max-w-4xl h-[78vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MapPin className="w-4 h-4 text-white" />
            <div>
              <h3 className="text-sm font-medium text-white">
                Выбор точки базирования на карте
              </h3>
              <p className="text-xs text-neutral-400">
                Кликните по нужной метке на карте и подтвердите выбор
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Leaflet Map */}
        <div className="flex-1 relative min-h-0">
          <div ref={mapContainerRef} className="w-full h-full" />
        </div>

        {/* Footer Confirm Bar */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#0b0b0d] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs font-mono text-neutral-300">
            {hoveredOrSelected ? (
              <span>
                Выбрано:{' '}
                <span className="text-white font-semibold">{hoveredOrSelected.title}</span>{' '}
                <span className="text-neutral-500">
                  (X: {hoveredOrSelected.coord_x}, Z: {hoveredOrSelected.coord_z})
                </span>
              </span>
            ) : (
              <span className="text-neutral-500">Точка на карте не выбрана</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary px-4 py-2 text-xs cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              disabled={!hoveredOrSelected}
              onClick={() => {
                if (hoveredOrSelected) {
                  onSelect(hoveredOrSelected.id);
                  onClose();
                }
              }}
              className="btn-primary px-5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" /> Выбрать точку
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
