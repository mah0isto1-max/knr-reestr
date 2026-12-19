import {
  CarFront,
  IdCard,
  Landmark,
  Map,
  Settings,
  Shield,
  StickyNote,
  UsersRound,
} from 'lucide-react';
import type { AppId } from '@/lib/apps';

const icons = {
  army: Shield,
  map: Map,
  personnel: UsersRound,
  transport: CarFront,
  grants: Landmark,
  profile: IdCard,
  notes: StickyNote,
  settings: Settings,
};

export function AppIcon({ id }: { id: AppId }) {
  const Icon = icons[id];
  return (
    <span className="app-art" data-icon={id} aria-hidden="true">
      <Icon strokeWidth={1.7}>{id === 'army' && <path d="m8 10 4-2 4 2m-8 4 4-2 4 2" />}</Icon>
    </span>
  );
}
