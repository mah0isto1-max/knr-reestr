import { requireViewer } from '@/lib/viewer';
import { AuthProvider } from '@/components/AuthProvider';
import { Sidebar } from '@/components/Sidebar';

export const metadata = { title: 'Армия КНР — KNR OS' };

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireViewer();
  return (
    <AuthProvider initialProfile={profile}>
      <div className="min-h-screen flex flex-col workspace">
        <Sidebar />
        <main id="content" className="flex-1 flex flex-col min-w-0">{children}</main>
      </div>
    </AuthProvider>
  );
}
