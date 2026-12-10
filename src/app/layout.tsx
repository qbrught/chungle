import type { Metadata, Viewport } from 'next';
import { Anton, Inter, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const anton = Anton({ weight: '400', subsets: ['latin'], variable: '--font-display' });
const inter = Inter({ weight: ['400', '500', '600'], subsets: ['latin'], variable: '--font-body' });
const mono = IBM_Plex_Mono({ weight: ['400', '500'], subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Chungle · race your friends through daily games',
  description: 'Pick a map of daily games, share the link, and race head to head. Chungle keeps the clock, reads your share text and crowns a winner.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F4F3F0',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anton.variable} ${inter.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
