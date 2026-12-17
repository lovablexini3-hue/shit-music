import { semitoneRatio } from "./analysis";

export function impulse(ctx: BaseAudioContext, seconds: number, decay = 2.5): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

/** Curva de saturación suave. amount 0 = lineal. */
export function softClip(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  const k = amount * 40;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = k === 0 ? x : ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

export function smooth(param: AudioParam, value: number, ctx: BaseAudioContext, tc = 0.02) {
  param.setTargetAtTime(value, ctx.currentTime, tc);
}

const BUFFER_TIME = 0.1;
const FADE_TIME = 0.05;

/**
 * Cambio de tono independiente de la velocidad con dos líneas de retardo
 * moduladas y cruzadas (técnica "Jungle"). Funciona en tiempo real y offline.
 */
export class PitchShifter {
  input: GainNode;
  output: GainNode;
  private dry: GainNode;
  private wet: GainNode;
  private down: GainNode[] = [];
  private up: GainNode[] = [];
  private mods: GainNode[] = [];
  private sources: AudioBufferSourceNode[] = [];

  constructor(private ctx: BaseAudioContext) {
    const rate = ctx.sampleRate;
    const len = Math.floor(BUFFER_TIME * rate);
    const fadeLen = Math.floor(FADE_TIME * rate);
    const ramp = (rising: boolean) => {
      const buf = ctx.createBuffer(1, len, rate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = rising ? i / len : (len - i) / len;
      return buf;
    };
    const fadeBuf = ctx.createBuffer(1, len, rate);
    const fd = fadeBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      fd[i] = i < fadeLen ? Math.sqrt(i / fadeLen) : Math.sqrt(Math.max(0, 1 - (i - fadeLen) / fadeLen));
    }
    const loop = (buffer: AudioBuffer) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      this.sources.push(s);
      return s;
    };
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.input.connect(this.dry);
    this.dry.connect(this.output);
    this.wet.connect(this.output);

    const t0 = ctx.currentTime + 0.05;
    for (let v = 0; v < 2; v++) {
      const start = t0 + v * (BUFFER_TIME - FADE_TIME);
      const delay = ctx.createDelay(1);
      const mod = ctx.createGain();
      mod.gain.value = 0;
      const dn = ctx.createGain();
      const upg = ctx.createGain();
      upg.gain.value = 0;
      const sd = loop(ramp(true));
      const su = loop(ramp(false));
      sd.connect(dn);
      su.connect(upg);
      dn.connect(mod);
      upg.connect(mod);
      mod.connect(delay.delayTime);
      const mix = ctx.createGain();
      mix.gain.value = 0;
      const fade = loop(fadeBuf);
      fade.connect(mix.gain);
      this.input.connect(delay);
      delay.connect(mix);
      mix.connect(this.wet);
      sd.start(start);
      su.start(start);
      fade.start(start);
      this.down.push(dn);
      this.up.push(upg);
      this.mods.push(mod);
    }
  }

  setSemitones(semitones: number) {
    const active = Math.abs(semitones) >= 0.05;
    const ratio = semitoneRatio(semitones);
    const t = this.ctx.currentTime;
    this.dry.gain.setTargetAtTime(active ? 0 : 1, t, 0.01);
    this.wet.gain.setTargetAtTime(active ? 1 : 0, t, 0.01);
    this.down.forEach((g) => (g.gain.value = ratio < 1 ? 1 : 0));
    this.up.forEach((g) => (g.gain.value = ratio > 1 ? 1 : 0));
    this.mods.forEach((g) => g.gain.setTargetAtTime(Math.abs(ratio - 1) * BUFFER_TIME, t, 0.01));
  }

  dispose() {
    this.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // ya detenido
      }
      s.disconnect();
    });
    this.input.disconnect();
    this.output.disconnect();
  }
}

/** Ancho estéreo por matriz Mid/Side: 0 = mono, 1 = original, 2 = muy abierto. */
export class StereoWidth {
  input: GainNode;
  output: GainNode;
  private same: GainNode[];
  private cross: GainNode[];
  constructor(private ctx: BaseAudioContext) {
    this.input = ctx.createGain();
    this.input.channelCount = 2;
    this.input.channelCountMode = "explicit";
    this.output = ctx.createGain();
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    const ll = ctx.createGain();
    const rr = ctx.createGain();
    const lr = ctx.createGain();
    const rl = ctx.createGain();
    this.input.connect(split);
    split.connect(ll, 0);
    split.connect(lr, 0);
    split.connect(rr, 1);
    split.connect(rl, 1);
    ll.connect(merge, 0, 0);
    rl.connect(merge, 0, 0);
    rr.connect(merge, 0, 1);
    lr.connect(merge, 0, 1);
    merge.connect(this.output);
    this.same = [ll, rr];
    this.cross = [lr, rl];
    this.set(1);
  }
  set(width: number) {
    this.same.forEach((g) => smooth(g.gain, (1 + width) / 2, this.ctx));
    this.cross.forEach((g) => smooth(g.gain, (1 - width) / 2, this.ctx));
  }
}

export function peakOf(analyser: AnalyserNode, scratch: Float32Array<ArrayBuffer>): number {
  analyser.getFloatTimeDomainData(scratch);
  let p = 0;
  for (let i = 0; i < scratch.length; i++) {
    const v = Math.abs(scratch[i] ?? 0);
    if (v > p) p = v;
  }
  return p;
}
