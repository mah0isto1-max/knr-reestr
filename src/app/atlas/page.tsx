import { requireViewer } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { Atlas } from '@/components/atlas/Atlas';
import './atlas.css';

export const metadata = { title: 'Гражданская карта — KNR OS' };

export default async function AtlasPage() {
  const viewer = await requireViewer();
  return <Atlas viewerId={viewer.id} canEdit={hasPermission(viewer, 'map_manage_layers')} />;
}
