import { AuthProvider } from '@/components/AuthProvider';
import { Desktop } from '@/components/desktop/Desktop';
import { getViewer } from '@/lib/viewer';
import './desktop.css';
import './identity.css';
import './civic.css';
import './community.css';
import './employment.css';
import './organizations.css';
import './publications.css';
import './messages.css';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const profile = await getViewer();
  if (!profile) return <Desktop />;

  return (
    <AuthProvider initialProfile={profile}>
      <Desktop />
    </AuthProvider>
  );
}
