import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
  speed: number;
  sprite: number;
  alpha: number;
}

const HUES = [214, 200, 262, 190];

function makeSprite(hue: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `hsla(${hue}, 100%, 82%, 1)`);
  grad.addColorStop(0.25, `hsla(${hue}, 100%, 66%, 0.55)`);
  grad.addColorStop(1, `hsla(${hue}, 100%, 50%, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/**
 * Partículas luminosas que ascienden despacio detrás de la interfaz.
 * Ligero: sprites pre-renderizados, densidad según el área, pausa cuando la
 * pestaña no está visible y se desactiva con movimiento reducido.
 */
export function ParticleField({ enabled }: { enabled: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const sprites = HUES.map(makeSprite);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    let raf = 0;
    let running = true;

    const spawn = (anywhere: boolean): Particle => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 12,
      r: 0.6 + Math.random() * 1.7,
      vy: 0.06 + Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2,
      speed: 0.004 + Math.random() * 0.01,
      sprite: Math.floor(Math.random() * sprites.length),
      alpha: 0.22 + Math.random() * 0.5,
    });

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(56, Math.max(22, (w * h) / 17000)));
      particles = Array.from({ length: count }, () => spawn(true));
    };

    const tick = () => {
      if (!running) return;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (const p of particles) {
        p.y -= p.vy;
        p.phase += p.speed;
        if (p.y < -16) Object.assign(p, spawn(false));
        const x = p.x + Math.sin(p.phase) * 9;
        const twinkle = 0.55 + 0.45 * Math.sin(p.phase * 2.3);
        const size = p.r * 9;
        ctx.globalAlpha = p.alpha * twinkle;
        ctx.drawImage(sprites[p.sprite]!, x - size / 2, p.y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        raf = requestAnimationFrame(tick);
      }
    };

    resize();
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);

  if (!enabled) return null;
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-0" aria-hidden data-testid="particles" />;
}
