import { exclusive, getEngine, peekEngine } from "@/audio/engine";
import { createStore } from "@/lib/store";
import { addHistory, libraryStore, mostPlayed, settingsStore } from "@/music/library";
import { describeError, forgetStream, MusicHubError, relatedTracks, resolveStream, songKey } from "@/music/musicHub";
import { trackKey, type Track } from "@/music/types";

export type RepeatMode = "off" | "all" | "one";
export interface PlayerState {
  current: Track | null;
  queue: Track[];
  index: number;
  playing: boolean;
  loading: boolean;
  error: string | null;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  /** La cola se va llenando sola con canciones relacionadas y de lo más escuchado. */
  radio: boolean;
}
interface Saved {
  current: Track | null;
  queue: Track[];
  index: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  radio: boolean;
}

const saved = createStore<Saved>(
  { current: null, queue: [], index: -1, volume: -1, shuffle: false, repeat: "off", radio: false },
  "sm_player_v2",
);

export const playerStore = createStore<PlayerState>({
  current: null,
  queue: [],
  index: -1,
  playing: false,
  loading: false,
  error: null,
  volume: 0.8,
  shuffle: false,
  repeat: "off",
  radio: false,
});
export const progressStore = createStore({ time: 0, duration: 0 });

let restored = false;
/** Recupera la cola guardada en el dispositivo (sin reproducir). Se llama al montar la app. */
export function restorePlayer() {
  if (restored || typeof window === "undefined") return;
  restored = true;
  const s = saved.get();
  playerStore.patch({
    current: s.current,
    queue: s.queue,
    index: s.index,
    volume: s.volume >= 0 ? s.volume : settingsStore.get().defaultVolume,
    shuffle: s.shuffle,
    repeat: s.repeat,
    radio: s.radio,
  });
  if (s.current) progressStore.set({ time: 0, duration: s.current.duration });
  playerStore.subscribe(() => {
    const p = playerStore.get();
    saved.set({
      current: p.current,
      queue: p.queue.slice(0, 200),
      index: p.index,
      volume: p.volume,
      shuffle: p.shuffle,
      repeat: p.repeat,
      radio: p.radio,
    });
  });
}

let token = 0;
let wired = false;
let loadedKey = "";
let retried = false;

function wire() {
  if (wired) return;
  wired = true;
  const engine = getEngine();
  engine.on((e) => {
    const p = playerStore.get();
    if (e === "time") {
      const duration = engine.duration || p.current?.duration || 0;
      progressStore.set({ time: engine.time, duration });
    } else if (e === "playing") {
      playerStore.patch({ playing: true, loading: false, error: null });
    } else if (e === "pause") {
      playerStore.patch({ playing: false });
    } else if (e === "waiting") {
      playerStore.patch({ loading: true });
    } else if (e === "ended") {
      void advance(true);
    } else if (e === "error") {
      // URL de streaming caducada o inválida: se pide una nueva una sola vez.
      if (p.current && !retried && loadedKey === trackKey(p.current)) {
        retried = true;
        forgetStream(p.current);
        void start(p.current, progressStore.get().time);
      } else if (!p.loading) {
        playerStore.patch({ playing: false, error: "No se pudo reproducir esta canción." });
      }
    }
  });
  if ("mediaSession" in navigator) {
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => void togglePlay());
    ms.setActionHandler("pause", () => void togglePlay());
    ms.setActionHandler("nexttrack", () => void next());
    ms.setActionHandler("previoustrack", () => void previous());
  }
}

async function start(track: Track, resumeAt = 0) {
  wire();
  const my = ++token;
  const engine = getEngine();
  engine.unlock();
  engine.pause();
  exclusive.stopDecks();
  playerStore.patch({ current: track, loading: true, error: null, playing: false });
  if (resumeAt === 0) progressStore.set({ time: 0, duration: track.duration });
  try {
    const url = await resolveStream(track);
    if (my !== token) return;
    engine.setVolume(playerStore.get().volume);
    await engine.load(url);
    if (my !== token) return;
    loadedKey = trackKey(track);
    if (resumeAt > 0) engine.seek(resumeAt);
    else retried = false;
    playerStore.patch({ loading: false, playing: true, error: null });
    addHistory(track);
    prepareNext();
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        ...(track.artwork ? { artwork: [{ src: track.artwork, sizes: "480x480" }] } : {}),
      });
    }
  } catch (e) {
    if (my !== token) return;
    const blocked = e instanceof DOMException && e.name === "NotAllowedError";
    if (blocked) loadedKey = trackKey(track);
    playerStore.patch({
      loading: false,
      playing: false,
      error: blocked
        ? "El navegador pausó el audio. Pulsa reproducir para continuar."
        : e instanceof MusicHubError
          ? describeError(e)
          : "No se pudo reproducir esta canción. Prueba con otra.",
    });
  }
}

let radioRun = 0;
let radioBusy: Promise<void> | null = null;

/** Añade a la cola canciones relacionadas con la que suena, mezcladas con lo más escuchado. */
function extendRadio(): Promise<void> {
  if (radioBusy) return radioBusy;
  const run = radioRun;
  const seed = playerStore.get().current;
  if (!seed || !playerStore.get().radio) return Promise.resolve();
  const taste = mostPlayed(libraryStore.get().history, 2, seed);
  radioBusy = relatedTracks(seed, taste, playerStore.get().queue, 30)
    .then((more) => {
      const p = playerStore.get();
      if (run !== radioRun || !p.radio) return;
      const have = new Set(p.queue.map(songKey));
      const fresh = more.filter((t) => !have.has(songKey(t)));
      if (fresh.length > 0) playerStore.patch({ queue: [...p.queue, ...fresh] });
    })
    .catch(() => {
      // sin conexión o sin relacionadas: la cola se queda como está
    })
    .finally(() => {
      radioBusy = null;
    });
  return radioBusy;
}

