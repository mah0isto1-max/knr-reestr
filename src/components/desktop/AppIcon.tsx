import {
  MessageCircle,
  BookOpen,
  Newspaper,
  Building2,
  BriefcaseBusiness,
  IdCard,
  Map,
  Settings,
  Shield,
} from 'lucide-react';
import type { AppId } from '@/lib/apps';

const icons = {
  army: Shield,
  map: Map,
  profile: IdCard,
  employment: BriefcaseBusiness,
  organizations: Building2,
  laws: BookOpen,
  news: Newspaper,
  messages: MessageCircle,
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
