import { clamp, dbToGain } from "./analysis";
import { impulse, peakOf, PitchShifter, smooth, softClip, StereoWidth } from "./nodes";
import {
  BASS_FREQS,
  bassStore,
  engineStore,
  eqFreqs,
  eqQ,
  eqStore,
  LAB_EFFECTS,
  labGet,
  labStore,
  rebajadoStore,
  spatialStore,
  type BassParams,
  type EqParams,
  type LabParams,
} from "./params";

let sharedCtx: AudioContext | null = null;
/** Un solo AudioContext para toda la app. Llamar solo tras una interacción del usuario. */
export function getCtx(): AudioContext {
  if (!sharedCtx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new Ctor({ latencyHint: "playback" });
  }
  return sharedCtx;
}

/** El mezclador DJ registra aquí cómo detener sus decks cuando suena el reproductor principal. */
export const exclusive = { stopDecks: () => {} };

class BassUnit {
  input: GainNode;
  output: GainNode;
  clip: AnalyserNode;
  private inGain: GainNode;
  private bands: BiquadFilterNode[];
  private shelf: BiquadFilterNode;
  private sub: BiquadFilterNode;
  private kick: BiquadFilterNode;
  private punch: BiquadFilterNode;
  private warm: BiquadFilterNode;
  private enhLp: BiquadFilterNode;
  private enhBp: BiquadFilterNode;
  private enhGain: GainNode;
  private sat: WaveShaperNode;
  private satAmount = -1;
  private stereoPath: GainNode;
  private monoPath: GainNode;
  private lowLp: BiquadFilterNode;
  private highHp: BiquadFilterNode;
  private comp: DynamicsCompressorNode;
  private outGain: GainNode;
  private limiter: DynamicsCompressorNode;

  constructor(private ctx: AudioContext) {
    const bq = (type: BiquadFilterType, freq: number, q = 1) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    };
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    const hp = bq("highpass", 22, 0.7); // protege los altavoces de infrasonidos
    this.inGain = ctx.createGain();
    this.bands = BASS_FREQS.map((f) => bq("peaking", f, 2.6));
    this.shelf = bq("lowshelf", 120);
    this.sub = bq("peaking", 50, 1.1);
    this.kick = bq("peaking", 62, 2.2);
    this.punch = bq("peaking", 110, 1.4);
    this.warm = bq("peaking", 220, 0.8);
    this.sat = ctx.createWaveShaper();
    this.sat.oversample = "2x";
    this.comp = ctx.createDynamicsCompressor();
    this.outGain = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.knee.value = 0;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.12;
    this.clip = ctx.createAnalyser();
    this.clip.fftSize = 1024;

