import { useEffect, useRef } from "react";

type Point = { x: number; y: number };
type RGB = { r: number; g: number; b: number };

/** Target-seeking particle motion adapted from the supplied ParticleTextEffect. */
class Particle {
  pos: Point;
  vel: Point = { x: 0, y: 0 };
  maxSpeed = 6 + Math.random() * 5;
  maxForce = this.maxSpeed * 0.055;

  constructor(public target: Point, width: number, height: number, public color: RGB) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.min(width, height) * (0.4 + Math.random() * 0.6);
    this.pos = {
      x: width / 2 + Math.cos(angle) * radius,
      y: height / 2 + Math.sin(angle) * radius,
    };
  }

  move(step: number) {
    const dx = this.target.x - this.pos.x;
    const dy = this.target.y - this.pos.y;
    const distance = Math.hypot(dx, dy);
    const speed = this.maxSpeed * Math.min(distance / 75, 1);
    const steerX = (distance ? dx / distance * speed : 0) - this.vel.x;
    const steerY = (distance ? dy / distance * speed : 0) - this.vel.y;
    const magnitude = Math.hypot(steerX, steerY);
    const force = Math.min(this.maxForce / (magnitude || 1), 1);
    this.vel.x += steerX * force * step;
    this.vel.y += steerY * force * step;
    this.pos.x += this.vel.x * step;
    this.pos.y += this.vel.y * step;
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = `rgb(${this.color.r},${this.color.g},${this.color.b})`;
    ctx.fillRect(this.pos.x, this.pos.y, 2, 2);
  }
}

type Props = { text?: string; className?: string };

export function ParticleTextEffect({ text = "bem-vindo ao octo", className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let previous = 0;
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let destroyed = false;

    const drawStaticText = () => {
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#8be4c3";
      ctx.font = `700 ${Math.max(18, Math.min(86, width / (text.length * 0.57)))}px Arial`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, width / 2, height / 2, width - 32);
    };

    const resize = () => {
      width = Math.max(1, Math.min(1440, Math.round(host.clientWidth)));
      height = Math.max(1, Math.min(900, Math.round(host.clientHeight)));
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const offscreen = document.createElement("canvas");
      offscreen.width = width;
      offscreen.height = height;
      const ink = offscreen.getContext("2d");
      if (!ink) { drawStaticText(); return; }
      const lines = width < 640 && text === "bem-vindo ao octo" ? ["bem-vindo", "ao octo"] : [text];
      const longest = Math.max(...lines.map(line => line.length));
      const fontSize = Math.max(18, Math.min(100, (width - 48) / (longest * 0.59)));
      ink.font = `700 ${fontSize}px Arial`;
      ink.textAlign = "center";
      ink.textBaseline = "middle";
      ink.fillStyle = "white";
      lines.forEach((line, i) => {
        ink.fillText(line, width / 2, height / 2 + (i - (lines.length - 1) / 2) * fontSize * 1.22, width - 32);
      });
      const pixels = ink.getImageData(0, 0, width, height).data;
      particles = [];
      const palette: RGB[] = [{ r: 100, g: 221, b: 180 }, { r: 171, g: 238, b: 216 }, { r: 136, g: 175, b: 255 }];
      for (let y = 0; y < height; y += 4) {
        for (let x = 0; x < width; x += 3) {
          if ((pixels[(y * width + x) * 4 + 3] ?? 0) > 100) {
            particles.push(new Particle({ x, y }, width, height, palette[Math.floor(Math.random() * palette.length)]!));
          }
        }
      }
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, width, height);
      if (motion.matches) drawStaticText();
    };

    const animate = (now: number) => {
      if (destroyed || motion.matches) return;
      const step = previous ? Math.min((now - previous) / (1000 / 60), 2) : 1;
      previous = now;
      // The supplied effect's translucent background leaves a short motion trail.
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      ctx.fillRect(0, 0, width, height);
      for (const particle of particles) { particle.move(step); particle.draw(ctx); }
      frame = requestAnimationFrame(animate);
    };
    const onMotionChange = () => {
      cancelAnimationFrame(frame);
      previous = 0;
      resize();
      if (!motion.matches) frame = requestAnimationFrame(animate);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    if (!motion.matches) frame = requestAnimationFrame(animate);
    motion.addEventListener("change", onMotionChange);
    return () => {
      destroyed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener("change", onMotionChange);
      particles = [];
    };
  }, [text]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
