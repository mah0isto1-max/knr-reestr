import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { initTheme } from '@/lib/themes';
import './globals.css';
import './themes.css';
import './motion.css';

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ru"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: initTheme }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
