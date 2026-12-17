import { createStore, type Store } from "@/lib/store";
import { settingsStore } from "@/music/library";
import { describeError, resolveStream } from "@/music/musicHub";
import type { Track } from "@/music/types";
import { pausePlayer } from "@/player/player";
import { clamp, computePeaks, crossfadeGains, estimateBpm } from "./analysis";
import { exclusive, getCtx } from "./engine";
import { impulse, PitchShifter, smooth } from "./nodes";

export type DeckId = "A" | "B";
export type BpmStatus = "idle" | "analyzing" | "ready" | "unknown" | "off";

export interface DeckState {
  track: Track | null;
  loading: boolean;
  error: string | null;
  playing: boolean;
  time: number;
  duration: number;
  tempo: number;
  pitch: number;
  volume: number;
  low: number;
  mid: number;
  high: number;
  echo: number;
  reverb: number;
  filter: number;
  cue: number;
  hotCues: (number | null)[];
  loop: { start: number; end: number; label: string } | null;
  bpm: number | null;
  bpmStatus: BpmStatus;
  peaks: number[] | null;
}

const DECK_DEFAULT: DeckState = {
  track: null,
  loading: false,
  error: null,
  playing: false,
  time: 0,
  duration: 0,
  tempo: 1,
  pitch: 0,
  volume: 0.9,
  low: 0,
  mid: 0,
  high: 0,
  echo: 0,
  reverb: 0,
  filter: 0,
  cue: 0,
  hotCues: [null, null, null, null],
  loop: null,
  bpm: null,
  bpmStatus: "idle",
  peaks: null,
};

export type TransitionKind = "fade" | "slow" | "bass" | "echo" | "filter" | "reverb" | "cut";
export const TRANSITIONS: { id: TransitionKind; name: string; seconds: number; about: string }[] = [
  { id: "fade", name: "Fade", seconds: 8, about: "Fundido cruzado de 8 s" },
  { id: "bass", name: "Bass Swap", seconds: 8, about: "Intercambia los graves a mitad de mezcla" },
  { id: "echo", name: "Echo Out", seconds: 4, about: "El deck saliente se va en eco" },
  { id: "filter", name: "Filter Sweep", seconds: 8, about: "Barrido de filtro en el deck saliente" },
  { id: "reverb", name: "Reverb Transition", seconds: 6, about: "El deck saliente se disuelve en reverb" },
  { id: "cut", name: "Quick Cut", seconds: 0, about: "Corte inmediato" },
  { id: "slow", name: "Slow Transition", seconds: 20, about: "Fundido largo de 20 s" },
];

export interface MixerState {
  crossfader: number;
  master: number;
  autoMix: boolean;
  transition: TransitionKind | null;
  progress: number;
  message: string | null;
}

/** Posición del filtro -1..1: negativo = pasa-bajos, positivo = pasa-altos, 0 = abierto. */
export function filterSetting(pos: number): { type: "lowpass" | "highpass"; freq: number } {
  if (pos > 0.01) return { type: "highpass", freq: 20 * Math.pow(6000 / 20, pos) };
  if (pos < -0.01) return { type: "lowpass", freq: 20000 * Math.pow(200 / 20000, -pos) };
  return { type: "lowpass", freq: 20000 };
}

export class Deck {
  store: Store<DeckState>;
  el: HTMLAudioElement;
  analyser: AnalyserNode;
  xf: GainNode;
  private shifter: PitchShifter;
  private lo: BiquadFilterNode;
  private mid: BiquadFilterNode;
  private hi: BiquadFilterNode;
  private filter: BiquadFilterNode;
  private echoWet: GainNode;
  private verbWet: GainNode;
  private vol: GainNode;
  private abort: AbortController | null = null;
  private lastTick = 0;

  constructor(
    public id: DeckId,
    private ctx: AudioContext,
    dest: AudioNode,
    reverbBuffer: AudioBuffer,
  ) {
    this.store = createStore<DeckState>({ ...DECK_DEFAULT });
    this.el = new Audio();
    this.el.crossOrigin = "anonymous";
    this.el.preload = "auto";
    const src = ctx.createMediaElementSource(this.el);
    const bq = (type: BiquadFilterType, freq: number) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      return f;
    };
    this.shifter = new PitchShifter(ctx);
    this.lo = bq("lowshelf", 180);
    this.mid = bq("peaking", 1000);
    this.mid.Q.value = 0.8;
    this.hi = bq("highshelf", 4200);
    this.filter = bq("lowpass", 20000);
    const echo = ctx.createDelay(2);
    echo.delayTime.value = 0.375;
    const fb = ctx.createGain();
    fb.gain.value = 0.5;
    this.echoWet = ctx.createGain();
    this.echoWet.gain.value = 0;
    const verb = ctx.createConvolver();
    verb.buffer = reverbBuffer;
    this.verbWet = ctx.createGain();
    this.verbWet.gain.value = 0;
    this.vol = ctx.createGain();
    const sum = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.xf = ctx.createGain();

