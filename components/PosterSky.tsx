'use client';

import { useEffect, useState, type ReactNode } from 'react';
import styles from './PosterSky.module.css';

/*
 * The "Student" poster scenery behind the wall: a brick campus block along the bottom, paper
 * planes gliding on dotted paths, exam sheets and grad caps drifting, and pen doodles. It is
 * drawn once into the backdrop, so the cards scroll over it without redrawing it.
 */

const Line = ({ vb, children }: { vb: string; children: ReactNode }) => (
  <svg viewBox={vb} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

const Plane = () => (
  <Line vb="0 0 64 64">
    <path d="M4 30 60 6 40 58 30 38Z" fill="#fff" fillOpacity={0.95} />
    <path d="M60 6 30 38M30 38l-2 14 10-8" />
  </Line>
);
const Sheet = () => (
  <Line vb="0 0 48 60">
    <rect x="4" y="2" width="40" height="56" rx="2" fill="#fff" fillOpacity={0.96} stroke="none" />
    <path d="M12 2v56" stroke="#e46b7a" strokeWidth={1.5} />
    <path d="M16 14h22M16 22h22M16 30h18M16 38h22M16 46h14" stroke="#9cc2e6" strokeWidth={1.4} />
  </Line>
);
const Cap = () => (
  <Line vb="0 0 64 64">
    <path d="M2 24 32 10l30 14-30 14Z" fill="#14386f" />
    <path d="M14 30v14c10 8 26 8 36 0V30" fill="#14386f" stroke="#14386f" />
    <path d="M58 26v18" />
    <circle cx="58" cy="46" r="2.5" fill="currentColor" />
  </Line>
);
const Heart = () => (
  <Line vb="0 0 48 48">
    <path d="M24 42S4 30 4 16a10 10 0 0 1 20-2 10 10 0 0 1 20 2c0 14-20 26-20 26Z" />
  </Line>
);
const Star = () => (
  <Line vb="0 0 48 48">
    <path d="M24 4l6 13 14 2-10 10 3 14-13-7-13 7 3-14L4 19l14-2Z" />
  </Line>
);
const Arrow = () => (
  <Line vb="0 0 90 50">
    <path d="M4 40c18-30 40-30 36-10s-20 10-8-10 32-14 52-8M84 12l-10-6M84 12l-8 8" />
  </Line>
);

/** The brick college block: two wings, two towers and a taller centre block with arched windows. */
function Campus() {
  const blocks: [number, number, number, number, number, number][] = [
    [0, 60, 250, 140, 6, 3],
    [950, 60, 250, 140, 6, 3],
    [250, 30, 170, 170, 4, 4],
    [780, 30, 170, 170, 4, 4],
    [470, 0, 260, 200, 5, 5],
  ];
  return (
    <svg className={styles.campus} viewBox="0 0 1200 210" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <pattern id="poster-brick" width="24" height="10" patternUnits="userSpaceOnUse">
          <rect width="24" height="10" fill="#b5634b" />
          <path d="M0 9.5H24M12 0V5M0 5H24" stroke="#8f4a37" strokeWidth={1} opacity={0.5} />
        </pattern>
      </defs>
      {blocks.map(([x, y, w, h, cols, rows]) => {
        const cw = w / cols;
        const rh = (h - 20) / rows;
        const windows = [];
        for (let c = 0; c < cols; c++)
          for (let r = 0; r < rows; r++) {
            const wx = x + c * cw + cw * 0.28;
            const wy = y + 14 + r * rh;
            const ww = cw * 0.44;
            const wh = rh * 0.6;
            windows.push(<path key={`${c}-${r}`} d={`M${wx} ${wy + wh}V${wy + ww / 2}a${ww / 2} ${ww / 2} 0 0 1 ${ww} 0V${wy + wh}Z`} fill="#d8eef3" />);
          }
        return (
          <g key={x}>
            <rect x={x} y={y} width={w} height={h} fill="url(#poster-brick)" />
            <rect x={x - 4} y={y - 8} width={w + 8} height={10} fill="#8f4a37" />
            {windows}
          </g>
        );
      })}
      <rect x="420" y="70" width="50" height="130" fill="#8f4a37" />
      <rect x="730" y="70" width="50" height="130" fill="#8f4a37" />
      <ellipse cx="120" cy="204" rx="90" ry="30" fill="#4e8f4f" />
      <ellipse cx="1080" cy="204" rx="100" ry="32" fill="#4e8f4f" />
      <ellipse cx="600" cy="216" rx="280" ry="18" fill="#5f9c5a" />
    </svg>
  );
}

/** Flight paths drawn for a 1200 × 620 sky, stretched to the real screen. */
const FLIGHTS = [
  'M-60 520 C 200 380, 300 140, 620 170 S 1000 60, 1300 120',
  'M1300 470 C 1000 520, 820 300, 600 330 S 200 160, -80 230',
];

export function PosterSky() {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setSize({ w: window.innerWidth, h: window.innerHeight }));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
    };
  }, []);

  const paths = size
    ? FLIGHTS.map((d) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${Math.round((+x * size.w) / 1200)} ${Math.round((+y * size.h) / 620)}`))
    : [];

  return (
    <div className={styles.sky} aria-hidden>
      <Campus />
      {size && (
        <>
          <svg className={styles.trails} width={size.w} height={size.h}>
            {paths.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
          {paths.map((d, i) => (
            <span key={d} className={styles.plane} style={{ offsetPath: `path('${d}')`, animationDelay: `-${i * 9}s` }}>
              <Plane />
            </span>
          ))}
        </>
      )}
      <span className={`${styles.thing} ${styles.drift}`} style={{ left: '26%', top: '12%', width: 40, height: 50, rotate: '-18deg' }}>
        <Sheet />
      </span>
      <span className={`${styles.thing} ${styles.drift}`} style={{ left: '72%', top: '7%', width: 34, height: 44, rotate: '22deg', animationDelay: '-3s' }}>
        <Sheet />
      </span>
      <span className={`${styles.thing} ${styles.drift}`} style={{ left: '6%', top: '56%', width: 32, height: 40, rotate: '12deg', animationDelay: '-5s' }}>
        <Sheet />
      </span>
      <span className={`${styles.thing} ${styles.drift}`} style={{ right: '7%', top: '62%', width: 36, height: 46, rotate: '-24deg', animationDelay: '-2s' }}>
        <Sheet />
      </span>
      <span className={`${styles.thing} ${styles.drift}`} style={{ left: '38%', top: '5%', width: 46, height: 46, rotate: '-14deg', animationDelay: '-1s' }}>
        <Cap />
      </span>
      <span className={`${styles.thing} ${styles.drift}`} style={{ right: '16%', top: '44%', width: 40, height: 40, rotate: '12deg', animationDelay: '-4s' }}>
        <Cap />
      </span>
      <span className={styles.thing} style={{ left: '20%', top: '34%', width: 26, height: 26 }}>
        <Heart />
      </span>
      <span className={styles.thing} style={{ right: '24%', top: '28%', width: 22, height: 22 }}>
        <Heart />
      </span>
      <span className={`${styles.thing} ${styles.turn}`} style={{ left: '62%', top: '10%', width: 26, height: 26 }}>
        <Star />
      </span>
      <span className={styles.thing} style={{ right: '5%', top: '20%', width: 20, height: 20 }}>
        <Star />
      </span>
      <span className={styles.thing} style={{ left: '7%', top: '40%', width: 90, height: 50, rotate: '-8deg' }}>
        <Arrow />
      </span>
    </div>
  );
}
