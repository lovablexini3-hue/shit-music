import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileAudio,
  FilePlus2,
  FolderOpen,
  Loader2,
  Pause,
  Play,
  Plus,
  Redo2,
  Save,
  Scissors,
  SkipBack,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { getCtx } from "@/audio/engine";
import {
  audioPool,
  buildGraph,
  clipEnd,
  clipLength,
  decodeFile,
  deleteProject,
  exportProject,
  listProjects,
  makeDemoLoop,
  newProject,
  newTrack,
  openProject,
  projectLength,
  saveProject,
  splitClip,
  trimClip,
  uid,
  type Clip,
  type ExportFormat,
  type ExportJob,
  type Graph,
  type Project,
  type RemixTrack,
} from "@/audio/remix";
import { Chip, Field, Notice, PageHeader, Panel } from "@/components/controls";
import { themeColor, useFrame } from "@/components/processing";
import { deliverFile } from "@/lib/download";
import { cn } from "@/lib/utils";
import { formatTime } from "@/music/types";
import { pausePlayer } from "@/player/player";

export const Route = createFileRoute("/remix")({
  validateSearch: z.object({ proyecto: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Remix Studio — SHIT MUSIC" },
      { name: "description", content: "Estudio multipista para tus propios audios: recorta, divide, mueve, aplica efectos y exporta en WAV o MP3." },
      { property: "og:title", content: "Remix Studio — SHIT MUSIC" },
      { property: "og:description", content: "Estudio multipista para tus propios audios: recorta, divide, mueve, aplica efectos y exporta en WAV o MP3." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RemixPage,
});

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-secondary/60 px-3 text-sm font-semibold transition-colors hover:bg-secondary disabled:opacity-40";
const HEADER_W = 104;

interface Hist {
  past: Project[];
  present: Project;
  future: Project[];
}

function ClipWave({ clip, width, selected }: { clip: Clip; width: number; selected: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    const audio = audioPool.get(clip.bufferId);
    if (!cv || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (cv.width = Math.max(1, Math.floor(width * dpr)));
    const h = (cv.height = Math.floor(56 * dpr));
    g.clearRect(0, 0, w, h);
    if (!audio) return;
    const total = audio.buffer.duration;
    const a = (clip.offset / total) * audio.peaks.length;
    const b = ((clip.offset + clip.duration) / total) * audio.peaks.length;
    g.fillStyle = themeColor(selected ? "--primary-glow" : "--primary");
    for (let x = 0; x < w; x += 2) {
      const v = (audio.peaks[Math.floor(a + ((b - a) * x) / w)] ?? 0) * clip.gain;
      const bh = Math.max(1, Math.min(1, v) * h * 0.9);
      g.fillRect(x, (h - bh) / 2, 1.2, bh);
    }
  }, [clip.bufferId, clip.offset, clip.duration, clip.gain, width, selected]);
  return <canvas ref={ref} className="block h-14 w-full" aria-hidden />;
}

function supportedFormats(): string[] {
  const a = document.createElement("audio");
  const types: [string, string][] = [
    ["WAV", "audio/wav"],
    ["MP3", "audio/mpeg"],
    ["OGG", 'audio/ogg; codecs="vorbis"'],
    ["FLAC", "audio/flac"],
    ["M4A", 'audio/mp4; codecs="mp4a.40.2"'],
  ];
  return types.filter(([, t]) => a.canPlayType(t) !== "").map(([n]) => n);
}

function RemixPage() {
  const search = Route.useSearch();
  const [hist, setHist] = useState<Hist>(() => ({ past: [], present: newProject(), future: [] }));
  const project = hist.present;
  const [sel, setSel] = useState<{ track: string; clip: string | null }>(() => ({ track: project.tracks[0]?.id ?? "", clip: null }));
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(40);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formats, setFormats] = useState<string[]>([]);
  const [saved, setSaved] = useState<Project[]>([]);
  const [fmt, setFmt] = useState<ExportFormat>("wav");
  const [exp, setExp] = useState<{ state: "idle" | "running" | "done" | "error"; progress: number; stage: string; message?: string; blob?: Blob }>({ state: "idle", progress: 0, stage: "" });
  const job = useRef<ExportJob | null>(null);
  const graph = useRef<{ g: Graph; master: GainNode; t0: number; from: number } | null>(null);
  const lastTag = useRef({ tag: "", at: 0 });
  const fileRef = useRef<HTMLInputElement>(null);
  const lastPaint = useRef(0);
  const drag = useRef<{ clip: string; x: number; start: number } | null>(null);

  const length = projectLength(project);
  const selTrack = project.tracks.find((t) => t.id === sel.track) ?? project.tracks[0];
  const selClip = selTrack?.clips.find((c) => c.id === sel.clip) ?? null;

  /** Aplica un cambio guardando el estado anterior para Undo. Los cambios seguidos con la misma etiqueta cuentan como uno. */
  const commit = useCallback((fn: (p: Project) => Project, tag = "") => {
    const now = performance.now();
    const merge = tag !== "" && lastTag.current.tag === tag && now - lastTag.current.at < 900;
    lastTag.current = { tag, at: now };
    setHist((h) => ({ past: merge ? h.past : [...h.past, h.present].slice(-60), present: fn(h.present), future: [] }));
  }, []);
  const undo = () => setHist((h) => { const prev = h.past[h.past.length - 1]; return prev ? { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] } : h; });
  const redo = () => setHist((h) => { const nxt = h.future[0]; return nxt ? { past: [...h.past, h.present], present: nxt, future: h.future.slice(1) } : h; });

  const mapTrack = (id: string, fn: (t: RemixTrack) => RemixTrack, tag?: string) =>
    commit((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === id ? fn(t) : t)) }), tag);
  const mapClip = (fn: (c: Clip) => Clip, tag?: string) => {
    if (!selTrack || !selClip) return;
    mapTrack(selTrack.id, (t) => ({ ...t, clips: t.clips.map((c) => (c.id === selClip.id ? fn(c) : c)) }), tag);
  };

  const stop = useCallback(() => {
    const cur = graph.current;
    if (cur) {
      cur.g.stop();
      cur.master.disconnect();
      graph.current = null;
    }
    setPlaying(false);
  }, []);

  const startAt = useCallback((p: Project, from: number) => {
    const ctx = getCtx();
    const prev = graph.current;
    if (prev) {
      prev.g.stop();
      prev.master.disconnect();
    }
    const master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    master.connect(limiter);
    limiter.connect(ctx.destination);
    const t0 = ctx.currentTime + 0.06;
    graph.current = { g: buildGraph(ctx, p, from, master, t0), master, t0, from };
  }, []);

  const play = async () => {
    if (length <= 0) return;
    pausePlayer();
    await getCtx().resume();
    startAt(project, playhead >= length ? 0 : playhead);
    setPlaying(true);
  };

  // Si el proyecto cambia mientras suena, se reconstruye desde la posición actual.
  useEffect(() => {
    const cur = graph.current;
    if (!cur) return;
    const pos = cur.from + Math.max(0, getCtx().currentTime - cur.t0);
    const id = setTimeout(() => startAt(project, pos), 120);
    return () => clearTimeout(id);
  }, [project, startAt]);

  useFrame((t) => {
    const cur = graph.current;
    if (!cur || t - lastPaint.current < 40) return;
    lastPaint.current = t;
    const pos = cur.from + Math.max(0, getCtx().currentTime - cur.t0);
    if (pos >= projectLength(project)) {
      stop();
      setPlayhead(0);
    } else setPlayhead(pos);
  });

  useEffect(() => stop, [stop]);
  useEffect(() => {
    setFormats(supportedFormats());
    listProjects().then(setSaved, () => setSaved([]));
  }, []);

  const loadProject = useCallback(
    async (p: Project) => {
      stop();
      setBusy("Abriendo proyecto…");
      setError(null);
      try {
        const missing = await openProject(getCtx(), p);
        setHist({ past: [], present: p, future: [] });
        setSel({ track: p.tracks[0]?.id ?? "", clip: null });
        setPlayhead(0);
        if (missing > 0) setError(`No se pudieron recuperar ${missing} audios de este proyecto.`);
        else toast(`Proyecto «${p.name}» abierto`);
      } catch {
        setError("No se pudo abrir el proyecto guardado.");
      } finally {
        setBusy(null);
      }
    },
    [stop],
  );

  const wanted = search.proyecto;
  useEffect(() => {
    if (!wanted) return;
    const p = saved.find((x) => x.id === wanted);
    if (p && p.id !== project.id) void loadProject(p);
    // solo al llegar con un proyecto en la dirección
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, saved]);

  const addClips = (ids: string[]) => {
    const target = selTrack?.id;
    if (!target) return;
    let at = playhead;
    const clips: Clip[] = ids.map((bufferId) => {
      const d = audioPool.get(bufferId)?.buffer.duration ?? 0;
      const c: Clip = { id: uid(), bufferId, start: at, offset: 0, duration: d, speed: 1, gain: 1, fadeIn: 0, fadeOut: 0 };
      at += d;
      return c;
    });
    mapTrack(target, (t) => ({ ...t, clips: [...t.clips, ...clips] }));
    const first = clips[0];
    if (first) setSel({ track: target, clip: first.id });
  };

  const importFiles = async (files: FileList) => {
    setBusy("Decodificando audio…");
    setError(null);
    const ok: string[] = [];
    const failed: string[] = [];
    for (const f of Array.from(files)) {
      try {
        ok.push(await decodeFile(getCtx(), f, f.name));
      } catch {
        failed.push(f.name);
      }
    }
    if (ok.length > 0) addClips(ok);
    if (failed.length > 0) setError(`Tu navegador no pudo decodificar: ${failed.join(", ")}. Prueba con WAV o MP3.`);
    setBusy(null);
  };

  const runExport = () => {
    stop();
    setExp({ state: "running", progress: 0, stage: "Preparando" });
    const j = exportProject(project, fmt, (progress, stage) => setExp((e) => (e.state === "running" ? { ...e, progress, stage } : e)));
    job.current = j;
    j.done.then(
      (blob) => setExp({ state: "done", progress: 1, stage: "Listo", blob }),
      (e: unknown) => setExp({ state: "error", progress: 0, stage: "", message: e instanceof Error ? e.message : "No se pudo exportar el proyecto." }),
    );
  };

  const save = async () => {
    setBusy("Guardando…");
    try {
      await saveProject(project);
      setSaved(await listProjects());
      toast(`Proyecto «${project.name}» guardado en este dispositivo`);
    } catch {
      setError("No se pudo guardar: el almacenamiento del dispositivo está lleno o bloqueado.");
    } finally {
      setBusy(null);
    }
  };

  const width = Math.max(600, (length + 8) * zoom);
  const tick = zoom >= 60 ? 1 : zoom >= 25 ? 5 : 10;
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const moveClipToTrack = (dir: -1 | 1) => {
    if (!selTrack || !selClip) return;
    const i = project.tracks.findIndex((t) => t.id === selTrack.id);
    const dest = project.tracks[i + dir];
    if (!dest) return;
    commit((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === selTrack.id ? { ...t, clips: t.clips.filter((c) => c.id !== selClip.id) } : t.id === dest.id ? { ...t, clips: [...t.clips, selClip] } : t,
      ),
    }));
    setSel({ track: dest.id, clip: selClip.id });
  };

  return (
    <div>
      <PageHeader icon={Scissors} title="Remix Studio" subtitle="Edita por pistas tus propios audios o archivos que tengas derecho a modificar.">
        <button type="button" className={btn} onClick={undo} disabled={hist.past.length === 0} aria-label="Undo">
          <Undo2 className="h-4 w-4" /> Undo
        </button>
        <button type="button" className={btn} onClick={redo} disabled={hist.future.length === 0} aria-label="Redo">
          <Redo2 className="h-4 w-4" /> Redo
        </button>
        <button type="button" className={btn} onClick={() => void save()} disabled={Boolean(busy)}>
          <Save className="h-4 w-4" /> Guardar
        </button>
      </PageHeader>

      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input
          value={project.name}
          onChange={(e) => commit((p) => ({ ...p, name: e.target.value }), "name")}
          maxLength={60}
          aria-label="Nombre del proyecto"
          className="h-12 min-w-0 rounded-xl border border-input bg-card px-4 font-bold outline-hidden focus:border-primary"
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={cn(btn, "metal border-primary-glow/50")} onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>
            <Upload className="h-4 w-4" /> Importar audio
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a"
            className="sr-only"
            aria-label="Importar archivos de audio"
            onChange={(e) => {
              const files = e.target.files;
              if (files && files.length > 0) void importFiles(files).then(() => (e.target.value = ""));
            }}
          />
          <button
            type="button"
            className={btn}
            disabled={Boolean(busy)}
            onClick={async () => {
              setBusy("Generando ritmo…");
              addClips([await makeDemoLoop()]);
              setBusy(null);
            }}
          >
            <FileAudio className="h-4 w-4" /> Ritmo de demostración
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              stop();
              const p = newProject();
              setHist({ past: [], present: p, future: [] });
              setSel({ track: p.tracks[0]?.id ?? "", clip: null });
              setPlayhead(0);
            }}
          >
            <FilePlus2 className="h-4 w-4" /> Nuevo
          </button>
        </div>
      </div>
      {busy ? (
        <Notice className="mb-4">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> {busy}
          </span>
        </Notice>
      ) : null}
      {error ? <Notice className="mb-4">{error}</Notice> : null}

      <Panel className="mb-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className={cn(btn, "metal border-primary-glow/50 px-5")} onClick={() => (playing ? stop() : void play())} disabled={length <= 0} aria-label={playing ? "Pausar proyecto" : "Reproducir proyecto"}>
            {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
            {playing ? "Pausa" : "Reproducir"}
          </button>
          <button type="button" className={btn} aria-label="Volver al inicio" onClick={() => { stop(); setPlayhead(0); }}>
            <SkipBack className="h-4 w-4" />
          </button>
          <span className="rounded-xl bg-background px-3 py-2 font-display font-bold tabular-nums" role="timer">
            {formatTime(playhead)} / {formatTime(length)}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" className={btn} aria-label="Alejar" onClick={() => setZoom((z) => Math.max(10, z / 1.5))}>
              <ZoomOut className="h-4 w-4" />
            </button>
            <button type="button" className={btn} aria-label="Acercar" onClick={() => setZoom((z) => Math.min(240, z * 1.5))}>
              <ZoomIn className="h-4 w-4" />
            </button>
            <button type="button" className={btn} onClick={() => commit((p) => ({ ...p, tracks: [...p.tracks, newTrack(p.tracks.length + 1)] }))}>
              <Plus className="h-4 w-4" /> Pista
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border bg-background" aria-label="Línea de tiempo">
          <div className="relative" style={{ width: width + HEADER_W }}>
            <div
              className="relative h-7 cursor-pointer border-b border-border text-[10px] text-muted-foreground"
              style={{ marginLeft: HEADER_W, width }}
              role="slider"
              tabIndex={0}
              aria-label="Posición en la línea de tiempo"
              aria-valuemin={0}
              aria-valuemax={Math.round(length)}
              aria-valuenow={Math.round(playhead)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") setPlayhead((p) => Math.min(length, p + 1));
                if (e.key === "ArrowLeft") setPlayhead((p) => Math.max(0, p - 1));
              }}
              onPointerDown={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const at = Math.max(0, (e.clientX - r.left) / zoom);
                setPlayhead(at);
                if (playing) startAt(project, at);
              }}
            >
              {Array.from({ length: Math.ceil(width / zoom / tick) + 1 }, (_, i) => (
                <span key={i} className="absolute top-0 h-full border-l border-secondary pl-1 pt-1.5" style={{ left: i * tick * zoom }}>
                  {formatTime(i * tick)}
                </span>
              ))}
            </div>
            {project.tracks.map((t) => (
              <div key={t.id} className={cn("flex border-b border-border", sel.track === t.id && "bg-surface-2")}>
                <button
                  type="button"
                  onClick={() => setSel({ track: t.id, clip: null })}
                  aria-pressed={sel.track === t.id}
                  className="sticky left-0 z-10 flex h-[4.5rem] shrink-0 flex-col justify-center gap-1 border-r border-border bg-card px-2 text-left"
                  style={{ width: HEADER_W }}
                >
                  <span className={cn("truncate text-sm font-bold", sel.track === t.id && "text-primary-glow")}>{t.name}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {t.muted ? "Silenciada" : t.solo ? "Solo" : `${t.clips.length} clips`}
                  </span>
                </button>
                <div className="relative h-[4.5rem]" style={{ width }}>
                  {t.clips.map((c) => {
                    const w = clipLength(c) * zoom;
                    const selected = sel.clip === c.id;
                    return (
                      <div
                        key={c.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Clip ${audioPool.get(c.bufferId)?.name ?? ""} en ${formatTime(c.start)}`}
                        aria-pressed={selected}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") setSel({ track: t.id, clip: c.id });
                        }}
                        onPointerDown={(e) => {
                          setSel({ track: t.id, clip: c.id });
                          drag.current = { clip: c.id, x: e.clientX, start: c.start };
                          e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          const d = drag.current;
                          if (!d || d.clip !== c.id) return;
                          const start = Math.max(0, Math.round((d.start + (e.clientX - d.x) / zoom) * 20) / 20);
                          mapTrack(t.id, (tr) => ({ ...tr, clips: tr.clips.map((x) => (x.id === c.id ? { ...x, start } : x)) }), `move-${c.id}`);
                        }}
                        onPointerUp={() => (drag.current = null)}
                        onPointerCancel={() => (drag.current = null)}
                        className={cn(
                          "absolute top-1.5 h-[3.75rem] cursor-grab touch-none overflow-hidden rounded-lg border bg-card active:cursor-grabbing",
                          selected ? "border-primary-glow" : "border-line",
                        )}
                        style={{ left: c.start * zoom, width: Math.max(8, w) }}
                      >
                        <ClipWave clip={c} width={Math.max(8, w)} selected={selected} />
                        <span className="pointer-events-none absolute left-1 top-0.5 max-w-full truncate text-[10px] font-semibold text-foreground">
                          {audioPool.get(c.bufferId)?.name ?? "Audio no disponible"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-foreground" style={{ left: HEADER_W + playhead * zoom }} aria-hidden />
          </div>
        </div>
        {length <= 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            La línea de tiempo está vacía. Importa un audio tuyo o añade el ritmo de demostración (un sonido original generado en la app).
          </p>
        ) : null}
        {formats.length > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">Tu navegador indica que puede abrir: {formats.join(", ")}. Otros formatos pueden fallar al importar.</p>
        ) : null}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={selClip ? `Clip: ${audioPool.get(selClip.bufferId)?.name ?? ""}` : "Clip"} icon={Scissors}>
          {!selClip ? (
            <p className="text-sm text-muted-foreground">Toca un clip en la línea de tiempo para editarlo. Arrástralo para moverlo.</p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    const parts = splitClip(selClip, playhead);
                    if (!parts || !selTrack) return void toast("Coloca el cursor dentro del clip para dividirlo.");
                    mapTrack(selTrack.id, (t) => ({ ...t, clips: t.clips.flatMap((c) => (c.id === selClip.id ? parts : [c])) }));
                  }}
                >
                  <Scissors className="h-4 w-4" /> Dividir
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    const c = trimClip(selClip, playhead, "start");
                    if (!c) return void toast("Coloca el cursor dentro del clip para recortarlo.");
                    mapClip(() => c);
                  }}
                >
                  Recortar inicio
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    const c = trimClip(selClip, playhead, "end");
                    if (!c) return void toast("Coloca el cursor dentro del clip para recortarlo.");
                    mapClip(() => c);
                  }}
                >
                  Recortar final
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    if (!selTrack) return;
                    const copy = { ...selClip, id: uid(), start: clipEnd(selClip) };
                    mapTrack(selTrack.id, (t) => ({ ...t, clips: [...t.clips, copy] }));
                    setSel({ track: selTrack.id, clip: copy.id });
                  }}
                >
                  <Copy className="h-4 w-4" /> Duplicar
                </button>
                <button
                  type="button"
                  className={btn}
                  onClick={() => {
                    if (!selTrack) return;
                    mapTrack(selTrack.id, (t) => ({ ...t, clips: t.clips.filter((c) => c.id !== selClip.id) }));
                    setSel({ track: selTrack.id, clip: null });
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Eliminar
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <button type="button" className={btn} aria-label="Mover a la izquierda" onClick={() => mapClip((c) => ({ ...c, start: Math.max(0, c.start - 0.1) }), "nudge")}>
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" className={btn} aria-label="Mover a la derecha" onClick={() => mapClip((c) => ({ ...c, start: c.start + 0.1 }), "nudge")}>
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button type="button" className={btn} aria-label="Mover a la pista de arriba" onClick={() => moveClipToTrack(-1)}>
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" className={btn} aria-label="Mover a la pista de abajo" onClick={() => moveClipToTrack(1)}>
                  <ArrowDown className="h-4 w-4" />
                </button>
              </div>
              <Field label="Volumen del clip" value={selClip.gain} min={0} max={1.5} step={0.01} display={pct(selClip.gain)} onChange={(v) => mapClip((c) => ({ ...c, gain: v }), "c-gain")} />
              <Field label="Speed (cambia también el tono)" value={selClip.speed} min={0.5} max={2} step={0.01} display={`${selClip.speed.toFixed(2)}x`} onChange={(v) => mapClip((c) => ({ ...c, speed: v }), "c-speed")} />
              <Field label="Fade In" value={selClip.fadeIn} min={0} max={Math.min(10, clipLength(selClip) / 2)} step={0.05} display={`${selClip.fadeIn.toFixed(2)} s`} onChange={(v) => mapClip((c) => ({ ...c, fadeIn: v }), "c-fi")} />
              <Field label="Fade Out" value={selClip.fadeOut} min={0} max={Math.min(10, clipLength(selClip) / 2)} step={0.05} display={`${selClip.fadeOut.toFixed(2)} s`} onChange={(v) => mapClip((c) => ({ ...c, fadeOut: v }), "c-fo")} />
            </div>
          )}
        </Panel>

        <Panel title={selTrack ? `Pista: ${selTrack.name}` : "Pista"}>
          {selTrack ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <button type="button" aria-pressed={selTrack.muted} className={cn(btn, selTrack.muted && "metal")} onClick={() => mapTrack(selTrack.id, (t) => ({ ...t, muted: !t.muted }))}>
                  Silenciar
                </button>
                <button type="button" aria-pressed={selTrack.solo} className={cn(btn, selTrack.solo && "metal")} onClick={() => mapTrack(selTrack.id, (t) => ({ ...t, solo: !t.solo }))}>
                  Solo
                </button>
                <button
                  type="button"
                  className={btn}
                  disabled={project.tracks.length <= 1}
                  onClick={() => {
                    const rest = project.tracks.filter((t) => t.id !== selTrack.id);
                    commit((p) => ({ ...p, tracks: p.tracks.filter((t) => t.id !== selTrack.id) }));
                    setSel({ track: rest[0]?.id ?? "", clip: null });
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Quitar
                </button>
              </div>
              <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
                {(
                  [
                    ["volume", "Volumen", 0, 1.5, 0.01, pct],
                    ["pan", "Panorama", -1, 1, 0.05, (v: number) => (v === 0 ? "Centro" : v < 0 ? `Izq. ${pct(-v)}` : `Der. ${pct(v)}`)],
                    ["pitch", "Pitch", -12, 12, 0.5, (v: number) => `${v > 0 ? "+" : ""}${v} st`],
                    ["bass", "Bass", 0, 12, 0.5, (v: number) => `+${v} dB`],
                    ["low", "EQ graves", -12, 12, 0.5, (v: number) => `${v} dB`],
                    ["mid", "EQ medios", -12, 12, 0.5, (v: number) => `${v} dB`],
                    ["high", "EQ agudos", -12, 12, 0.5, (v: number) => `${v} dB`],
                    ["reverb", "Reverb", 0, 1, 0.01, pct],
                    ["echo", "Echo", 0, 0.8, 0.01, pct],
                    ["eightD", "8D", 0, 1, 0.01, pct],
                  ] as const
                ).map(([key, label, min, max, step, show]) => (
                  <Field
                    key={key}
                    label={label}
                    value={selTrack[key]}
                    min={min}
                    max={max}
                    step={step}
                    display={show(selTrack[key])}
                    onChange={(v) => mapTrack(selTrack.id, (t) => ({ ...t, [key]: v }), `t-${key}`)}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </Panel>

        <Panel title="Exportar">
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Formato de exportación">
            <Chip active={fmt === "wav"} onClick={() => setFmt("wav")}>WAV (sin pérdida)</Chip>
            <Chip active={fmt === "mp3"} onClick={() => setFmt("mp3")}>MP3 (192 kbps)</Chip>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">Solo se ofrecen los formatos que esta app codifica de verdad. OGG y FLAC no están disponibles.</p>
          {exp.state === "running" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span>{exp.stage}</span>
                <span className="tabular-nums">{Math.round(exp.progress * 100)} %</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Progreso de exportación" aria-valuenow={Math.round(exp.progress * 100)}>
                <div className="h-full bg-primary transition-[width]" style={{ width: `${exp.progress * 100}%` }} />
              </div>
              <button type="button" className={cn(btn, "w-full")} onClick={() => job.current?.cancel()}>
                Cancelar exportación
              </button>
            </div>
          ) : (
            <button type="button" className={cn(btn, "metal w-full border-primary-glow/50")} disabled={length <= 0} onClick={runExport}>
              Exportar proyecto
            </button>
          )}
          {exp.state === "done" && exp.blob ? (
            <div className="mt-3 rounded-xl border border-primary-mid bg-background p-3" role="status">
              <p className="text-sm font-semibold">
                Exportación lista: {(exp.blob.size / 1_048_576).toFixed(2)} MB · {formatTime(length)}
              </p>
              <button
                type="button"
                className={cn(btn, "mt-2 w-full")}
                onClick={() => {
                  if (exp.blob) void deliverFile(exp.blob, `${project.name.trim() || "remix"}.${exp.blob.type === "audio/mpeg" ? "mp3" : "wav"}`);
                }}
              >
                Guardar archivo
              </button>
            </div>
          ) : null}
          {exp.state === "error" ? (
            <p className="mt-3 text-sm font-semibold" role="alert">
              {exp.message}
            </p>
          ) : null}
        </Panel>

        <Panel title="Proyectos guardados" icon={FolderOpen}>
          {saved.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay proyectos guardados en este dispositivo.</p>
          ) : (
            <ul className="space-y-2">
              {saved.map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-xl bg-background p-2">
                  <span className="min-w-0 px-1">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {p.tracks.length} pistas · {new Date(p.updatedAt).toLocaleString("es")}
                    </span>
                  </span>
                  <button type="button" className={btn} onClick={() => void loadProject(p)} disabled={Boolean(busy)}>
                    Abrir
                  </button>
                  <button
                    type="button"
                    className={btn}
                    aria-label={`Eliminar proyecto ${p.name}`}
                    onClick={async () => {
                      await deleteProject(p.id);
                      setSaved(await listProjects());
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
