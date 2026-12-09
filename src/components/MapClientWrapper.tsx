'use client';

import dynamic from 'next/dynamic';
import type { MapLayer, MapMarker, Rank } from '@/types/database';

const TacticalMapDynamic = dynamic(
  () => import('@/components/TacticalMap').then((mod) => mod.TacticalMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[calc(100vh-3.5rem)] lg:h-screen flex items-center justify-center bg-[#070a0f] font-mono text-xs text-slate-400">
        Загрузка тактической карты КНР...
      </div>
    ),
  }
);

export function MapClientWrapper(props: {
  initialLayers: MapLayer[];
  initialMarkers: MapMarker[];
  ranks: Rank[];
}) {
  return <TacticalMapDynamic {...props} />;
}
