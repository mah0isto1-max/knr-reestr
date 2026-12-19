'use client';

import dynamic from 'next/dynamic';
import type { MapDrawing, MapLayer, MapMarker, MapPlan, Rank } from '@/types/database';

const TacticalMapDynamic = dynamic(
  () => import('@/components/TacticalMap').then((mod) => mod.TacticalMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[calc(100dvh-73px)] flex items-center justify-center bg-base font-mono text-xs text-muted">
        Загрузка тактической карты КНР...
      </div>
    ),
  }
);

export function MapClientWrapper(props: {
  initialLayers: MapLayer[];
  initialMarkers: MapMarker[];
  initialDrawings: MapDrawing[];
  initialPlans: MapPlan[];
  ranks: Rank[];
}) {
  return <TacticalMapDynamic {...props} />;
}
