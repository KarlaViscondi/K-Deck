import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { PwaRegister } from '@/components/ui/PwaRegister';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const preferredRegion = 'gru1';

export const metadata: Metadata = {
  title: 'K-Deck — Assistente Pessoal',
  description:
    'Assistente pessoal modular para orçamento real, fatura compartilhada do cartão, acerto com familiares, débito, Vale Alimentação, caixinhas CDI e lista de mercado.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'K-Deck',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#09090b',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
