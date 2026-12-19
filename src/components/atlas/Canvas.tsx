'use client';

import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { AtlasImage, Place, Point } from './model';

type Props = {
  image: AtlasImage;
  url: string;
  places: Place[];
  selected?: number;
  choosing: boolean;
  draft?: Point;
  onPick: (point: Point) => void;
  onSelect: (id: number) => void;
  onError: () => void;
};

function position(point: Point, image: AtlasImage): L.LatLngTuple {
  return [-point.v * image.height, point.u * image.width];
}

export function Canvas({
  image,
  url,
  places,
  selected,
  choosing,
  draft,
  onPick,
  onSelect,
  onError,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const instance = useRef<L.Map | null>(null);

  useEffect(() => {
    const node = root.current!;
    const bounds = L.latLngBounds([-image.height, 0], [0, image.width]);
    const map = L.map(node, {
      crs: L.CRS.Simple,
      minZoom: -10,
      maxZoom: 5,
      zoomSnap: 0.25,
      attributionControl: false,
      maxBounds: bounds.pad(0.35),
      maxBoundsViscosity: 0.85,
    });
    instance.current = map;
    L.imageOverlay(url, bounds).on('error', onError).addTo(map);
    map.fitBounds(bounds, { animate: false, padding: [12, 12] });
    map.setMinZoom(map.getZoom() - 0.5);
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(node);
    return () => {
      observer.disconnect();
      map.remove();
      instance.current = null;
    };
  }, [image, url, onError]);

  useEffect(() => {
    if (!choosing) return;
    const map = instance.current!;
    function pick({ latlng }: L.LeafletMouseEvent) {
      const u = latlng.lng / image.width;
      const v = -latlng.lat / image.height;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) onPick({ u, v });
    }
    map.on('click', pick);
    return () => {
      map.off('click', pick);
    };
  }, [choosing, image, onPick]);

  useEffect(() => {
    const map = instance.current!;
    const group = L.layerGroup().addTo(map);
    for (const place of places) {
      const active = selected === place.id;
      if ((draft && active) || (place.status !== 'approved' && !active)) continue;
      const label = document.createElement('span');
      label.textContent = String(place.id);
      const name = document.createElement('span');
      name.textContent = place.name;
      const marker = L.marker(position(place, image), {
        icon: L.divIcon({
          className: 'atlas-pin ' + place.status + (active ? ' selected' : ''),
          html: label,
          iconSize: [30, 30],
        }),
        title: place.name,
        alt: place.name,
        interactive: !choosing && !draft,
        keyboard: !choosing && !draft,
        zIndexOffset: active ? 1000 : 0,
      }).addTo(group);
      marker.getElement()?.setAttribute('aria-label', place.name);
      marker.bindTooltip(name, { direction: 'top', offset: [0, -16] });
      marker.on('click', () => onSelect(place.id));
    }
    if (draft)
      L.circleMarker(position(draft, image), {
        radius: 9,
        weight: 3,
        color: '#fff',
        fillColor: '#3378d6',
        fillOpacity: 1,
        interactive: false,
      }).addTo(group);
    return () => {
      group.remove();
    };
  }, [places, selected, image, draft, choosing, onSelect]);

  useEffect(() => {
    const map = instance.current!;
    const place = places.find((item) => item.id === selected);
    if (place) map.panTo(position(place, image), { animate: false });
  }, [selected, places, image]);

  return (
    <div
      className={'atlas-canvas' + (choosing ? ' picking' : '')}
      ref={root}
      aria-label="Карта и постоянные метки"
    />
  );
}