    src.connect(this.shifter.input);
    this.shifter.output.connect(this.lo);
    this.lo.connect(this.mid);
    this.mid.connect(this.hi);
    this.hi.connect(this.filter);
    this.filter.connect(this.vol);
    // Los envíos de eco y reverb salen después del volumen para que las colas sigan sonando.
    this.vol.connect(sum);
    this.filter.connect(echo);
    echo.connect(fb);
    fb.connect(echo);
    echo.connect(this.echoWet);
    this.echoWet.connect(sum);
    this.filter.connect(verb);
    verb.connect(this.verbWet);
    this.verbWet.connect(sum);
    sum.connect(this.analyser);
    this.analyser.connect(this.xf);
    this.xf.connect(dest);

    this.el.addEventListener("playing", () => this.store.patch({ playing: true, error: null }));
    this.el.addEventListener("pause", () => this.store.patch({ playing: false }));
    this.el.addEventListener("ended", () => this.store.patch({ playing: false }));
    this.el.addEventListener("durationchange", () => {
      if (Number.isFinite(this.el.duration)) this.store.patch({ duration: this.el.duration });
    });
    this.el.addEventListener("error", () => {
      if (this.store.get().track) {
        this.store.patch({
          loading: false,
          playing: false,
          error: "Esta fuente no permite mezclar su audio. Prueba con otra canción.",
        });
      }
    });
    this.store.subscribe(() => this.apply());
    this.apply();
  }

  private sig = "";
  private apply() {
    const s = this.store.get();
    const c = this.ctx;
    const sig = [s.tempo, s.pitch, s.low, s.mid, s.high, s.echo, s.reverb, s.filter, s.volume].join("|");
    if (sig === this.sig) return;
    this.sig = sig;
    this.el.playbackRate = clamp(s.tempo, 0.5, 1.5);
    this.el.preservesPitch = true;
    this.shifter.setSemitones(s.pitch);
    smooth(this.lo.gain, s.low, c);
    smooth(this.mid.gain, s.mid, c);
    smooth(this.hi.gain, s.high, c);
    const f = filterSetting(s.filter);
    if (this.filter.type !== f.type) this.filter.type = f.type;
    smooth(this.filter.frequency, f.freq, c);
    this.filter.Q.value = Math.abs(s.filter) > 0.01 ? 2.5 : 0.7;
    smooth(this.echoWet.gain, clamp(s.echo, 0, 1), c);
    smooth(this.verbWet.gain, clamp(s.reverb, 0, 1), c);
    smooth(this.vol.gain, clamp(s.volume, 0, 1), c);
  }

  async load(track: Track) {
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    this.el.pause();
    this.store.set({
      ...this.store.get(),
      track,
      loading: true,
      error: null,
      playing: false,
      time: 0,
      duration: track.duration,
      cue: 0,
      hotCues: [null, null, null, null],
      loop: null,
      bpm: null,
      bpmStatus: "idle",
      peaks: null,
    });
    try {
      const url = await resolveStream(track, abort.signal);
      if (abort.signal.aborted) return;
      await new Promise<void>((resolve, reject) => {
        const ok = () => {
          cleanup();
          resolve();
        };
        const bad = () => {
          cleanup();
          reject(new Error("media"));
        };
        const cleanup = () => {
          this.el.removeEventListener("loadedmetadata", ok);
          this.el.removeEventListener("error", bad);
        };
        this.el.addEventListener("loadedmetadata", ok);
        this.el.addEventListener("error", bad);
        this.el.src = url;
        this.el.load();
      });
      if (abort.signal.aborted) return;
      this.store.patch({ loading: false });
      void this.analyze(url, abort.signal);
    } catch (e) {
      if (abort.signal.aborted) return;
      this.store.patch({
        loading: false,
        error:
          e instanceof Error && e.message === "media"
            ? "Esta fuente no permite mezclar su audio. Prueba con otra canción."
            : describeError(e),
      });
    }
  }

  /** Descarga temporal del audio solo para medir: forma de onda y BPM reales. */
  private async analyze(url: string, signal: AbortSignal) {
    const d = this.store.get().duration;
    if (!settingsStore.get().djAnalysis || d > 600) {
      this.store.patch({ bpmStatus: "off" });
      return;
    }
    this.store.patch({ bpmStatus: "analyzing" });
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error("fetch");
      const data = await res.arrayBuffer();
      const buffer = await this.ctx.decodeAudioData(data);
      if (signal.aborted) return;
      const samples = buffer.getChannelData(0);
      const peaks = computePeaks(samples, 400);
      const bpm = estimateBpm(samples, buffer.sampleRate);
      this.store.patch({ peaks, bpm, bpmStatus: bpm ? "ready" : "unknown" });
    } catch {
      if (!signal.aborted) this.store.patch({ bpmStatus: "unknown" });
    }
  }

  get loaded() {
    const s = this.store.get();
    return Boolean(s.track) && !s.loading && !s.error;
  }

  async play() {
    if (!this.loaded) return;
    pausePlayer();
    await this.ctx.resume();
    try {
      await this.el.play();
    } catch {
      this.store.patch({ error: "No se pudo iniciar la reproducción de este deck." });
    }
  }
  pause() {
    this.el.pause();
  }
  stop() {
    this.el.pause();
    this.seek(0);
  }
  seek(t: number) {
    if (!this.loaded) return;
    this.el.currentTime = clamp(t, 0, this.store.get().duration || t);
    this.store.patch({ time: this.el.currentTime });
  }
  /** Cue: en pausa fija el punto; sonando vuelve al punto y se detiene. */
  cue() {
    if (!this.loaded) return;
    if (this.el.paused) this.store.patch({ cue: this.el.currentTime });
    else {
      this.el.pause();
      this.seek(this.store.get().cue);
    }
  }
  hotCue(i: number) {
    if (!this.loaded) return;
    const cues = this.store.get().hotCues;
    const at = cues[i];
    if (at == null) this.store.patch({ hotCues: cues.map((c, k) => (k === i ? this.el.currentTime : c)) });
    else this.seek(at);
  }
  clearHotCues() {
    this.store.patch({ hotCues: [null, null, null, null] });
  }
  /** Loop en compases si hay BPM medido; si no, en segundos. */
  setLoop(amount: number) {
    if (!this.loaded) return;
    const s = this.store.get();
    const start = this.el.currentTime;
    const seconds = s.bpm ? (60 / s.bpm) * amount : amount;
    this.store.patch({
      loop: { start, end: start + seconds, label: s.bpm ? `${amount} tiempos` : `${amount} s` },
    });
  }
  exitLoop() {
    this.store.patch({ loop: null });
  }

  tick(now: number) {
    const s = this.store.get();
    if (s.loop && this.el.currentTime >= s.loop.end) this.el.currentTime = s.loop.start;
    if (now - this.lastTick > 90 && !this.el.paused) {
      this.lastTick = now;
      this.store.patch({ time: this.el.currentTime });
    }
  }

  /** Nivel de salida 0..1 medido en el deck. */
  level(scratch: Uint8Array<ArrayBuffer>): number {
    this.analyser.getByteTimeDomainData(scratch);
    let peak = 0;
    for (let i = 0; i < scratch.length; i++) {
      const v = Math.abs((scratch[i] ?? 128) - 128) / 128;
      if (v > peak) peak = v;
    }
    return peak;
  }
}

