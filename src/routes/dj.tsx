import { createFileRoute } from "@tanstack/react-router";
import { Disc3, Loader2, Pause, Play, Search, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getDJ, TRANSITIONS, type Deck, type DeckId, type DJEngine, type TransitionKind } from "@/audio/dj";
import { Chip, Field, Meter, Notice, PageHeader, Panel } from "@/components/controls";
import { Cover } from "@/components/music";
import { themeColor, useFrame } from "@/components/processing";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { describeError, searchTracks } from "@/music/musicHub";
import { formatTime, type Track } from "@/music/types";
import { playerStore } from "@/player/player";

export const Route = createFileRoute("/dj")({
  head: () => ({
    meta: [
      { title: "DJ Mixer — SHIT MUSIC" },
      { name: "description", content: "Mezclador de dos decks independientes con crossfader, EQ, hot cues, loops, BPM medido y transiciones." },
      { property: "og:title", content: "DJ Mixer — SHIT MUSIC" },
      { property: "og:description", content: "Mezclador de dos decks independientes con crossfader, EQ, hot cues, loops, BPM medido y transiciones." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DjPage,
});

const btn =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-secondary/60 px-3 text-sm font-bold transition-colors hover:bg-secondary disabled:opacity-40";

function Waveform({ deck }: { deck: Deck }) {
  const s = useStore(deck.store);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (cv.width = Math.floor(cv.clientWidth * dpr));
    const h = (cv.height = Math.floor(cv.clientHeight * dpr));
    g.clearRect(0, 0, w, h);
    const played = s.duration > 0 ? s.time / s.duration : 0;
    const x = (t: number) => (s.duration > 0 ? (t / s.duration) * w : 0);
    if (s.loop) {
      g.fillStyle = themeColor("--secondary");
      g.fillRect(x(s.loop.start), 0, Math.max(2, x(s.loop.end) - x(s.loop.start)), h);
    }
    if (s.peaks) {
      const n = s.peaks.length;
      const bw = w / n;
      for (let i = 0; i < n; i++) {
        const v = s.peaks[i] ?? 0;
        g.fillStyle = i / n < played ? themeColor("--primary") : themeColor("--line");
        const bh = Math.max(dpr, v * h * 0.92);
        g.fillRect(i * bw, (h - bh) / 2, Math.max(1, bw - dpr * 0.5), bh);
      }
    } else {
      g.fillStyle = themeColor("--secondary");
      g.fillRect(0, h / 2 - 2 * dpr, w, 4 * dpr);
      g.fillStyle = themeColor("--primary");
      g.fillRect(0, h / 2 - 2 * dpr, w * played, 4 * dpr);
    }
    g.fillStyle = themeColor("--primary-glow");
    for (const c of [s.cue, ...s.hotCues]) {
      if (c != null && c > 0) g.fillRect(x(c), 0, 2 * dpr, h);
    }
    g.fillStyle = themeColor("--foreground");
    g.fillRect(w * played - dpr, 0, 2 * dpr, h);
  }, [s.peaks, s.time, s.duration, s.loop, s.cue, s.hotCues]);
  return (
    <canvas
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={`Forma de onda del deck ${deck.id}: toca para saltar`}
      aria-valuemin={0}
      aria-valuemax={Math.round(s.duration)}
      aria-valuenow={Math.round(s.time)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") deck.seek(s.time + 5);
        if (e.key === "ArrowLeft") deck.seek(s.time - 5);
      }}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        deck.seek(((e.clientX - r.left) / r.width) * s.duration);
      }}
      className="block h-20 w-full cursor-pointer rounded-xl bg-background"
    />
  );
}

