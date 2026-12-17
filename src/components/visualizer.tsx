import { useEffect, useRef } from "react";

import { peekEngine } from "@/audio/engine";
import { engineStore } from "@/audio/params";
import { themeColor, useFrame } from "@/components/processing";
import { cn } from "@/lib/utils";
import { playerStore } from "@/player/player";

export const VIZ_MODES = [
  { id: "bars", name: "Spectrum Bars", real: true },
  { id: "circular", name: "Circular Spectrum", real: true },
  { id: "wave", name: "Waveform", real: true },
  { id: "pulse", name: "Neon Pulse", real: true },
  { id: "bass", name: "Bass Meter", real: true },
  { id: "waves", name: "Frequency Waves", real: true },
  { id: "particles", name: "Particles", real: true },
  { id: "vinyl", name: "Vinyl Rotation", real: false },
] as const;
export type VizMode = (typeof VIZ_MODES)[number]["id"];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/**
 * Visualizador con datos reales del AnalyserNode. Sin audio analizable dibuja
 * un estado en reposo; solo "Vinyl Rotation" es una animación decorativa.
 */
export function Visualizer({
  mode,
  sensitivity = 1,
  className,
}: {
  mode: VizMode;
  sensitivity?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const colors = useRef({ deep: "", mid: "", main: "", glow: "", gray: "", line: "", bg: "" });
  const parts = useRef<Particle[]>([]);
  const angle = useRef(0);
  const lastT = useRef(0);

  useEffect(() => {
    colors.current = {
      deep: themeColor("--primary-deep"),
      mid: themeColor("--primary-mid"),
      main: themeColor("--primary"),
      glow: themeColor("--primary-glow"),
      gray: themeColor("--secondary"),
      line: themeColor("--line"),
      bg: themeColor("--background"),
    };
  }, []);

  useFrame((t) => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(cv.clientWidth * dpr);
    const h = Math.floor(cv.clientHeight * dpr);
    if (w === 0 || h === 0) return;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const dt = Math.min(0.05, (t - lastT.current) / 1000);
    lastT.current = t;
    const c = colors.current;
    const engine = peekEngine();
    const live = Boolean(engine && !engine.paused && engineStore.get().processable === true);
    const spec = live && engine ? engine.spectrum() : null;
    const bass = live && engine ? Math.min(1, engine.bassLevel() * sensitivity) : 0;
    const at = (i: number) => Math.min(1, ((spec?.[i] ?? 0) / 255) * sensitivity);
    const usable = spec ? Math.floor(spec.length * 0.6) : 0;
    const band = (k: number, n: number) => {
      if (!spec) return 0;
      // escala logarítmica: más detalle en graves
      const a = Math.floor(Math.pow(usable, k / n));
      const b = Math.max(a + 1, Math.floor(Math.pow(usable, (k + 1) / n)));
      let m = 0;
      for (let i = a; i < b; i++) m = Math.max(m, at(i));
      return m;
    };
    g.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const grad = (y0: number, y1: number) => {
      const gr = g.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, c.glow);
      gr.addColorStop(0.5, c.main);
      gr.addColorStop(1, c.deep);
      return gr;
    };

    if (mode === "bars") {
      const n = Math.max(16, Math.min(64, Math.floor(w / (9 * dpr))));
      const bw = w / n;
      g.fillStyle = grad(0, h);
      for (let k = 0; k < n; k++) {
        const v = band(k, n);
        const bh = Math.max(2 * dpr, v * h * 0.95);
        g.fillRect(k * bw + bw * 0.15, h - bh, bw * 0.7, bh);
      }
    } else if (mode === "circular") {
      const n = 72;
      const r0 = Math.min(w, h) * 0.2 * (1 + bass * 0.15);
      g.lineWidth = Math.max(2, (Math.PI * 2 * r0) / n / 2);
      g.lineCap = "round";
      for (let k = 0; k < n; k++) {
        const v = band(k % (n / 2), n / 2);
        const a = (k / n) * Math.PI * 2 - Math.PI / 2;
        const r1 = r0 + 4 * dpr + v * Math.min(w, h) * 0.26;
        g.strokeStyle = v > 0.7 ? c.glow : v > 0.35 ? c.main : c.mid;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        g.stroke();
      }
    } else if (mode === "wave") {
      const wave = live && engine ? engine.waveform() : null;
      g.strokeStyle = c.main;
      g.lineWidth = 2.5 * dpr;
      g.beginPath();
      const n = wave ? wave.length : 2;
      for (let i = 0; i < n; i++) {
        const v = wave ? ((wave[i] ?? 128) - 128) / 128 : 0;
        const x = (i / (n - 1)) * w;
        const y = cy + v * h * 0.45 * sensitivity;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    } else if (mode === "pulse") {
      const rings = 5;
      for (let k = 0; k < rings; k++) {
        const v = band(k * 2, rings * 2 + 2);
        const r = Math.min(w, h) * (0.1 + k * 0.08) * (1 + v * 0.35);
        g.strokeStyle = k % 2 === 0 ? c.glow : c.main;
        g.globalAlpha = 0.25 + v * 0.75;
        g.lineWidth = (2 + v * 8) * dpr;
        g.shadowColor = c.main;
        g.shadowBlur = v * 30 * dpr;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.shadowBlur = 0;
    } else if (mode === "bass") {
      const labels = ["Sub", "Bass", "Punch", "Low mid"];
      const hz = [45, 90, 160, 280];
      const bin = engine ? engine.ctx.sampleRate / engine.analyser.fftSize : 21;
      const bw = w / labels.length;
      g.font = `${12 * dpr}px sans-serif`;
      g.textAlign = "center";
      labels.forEach((label, k) => {
        const i = Math.max(1, Math.round((hz[k] ?? 60) / bin));
        const v = Math.max(at(i), at(i + 1));
        const segs = 16;
        const sh = (h - 28 * dpr) / segs;
        for (let s = 0; s < segs; s++) {
          const on = s < Math.round(v * segs);
          g.fillStyle = !on ? c.gray : s > segs - 3 ? c.glow : s > segs - 8 ? c.main : c.mid;
          g.fillRect(k * bw + bw * 0.2, h - 24 * dpr - (s + 1) * sh + 2 * dpr, bw * 0.6, sh - 3 * dpr);
        }
        g.fillStyle = c.line;
        g.fillText(label, k * bw + bw / 2, h - 6 * dpr);
      });
    } else if (mode === "waves") {
      const layers = [c.deep, c.mid, c.main, c.glow];
      layers.forEach((color, l) => {
        g.strokeStyle = color;
        g.lineWidth = 2 * dpr;
        g.beginPath();
        const n = 48;
        for (let k = 0; k <= n; k++) {
          const v = band(Math.min(n - 1, k), n) * (1 - l * 0.18);
          const x = (k / n) * w;
          const y = h * (0.85 - l * 0.12) - v * h * 0.5 + Math.sin(k * 0.5 + t / 600 + l) * 3 * dpr * (live ? 1 : 0);
          if (k === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      });
    } else if (mode === "particles") {
      const ps = parts.current;
      const spawn = Math.round(bass * bass * 10);
      for (let k = 0; k < spawn && ps.length < 260; k++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (60 + bass * 420) * dpr;
        ps.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1 });
      }
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        if (!p) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt * 0.7;
        if (p.life <= 0) {
          ps.splice(i, 1);
          continue;
        }
        g.globalAlpha = p.life;
        g.fillStyle = p.life > 0.6 ? c.glow : c.main;
        g.beginPath();
        g.arc(p.x, p.y, (1.5 + p.life * 2.5) * dpr, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      g.fillStyle = c.mid;
      g.beginPath();
      g.arc(cx, cy, (10 + bass * 26) * dpr, 0, Math.PI * 2);
      g.fill();
    } else {
      const playing = playerStore.get().playing;
      if (playing) angle.current += dt * ((33.3 / 60) * Math.PI * 2);
      const r = Math.min(w, h) * 0.42 * (1 + bass * 0.03);
      g.save();
      g.translate(cx, cy);
      g.rotate(angle.current);
      g.fillStyle = c.bg;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = c.gray;
      g.lineWidth = dpr;
      for (let k = 0; k < 14; k++) {
        g.beginPath();
        g.arc(0, 0, r * (0.42 + k * 0.04), 0, Math.PI * 2);
        g.stroke();
      }
      g.strokeStyle = c.line;
      g.lineWidth = 2 * dpr;
      g.beginPath();
      g.arc(0, 0, r * 0.7, -0.4, 0.5);
      g.stroke();
      const lab = g.createLinearGradient(-r * 0.35, -r * 0.35, r * 0.35, r * 0.35);
      lab.addColorStop(0, c.glow);
      lab.addColorStop(0.5, c.deep);
      lab.addColorStop(1, c.main);
      g.fillStyle = lab;
      g.beginPath();
      g.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = c.bg;
      g.fillRect(-r * 0.2, -2 * dpr, r * 0.12, 4 * dpr);
      g.beginPath();
      g.arc(0, 0, r * 0.045, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  });

  return <canvas ref={ref} className={cn("block h-full w-full", className)} aria-label="Visualizador de audio" role="img" />;
}
