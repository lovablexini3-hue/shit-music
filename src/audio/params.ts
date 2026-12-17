import { createStore } from "@/lib/store";
import { EQ10, interpolateCurve } from "./analysis";

/* ---------------- Bass Engine ---------------- */
export const BASS_FREQS = [20, 25, 31, 40, 50, 63, 80, 100, 125, 160, 200, 250];

export interface BassParams {
  enabled: boolean;
  preset: string;
  intensity: number;
  boost: number;
  sub: number;
  punch: number;
  depth: number;
  warmth: number;
  kick: number;
  comp: number;
  saturation: number;
  enhancer: number;
  mono: boolean;
  crossover: number;
  limiter: boolean;
  inGain: number;
  outGain: number;
  bands: number[];
}

const flat12 = () => BASS_FREQS.map(() => 0);
type BassCore = Omit<BassParams, "enabled" | "preset" | "intensity" | "limiter" | "inGain" | "outGain" | "bands"> & {
  bands?: number[];
};
const b = (
  boost: number,
  sub: number,
  punch: number,
  depth: number,
  warmth: number,
  kick: number,
  comp: number,
  saturation: number,
  enhancer: number,
  mono: boolean,
  crossover: number,
  bands?: number[],
): BassCore => ({
  boost,
  sub,
  punch,
  depth,
  warmth,
  kick,
  comp,
  saturation,
  enhancer,
  mono,
  crossover,
  ...(bands ? { bands } : {}),
});

export const BASS_PRESETS: Record<string, BassCore> = {
  "Deep Bass": b(7, 6, 2, 8, 2, 1, 0.3, 0.1, 0.2, false, 110),
  "Ultra Bass": b(10, 8, 3, 9, 3, 3, 0.5, 0.2, 0.35, false, 120),
  "Bass Power": b(8, 4, 5, 5, 3, 4, 0.45, 0.25, 0.3, false, 130),
  "Bass Punch": b(5, 2, 8, 3, 2, 6, 0.4, 0.15, 0.15, false, 150),
  "Sub Bass": b(4, 10, 0, 11, 0, 0, 0.3, 0, 0.1, true, 85),
  "Street Bass": b(8, 5, 6, 6, 4, 5, 0.6, 0.35, 0.4, true, 125),
  "Bass Drop": b(9, 9, 4, 10, 1, 5, 0.55, 0.2, 0.3, true, 100, [2, 4, 6, 6, 4, 2, 0, 0, 0, 0, 0, 0]),
  "Clean Bass": b(4, 3, 2, 4, 1, 1, 0.15, 0, 0, false, 120),
  "Heavy Bass": b(10, 7, 5, 8, 5, 4, 0.6, 0.3, 0.3, false, 135),
  "Balanced Bass": b(3, 2, 2, 3, 1, 1, 0.2, 0, 0.1, false, 120),
  'Subwoofer 10"': b(5, 4, 3, 5, 2, 2, 0.35, 0.05, 0.1, true, 90, [-6, -3, 0, 3, 4, 3, 2, 0, 0, 0, 0, 0]),
};

export const BASS_DEFAULT: BassParams = {
  enabled: false,
  preset: "Custom Bass",
  intensity: 1,
  boost: 0,
  sub: 0,
  punch: 0,
  depth: 4,
  warmth: 0,
  kick: 0,
  comp: 0,
  saturation: 0,
  enhancer: 0,
  mono: false,
  crossover: 120,
  limiter: true,
  inGain: 0,
  outGain: 0,
  bands: flat12(),
};

export const bassStore = createStore<BassParams>(BASS_DEFAULT, "sm_bass_v2");

export function applyBassPreset(name: string) {
  const p = BASS_PRESETS[name];
  if (!p) return;
  bassStore.set((s) => ({ ...s, ...p, bands: p.bands ?? flat12(), preset: name, enabled: true }));
}

/* ---------------- Equalizer ---------------- */
export const EQ_SETS: Record<number, number[]> = {
  5: [60, 230, 910, 3600, 14000],
  10: EQ10,
  15: [25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000],
  31: [
    20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000,
    2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000,
  ],
};
export const EQ_MODES = [5, 10, 15, 31] as const;

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass Boost": [8, 7, 5, 2, 0, 0, 0, 0, 0, 0],
  "Deep Bass": [10, 9, 6, 2, -1, 0, 0, 0, 0, 0],
  Electronic: [6, 5, 1, 0, -2, 2, 1, 3, 5, 5],
  Dance: [7, 6, 3, 0, -1, 0, 2, 3, 4, 2],
  Rock: [5, 4, 2, -1, -2, -1, 2, 4, 5, 5],
  Pop: [-1, 2, 4, 3, 0, -1, -1, 2, 3, 3],
  Vocal: [-3, -2, 0, 2, 4, 4, 3, 1, 0, -1],
  Acoustic: [4, 3, 2, 1, 2, 2, 3, 3, 2, 1],
  Classical: [4, 3, 2, 1, 0, 0, -1, -2, -2, -3],
  Podcast: [-6, -4, -1, 2, 4, 4, 3, 1, -1, -3],
};

