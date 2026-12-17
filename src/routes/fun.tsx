import { createFileRoute } from "@tanstack/react-router";
import { Gamepad2, Play, Shuffle, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { getCtx } from "@/audio/engine";
import { playClick, playDrum, playNote, StepClock, tapScore, type DrumId } from "@/audio/synth";
import { Chip, Field, Notice, PageHeader, Panel } from "@/components/controls";
import { themeColor, useFrame } from "@/components/processing";
import { cn } from "@/lib/utils";
import { pausePlayer } from "@/player/player";

export const Route = createFileRoute("/fun")({
  head: () => ({
    meta: [
      { title: "Fun Mode — SHIT MUSIC" },
      { name: "description", content: "Juegos musicales con sonidos originales: secuenciador visual, Beat Tap, Mix Challenge, pads y visualizador por movimiento." },
      { property: "og:title", content: "Fun Mode — SHIT MUSIC" },
      { property: "og:description", content: "Juegos musicales con sonidos originales: secuenciador visual, Beat Tap, Mix Challenge, pads y visualizador por movimiento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FunPage,
});

const btn =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-secondary/60 px-4 text-sm font-bold transition-colors hover:bg-secondary disabled:opacity-40";

interface Bus {
  ctx: AudioContext;
  out: GainNode;
  analyser: AnalyserNode;
}
let bus: Bus | null = null;
/** Salida propia del Fun Mode (se crea al primer toque). */
function getBus(): Bus {
  if (!bus) {
    const ctx = getCtx();
    const out = ctx.createGain();
    out.gain.value = 0.8;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    out.connect(analyser);
    analyser.connect(ctx.destination);
    bus = { ctx, out, analyser };
  }
  pausePlayer();
  void bus.ctx.resume();
  return bus;
}

function BusSpectrum() {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useRef(new Uint8Array(256));
  useFrame(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(cv.clientWidth * dpr);
    const h = Math.floor(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    g.clearRect(0, 0, w, h);
    if (bus) bus.analyser.getByteFrequencyData(data.current);
    const n = 40;
    const bw = w / n;
    g.fillStyle = themeColor("--primary");
    for (let i = 0; i < n; i++) {
      const v = bus ? (data.current[Math.floor(Math.pow(i / n, 1.6) * 180)] ?? 0) / 255 : 0;
      const bh = Math.max(2 * dpr, v * h);
      g.fillRect(i * bw + bw * 0.15, h - bh, bw * 0.7, bh);
    }
  });
  return <canvas ref={ref} className="block h-28 w-full rounded-xl bg-background" role="img" aria-label="Espectro de lo que estás tocando" />;
}

const DRUMS: { id: DrumId; name: string }[] = [
  { id: "kick", name: "Bombo" },
  { id: "snare", name: "Caja" },
  { id: "hat", name: "Hi-hat" },
  { id: "clap", name: "Palmas" },
];
const emptyGrid = () => DRUMS.map(() => Array.from({ length: 16 }, () => false));

function VisualizerGame() {
  const [grid, setGrid] = useState<boolean[][]>(() => {
    const g = emptyGrid();
    [0, 4, 8, 12].forEach((s) => ((g[0] as boolean[])[s] = true));
    [4, 12].forEach((s) => ((g[1] as boolean[])[s] = true));
    [2, 6, 10, 14].forEach((s) => ((g[2] as boolean[])[s] = true));
    return g;
  });
  const [bpm, setBpm] = useState(110);
  const [step, setStep] = useState(-1);
  const [on, setOn] = useState(false);
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const clock = useRef<StepClock | null>(null);
  useEffect(() => () => clock.current?.stop(), []);
  useEffect(() => {
    if (clock.current) clock.current.bpm = bpm;
  }, [bpm]);

  const toggle = () => {
    if (on) {
      clock.current?.stop();
      setOn(false);
      setStep(-1);
      return;
    }
    const b = getBus();
    clock.current = new StepClock(b.ctx, 4, (s, when) => {
      const i = s % 16;
      DRUMS.forEach((d, r) => {
        if (gridRef.current[r]?.[i]) playDrum(b.ctx, b.out, d.id, when);
      });
      setTimeout(() => setStep(i), Math.max(0, (when - b.ctx.currentTime) * 1000));
    });
    clock.current.bpm = bpm;
    clock.current.start();
    setOn(true);
  };

  return (
    <Panel title="Music Visualizer Game">
      <p className="mb-3 text-sm text-muted-foreground">Enciende casillas para crear un ritmo y mira cómo tu propio sonido dibuja el espectro.</p>
      <BusSpectrum />
      <div className="mt-4 space-y-3">
        {DRUMS.map((d, r) => (
          <div key={d.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
            <span className="text-sm font-semibold">{d.name}</span>
            <div className="grid grid-cols-8 gap-1 sm:grid-cols-[repeat(16,minmax(0,1fr))]">
              {(grid[r] ?? []).map((v, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${d.name}, paso ${i + 1}`}
                  aria-pressed={v}
                  onClick={() => setGrid((g) => g.map((row, rr) => (rr === r ? row.map((x, k) => (k === i ? !x : x)) : row)))}
                  className={cn(
                    "h-10 rounded-md border transition-colors",
                    v ? "metal border-primary-glow/50" : i % 4 === 0 ? "border-line bg-secondary" : "border-border bg-card",
                    step === i && "ring-2 ring-foreground",
                  )}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-[auto_auto_auto_minmax(0,1fr)] sm:items-end">
        <button type="button" className={cn(btn, "metal border-primary-glow/50")} onClick={toggle}>
          {on ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />} {on ? "Parar" : "Tocar"}
        </button>
        <button type="button" className={btn} onClick={() => setGrid(DRUMS.map((_, r) => Array.from({ length: 16 }, (_x, i) => Math.random() < (r === 0 ? (i % 4 === 0 ? 0.9 : 0.1) : r === 2 ? 0.5 : 0.2))))}>
          <Shuffle className="h-4 w-4" /> Al azar
        </button>
        <button type="button" className={btn} onClick={() => setGrid(emptyGrid())}>
          <Trash2 className="h-4 w-4" /> Limpiar
        </button>
        <Field label="Tempo" value={bpm} min={70} max={170} step={1} display={`${bpm} BPM`} onChange={setBpm} />
      </div>
    </Panel>
  );
}

function BeatTap() {
  const [target, setTarget] = useState<number | null>(null);
  const [taps, setTaps] = useState<number[]>([]);
  const [result, setResult] = useState<{ score: number; tappedBpm: number } | null>(null);
  const clock = useRef<StepClock | null>(null);
  useEffect(() => () => clock.current?.stop(), []);
  const NEED = 9;

  const start = () => {
    const b = getBus();
    const bpm = 70 + Math.floor(Math.random() * 16) * 5;
    clock.current?.stop();
    clock.current = new StepClock(b.ctx, 1, (s, when) => playClick(b.ctx, b.out, when, s % 4 === 0));
    clock.current.bpm = bpm;
    clock.current.start();
    setTarget(bpm);
    setTaps([]);
    setResult(null);
  };
  const tap = () => {
    if (target === null || result) return;
    const b = getBus();
    playDrum(b.ctx, b.out, "kick", b.ctx.currentTime, 0.6);
    const next = [...taps, performance.now() / 1000];
    setTaps(next);
    if (next.length >= NEED) {
      clock.current?.stop();
      setResult(tapScore(next, target));
    }
  };

  return (
    <Panel title="Beat Tap">
      <p className="mb-4 text-sm text-muted-foreground">Escucha el metrónomo y toca el pad al ritmo {NEED} veces. Cuanto más regular y ajustado, más puntos.</p>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
        <button
          type="button"
          onPointerDown={tap}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") tap();
          }}
          disabled={target === null || Boolean(result)}
          aria-label="Pad de ritmo"
          className="metal grid aspect-square w-full max-w-64 place-items-center justify-self-center rounded-full font-display text-3xl font-extrabold transition-transform active:scale-95 disabled:opacity-40"
        >
          TAP
        </button>
        <div className="space-y-3">
          <button type="button" className={cn(btn, "w-full")} onClick={start}>
            {target === null ? "Empezar" : "Nuevo ritmo"}
          </button>
          <p role="status" className="rounded-xl bg-background p-4 text-sm">
            {target === null ? (
              "Pulsa Empezar para oír el metrónomo."
            ) : result ? (
              <>
                <span className="block font-display text-4xl font-extrabold text-primary-glow">{result.score} puntos</span>
                El metrónomo iba a {target} BPM y tú tocaste a {result.tappedBpm} BPM.
              </>
            ) : (
              `Toques: ${taps.length} de ${NEED}`
            )}
          </p>
        </div>
      </div>
    </Panel>
  );
}

function MixChallenge() {
  const [hidden, setHidden] = useState<number | null>(null);
  const [mine, setMine] = useState(120);
  const [result, setResult] = useState<string | null>(null);
  const a = useRef<StepClock | null>(null);
  const b = useRef<StepClock | null>(null);
  const stopAll = () => {
    a.current?.stop();
    b.current?.stop();
  };
  useEffect(() => stopAll, []);
  useEffect(() => {
    if (b.current) b.current.bpm = mine;
  }, [mine]);

  const start = () => {
    const bs = getBus();
    stopAll();
    const bpm = 90 + Math.floor(Math.random() * 51);
    a.current = new StepClock(bs.ctx, 1, (_s, when) => playDrum(bs.ctx, bs.out, "kick", when, 0.9));
    a.current.bpm = bpm;
    b.current = new StepClock(bs.ctx, 2, (s, when) => playDrum(bs.ctx, bs.out, s % 2 === 0 ? "clap" : "hat", when, 0.6));
    b.current.bpm = mine;
    a.current.start();
    b.current.start();
    setHidden(bpm);
    setResult(null);
  };
  const check = () => {
    if (hidden === null) return;
    stopAll();
    const diff = Math.abs(hidden - mine);
    const score = Math.max(0, Math.round(100 - diff * 8));
    setResult(`El bombo iba a ${hidden} BPM y tú pusiste ${mine} BPM: ${score} puntos${diff <= 1 ? ". Mezcla clavada." : "."}`);
    setHidden(null);
  };

  return (
    <Panel title="Mix Challenge">
      <p className="mb-4 text-sm text-muted-foreground">
        Suenan dos ritmos: un bombo con tempo secreto y unas palmas que controlas tú. Mueve el tempo hasta que vayan juntos y comprueba.
      </p>
      <Field label="Tempo de tus palmas" value={mine} min={80} max={150} step={1} display={`${mine} BPM`} onChange={setMine} />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" className={btn} onClick={start}>
          {hidden === null ? "Empezar reto" : "Otro tempo"}
        </button>
        <button type="button" className={cn(btn, "metal border-primary-glow/50")} disabled={hidden === null} onClick={check}>
          Comprobar
        </button>
      </div>
      <p role="status" className="mt-3 min-h-12 rounded-xl bg-background p-3 text-sm">
        {result ?? (hidden === null ? "Pulsa Empezar reto para oír los dos ritmos." : "Escucha y ajusta el tempo…")}
      </p>
    </Panel>
  );
}

const NOTES = [130.81, 155.56, 174.61, 196, 233.08, 261.63, 311.13, 349.23, 392, 466.16, 523.25, 622.25];

function Playground() {
  const [hit, setHit] = useState(-1);
  const play = (i: number) => {
    const b = getBus();
    const t = b.ctx.currentTime;
    const drum = DRUMS[i];
    if (drum) playDrum(b.ctx, b.out, drum.id, t);
    else playNote(b.ctx, b.out, NOTES[i - 4] ?? 220, t, 0.5, i < 10 ? "sawtooth" : "triangle");
    setHit(i);
    setTimeout(() => setHit((h) => (h === i ? -1 : h)), 140);
  };
  return (
    <Panel title="Sound Playground">
      <p className="mb-3 text-sm text-muted-foreground">Dieciséis pads con sonidos generados en la app: cuatro percusiones y doce notas.</p>
      <BusSpectrum />
      <div className="mt-4 grid grid-cols-4 gap-2">
        {Array.from({ length: 16 }, (_, i) => (
          <button
            key={i}
            type="button"
            onPointerDown={() => play(i)}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") play(i);
            }}
            aria-label={DRUMS[i]?.name ?? `Nota ${i - 3}`}
            className={cn(
              "aspect-square rounded-2xl border text-sm font-bold transition-transform active:scale-95",
              hit === i ? "metal border-primary-glow/50" : i < 4 ? "border-line bg-secondary" : "border-border bg-card",
            )}
          >
            {DRUMS[i]?.name ?? i - 3}
          </button>
        ))}
      </div>
    </Panel>
  );
}

interface Dot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

function ShakeVisualizer() {
  const [mode, setMode] = useState<"off" | "motion" | "pointer" | "denied">("off");
  const ref = useRef<HTMLCanvasElement>(null);
  const energy = useRef(0);
  const dots = useRef<Dot[]>([]);
  const lastShake = useRef(0);
  const gotMotion = useRef(false);

  useEffect(() => {
    if (mode !== "motion") return;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.acceleration;
      if (!a || a.x === null) return;
      gotMotion.current = true;
      energy.current = Math.min(1, energy.current + Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) / 40);
    };
    window.addEventListener("devicemotion", onMotion);
    const id = setTimeout(() => {
      if (!gotMotion.current) setMode("pointer");
    }, 2500);
    return () => {
      window.removeEventListener("devicemotion", onMotion);
      clearTimeout(id);
    };
  }, [mode]);

  const enable = async () => {
    getBus();
    const DM = typeof DeviceMotionEvent !== "undefined" ? (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }) : null;
    if (!DM) return setMode("pointer");
    if (DM.requestPermission) {
      try {
        if ((await DM.requestPermission()) !== "granted") return setMode("denied");
      } catch {
        return setMode("denied");
      }
    }
    setMode("motion");
  };

  useFrame((t) => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(cv.clientWidth * dpr);
    const h = Math.floor(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const e = energy.current;
    energy.current = e * 0.92;
    if (e > 0.5 && t - lastShake.current > 110 && bus) {
      lastShake.current = t;
      playDrum(bus.ctx, bus.out, "hat", bus.ctx.currentTime, e);
    }
    for (let k = 0; k < Math.round(e * 8) && dots.current.length < 300; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (2 + e * 9) * dpr;
      dots.current.push({ x: w / 2, y: h / 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1 });
    }
    g.clearRect(0, 0, w, h);
    const glow = themeColor("--primary-glow");
    const main = themeColor("--primary");
    dots.current = dots.current.filter((d) => {
      d.x += d.vx;
      d.y += d.vy;
      d.life -= 0.02;
      if (d.life <= 0) return false;
      g.globalAlpha = d.life;
      g.fillStyle = d.life > 0.6 ? glow : main;
      g.beginPath();
      g.arc(d.x, d.y, (1 + d.life * 3) * dpr, 0, Math.PI * 2);
      g.fill();
      return true;
    });
    g.globalAlpha = 1;
    g.fillStyle = themeColor("--primary-mid");
    g.beginPath();
    g.arc(w / 2, h / 2, (12 + e * 40) * dpr, 0, Math.PI * 2);
    g.fill();
  });

  return (
    <Panel title="Shake Visualizer">
      <p className="mb-3 text-sm text-muted-foreground">Agita el teléfono: cuanto más lo muevas, más partículas y más fuerte suena el shaker.</p>
      <canvas
        ref={ref}
        onPointerMove={(e) => {
          if (mode === "pointer") energy.current = Math.min(1, energy.current + Math.hypot(e.movementX, e.movementY) / 120);
        }}
        className="block h-64 w-full touch-none rounded-xl bg-background"
        role="img"
        aria-label="Partículas que reaccionan al movimiento"
      />
      <div className="mt-3">
        {mode === "off" ? (
          <button type="button" className={cn(btn, "metal w-full border-primary-glow/50")} onClick={() => void enable()}>
            Activar sensor de movimiento
          </button>
        ) : mode === "motion" ? (
          <Notice>Sensor activo. Agita el dispositivo.</Notice>
        ) : mode === "pointer" ? (
          <Notice>Este dispositivo no envía datos de movimiento. Desliza el dedo o el ratón sobre el recuadro para jugar igual.</Notice>
        ) : (
          <Notice>No se concedió permiso al sensor de movimiento. Puedes volver a intentarlo desde los ajustes del navegador.</Notice>
        )}
      </div>
    </Panel>
  );
}

const GAMES = [
  { id: "viz", name: "Music Visualizer Game", C: VisualizerGame },
  { id: "tap", name: "Beat Tap", C: BeatTap },
  { id: "mix", name: "Mix Challenge", C: MixChallenge },
  { id: "pads", name: "Sound Playground", C: Playground },
  { id: "shake", name: "Shake Visualizer", C: ShakeVisualizer },
] as const;

function FunPage() {
  const [game, setGame] = useState<(typeof GAMES)[number]["id"]>("viz");
  const Game = (GAMES.find((g) => g.id === game) ?? GAMES[0]).C;
  return (
    <div>
      <PageHeader icon={Gamepad2} title="Fun Mode" subtitle="Juegos con sonidos originales creados en la app. Al jugar se pausa la música." />
      <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Juego">
        {GAMES.map((g) => (
          <Chip key={g.id} active={game === g.id} onClick={() => setGame(g.id)}>
            <span className="whitespace-nowrap">{g.name}</span>
          </Chip>
        ))}
      </div>
      <div className="mx-auto max-w-3xl">
        <Game key={game} />
      </div>
    </div>
  );
}
