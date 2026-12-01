import { useEffect, useRef } from "react";

/**
 * Dissolves an image into drifting particles of its own pixels.
 * Plays once over its parent (absolute, full size) and calls onDone when the particles have faded.
 */
export function DissolveBurst({ src, color, duration = 900, onDone }: { src: string; color: string; duration?: number; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) { done.current(); return; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { const t = setTimeout(() => done.current(), 150); return () => clearTimeout(t); }
    let raf = 0;
    let cancelled = false;
    const img = new Image();
    img.src = src;
    img.onload = () => {
      if (cancelled) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
      // the image sits where the front card is: centred, about 60% of the stage height
      const size = Math.min(rect.height * 0.62, rect.width * 0.36);
      const scale = size / Math.max(img.width, img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      const ox = (rect.width - w) / 2;
      const oy = (rect.height - h) / 2;
      const sample = document.createElement("canvas");
      const cell = 5;
      sample.width = Math.ceil(w / cell);
      sample.height = Math.ceil(h / cell);
      const sctx = sample.getContext("2d")!;
      sctx.drawImage(img, 0, 0, sample.width, sample.height);
      const data = sctx.getImageData(0, 0, sample.width, sample.height).data;
      type P = { x: number; y: number; vx: number; vy: number; c: string; delay: number; s: number };
      const parts: P[] = [];
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      for (let y = 0; y < sample.height; y++) {
        for (let x = 0; x < sample.width; x++) {
          const i = (y * sample.width + x) * 4;
          if (data[i + 3]! < 40) continue;
          const px = ox + x * cell;
          const py = oy + y * cell;
          const ang = Math.atan2(py - cy, px - cx) + (Math.random() - 0.5) * 0.9;
          const speed = 40 + Math.random() * 220;
          parts.push({
            x: px, y: py, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 60 * Math.random(),
            c: `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`,
            // dissolve sweeps from the top of the image downwards
            delay: (y / sample.height) * 0.35 + Math.random() * 0.15, s: cell * (0.7 + Math.random() * 0.6),
          });
        }
      }
      const start = performance.now();
      const frame = (now: number) => {
        const t = (now - start) / duration;
        ctx.clearRect(0, 0, rect.width, rect.height);
        const glow = Math.max(0, 1 - t * 1.4);
        if (glow > 0) {
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.9);
          g.addColorStop(0, `${color}${Math.round(glow * 120).toString(16).padStart(2, "0")}`);
          g.addColorStop(1, `${color}00`);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, rect.width, rect.height);
        }
        for (const p of parts) {
          const local = Math.max(0, (t - p.delay) / (1 - p.delay));
          const e = local * local;
          const alpha = 1 - local;
          if (alpha <= 0) continue;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.c;
          const sz = p.s * (1 - local * 0.6);
          ctx.fillRect(p.x + p.vx * e, p.y + p.vy * e, sz, sz);
        }
        ctx.globalAlpha = 1;
        if (t < 1) raf = requestAnimationFrame(frame);
        else done.current();
      };
      raf = requestAnimationFrame(frame);
    };
    img.onerror = () => done.current();
    return () => { cancelled = true; cancelAnimationFrame(raf); };
  }, [src, color, duration]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 z-10 h-full w-full" />;
}