export interface EqParams {
  enabled: boolean;
  mode: number;
  gains: number[];
  preset: string;
}
export const eqQ = (mode: number) => (mode === 31 ? 4.3 : mode === 15 ? 2.1 : mode === 5 ? 0.8 : 1.4);
export const eqFreqs = (mode: number) => EQ_SETS[mode] ?? EQ10;
export const eqStore = createStore<EqParams>(
  { enabled: true, mode: 10, gains: EQ10.map(() => 0), preset: "Flat" },
  "sm_eq_v2",
);
export function applyEqPreset(name: string) {
  const base = EQ_PRESETS[name];
  if (!base) return;
  eqStore.set((s) => ({ ...s, enabled: true, preset: name, gains: interpolateCurve(base, eqFreqs(s.mode)) }));
}
export function setEqMode(mode: number) {
  eqStore.set((s) => {
    const base = EQ_PRESETS[s.preset];
    const freqs = eqFreqs(mode);
    return {
      ...s,
      mode,
      gains: base ? interpolateCurve(base, freqs) : freqs.map(() => 0),
      preset: base ? s.preset : "Custom",
    };
  });
}

/* ---------------- Rebajado Studio ---------------- */
export interface RebajadoParams {
  enabled: boolean;
  preset: string;
  speed: number;
  /** true = efecto cinta: el tono baja o sube junto con la velocidad. */
  linked: boolean;
  pitch: number;
  tone: number;
  bass: number;
  reverb: number;
  echo: number;
  volume: number;
  pan: number;
  intensity: number;
}
type RebCore = Pick<RebajadoParams, "speed" | "linked" | "pitch" | "tone" | "bass" | "reverb" | "echo">;
const r = (speed: number, linked: boolean, pitch = 0, tone = 0, bass = 0, reverb = 0, echo = 0): RebCore => ({
  speed,
  linked,
  pitch,
  tone,
  bass,
  reverb,
  echo,
});
export const REBAJADO_PRESETS: Record<string, RebCore> = {
  Original: r(1, false),
  Rebajado: r(0.85, true, 0, -0.1, 3),
  "Rebajado suave": r(0.92, true, 0, 0, 2),
  "Rebajado profundo": r(0.78, true, 0, -0.25, 5, 0.1),
  "Rebajado extremo": r(0.68, true, 0, -0.4, 6, 0.15),
  "Slowed + Reverb": r(0.85, true, 0, -0.15, 2, 0.45),
  "Slowed Bass": r(0.85, true, 0, -0.1, 8),
  Nightcore: r(1.25, true, 0, 0.2),
  Daycore: r(0.8, true, 0, -0.2, 2, 0.2),
  "Speed Up": r(1.2, false),
  "Pitch Down": r(1, false, -3),
  "Pitch Up": r(1, false, 3),
  Chill: r(0.92, true, 0, -0.4, 2, 0.25, 0.1),
  Dark: r(0.82, true, -1, -0.7, 4, 0.2),
};
export const REBAJADO_DEFAULT: RebajadoParams = {
  enabled: false,
  preset: "Original",
  ...r(1, false),
  volume: 1,
  pan: 0,
  intensity: 1,
};
export const rebajadoStore = createStore<RebajadoParams>(REBAJADO_DEFAULT, "sm_rebajado_v2");
export function applyRebajadoPreset(name: string) {
  const p = REBAJADO_PRESETS[name];
  if (!p) return;
  rebajadoStore.set((s) => ({ ...s, ...p, preset: name, enabled: name !== "Original" }));
}

