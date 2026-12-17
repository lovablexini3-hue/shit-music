import { clamp, computePeaks, encodeWav } from "./analysis";
import { playDrum } from "./synth";
import { impulse, PitchShifter } from "./nodes";

export interface Clip {
  id: string;
  bufferId: string;
  /** Posición en la línea de tiempo (s). */
  start: number;
  /** Inicio dentro del audio original (s). */
  offset: number;
  /** Duración tomada del audio original (s). */
  duration: number;
  speed: number;
  gain: number;
  fadeIn: number;
  fadeOut: number;
}
export interface RemixTrack {
  id: string;
  name: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  pitch: number;
  low: number;
  mid: number;
  high: number;
  bass: number;
  reverb: number;
  echo: number;
  eightD: number;
  clips: Clip[];
}
export interface Project {
  id: string;
  name: string;
  tracks: RemixTrack[];
  updatedAt: number;
}
export interface LoadedAudio {
  buffer: AudioBuffer;
  name: string;
  peaks: number[];
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const audioPool = new Map<string, LoadedAudio>();

export const newTrack = (n: number): RemixTrack => ({
  id: uid(),
  name: `Pista ${n}`,
  volume: 1,
  pan: 0,
  muted: false,
  solo: false,
  pitch: 0,
  low: 0,
  mid: 0,
  high: 0,
  bass: 0,
  reverb: 0,
  echo: 0,
  eightD: 0,
  clips: [],
});
export const newProject = (): Project => ({
  id: uid(),
  name: "Proyecto sin título",
  tracks: [newTrack(1)],
  updatedAt: Date.now(),
});

export const clipLength = (c: Clip) => c.duration / c.speed;
export const clipEnd = (c: Clip) => c.start + clipLength(c);
export function projectLength(p: Project): number {
  let end = 0;
  for (const t of p.tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  return end;
}
export function audibleTracks(p: Project): RemixTrack[] {
  const solo = p.tracks.some((t) => t.solo);
  return p.tracks.filter((t) => (solo ? t.solo : !t.muted));
}

/** Divide un clip en la posición indicada de la línea de tiempo. Devuelve null si cae fuera. */
export function splitClip(c: Clip, at: number): [Clip, Clip] | null {
  if (at <= c.start + 0.02 || at >= clipEnd(c) - 0.02) return null;
  const taken = (at - c.start) * c.speed;
  return [
    { ...c, duration: taken, fadeOut: 0 },
    { ...c, id: uid(), start: at, offset: c.offset + taken, duration: c.duration - taken, fadeIn: 0 },
  ];
}
/** Recorta el inicio o el final de un clip hasta la posición indicada. */
export function trimClip(c: Clip, at: number, side: "start" | "end"): Clip | null {
  if (at <= c.start + 0.02 || at >= clipEnd(c) - 0.02) return null;
  const taken = (at - c.start) * c.speed;
  return side === "start"
    ? { ...c, start: at, offset: c.offset + taken, duration: c.duration - taken }
    : { ...c, duration: taken };
}

export async function decodeFile(ctx: BaseAudioContext, file: Blob, name: string): Promise<string> {
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  const id = uid();
  audioPool.set(id, { buffer, name, peaks: computePeaks(buffer.getChannelData(0), 2000) });
  rememberRaw(id, file, name);
  return id;
}

/** Sonido de demostración original (ritmo generado), para probar el estudio sin archivos. */
export async function makeDemoLoop(): Promise<string> {
  const rate = 44100;
  const bars = 2;
  const beat = 60 / 110;
  const off = new OfflineAudioContext(2, Math.ceil(rate * beat * 4 * bars), rate);
  for (let s = 0; s < 16 * bars; s++) {
    const t = (s * beat) / 4;
    if (s % 4 === 0) playDrum(off, off.destination, "kick", t, 0.9);
    if (s % 8 === 4) playDrum(off, off.destination, "snare", t, 0.7);
    if (s % 2 === 0) playDrum(off, off.destination, "hat", t, 0.5);
  }
  const buffer = await off.startRendering();
  const id = uid();
  audioPool.set(id, { buffer, name: "Ritmo de demostración", peaks: computePeaks(buffer.getChannelData(0), 2000) });
  const wav = encodeWav([buffer.getChannelData(0), buffer.getChannelData(1)], rate);
  rememberRaw(id, new Blob([wav], { type: "audio/wav" }), "Ritmo de demostración");
  return id;
}

export interface Graph {
  stop: () => void;
}

/** Construye el grafo del proyecto. Se usa igual para escuchar y para exportar. */
export function buildGraph(ctx: BaseAudioContext, project: Project, from: number, dest: AudioNode, t0: number): Graph {
  const stoppers: (() => void)[] = [];
  let verb: AudioBuffer | null = null;
  for (const track of audibleTracks(project)) {
    if (track.clips.length === 0) continue;
    const input = ctx.createGain();
    let node: AudioNode = input;
    if (Math.abs(track.pitch) >= 0.05) {
      const sh = new PitchShifter(ctx);
      sh.setSemitones(track.pitch);
      node.connect(sh.input);
      node = sh.output;
      stoppers.push(() => sh.dispose());
    }
    const filt = (type: BiquadFilterType, freq: number, gain: number) => {
      if (gain === 0) return;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.gain.value = gain;
      node.connect(f);
      node = f;
    };
    filt("peaking", 60, track.bass);
    filt("lowshelf", 200, track.low);
    filt("peaking", 1000, track.mid);
    filt("highshelf", 4000, track.high);
    const sum = ctx.createGain();
    node.connect(sum);
    if (track.echo > 0) {
      const d = ctx.createDelay(1);
      d.delayTime.value = 0.3;
      const fb = ctx.createGain();
      fb.gain.value = 0.4;
      const wet = ctx.createGain();
      wet.gain.value = track.echo;
      node.connect(d);
      d.connect(fb);
      fb.connect(d);
      d.connect(wet);
      wet.connect(sum);
    }
    if (track.reverb > 0) {
      verb ??= impulse(ctx, 2.6);
      const cv = ctx.createConvolver();
      cv.buffer = verb;
      const wet = ctx.createGain();
      wet.gain.value = track.reverb;
      node.connect(cv);
      cv.connect(wet);
      wet.connect(sum);
    }
    const pan = ctx.createStereoPanner();
    pan.pan.value = clamp(track.pan, -1, 1);
    if (track.eightD > 0) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.15;
      const depth = ctx.createGain();
      depth.gain.value = clamp(track.eightD, 0, 1);
      lfo.connect(depth);
      depth.connect(pan.pan);
      lfo.start(t0);
      stoppers.push(() => lfo.stop());
    }
    const vol = ctx.createGain();
    vol.gain.value = clamp(track.volume, 0, 1.5);
    sum.connect(pan);
    pan.connect(vol);
    vol.connect(dest);
    stoppers.push(() => vol.disconnect());

    for (const clip of track.clips) {
      const audio = audioPool.get(clip.bufferId);
      const len = clipLength(clip);
      if (!audio || clip.start + len <= from) continue;
      const local = Math.max(0, from - clip.start);
      const when = t0 + Math.max(0, clip.start - from);
      const end = when + (len - local);
      const src = ctx.createBufferSource();
      src.buffer = audio.buffer;
      src.playbackRate.value = clip.speed;
      const g = ctx.createGain();
      const level = (x: number) => {
        let l = clip.gain;
        if (clip.fadeIn > 0 && x < clip.fadeIn) l *= x / clip.fadeIn;
        if (clip.fadeOut > 0 && x > len - clip.fadeOut) l *= Math.max(0, (len - x) / clip.fadeOut);
        return l;
      };
      g.gain.setValueAtTime(level(local), when);
      if (clip.fadeIn > 0 && local < clip.fadeIn) g.gain.linearRampToValueAtTime(level(clip.fadeIn), when + clip.fadeIn - local);
      if (clip.fadeOut > 0) {
        const foStart = Math.max(local, len - clip.fadeOut);
        g.gain.setValueAtTime(level(foStart), when + foStart - local);
        g.gain.linearRampToValueAtTime(0, end);
      }
      src.connect(g);
      g.connect(input);
      src.start(when, clip.offset + local * clip.speed, Math.max(0.01, clip.duration - local * clip.speed));
      stoppers.push(() => {
        try {
          src.stop();
        } catch {
          // ya terminó
        }
      });
    }
  }
  return { stop: () => stoppers.forEach((f) => f()) };
}

export type ExportFormat = "wav" | "mp3";
export interface ExportJob {
  cancel: () => void;
  done: Promise<Blob>;
}

/** Renderiza el proyecto completo. Informa progreso real y admite cancelación. */
export function exportProject(
  project: Project,
  format: ExportFormat,
  onProgress: (fraction: number, stage: string) => void,
): ExportJob {
  let cancelled = false;
  const done = (async () => {
    const length = projectLength(project);
    if (length <= 0) throw new Error("El proyecto no tiene audio que exportar.");
    const rate = 44100;
    const off = new OfflineAudioContext(2, Math.ceil((length + 0.2) * rate), rate);
    const limiter = off.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.connect(off.destination);
    buildGraph(off, project, 0, limiter, 0);
    const steps = length > 3 ? 20 : 0;
    for (let i = 1; i < steps; i++) {
      void off.suspend((length * i) / steps).then(() => {
        onProgress((i / steps) * (format === "mp3" ? 0.5 : 0.9), "Renderizando");
        if (!cancelled) void off.resume();
      });
    }
    onProgress(0, "Renderizando");
    const rendered = await off.startRendering();
    if (cancelled) throw new Error("Exportación cancelada.");
    const left = rendered.getChannelData(0);
    const right = rendered.getChannelData(1);
    if (format === "wav") {
      onProgress(0.95, "Codificando WAV");
      return new Blob([encodeWav([left, right], rate)], { type: "audio/wav" });
    }
    const { Mp3Encoder } = await import("@breezystack/lamejs");
    const enc = new Mp3Encoder(2, rate, 192);
    const toInt = (f: Float32Array) => {
      const out = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) {
        const s = clamp(f[i] ?? 0, -1, 1);
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return out;
    };
    const l = toInt(left);
    const r = toInt(right);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    const block = 1152 * 40;
    for (let i = 0; i < l.length; i += block) {
      if (cancelled) throw new Error("Exportación cancelada.");
      const chunk = enc.encodeBuffer(l.subarray(i, i + block), r.subarray(i, i + block));
      if (chunk.length > 0) parts.push(new Uint8Array(chunk));
      onProgress(0.5 + (i / l.length) * 0.5, "Codificando MP3");
      await new Promise((res) => setTimeout(res, 0));
    }
    const tail = enc.flush();
    if (tail.length > 0) parts.push(new Uint8Array(tail));
    return new Blob(parts, { type: "audio/mpeg" });
  })();
  return {
    cancel: () => {
      cancelled = true;
    },
    done,
  };
}

/* ---------- Guardado de proyectos en el dispositivo ---------- */
const DB = "sm_remix";
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("projects", { keyPath: "id" });
      req.result.createObjectStore("audio");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexedDB"));
  });
}
function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = run(db.transaction(store, mode).objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("indexedDB"));
      }),
  );
}