const ease = (t: number) => t * t * (3 - 2 * t);

export class DJEngine {
  ctx: AudioContext;
  A: Deck;
  B: Deck;
  mixer: Store<MixerState>;
  private master: GainNode;
  private raf = 0;
  private cancelFlag = false;
  scratch = new Uint8Array(512);

  constructor() {
    const c = (this.ctx = getCtx());
    this.master = c.createGain();
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    this.master.connect(limiter);
    limiter.connect(c.destination);
    const verb = impulse(c, 3, 2.4);
    this.A = new Deck("A", c, this.master, verb);
    this.B = new Deck("B", c, this.master, verb);
    this.mixer = createStore<MixerState>({
      crossfader: 0.5,
      master: 0.9,
      autoMix: false,
      transition: null,
      progress: 0,
      message: null,
    });
    this.mixer.subscribe(() => this.apply());
    this.apply();
    exclusive.stopDecks = () => this.stopAll();
    const loop = (now: number) => {
      this.A.tick(now);
      this.B.tick(now);
      this.autoMixCheck();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private apply() {
    const m = this.mixer.get();
    const g = crossfadeGains(m.crossfader);
    smooth(this.A.xf.gain, g.a, this.ctx, 0.01);
    smooth(this.B.xf.gain, g.b, this.ctx, 0.01);
    smooth(this.master.gain, clamp(m.master, 0, 1.2), this.ctx);
  }

  deck(id: DeckId) {
    return id === "A" ? this.A : this.B;
  }

  /** Deck que domina la mezcla según el crossfader. */
  private fromTo(): [Deck, Deck] {
    return this.mixer.get().crossfader <= 0.5 ? [this.A, this.B] : [this.B, this.A];
  }

  /** Iguala el tempo del deck entrante al dominante. Solo con BPM medido en ambos. */
  sync(): { ok: boolean; message: string } {
    const [from, to] = this.fromTo();
    const a = from.store.get();
    const b = to.store.get();
    if (!a.bpm || !b.bpm) {
      return { ok: false, message: "Sync necesita el BPM medido de ambos decks." };
    }
    const target = a.bpm * a.tempo;
    let tempo = target / b.bpm;
    if (tempo > 1.5) tempo /= 2;
    if (tempo < 0.6) tempo *= 2;
    if (tempo < 0.5 || tempo > 1.5) {
      return { ok: false, message: "Los tempos están demasiado lejos para igualarlos." };
    }
    to.store.patch({ tempo: Math.round(tempo * 1000) / 1000 });
    return {
      ok: true,
      message: `Deck ${to.id} igualado a ${(b.bpm * tempo).toFixed(1)} BPM. Alinea el compás con Cue.`,
    };
  }

  cancelTransition() {
    this.cancelFlag = true;
  }

  /** Ejecuta una transición real del deck dominante al otro. Rechaza si no se puede. */
  async transition(kind: TransitionKind): Promise<void> {
    if (this.mixer.get().transition) throw new Error("Ya hay una transición en curso.");
    const [from, to] = this.fromTo();
    if (!from.loaded || !to.loaded) throw new Error("Carga una canción en ambos decks para mezclar.");
    const def = TRANSITIONS.find((t) => t.id === kind);
    const seconds = def?.seconds ?? 8;
    const startPos = this.mixer.get().crossfader;
    const target = to.id === "B" ? 1 : 0;
    const keepFrom = { ...from.store.get() };
    const keepTo = { ...to.store.get() };
    await to.play();
    if (kind === "cut") {
      this.mixer.patch({ crossfader: target });
      from.pause();
      return;
    }
    this.cancelFlag = false;
    this.mixer.patch({ transition: kind, progress: 0 });
    if (kind === "bass") to.store.patch({ low: -26 });
    const t0 = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const t = clamp((performance.now() - t0) / (seconds * 1000), 0, 1);
        if (this.cancelFlag) return resolve();
        let pos = startPos + (target - startPos) * ease(t);
        if (kind === "bass") {
          if (t >= 0.5) {
            from.store.patch({ low: -26 });
            to.store.patch({ low: keepTo.low });
          }
        } else if (kind === "echo") {
          from.store.patch({ echo: Math.min(0.85, t * 3), volume: keepFrom.volume * (1 - ease(t)) });
          pos = startPos + (target - startPos) * ease(clamp(t * 1.6, 0, 1));
        } else if (kind === "filter") {
          from.store.patch({ filter: ease(t) * 0.95 });
        } else if (kind === "reverb") {
          from.store.patch({ reverb: Math.min(0.9, t * 2), volume: keepFrom.volume * (1 - ease(t) * 0.8) });
        }
        this.mixer.patch({ crossfader: pos, progress: t });
        if (t >= 1) resolve();
        else requestAnimationFrame(step);
      };
      step();
    });
    const cancelled = this.cancelFlag;
    if (!cancelled) from.pause();
    from.store.patch({
      low: keepFrom.low,
      echo: keepFrom.echo,
      reverb: keepFrom.reverb,
      filter: keepFrom.filter,
      volume: keepFrom.volume,
    });
    to.store.patch({ low: keepTo.low });
    this.mixer.patch({ transition: null, progress: 0 });
    if (cancelled) throw new Error("Transición cancelada.");
  }

  private autoMixCheck() {
    const m = this.mixer.get();
    if (!m.autoMix || m.transition) return;
    const [from, to] = this.fromTo();
    const a = from.store.get();
    if (!a.playing || !to.loaded || to.store.get().playing) return;
    const left = (a.duration - a.time) / a.tempo;
    if (a.duration > 0 && left < 12 && left > 0.5) {
      this.transition("fade").then(
        () => this.mixer.patch({ message: `Auto Mix: mezcla hacia el deck ${to.id} completada.` }),
        () => undefined,
      );
    }
  }

  stopAll() {
    this.A.pause();
    this.B.pause();
  }
}

let dj: DJEngine | null = null;
export function getDJ(): DJEngine {
  if (!dj) dj = new DJEngine();
  return dj;
}
export const peekDJ = () => dj;