    let node: AudioNode = this.input;
    for (const n of [hp, this.inGain, ...this.bands, this.shelf, this.sub, this.kick, this.punch, this.warm]) {
      node.connect(n);
      node = n;
    }
    // Bass Enhancer: armónicos generados a partir de los graves, sumados en paralelo.
    this.enhLp = bq("lowpass", 120, 0.7);
    const enhShape = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i * 2) / 1023 - 1;
      curve[i] = Math.tanh(3 * x) * 0.6 + 0.4 * x * x - 0.13;
    }
    enhShape.curve = curve;
    this.enhBp = bq("bandpass", 240, 0.9);
    this.enhGain = ctx.createGain();
    this.enhGain.gain.value = 0;
    node.connect(this.sat);
    node.connect(this.enhLp);
    this.enhLp.connect(enhShape);
    enhShape.connect(this.enhBp);
    this.enhBp.connect(this.enhGain);
    this.enhGain.connect(this.sat);
    // Mono Bass: cruce Linkwitz-Riley; los graves se suman a mono y los agudos siguen en estéreo.
    this.stereoPath = ctx.createGain();
    this.monoPath = ctx.createGain();
    this.monoPath.gain.value = 0;
    this.lowLp = bq("lowpass", 120, 0.5);
    this.highHp = bq("highpass", 120, 0.5);
    const mono = ctx.createGain();
    mono.channelCount = 1;
    mono.channelCountMode = "explicit";
    const invert = ctx.createGain();
    invert.gain.value = -1;
    this.sat.connect(this.stereoPath);
    this.sat.connect(this.lowLp);
    this.lowLp.connect(mono);
    mono.connect(this.monoPath);
    this.sat.connect(this.highHp);
    this.highHp.connect(invert);
    invert.connect(this.monoPath);
    this.stereoPath.connect(this.comp);
    this.monoPath.connect(this.comp);
    this.comp.connect(this.outGain);
    this.outGain.connect(this.clip);
    this.outGain.connect(this.limiter);
    this.limiter.connect(this.output);
  }

  apply(p: BassParams) {
    const c = this.ctx;
    const k = p.enabled ? clamp(p.intensity, 0, 1) : 0;
    this.bands.forEach((f, i) => smooth(f.gain, clamp(p.bands[i] ?? 0, -12, 12) * k, c));
    smooth(this.shelf.frequency, p.crossover, c);
    smooth(this.shelf.gain, clamp(p.boost, 0, 12) * k, c);
    smooth(this.sub.frequency, 60 - (clamp(p.depth, 0, 12) / 12) * 25, c);
    smooth(this.sub.gain, clamp(p.sub, 0, 12) * k, c);
    smooth(this.kick.gain, clamp(p.kick, 0, 10) * k, c);
    smooth(this.punch.gain, clamp(p.punch, 0, 10) * k, c);
    smooth(this.warm.gain, clamp(p.warmth, 0, 8) * k, c);
    smooth(this.enhLp.frequency, p.crossover, c);
    smooth(this.enhBp.frequency, p.crossover * 2, c);
    smooth(this.enhGain.gain, p.enhancer * k * 0.8, c);
    const sat = Math.round(p.saturation * k * 100) / 100;
    if (sat !== this.satAmount) {
      this.satAmount = sat;
      this.sat.curve = softClip(sat);
    }
    const mono = p.enabled && p.mono;
    smooth(this.stereoPath.gain, mono ? 0 : 1, c);
    smooth(this.monoPath.gain, mono ? 1 : 0, c);
    smooth(this.lowLp.frequency, p.crossover, c);
    smooth(this.highHp.frequency, p.crossover, c);
    const comp = p.comp * k;
    smooth(this.comp.threshold, -4 - comp * 26, c);
    smooth(this.comp.ratio, 1 + comp * 9, c);
    smooth(this.inGain.gain, p.enabled ? dbToGain(clamp(p.inGain, -12, 12)) : 1, c);
    smooth(this.outGain.gain, p.enabled ? dbToGain(clamp(p.outGain, -12, 12)) : 1, c);
    smooth(this.limiter.threshold, p.limiter ? -1.5 : 0, c);
    smooth(this.limiter.ratio, p.limiter ? 20 : 1, c);
  }
}

class EqUnit {
  input: GainNode;
  output: GainNode;
  bands: BiquadFilterNode[] = [];
  private mode = 0;
  constructor(private ctx: AudioContext) {
    this.input = ctx.createGain();
    this.output = ctx.createGain();
  }
  apply(p: EqParams) {
    if (p.mode !== this.mode) {
      this.mode = p.mode;
      this.input.disconnect();
      this.bands.forEach((f) => f.disconnect());
      const q = eqQ(p.mode);
      this.bands = eqFreqs(p.mode).map((freq) => {
        const f = this.ctx.createBiquadFilter();
        f.type = "peaking";
        f.frequency.value = freq;
        f.Q.value = q;
        return f;
      });
      let node: AudioNode = this.input;
      for (const f of this.bands) {
        node.connect(f);
        node = f;
      }
      node.connect(this.output);
    }
    this.bands.forEach((f, i) => smooth(f.gain, p.enabled ? clamp(p.gains[i] ?? 0, -12, 12) : 0, this.ctx));
  }
}

type LabSetter = (on: boolean, amount: number, param: number) => void;

