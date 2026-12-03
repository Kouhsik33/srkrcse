import type { Metadata, Viewport } from 'next';
import { Caveat, Cormorant_Garamond, Inter } from 'next/font/google';
import './globals.css';

const display = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
});

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

const hand = Caveat({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-hand', display: 'swap' });

export const metadata: Metadata = {
  title: 'CSE | A Collection of Memories',
  description: 'Different faces. One unforgettable journey.',
  // Anyone with the link can view, but search engines are asked not to list names and faces.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0C1822',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${hand.variable}`}>
      <body>{children}</body>
    </html>
  );
}
