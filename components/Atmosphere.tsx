'use client';

import { useEffect, useRef } from 'react';
import styles from './Atmosphere.module.css';

/** Foreground layers: drifting dust, vignette, film grain. Never intercept pointer events. */
export function AtmosphereOverlay({ active }: { active: boolean }) {
  return (
    <>
      <Dust active={active} />
      <div className={styles.vignette} aria-hidden />
      <div className={styles.grain} aria-hidden />
    </>
  );
}

function Dust({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let frame = 0;

    type Mote = { x: number; y: number; r: number; a: number; vy: number; sway: number; phase: number; blue: boolean };
    let motes: Mote[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(80, (width * height) / 22000));
      motes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.4 + Math.random() * 1.3,
        a: 0.08 + Math.random() * 0.32,
        vy: 0.05 + Math.random() * 0.18,
        sway: 0.2 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        blue: Math.random() > 0.55,
      }));
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const m of motes) {
        if (!reduced) {
          m.y -= m.vy;
          m.x += Math.sin(t / 3000 + m.phase) * 0.12 * m.sway;
          if (m.y < -4) {
            m.y = height + 4;
            m.x = Math.random() * width;
          }
        }
        const twinkle = 0.6 + 0.4 * Math.sin(t / 1400 + m.phase * 3);
        ctx.globalAlpha = m.a * twinkle;
        ctx.fillStyle = m.blue ? '#9ABFD8' : '#E0E4E8';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduced) frame = requestAnimationFrame(draw);
    };

    resize();
    frame = requestAnimationFrame(draw);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [active]);

  return <canvas ref={canvasRef} className={styles.dust} aria-hidden />;
}