function DeckSearch({ deck }: { deck: Deck }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Track[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const current = useStore(playerStore).current;

  const run = async () => {
    if (!q.trim()) return;
    abort.current?.abort();
    const ctl = (abort.current = new AbortController());
    setBusy(true);
    setError(null);
    try {
      const list = await searchTracks(q, 6, ctl.signal);
      if (!ctl.signal.aborted) setResults(list);
    } catch (e) {
      if (!ctl.signal.aborted) setError(describeError(e));
    } finally {
      if (!ctl.signal.aborted) setBusy(false);
    }
  };
  const load = (t: Track) => {
    setResults(null);
    setQ("");
    void deck.load(t);
  };

  return (
    <div>
      <form
        className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Buscar canción para el deck ${deck.id}`}
          aria-label={`Buscar canción para el deck ${deck.id}`}
          className="h-12 min-w-0 rounded-xl border border-input bg-background px-4 text-sm outline-hidden focus:border-primary"
        />
        <button type="submit" className={btn} disabled={busy || !q.trim()} aria-label={`Buscar en deck ${deck.id}`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        </button>
      </form>
      {current ? (
        <button type="button" onClick={() => load(current)} className="mt-2 text-sm font-semibold text-primary-glow underline-offset-4 hover:underline">
          Cargar lo que suena: {current.title}
        </button>
      ) : null}
      {error ? <p className="mt-2 text-sm text-muted-foreground">{error}</p> : null}
      {results ? (
        <div className="mt-2 rounded-xl border border-border bg-background p-1">
          <div className="flex items-center justify-between px-2 py-1 text-xs text-muted-foreground">
            {results.length === 0 ? "Sin resultados" : "Toca una canción para cargarla"}
            <button type="button" aria-label="Cerrar resultados" onClick={() => setResults(null)} className="grid h-8 w-8 place-items-center">
              <X className="h-4 w-4" />
            </button>
          </div>
          {results.map((t) => (
            <button key={t.id} type="button" onClick={() => load(t)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg p-1.5 text-left hover:bg-card">
              <Cover track={t} className="h-10 w-10 rounded-md" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{t.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{t.artist || "Artista no indicado"}</span>
              </span>
              {t.duration > 0 ? <span className="text-xs tabular-nums text-muted-foreground">{formatTime(t.duration)}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DeckPanel({ deck, level }: { deck: Deck; level: number }) {
  const s = useStore(deck.store);
  const ready = Boolean(s.track) && !s.loading && !s.error;
  const set = deck.store.patch;
  const bpmText =
    s.bpmStatus === "analyzing"
      ? "Midiendo BPM…"
      : s.bpm
        ? `${(s.bpm * s.tempo).toFixed(1)} BPM`
        : s.bpmStatus === "unknown"
          ? "BPM no detectable"
          : s.bpmStatus === "off"
            ? "Análisis desactivado"
            : "BPM —";
  const dbl = (v: number) => `${v > 0 ? "+" : ""}${v} dB`;

  return (
    <Panel className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-extrabold">
          Deck <span className="metal-text">{deck.id}</span>
        </h2>
        <span className="rounded-full border border-border px-3 py-1 text-xs font-bold tabular-nums text-primary-glow" role="status">
          {bpmText}
        </span>
      </div>
      <DeckSearch deck={deck} />

      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
        <div
          className={cn("spin-disc relative h-24 w-24 shrink-0 rounded-full border-4 border-background bg-background shadow-[var(--shadow-deep)] sm:h-28 sm:w-28")}
          style={{ animationPlayState: s.playing ? "running" : "paused", animationDuration: `${1.8 / s.tempo}s` }}
          aria-hidden
        >
          <div className="absolute inset-0 rounded-full border border-line" />
          <div className="absolute inset-3 rounded-full border border-secondary" />
          <Cover track={s.track} className="absolute inset-6 rounded-full" />
          <span className="absolute left-1/2 top-1 h-3 w-0.5 -translate-x-1/2 rounded-full bg-primary-glow" />
        </div>
        <div className="min-w-0">
          {s.loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
            </p>
          ) : s.track ? (
            <>
              <p className="truncate font-bold">{s.track.title}</p>
              <p className="truncate text-sm text-muted-foreground">{s.track.artist || "Artista no indicado"}</p>
              <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                {formatTime(s.time)} / {formatTime(s.duration)}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Deck vacío. Busca una canción para cargarla.</p>
          )}
          {s.error ? <p className="mt-1 text-sm font-semibold">{s.error}</p> : null}
        </div>
      </div>

      <Waveform deck={deck} />
      {ready && !s.peaks && s.bpmStatus !== "analyzing" ? (
        <p className="-mt-2 text-xs text-muted-foreground">Forma de onda no disponible para esta canción: se muestra el progreso.</p>
      ) : null}
      <Meter label="Nivel" level={level} />

      <div className="grid grid-cols-3 gap-2">
        <button type="button" disabled={!ready} onClick={() => (s.playing ? deck.pause() : void deck.play())} className={cn(btn, "metal border-primary-glow/50")} aria-label={`${s.playing ? "Pausar" : "Reproducir"} deck ${deck.id}`}>
          {s.playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
          {s.playing ? "Pause" : "Play"}
        </button>
        <button type="button" disabled={!ready} onClick={() => deck.cue()} className={btn} aria-label={`Cue deck ${deck.id}`}>
          Cue
        </button>
        <button type="button" disabled={!ready} onClick={() => deck.stop()} className={btn} aria-label={`Stop deck ${deck.id}`}>
          <Square className="h-4 w-4 fill-current" /> Stop
        </button>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
          <span>Hot Cues: toca para marcar, vuelve a tocar para saltar</span>
          <button type="button" onClick={() => deck.clearHotCues()} className="font-semibold hover:text-foreground">
            Borrar
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {s.hotCues.map((c, i) => (
            <button key={i} type="button" disabled={!ready} onClick={() => deck.hotCue(i)} className={cn(btn, c != null && "border-primary-mid text-primary-glow")} aria-label={`Hot cue ${i + 1} deck ${deck.id}`}>
              {c != null ? formatTime(c) : i + 1}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs text-muted-foreground">
          Loop {s.bpm ? "en tiempos (según BPM medido)" : "en segundos (sin BPM medido)"}
          {s.loop ? ` · activo: ${s.loop.label}` : ""}
        </p>
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 4, 8].map((n) => (
            <button key={n} type="button" disabled={!ready} onClick={() => deck.setLoop(n)} className={btn}>
              {n}
            </button>
          ))}
          <button type="button" disabled={!s.loop} onClick={() => deck.exitLoop()} className={btn}>
            Salir
          </button>
        </div>
      </div>

      <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
        <Field label="Tempo" value={s.tempo} min={0.8} max={1.2} step={0.005} display={`${s.tempo >= 1 ? "+" : ""}${((s.tempo - 1) * 100).toFixed(1)} %`} onChange={(v) => set({ tempo: v })} />
        <Field label="Pitch" value={s.pitch} min={-6} max={6} step={0.5} display={`${s.pitch > 0 ? "+" : ""}${s.pitch} st`} onChange={(v) => set({ pitch: v })} />
        <Field label="Volumen" value={s.volume} min={0} max={1} step={0.01} display={`${Math.round(s.volume * 100)} %`} onChange={(v) => set({ volume: v })} />
        <Field label="Filtro" value={s.filter} min={-1} max={1} step={0.02} display={Math.abs(s.filter) < 0.02 ? "Abierto" : s.filter < 0 ? "Pasa-bajos" : "Pasa-altos"} onChange={(v) => set({ filter: v })} />
        <Field label="Graves" value={s.low} min={-26} max={8} step={1} display={dbl(s.low)} onChange={(v) => set({ low: v })} />
        <Field label="Medios" value={s.mid} min={-26} max={8} step={1} display={dbl(s.mid)} onChange={(v) => set({ mid: v })} />
        <Field label="Agudos" value={s.high} min={-26} max={8} step={1} display={dbl(s.high)} onChange={(v) => set({ high: v })} />
        <Field label="Echo" value={s.echo} min={0} max={0.9} step={0.01} display={`${Math.round(s.echo * 100)} %`} onChange={(v) => set({ echo: v })} />
        <Field label="Reverb" value={s.reverb} min={0} max={0.9} step={0.01} display={`${Math.round(s.reverb * 100)} %`} onChange={(v) => set({ reverb: v })} />
      </div>
    </Panel>
  );
}

function Mixer({ dj, levels }: { dj: DJEngine; levels: { A: number; B: number } }) {
  const m = useStore(dj.mixer);
  const a = useStore(dj.A.store);
  const b = useStore(dj.B.store);
  const lead = m.crossfader <= 0.5 ? a : b;
  const beat = lead.bpm && lead.playing ? (Math.floor((lead.time * lead.bpm) / 60) % 4) + 1 : 0;
  const say = (message: string) => {
    dj.mixer.patch({ message });
    toast(message);
  };
  const run = (kind: TransitionKind) => {
    const name = TRANSITIONS.find((t) => t.id === kind)?.name ?? kind;
    dj.transition(kind).then(
      () => say(`${name}: transición completada.`),
      (e: unknown) => say(e instanceof Error ? e.message : "No se pudo hacer la transición."),
    );
  };

  return (
    <Panel className="space-y-5">
      <h2 className="font-display text-xl font-extrabold">Mezclador</h2>
      <div className="grid grid-cols-2 gap-3 text-center">
        {[a, b].map((d, i) => (
          <div key={i} className="rounded-xl bg-background p-3">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">BPM {i === 0 ? "A" : "B"}</p>
            <p className="font-display text-2xl font-extrabold tabular-nums text-primary-glow">{d.bpm ? (d.bpm * d.tempo).toFixed(1) : "—"}</p>
          </div>
        ))}
      </div>
      <div>
        <div className="flex items-center justify-center gap-2" role="status" aria-label={beat ? `Tiempo ${beat} de 4` : "Contador de tiempos detenido"}>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={cn("h-4 w-10 rounded-full", beat === n ? "metal" : "bg-secondary")} />
          ))}
        </div>
        <p className="mt-1.5 text-center text-xs text-muted-foreground">Beat Counter según el BPM medido del deck dominante.</p>
      </div>
      <div className="space-y-2">
        <Meter label="A" level={levels.A} />
        <Meter label="B" level={levels.B} />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between text-sm font-bold">
          <span className={cn(m.crossfader < 0.5 && "text-primary-glow")}>A {Math.round((1 - m.crossfader) * 100)} %</span>
          <span className="text-xs uppercase tracking-widest text-muted-foreground">Crossfader</span>
          <span className={cn(m.crossfader > 0.5 && "text-primary-glow")}>{Math.round(m.crossfader * 100)} % B</span>
        </div>
        <Slider thumbLabel="Crossfader" value={[m.crossfader]} min={0} max={1} step={0.01} disabled={Boolean(m.transition)} onValueChange={(v) => dj.mixer.patch({ crossfader: v[0] ?? 0.5 })} className="[&_[role=slider]]:h-8 [&_[role=slider]]:w-12 [&_[role=slider]]:rounded-lg" />
      </div>
      <Field label="Master Volume" value={m.master} min={0} max={1.2} step={0.01} display={`${Math.round(m.master * 100)} %`} onChange={(v) => dj.mixer.patch({ master: v })} />

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className={btn}
          onClick={() => {
            const r = dj.sync();
            say(r.message);
          }}
        >
          Sync
        </button>
        <label className={cn(btn, "justify-between")}>
          Auto Mix
          <Switch checked={m.autoMix} onCheckedChange={(v) => dj.mixer.patch({ autoMix: v })} aria-label="Auto Mix" />
        </label>
      </div>
      {m.autoMix ? <p className="-mt-3 text-xs text-muted-foreground">Auto Mix mezcla al otro deck cuando a la canción dominante le quedan menos de 12 s.</p> : null}

      <div>
        <p className="mb-2 text-sm font-bold">Transiciones</p>
        <div className="grid grid-cols-2 gap-2">
          {TRANSITIONS.map((t) => (
            <button key={t.id} type="button" title={t.about} disabled={Boolean(m.transition)} onClick={() => run(t.id)} className={cn(btn, m.transition === t.id && "metal")}>
              {t.name}
            </button>
          ))}
        </div>
        {m.transition ? (
          <div className="mt-3 space-y-2">
            <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Progreso de la transición" aria-valuenow={Math.round(m.progress * 100)}>
              <div className="h-full bg-primary" style={{ width: `${m.progress * 100}%` }} />
            </div>
            <button type="button" onClick={() => dj.cancelTransition()} className={cn(btn, "w-full")}>
              Cancelar transición
            </button>
          </div>
        ) : null}
      </div>
      <p role="status" className="min-h-10 rounded-xl bg-background px-3 py-2 text-sm text-muted-foreground">
        {m.message ?? "Carga una canción en cada deck y mueve el crossfader para mezclar."}
      </p>
    </Panel>
  );
}

function DjPage() {
  const [dj, setDj] = useState<DJEngine | null>(null);
  const [tab, setTab] = useState<DeckId | "mix">("A");
  const [levels, setLevels] = useState({ A: 0, B: 0 });
  const last = useRef(0);
  useEffect(() => {
    const engine = getDJ();
    setDj(engine);
    return () => engine.stopAll();
  }, []);
  useFrame((t) => {
    if (!dj || t - last.current < 70) return;
    last.current = t;
    const A = dj.A.store.get().playing ? dj.A.level(dj.scratch) : 0;
    const B = dj.B.store.get().playing ? dj.B.level(dj.scratch) : 0;
    setLevels((l) => (l.A === A && l.B === B ? l : { A, B }));
  });

  return (
    <div>
      <PageHeader icon={Disc3} title="DJ Mixer" subtitle="Dos decks con motores independientes. El crossfader cambia el volumen real de cada uno." />
      <div className="mb-4 flex gap-2 xl:hidden" role="group" aria-label="Sección del mezclador">
        <Chip active={tab === "A"} onClick={() => setTab("A")}>Deck A</Chip>
        <Chip active={tab === "mix"} onClick={() => setTab("mix")}>Mezclador</Chip>
        <Chip active={tab === "B"} onClick={() => setTab("B")}>Deck B</Chip>
      </div>
      {!dj ? (
        <Notice>Preparando el mezclador…</Notice>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)_minmax(0,1fr)]">
          <div className={cn(tab !== "A" && "hidden xl:block")}>
            <DeckPanel deck={dj.A} level={levels.A} />
          </div>
          <div className={cn(tab !== "mix" && "hidden xl:block")}>
            <Mixer dj={dj} levels={levels} />
          </div>
          <div className={cn(tab !== "B" && "hidden xl:block")}>
            <DeckPanel deck={dj.B} level={levels.B} />
          </div>
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Al reproducir un deck se pausa el reproductor principal. La forma de onda y el BPM se calculan a partir del audio real; si no se pueden medir, no se muestran.
      </p>
    </div>
  );
}