/* ---------------- 8D / Spatial ---------------- */
export interface SpatialParams {
  enabled: boolean;
  preset: string;
  motion: "none" | "auto" | "circular";
  rotation: number;
  depth: number;
  intensity: number;
  pan: number;
  width: number;
  reverb: number;
  echo: number;
  room: "room" | "hall";
  output: "headphones" | "speakers";
}
type SpCore = Pick<SpatialParams, "motion" | "rotation" | "depth" | "pan" | "width" | "reverb" | "echo" | "room">;
const sp = (
  motion: SpatialParams["motion"],
  rotation: number,
  depth: number,
  width = 1,
  reverb = 0,
  echo = 0,
  room: SpatialParams["room"] = "room",
): SpCore => ({ motion, rotation, depth, pan: 0, width, reverb, echo, room });
export const SPATIAL_PRESETS: Record<string, SpCore> = {
  "Auto Pan": sp("auto", 0.25, 0.9),
  "Circular Pan": sp("circular", 0.15, 1, 1.1, 0.1),
  "Slow Rotation": sp("circular", 0.06, 1, 1.1, 0.15),
  "Fast Rotation": sp("circular", 0.5, 0.9),
  "Stereo Width": sp("none", 0.15, 0, 1.7),
  Balance: sp("none", 0.15, 0, 1),
  "Spatial Reverb": sp("none", 0.15, 0, 1.2, 0.4),
  "Echo Space": sp("none", 0.15, 0, 1.2, 0.1, 0.35),
  Ambient: sp("auto", 0.05, 0.5, 1.5, 0.3, 0.1),
  "Concert Hall": sp("none", 0.15, 0, 1.3, 0.55, 0, "hall"),
};
export const SPATIAL_DEFAULT: SpatialParams = {
  enabled: false,
  preset: "Circular Pan",
  ...sp("circular", 0.15, 1, 1.1, 0.1),
  intensity: 1,
  output: "headphones",
};
export const spatialStore = createStore<SpatialParams>(SPATIAL_DEFAULT, "sm_spatial_v2");
export function applySpatialPreset(name: string) {
  const p = SPATIAL_PRESETS[name];
  if (!p) return;
  spatialStore.set((s) => ({ ...s, ...p, preset: name, enabled: true }));
}

/* ---------------- Effects Lab ---------------- */
export interface LabEffectDef {
  id: string;
  name: string;
  about: string;
  param: { label: string; min: number; max: number; step: number; def: number; unit: string };
}
const fx = (
  id: string,
  name: string,
  about: string,
  label: string,
  min: number,
  max: number,
  step: number,
  def: number,
  unit: string,
): LabEffectDef => ({ id, name, about, param: { label, min, max, step, def, unit } });

export const LAB_EFFECTS: LabEffectDef[] = [
  fx("echo", "Echo", "Repeticiones con realimentación", "Tiempo", 0.08, 0.9, 0.01, 0.32, "s"),
  fx("reverb", "Reverb", "Sala por convolución", "Tamaño", 1, 5, 0.5, 2.5, "s"),
  fx("chorus", "Chorus", "Dobla la señal con un retardo modulado", "Ritmo", 0.1, 3, 0.05, 0.8, "Hz"),
  fx("flanger", "Flanger", "Retardo corto con barrido y realimentación", "Ritmo", 0.05, 2, 0.05, 0.3, "Hz"),
  fx("phaser", "Phaser", "Cuatro filtros de fase en movimiento", "Ritmo", 0.1, 4, 0.05, 0.5, "Hz"),
  fx("tremolo", "Tremolo", "Modula el volumen", "Ritmo", 1, 12, 0.5, 5, "Hz"),
  fx("vibrato", "Vibrato", "Modula el tono", "Ritmo", 1, 10, 0.5, 5, "Hz"),
  fx("distortion", "Distortion", "Saturación controlada con limitador", "Tono", 1000, 12000, 100, 6000, "Hz"),
  fx("sweep", "Filter Sweep", "Filtro resonante que sube y baja", "Ritmo", 0.05, 2, 0.05, 0.4, "Hz"),
  fx("lowpass", "Low Pass Filter", "Deja pasar solo los graves", "Corte", 200, 12000, 50, 1800, "Hz"),
  fx("highpass", "High Pass Filter", "Deja pasar solo los agudos", "Corte", 60, 4000, 10, 400, "Hz"),
  fx("vinyl", "Vinyl Effect", "Ruido y crujido de vinilo", "Tono", 1000, 8000, 100, 4000, "Hz"),
  fx("lofi", "Lo-Fi", "Menos resolución y menos agudos", "Corte", 800, 8000, 100, 3200, "Hz"),
  fx("widening", "Stereo Widening", "Abre la imagen estéreo", "Ancho", 1, 2.5, 0.05, 1.8, "x"),
];

export interface LabEffectState {
  on: boolean;
  amount: number;
  param: number;
}
export type LabParams = Record<string, LabEffectState>;
export const labDefault = (id: string): LabEffectState => ({
  on: false,
  amount: 0.5,
  param: LAB_EFFECTS.find((e) => e.id === id)?.param.def ?? 1,
});
export const LAB_DEFAULT: LabParams = Object.fromEntries(LAB_EFFECTS.map((e) => [e.id, labDefault(e.id)]));
export const labStore = createStore<LabParams>(LAB_DEFAULT, "sm_lab_v2");
export const labGet = (s: LabParams, id: string): LabEffectState => s[id] ?? labDefault(id);

/* ---------------- Estado del motor ---------------- */
export interface EngineState {
  /** null = todavía no hay audio; false = la fuente no permite procesar el sonido. */
  processable: boolean | null;
  /** Comparación A/B: true = se escucha el original sin procesar. */
  bypass: boolean;
}
export const engineStore = createStore<EngineState>({ processable: null, bypass: false });