/** Cadena de efectos del Effects Lab. Cada etapa mezcla señal original y procesada. */
class LabUnit {
  input: GainNode;
  output: GainNode;
  private setters: Record<string, LabSetter> = {};
  constructor(private c: AudioContext) {
    const lfo = (hz: number) => {
      const o = c.createOscillator();
      o.frequency.value = hz;
      o.start();
      return o;
    };
    this.input = c.createGain();
    this.output = c.createGain();
    let prev: AudioNode = this.input;
    const stage = (
      id: string,
      full: boolean,
      dryMin: number,
      build: (inp: GainNode, out: GainNode) => (amount: number, param: number) => void,
    ) => {
      const inp = c.createGain();
      const out = c.createGain();
      const dry = c.createGain();
      const wet = c.createGain();
      const tail = c.createGain();
      wet.gain.value = 0;
      prev.connect(inp);
      inp.connect(dry);
      dry.connect(out);
      tail.connect(wet);
      wet.connect(out);
      const update = build(inp, tail);
      this.setters[id] = (on, amount, param) => {
        smooth(dry.gain, !on ? 1 : full ? 0 : 1 - amount * (1 - dryMin), c);
        smooth(wet.gain, !on ? 0 : full ? 1 : amount, c);
        update(amount, param);
      };
      prev = out;
    };
    stage("chorus", false, 0.5, (i, t) => {
      const d = c.createDelay(0.1);
      d.delayTime.value = 0.025;
      const l = lfo(0.8);
      const dp = c.createGain();
      dp.gain.value = 0.004;
      l.connect(dp);
      dp.connect(d.delayTime);
      i.connect(d);
      d.connect(t);
      return (_a, p) => smooth(l.frequency, p, c);
    });
    stage("flanger", false, 0.5, (i, t) => {
      const d = c.createDelay(0.05);
      d.delayTime.value = 0.004;
      const fb = c.createGain();
      const l = lfo(0.3);
      const dp = c.createGain();
      dp.gain.value = 0.003;
      l.connect(dp);
      dp.connect(d.delayTime);
      i.connect(d);
      d.connect(fb);
      fb.connect(d);
      d.connect(t);
      return (a, p) => {
        smooth(l.frequency, p, c);
        smooth(fb.gain, 0.2 + a * 0.6, c);
      };
    });
    stage("phaser", false, 0.5, (i, t) => {
      const l = lfo(0.5);
      const dp = c.createGain();
      dp.gain.value = 700;
      l.connect(dp);
      let n: AudioNode = i;
      for (let k = 0; k < 4; k++) {
        const f = c.createBiquadFilter();
        f.type = "allpass";
        f.frequency.value = 1000;
        f.Q.value = 2;
        dp.connect(f.frequency);
        n.connect(f);
        n = f;
      }
      n.connect(t);
      return (_a, p) => smooth(l.frequency, p, c);
    });
    stage("tremolo", true, 0, (i, t) => {
      const g = c.createGain();
      const l = lfo(5);
      const dp = c.createGain();
      l.connect(dp);
      dp.connect(g.gain);
      i.connect(g);
      g.connect(t);
      return (a, p) => {
        smooth(l.frequency, p, c);
        smooth(g.gain, 1 - a * 0.5, c);
        smooth(dp.gain, a * 0.5, c);
      };
    });
    stage("vibrato", true, 0, (i, t) => {
      const d = c.createDelay(0.05);
      d.delayTime.value = 0.01;
      const l = lfo(5);
      const dp = c.createGain();
      dp.gain.value = 0;
      l.connect(dp);
      dp.connect(d.delayTime);
      i.connect(d);
      d.connect(t);
      return (a, p) => {
        smooth(l.frequency, p, c);
        smooth(dp.gain, 0.0008 + a * 0.004, c);
      };
    });
    stage("distortion", false, 0.2, (i, t) => {
      const s = c.createWaveShaper();
      s.oversample = "2x";
      const tone = c.createBiquadFilter();
      tone.type = "lowpass";
      const g = c.createGain();
      g.gain.value = 0.5;
      i.connect(s);
      s.connect(tone);
      tone.connect(g);
      g.connect(t);
      let last = -1;
      return (a, p) => {
        smooth(tone.frequency, p, c);
        const drive = Math.round(a * 20);
        if (drive === last) return;
        last = drive;
        const k = 4 + drive * 4;
        const cv = new Float32Array(1024);
        for (let x = 0; x < 1024; x++) cv[x] = Math.tanh(k * ((x * 2) / 1023 - 1)) / Math.tanh(k);
        s.curve = cv;
      };
    });
    stage("sweep", true, 0, (i, t) => {
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 6;
      f.frequency.value = 1800;
      const l = lfo(0.4);
      const dp = c.createGain();
      dp.gain.value = 0;
      l.connect(dp);
      dp.connect(f.frequency);
      i.connect(f);
      f.connect(t);
      return (a, p) => {
        smooth(l.frequency, p, c);
        smooth(dp.gain, 300 + a * 1300, c);
      };
    });
    for (const type of ["lowpass", "highpass"] as const) {
      stage(type, true, 0, (i, t) => {
        const f = c.createBiquadFilter();
        f.type = type;
        i.connect(f);
        f.connect(t);
        return (a, p) => {
          smooth(f.frequency, p, c);
          smooth(f.Q, 0.7 + a * 8, c);
        };
      });
    }
    stage("lofi", true, 0, (i, t) => {
      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      const s = c.createWaveShaper();
      i.connect(lp);
      lp.connect(s);
      s.connect(t);
      let last = -1;
      return (a, p) => {
        smooth(lp.frequency, p, c);
        const levels = Math.round(64 - a * 56);
        if (levels === last) return;
        last = levels;
        const cv = new Float32Array(1024);
        for (let x = 0; x < 1024; x++) cv[x] = Math.round(((x * 2) / 1023 - 1) * levels) / levels;
        s.curve = cv;
      };
    });
    stage("widening", true, 0, (i, t) => {
      const w = new StereoWidth(c);
      i.connect(w.input);
      w.output.connect(t);
      return (a, p) => w.set(1 + a * (p - 1));
    });
    prev.connect(this.output);

    // Vinyl: ruido y crujido propios, sumados a la salida.
    const vinyl = c.createGain();
    vinyl.gain.value = 0;
    const vTone = c.createBiquadFilter();
    vTone.type = "lowpass";
    const nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const nd = nb.getChannelData(0);
    for (let k = 0; k < nd.length; k++) {
      nd[k] = (Math.random() * 2 - 1) * 0.02 + (Math.random() < 0.0008 ? (Math.random() * 2 - 1) * 0.9 : 0);
    }
    const ns = c.createBufferSource();
    ns.buffer = nb;
    ns.loop = true;
    ns.connect(vTone);
    vTone.connect(vinyl);
    vinyl.connect(this.output);
    ns.start();
    this.setters["vinyl"] = (on, a, p) => {
      smooth(vinyl.gain, on ? a * 0.5 : 0, c);
      smooth(vTone.frequency, p, c);
    };
  }
  apply(p: LabParams, active: boolean) {
    for (const def of LAB_EFFECTS) {
      const s = labGet(p, def.id);
      this.setters[def.id]?.(active && s.on, s.amount, s.param);
    }
  }
}

