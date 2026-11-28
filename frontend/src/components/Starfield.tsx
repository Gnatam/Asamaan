import { useEffect, useRef } from 'react';

interface Star { x: number; y: number; r: number; base: number; speed: number; phase: number; warm: boolean }

/**
 * Champ d'étoiles en canvas : scintillement lent, densité adaptée à l'écran.
 * Animation coupée si l'utilisateur préfère réduire les mouvements.
 */
export function Starfield({ density = 1 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stars: Star[] = [];
    let frame = 0;
    let last = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(((canvas.clientWidth * canvas.clientHeight) / 4200) * density);
      stars = Array.from({ length: count }, () => {
        const big = Math.random() < 0.06;
        return {
          x: Math.random() * canvas.clientWidth,
          y: Math.random() * canvas.clientHeight,
          r: big ? 0.9 + Math.random() * 0.8 : 0.3 + Math.random() * 0.6,
          base: big ? 0.75 : 0.25 + Math.random() * 0.45,
          speed: 0.3 + Math.random() * 1.2,
          phase: Math.random() * Math.PI * 2,
          warm: Math.random() < 0.12,
        };
      });
      draw(0);
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      for (const s of stars) {
        const alpha = reduced ? s.base : s.base * (0.65 + 0.35 * Math.sin(t * 0.001 * s.speed + s.phase));
        ctx.fillStyle = s.warm ? `rgba(255,214,180,${alpha})` : `rgba(205,225,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (t: number) => {
      // ~24 images/s suffisent pour un scintillement, et économisent la batterie.
      if (t - last > 42) { draw(t); last = t; }
      frame = requestAnimationFrame(loop);
    };

    resize();
    window.addEventListener('resize', resize);
    if (!reduced) frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); };
  }, [density]);

  return <canvas ref={ref} className="starfield" aria-hidden="true" />;
}

export function SpaceBackdrop() {
  return <div className="space-backdrop" aria-hidden="true"><Starfield /></div>;
}
