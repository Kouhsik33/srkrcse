import type { Metadata, Viewport } from 'next';
import { Alfa_Slab_One, DM_Mono, Figtree, Kalam, Syne } from 'next/font/google';
import './globals.css';

// "Student" poster look: a chunky slab for titles, a friendly sans for text, real-looking handwriting
const display = Alfa_Slab_One({ subsets: ['latin'], weight: '400', variable: '--font-display', display: 'swap' });

const sans = Figtree({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

const hand = Kalam({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-hand', display: 'swap' });

const mono = DM_Mono({ subsets: ['latin'], weight: ['500'], variable: '--font-mono', display: 'swap' });

// classmates' names on their ID passes
const pass = Syne({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-pass', display: 'swap' });

export const metadata: Metadata = {
  title: 'CSE | A Collection of Memories',
  description: 'Different faces. One unforgettable journey.',
  // Anyone with the link can view, but search engines are asked not to list names and faces.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#22AEC4',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${hand.variable} ${mono.variable} ${pass.variable}`}>
      <body>{children}</body>
    </html>
  );
}