export type EngineEvent = "time" | "ended" | "playing" | "pause" | "waiting" | "error";

/**
 * Motor principal. Cadena:
 * fuente → tono → EQ → Bass Engine → color (Rebajado) → Effects Lab → echo/reverb → 8D → compresor → limitador → volumen → analizador.
 * Si la fuente no permite procesar el audio (CORS), reproduce directo y lo indica.
 */
export class AudioEngine {
  ctx: AudioContext;
  analyser: AnalyserNode;
  bass: BassUnit;
  eq: EqUnit;
  private el: HTMLAudioElement;
  private direct: HTMLAudioElement;
  private active: HTMLAudioElement;
  private chainIn: GainNode;
  private bypassGain: GainNode;
  private shifter: PitchShifter;
  private tone: BiquadFilterNode;
  private rbBass: BiquadFilterNode;
  private rbPan: StereoPannerNode;
  private rbVol: GainNode;
  private lab: LabUnit;
  private echo: DelayNode;
  private echoFb: GainNode;
  private echoWet: GainNode;
  private verb: ConvolverNode;
  private verbWet: GainNode;
  private verbSeconds = 0;
  private impulses = new Map<number, AudioBuffer>();
  private width: StereoWidth;
  private autoPan: StereoPannerNode;
  private balance: StereoPannerNode;
  private lfoSin: OscillatorNode;
  private lfoCos: OscillatorNode;
  private panDepth: GainNode;
  private backFilter: BiquadFilterNode;
  private backDepth: GainNode;
  private out: GainNode;
  private volume = 0.8;
  private listeners = new Set<(e: EngineEvent) => void>();
  private clipScratch: Float32Array<ArrayBuffer>;
  private freqScratch: Uint8Array<ArrayBuffer>;
  private waveScratch: Uint8Array<ArrayBuffer>;

  private primed = false;