/** Tras empezar una canción: rellena la radio si se acaba y deja lista la siguiente. */
function prepareNext() {
  const p = playerStore.get();
  const ready = () => {
    const q = playerStore.get();
    const upcoming = q.shuffle ? undefined : q.queue[q.index + 1];
    if (upcoming) void resolveStream(upcoming).catch(() => {});
  };
  if (p.radio && p.queue.length - p.index <= 3) void extendRadio().then(ready);
  else ready();
}

/** Reproduce una pista y deja que la cola se llene con relacionadas, no con la lista de origen. */
export function playRadio(track: Track) {
  radioRun++;
  radioBusy = null;
  playerStore.patch({ queue: [track], index: 0, radio: true });
  return start(track);
}

/** Reproduce una pista. Con una lista, esa lista pasa a ser la cola. */
export function playTrack(track: Track, list?: Track[]) {
  const p = playerStore.get();
  let queue = p.queue;
  let index = queue.findIndex((t) => trackKey(t) === trackKey(track));
  if (list && list.length > 0) {
    radioRun++;
    playerStore.patch({ radio: false });
    queue = list;
    index = list.findIndex((t) => trackKey(t) === trackKey(track));
  }
  if (index < 0) {
    queue = [...queue.slice(0, p.index + 1), track, ...queue.slice(p.index + 1)];
    index = p.index + 1;
  }
  playerStore.patch({ queue, index });
  return start(track);
}

export async function togglePlay() {
  const p = playerStore.get();
  if (!p.current) return;
  const engine = peekEngine();
  if (!engine || !engine.hasSource || loadedKey !== trackKey(p.current)) {
    await start(p.current);
    return;
  }
  if (engine.paused) {
    try {
      await engine.play();
      playerStore.patch({ error: null });
    } catch {
      playerStore.patch({ error: "No se pudo reanudar. Vuelve a intentarlo." });
    }
  } else {
    engine.pause();
  }
}

async function advance(auto: boolean) {
  const p = playerStore.get();
  if (p.queue.length === 0) return;
  if (auto && p.repeat === "one" && p.current) return start(p.current);
  if (auto && !settingsStore.get().autoplayNext) {
    playerStore.patch({ playing: false });
    return;
  }
  let index = p.index + 1;
  if (p.shuffle && p.queue.length > 1) {
    do index = Math.floor(Math.random() * p.queue.length);
    while (index === p.index);
  } else if (index >= p.queue.length && p.radio) {
    await extendRadio();
    if (index >= playerStore.get().queue.length) {
      if (auto) playerStore.patch({ playing: false });
      return;
    }
  } else if (index >= p.queue.length) {
    if (p.repeat !== "all" && auto) {
      playerStore.patch({ playing: false });
      return;
    }
    index = 0;
  }
  const track = playerStore.get().queue[index];
  if (!track) return;
  playerStore.patch({ index });
  return start(track);
}

export const next = () => advance(false);

export function previous() {
  const p = playerStore.get();
  const engine = peekEngine();
  if (engine && engine.time > 3) {
    engine.seek(0);
    return;
  }
  const index = p.index > 0 ? p.index - 1 : p.queue.length - 1;
  const track = p.queue[index];
  if (!track) return;
  playerStore.patch({ index });
  return start(track);
}

export function seek(time: number) {
  const engine = peekEngine();
  if (!engine || !engine.hasSource) return;
  engine.seek(time);
  progressStore.set({ time, duration: progressStore.get().duration });
}

export function setVolume(volume: number) {
  const v = Math.min(1, Math.max(0, volume));
  playerStore.patch({ volume: v });
  peekEngine()?.setVolume(v);
}

export const toggleShuffle = () => playerStore.set((p) => ({ ...p, shuffle: !p.shuffle }));
export const cycleRepeat = () =>
  playerStore.set((p) => ({ ...p, repeat: p.repeat === "off" ? "all" : p.repeat === "all" ? "one" : "off" }));

/** Devuelve false si la pista ya estaba en la cola. */
export function addToQueue(track: Track): boolean {
  const p = playerStore.get();
  if (p.queue.some((t) => trackKey(t) === trackKey(track))) return false;
  if (!p.current) {
    playerStore.patch({ queue: [track], index: 0, current: track });
    progressStore.set({ time: 0, duration: track.duration });
    return true;
  }
  playerStore.patch({ queue: [...p.queue, track] });
  return true;
}

export function removeFromQueue(i: number) {
  const p = playerStore.get();
  if (i === p.index) return;
  const queue = p.queue.filter((_, k) => k !== i);
  playerStore.patch({ queue, index: i < p.index ? p.index - 1 : p.index });
}

export function clearQueue() {
  const p = playerStore.get();
  radioRun++;
  playerStore.patch(p.current ? { queue: [p.current], index: 0, radio: false } : { queue: [], index: -1, radio: false });
}

export function pausePlayer() {
  peekEngine()?.pause();
}