export const rawFiles = new Map<string, { blob: Blob; name: string }>();

export async function saveProject(project: Project): Promise<void> {
  const used = new Set(project.tracks.flatMap((t) => t.clips.map((c) => c.bufferId)));
  for (const id of used) {
    const raw = rawFiles.get(id);
    if (raw) await tx("audio", "readwrite", (s) => s.put(raw, id));
  }
  await tx("projects", "readwrite", (s) => s.put({ ...project, updatedAt: Date.now() }));
}
export const listProjects = () => tx<Project[]>("projects", "readonly", (s) => s.getAll() as IDBRequest<Project[]>);
export const deleteProject = (id: string) => tx("projects", "readwrite", (s) => s.delete(id));

/** Abre un proyecto guardado y vuelve a decodificar su audio. Devuelve cuántos clips no se pudieron recuperar. */
export async function openProject(ctx: BaseAudioContext, project: Project): Promise<number> {
  let missing = 0;
  const ids = new Set(project.tracks.flatMap((t) => t.clips.map((c) => c.bufferId)));
  for (const id of ids) {
    if (audioPool.has(id)) continue;
    const raw = await tx<{ blob: Blob; name: string } | undefined>(
      "audio",
      "readonly",
      (s) => s.get(id) as IDBRequest<{ blob: Blob; name: string } | undefined>,
    );
    if (!raw) {
      missing++;
      continue;
    }
    try {
      const buffer = await ctx.decodeAudioData(await raw.blob.arrayBuffer());
      audioPool.set(id, { buffer, name: raw.name, peaks: computePeaks(buffer.getChannelData(0), 2000) });
      rawFiles.set(id, raw);
    } catch {
      missing++;
    }
  }
  return missing;
}

/** Registra el archivo original para poder guardar el proyecto y reabrirlo. */
export function rememberRaw(id: string, blob: Blob, name: string) {
  rawFiles.set(id, { blob, name });
}