  /**
   * Debe llamarse dentro del toque del usuario, antes de cualquier espera: los teléfonos solo
   * dejan arrancar el audio en ese momento y la canción puede tardar segundos en llegar.
   */
  unlock() {
    void this.ctx.resume().catch(() => {});
    if (this.primed) return;
    this.primed = true;
    for (const media of [this.el, this.direct]) {
      if (media.currentSrc) continue;
      media.src = silentClip();
      media.play().catch(() => {});
    }
  }

  constructor() {
    const c = (this.ctx = getCtx());
    this.el = new Audio();
    this.el.crossOrigin = "anonymous";
    this.el.preload = "auto";
    this.direct = new Audio();
    this.direct.preload = "auto";
    this.active = this.el;
    for (const media of [this.el, this.direct]) {
      const fire = (e: EngineEvent) => () => {
        if (media.currentSrc.startsWith("data:")) return;
        if (media === this.active) this.listeners.forEach((f) => f(e));
      };
      media.addEventListener("timeupdate", fire("time"));
      media.addEventListener("durationchange", fire("time"));
      media.addEventListener("ended", fire("ended"));
      media.addEventListener("playing", fire("playing"));
      media.addEventListener("pause", fire("pause"));
      media.addEventListener("waiting", fire("waiting"));
      media.addEventListener("error", fire("error"));
    }

    const src = c.createMediaElementSource(this.el);
    this.chainIn = c.createGain();
    this.bypassGain = c.createGain();
    this.bypassGain.gain.value = 0;
    this.shifter = new PitchShifter(c);
    this.eq = new EqUnit(c);
    this.bass = new BassUnit(c);
    this.rbBass = c.createBiquadFilter();
    this.rbBass.type = "lowshelf";
    this.rbBass.frequency.value = 110;
    this.tone = c.createBiquadFilter();
    this.tone.type = "highshelf";
    this.tone.frequency.value = 3200;
    this.rbPan = c.createStereoPanner();
    this.rbVol = c.createGain();
    this.lab = new LabUnit(c);
    const sendIn = c.createGain();
    const sendOut = c.createGain();
    this.echo = c.createDelay(2);
    this.echo.delayTime.value = 0.32;
    this.echoFb = c.createGain();
    this.echoFb.gain.value = 0.3;
    this.echoWet = c.createGain();
    this.echoWet.gain.value = 0;
    this.verb = c.createConvolver();
    this.verbWet = c.createGain();
    this.verbWet.gain.value = 0;
    this.width = new StereoWidth(c);
    this.autoPan = c.createStereoPanner();
    this.balance = c.createStereoPanner();
    this.backFilter = c.createBiquadFilter();
    this.backFilter.type = "lowpass";
    this.backFilter.frequency.value = 20000;
    this.lfoSin = c.createOscillator();
    this.lfoCos = c.createOscillator();
    this.lfoCos.setPeriodicWave(c.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0])));
    this.panDepth = c.createGain();
    this.panDepth.gain.value = 0;
    this.backDepth = c.createGain();
    this.backDepth.gain.value = 0;
    this.lfoSin.connect(this.panDepth);
    this.panDepth.connect(this.autoPan.pan);
    this.lfoCos.connect(this.backDepth);
    this.backDepth.connect(this.backFilter.frequency);
    this.lfoSin.start();
    this.lfoCos.start();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 2.5;
    comp.knee.value = 18;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.1;
    this.out = c.createGain();
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.78;

    src.connect(this.chainIn);
    src.connect(this.bypassGain);
    this.chainIn.connect(this.shifter.input);
    this.shifter.output.connect(this.eq.input);
    this.eq.output.connect(this.bass.input);
    this.bass.output.connect(this.rbBass);
    this.rbBass.connect(this.tone);
    this.tone.connect(this.rbPan);
    this.rbPan.connect(this.rbVol);
    this.rbVol.connect(this.lab.input);
    this.lab.output.connect(sendIn);
    sendIn.connect(sendOut);
    sendIn.connect(this.echo);
    this.echo.connect(this.echoFb);
    this.echoFb.connect(this.echo);
    this.echo.connect(this.echoWet);
    this.echoWet.connect(sendOut);
    sendIn.connect(this.verb);
    this.verb.connect(this.verbWet);
    this.verbWet.connect(sendOut);
    sendOut.connect(this.width.input);
    this.width.output.connect(this.autoPan);
    this.autoPan.connect(this.backFilter);
    this.backFilter.connect(this.balance);
    this.balance.connect(comp);
    comp.connect(limiter);
    limiter.connect(this.out);
    this.bypassGain.connect(this.out);
    this.out.connect(this.analyser);
    this.analyser.connect(c.destination);

    this.clipScratch = new Float32Array(this.bass.clip.fftSize);
    this.freqScratch = new Uint8Array(this.analyser.frequencyBinCount);
    this.waveScratch = new Uint8Array(this.analyser.fftSize);

    const sync = () => this.applyAll();
    for (const s of [bassStore, eqStore, rebajadoStore, spatialStore, labStore, engineStore]) s.subscribe(sync);
    this.applyAll();
  }

  private reverbBuffer(seconds: number): AudioBuffer {
    let buf = this.impulses.get(seconds);
    if (!buf) {
      buf = impulse(this.ctx, seconds, seconds > 3.5 ? 2 : 2.6);
      this.impulses.set(seconds, buf);
    }
    return buf;
  }

  applyAll() {
    const c = this.ctx;
    const { bypass } = engineStore.get();
    smooth(this.chainIn.gain, bypass ? 0 : 1, c);
    smooth(this.bypassGain.gain, bypass ? 1 : 0, c);
    this.bass.apply(bassStore.get());
    this.eq.apply(eqStore.get());

    const rb = rebajadoStore.get();
    const rk = rb.enabled ? clamp(rb.intensity, 0, 1) : 0;
    this.shifter.setSemitones(rb.pitch * rk);
    smooth(this.rbBass.gain, rb.bass * rk, c);
    smooth(this.tone.gain, rb.tone * 10 * rk, c);
    smooth(this.rbPan.pan, rb.enabled ? clamp(rb.pan, -1, 1) : 0, c);
    smooth(this.rbVol.gain, rb.enabled ? clamp(rb.volume, 0, 1.5) : 1, c);
    this.applyRate();

    const lab = labStore.get();
    this.lab.apply(lab, true);
    const lEcho = labGet(lab, "echo");
    const lVerb = labGet(lab, "reverb");

    const sp = spatialStore.get();
    const sk = sp.enabled ? clamp(sp.intensity, 0, 1) : 0;
    const speakers = sp.output === "speakers";
    const echoWet = clamp(rb.echo * rk + sp.echo * sk + (lEcho.on ? lEcho.amount * 0.8 : 0), 0, 0.9);
    smooth(this.echoWet.gain, echoWet, c);
    smooth(this.echo.delayTime, lEcho.on ? lEcho.param : 0.32, c, 0.05);
    smooth(this.echoFb.gain, 0.22 + echoWet * 0.4, c);
    const verbWet = clamp(rb.reverb * rk + sp.reverb * sk + (lVerb.on ? lVerb.amount * 0.9 : 0), 0, 1);
    smooth(this.verbWet.gain, verbWet, c);
    const seconds = lVerb.on ? lVerb.param : sp.enabled && sp.room === "hall" ? 4.5 : 2.5;
    if (seconds !== this.verbSeconds) {
      this.verbSeconds = seconds;
      this.verb.buffer = this.reverbBuffer(seconds);
    }
    const depth = sp.motion === "none" ? 0 : sp.depth * sk * (speakers ? 0.6 : 1);
    this.lfoSin.frequency.setTargetAtTime(sp.rotation, c.currentTime, 0.05);
    this.lfoCos.frequency.setTargetAtTime(sp.rotation, c.currentTime, 0.05);
    smooth(this.panDepth.gain, clamp(depth, 0, 1), c);
    const circular = sp.motion === "circular" ? sk * sp.depth : 0;
    smooth(this.backFilter.frequency, circular > 0 ? 20000 - circular * 11000 : 20000, c);
    smooth(this.backDepth.gain, circular * 7000, c);
    smooth(this.balance.pan, sp.enabled ? clamp(sp.pan, -1, 1) : 0, c);
    this.width.set(sp.enabled ? 1 + (clamp(sp.width, 0, speakers ? 1.3 : 2) - 1) * sk : 1);
  }

  private applyRate() {
    const rb = rebajadoStore.get();
    const { bypass } = engineStore.get();
    const on = rb.enabled && !bypass;
    const k = clamp(rb.intensity, 0, 1);
    const rate = on ? clamp(1 + (rb.speed - 1) * k, 0.5, 2) : 1;
    for (const media of [this.el, this.direct]) {
      media.playbackRate = rate;
      media.preservesPitch = on ? !rb.linked : true;
    }
  }

  on(fn: (e: EngineEvent) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Carga y reproduce. Si la fuente bloquea el procesamiento, reproduce en directo. */
  async load(url: string): Promise<void> {
    await this.wake();
    this.direct.pause();
    this.direct.removeAttribute("src");
    this.active = this.el;
    this.el.src = url;
    this.applyRate();
    this.setVolume(this.volume);
    try {
      await this.el.play();
      // Con el motor de efectos dormido la canción avanzaría en silencio: se reproduce en directo.
      if (this.ctx.state !== "running") await this.wake();
      if (this.ctx.state !== "running") throw new Error("audio-context-suspended");
      engineStore.patch({ processable: true });
    } catch (e) {
      if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "AbortError")) throw e;
      this.el.removeAttribute("src");
      this.el.load();
      this.active = this.direct;
      this.direct.src = url;
      this.applyRate();
      this.setVolume(this.volume);
      await this.direct.play();
      engineStore.patch({ processable: false });
    }
  }

  /** Intenta despertar el motor sin quedarse esperando si el navegador no lo permite. */
  private wake(): Promise<void> {
    return Promise.race([
      this.ctx.resume().catch(() => {}),
      new Promise<void>((r) => setTimeout(r, 800)),
    ]);
  }

  async play() {
    await this.wake();
    await this.active.play();
  }
  pause() {
    this.active.pause();
  }
  seek(t: number) {
    if (Number.isFinite(t)) this.active.currentTime = clamp(t, 0, this.duration || t);
  }
  get time() {
    return this.active.currentTime || 0;
  }
  get duration() {
    const d = this.active.duration;
    return Number.isFinite(d) ? d : 0;
  }
  get paused() {
    return this.active.paused;
  }
  get hasSource() {
    return Boolean(this.active.currentSrc);
  }
  get mediaError() {
    return this.active.error;
  }

  setVolume(v: number) {
    this.volume = clamp(v, 0, 1);
    if (this.active === this.el) {
      this.el.volume = 1;
      smooth(this.out.gain, this.volume, this.ctx);
    } else {
      this.direct.volume = this.volume;
    }
  }

  /** Espectro real (0..255) del audio que está sonando. */
  spectrum(): Uint8Array<ArrayBuffer> {
    this.analyser.getByteFrequencyData(this.freqScratch);
    return this.freqScratch;
  }
  waveform(): Uint8Array<ArrayBuffer> {
    this.analyser.getByteTimeDomainData(this.waveScratch);
    return this.waveScratch;
  }
  /** Energía de graves 0..1 (hasta ~250 Hz). */
  bassLevel(): number {
    const d = this.spectrum();
    const bins = Math.max(2, Math.round(250 / (this.ctx.sampleRate / this.analyser.fftSize)));
    let s = 0;
    for (let i = 1; i <= bins; i++) s += d[i] ?? 0;
    return s / bins / 255;
  }
  /** Pico a la salida del Bass Engine, antes del limitador (>1 = clipping). */
  bassPeak(): number {
    return peakOf(this.bass.clip, this.clipScratch);
  }
}

let silentUrl = "";
/** Clip mudo de 0,1 s para que el navegador dé permiso de audio dentro del toque. */
function silentClip(): string {
  if (!silentUrl) {
    const n = 800;
    const b = new Uint8Array(44 + n).fill(128, 44);
    const v = new DataView(b.buffer);
    const tag = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    tag(0, "RIFF");
    v.setUint32(4, 36 + n, true);
    tag(8, "WAVEfmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true);
    v.setUint32(28, 8000, true);
    v.setUint16(32, 1, true);
    v.setUint16(34, 8, true);
    tag(36, "data");
    v.setUint32(40, n, true);
    silentUrl = "data:audio/wav;base64," + btoa(String.fromCharCode(...b));
  }
  return silentUrl;
}

let engine: AudioEngine | null = null;
export function getEngine(): AudioEngine {
  if (!engine) engine = new AudioEngine();
  return engine;
}
/** Para dibujar: devuelve el motor solo si ya existe (no lo crea sin interacción). */
export const peekEngine = () => engine;
