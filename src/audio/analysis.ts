/** Funciones puras de audio: se pueden probar sin navegador. */

export const dbToGain = (db: number) => Math.pow(10, db / 20);
export const semitoneRatio = (semitones: number) => Math.pow(2, semitones / 12);
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Crossfader de potencia constante: 0 = solo A, 1 = solo B. */
export function crossfadeGains(position: number): { a: number; b: number } {
  const p = clamp(position, 0, 1);
  return { a: Math.cos((p * Math.PI) / 2), b: Math.sin((p * Math.PI) / 2) };
}

/** Picos normalizados (0..1) para dibujar una forma de onda. */
export function computePeaks(samples: Float32Array, buckets: number): number[] {
  const out: number[] = [];
  const size = Math.max(1, Math.floor(samples.length / buckets));
  const stride = Math.max(1, Math.floor(size / 64));
  let max = 0;
  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    const end = Math.min(samples.length, (b + 1) * size);
    for (let i = b * size; i < end; i += stride) {
      const v = Math.abs(samples[i] ?? 0);
      if (v > peak) peak = v;
    }
    out.push(peak);
    if (peak > max) max = peak;
  }
  return max > 0 ? out.map((v) => v / max) : out;
}

/**
 * Estima el tempo por autocorrelación de la energía. Devuelve null cuando el
 * audio es demasiado corto o no tiene un pulso claro: nunca inventa un BPM.
 */
export function estimateBpm(samples: Float32Array, sampleRate: number): number | null {
  const hop = 512;
  const frameRate = sampleRate / hop;
  const total = Math.floor(samples.length / hop);
  const maxFrames = Math.floor(frameRate * 90);
  const frames = Math.min(total, maxFrames);
  if (frames < frameRate * 6) return null;
  const first = Math.floor((total - frames) / 2);
  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const base = (first + f) * hop;
    for (let i = 0; i < hop; i += 2) {
      const v = samples[base + i] ?? 0;
      sum += v * v;
    }
    env[f] = Math.sqrt(sum / (hop / 2));
  }
  const onset = new Float32Array(frames);
  let mean = 0;
  for (let f = 1; f < frames; f++) {
    const d = (env[f] ?? 0) - (env[f - 1] ?? 0);
    const v = d > 0 ? d : 0;
    onset[f] = v;
    mean += v;
  }
  mean /= frames;
  let zero = 0;
  for (let f = 0; f < frames; f++) {
    const v = (onset[f] ?? 0) - mean;
    onset[f] = v;
    zero += v * v;
  }
  if (zero <= 1e-9) return null;
  const corr = (lag: number) => {
    const lo = Math.floor(lag);
    const frac = lag - lo;
    let a = 0;
    let b = 0;
    const n = frames - lo - 1;
    for (let f = 0; f < n; f++) {
      const x = onset[f] ?? 0;
      a += x * (onset[f + lo] ?? 0);
      b += x * (onset[f + lo + 1] ?? 0);
    }
    return (a * (1 - frac) + b * frac) / zero;
  };
  let best = 0;
  let bestScore = -Infinity;
  for (let bpm = 70; bpm <= 180; bpm += 0.5) {
    const lag = (60 / bpm) * frameRate;
    // Preferencia suave por tempos cercanos a 120 BPM para no confundir el pulso con su mitad.
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.7, 2));
    const score = (corr(lag) + 0.5 * corr(lag * 2)) * (0.6 + 0.4 * prior);
    if (score > bestScore) {
      bestScore = score;
      best = bpm;
    }
  }
  if (bestScore < 0.08) return null;
  return Math.round(best * 10) / 10;
}

/** WAV PCM de 16 bits a partir de canales en coma flotante. */
export function encodeWav(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const ch = channels.length;
  const len = channels[0]?.length ?? 0;
  const bytes = len * ch * 2;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const text = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + bytes, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, bytes, true);
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const s = clamp(channels[c]?.[i] ?? 0, -1, 1);
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return buf;
}

export const EQ10 = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

/** Lleva una curva de 10 bandas a cualquier juego de frecuencias (interpolación logarítmica). */
export function interpolateCurve(base10: number[], freqs: number[]): number[] {
  const logs = EQ10.map(Math.log);
  const first = logs[0] ?? 0;
  const last = logs[9] ?? 1;
  return freqs.map((f) => {
    const x = Math.log(f);
    if (x <= first) return base10[0] ?? 0;
    if (x >= last) return base10[9] ?? 0;
    let i = 0;
    while ((logs[i + 1] ?? Infinity) < x) i++;
    const a = logs[i] ?? 0;
    const b = logs[i + 1] ?? 1;
    const t = (x - a) / (b - a);
    const g = (base10[i] ?? 0) + ((base10[i + 1] ?? 0) - (base10[i] ?? 0)) * t;
    return Math.round(g * 2) / 2;
  });
}

/** Respuesta exacta (dB) de una cadena de filtros de pico en una frecuencia dada. */
export function eqResponseDb(at: number, freqs: number[], gains: number[], q: number, sampleRate = 48000): number {
  const w = (2 * Math.PI * at) / sampleRate;
  const cw = Math.cos(w);
  const c2w = Math.cos(2 * w);
  const sw = Math.sin(w);
  const s2w = Math.sin(2 * w);
  let db = 0;
  for (let i = 0; i < freqs.length; i++) {
    const g = gains[i] ?? 0;
    const f0 = freqs[i] ?? 1000;
    if (g === 0 || f0 >= sampleRate / 2) continue;
    const A = Math.pow(10, g / 40);
    const w0 = (2 * Math.PI * f0) / sampleRate;
    const alpha = Math.sin(w0) / (2 * q);
    const b0 = 1 + alpha * A;
    const b1 = -2 * Math.cos(w0);
    const b2 = 1 - alpha * A;
    const a0 = 1 + alpha / A;
    const a2 = 1 - alpha / A;
    const nr = b0 + b1 * cw + b2 * c2w;
    const ni = -(b1 * sw + b2 * s2w);
    const dr = a0 + b1 * cw + a2 * c2w;
    const di = -(b1 * sw + a2 * s2w);
    db += 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
  }
  return db;
}
