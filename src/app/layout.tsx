import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { AmbientBackground } from '@/components/AmbientBackground';
import './globals.css';

const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-inter',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-jetbrains',
});

export const metadata: Metadata = {
  title: 'КНР Реестр — Командный центр',
  description:
    'Закрытый командный портал Картонной Народной Республики: реестр званий, учёт техники и тактическая карта.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="font-sans antialiased text-[#fafafa] selection:bg-white selection:text-black relative">
        <AmbientBackground />
        <div className="relative z-10 min-h-screen flex flex-col">{children}</div>
      </body>
    </html>
  );
}
