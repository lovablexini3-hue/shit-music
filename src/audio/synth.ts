/** Sonidos originales generados con osciladores y ruido: no usan música de terceros. */

let noise: AudioBuffer | null = null;
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

export type DrumId = "kick" | "snare" | "hat" | "clap";

export function playDrum(ctx: BaseAudioContext, dest: AudioNode, id: DrumId, when: number, level = 1) {
  const g = ctx.createGain();
  g.connect(dest);
  if (id === "kick") {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, when);
    o.frequency.exponentialRampToValueAtTime(42, when + 0.14);
    g.gain.setValueAtTime(level, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.4);
    o.connect(g);
    o.start(when);
    o.stop(when + 0.42);
    return;
  }
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  n.connect(f);
  f.connect(g);
  if (id === "snare") {
    f.type = "bandpass";
    f.frequency.value = 1800;
    g.gain.setValueAtTime(level * 0.8, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.2);
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(190, when);
    const og = ctx.createGain();
    og.gain.setValueAtTime(level * 0.5, when);
    og.gain.exponentialRampToValueAtTime(0.001, when + 0.12);
    o.connect(og);
    og.connect(dest);
    o.start(when);
    o.stop(when + 0.14);
  } else if (id === "hat") {
    f.type = "highpass";
    f.frequency.value = 7000;
    g.gain.setValueAtTime(level * 0.4, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.06);
  } else {
    f.type = "bandpass";
    f.frequency.value = 1200;
    f.Q.value = 1.5;
    g.gain.setValueAtTime(0, when);
    for (let k = 0; k < 3; k++) {
      g.gain.setValueAtTime(level * 0.7, when + k * 0.012);
      g.gain.exponentialRampToValueAtTime(0.05, when + k * 0.012 + 0.01);
    }
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.22);
  }
  n.start(when);
  n.stop(when + 0.3);
}

export function playNote(
  ctx: BaseAudioContext,
  dest: AudioNode,
  freq: number,
  when: number,
  seconds = 0.35,
  type: OscillatorType = "sawtooth",
  level = 0.35,
) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(Math.min(8000, freq * 6), when);
  f.frequency.exponentialRampToValueAtTime(Math.max(200, freq * 1.5), when + seconds);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(level, when + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, when + seconds);
  o.connect(f);
  f.connect(g);
  g.connect(dest);
  o.start(when);
  o.stop(when + seconds + 0.02);
}

export function playClick(ctx: BaseAudioContext, dest: AudioNode, when: number, accent: boolean, level = 0.5) {
  playNote(ctx, dest, accent ? 1320 : 880, when, 0.06, "square", level * 0.4);
}

/** Planificador con anticipación para ritmos estables. */
export class StepClock {
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextTime = 0;
  private step = 0;
  bpm = 120;
  constructor(
    private ctx: AudioContext,
    private stepsPerBeat: number,
    private onStep: (step: number, when: number) => void,
  ) {}
  get running() {
    return this.timer !== null;
  }
  start() {
    if (this.timer) return;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.08;
    this.timer = setInterval(() => {
      while (this.nextTime < this.ctx.currentTime + 0.12) {
        this.onStep(this.step, this.nextTime);
        this.nextTime += 60 / this.bpm / this.stepsPerBeat;
        this.step++;
      }
    }, 25);
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

/** Puntuación 0..100 de una serie de toques frente a un tempo objetivo. */
export function tapScore(tapTimes: number[], bpm: number): { score: number; tappedBpm: number } | null {
  if (tapTimes.length < 4) return null;
  const gaps: number[] = [];
  for (let i = 1; i < tapTimes.length; i++) gaps.push((tapTimes[i] ?? 0) - (tapTimes[i - 1] ?? 0));
  const avg = gaps.reduce((a, g) => a + g, 0) / gaps.length;
  if (avg <= 0) return null;
  const tappedBpm = 60 / avg;
  const beat = 60 / bpm;
  const err = gaps.reduce((a, g) => a + Math.abs(g - beat), 0) / gaps.length / beat;
  return { score: Math.max(0, Math.round(100 - err * 250)), tappedBpm: Math.round(tappedBpm * 10) / 10 };
}
