import { createStore } from "@/lib/store";
import { trackKey, type Track } from "./types";

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: number;
}
export interface HistoryEntry {
  track: Track;
  at: number;
  /** Veces que se ha reproducido; ausente en entradas antiguas (cuenta como 1). */
  count?: number;
}
export interface SavedEqPreset {
  name: string;
  mode: number;
  gains: number[];
}
export interface SavedBassPreset {
  name: string;
  params: Record<string, unknown>;
}
export interface LibraryState {
  favorites: Track[];
  saved: Track[];
  history: HistoryEntry[];
  searches: string[];
  playlists: Playlist[];
  eqPresets: SavedEqPreset[];
  bassPresets: SavedBassPreset[];
}

export const EMPTY_LIBRARY: LibraryState = {
  favorites: [],
  saved: [],
  history: [],
  searches: [],
  playlists: [],
  eqPresets: [],
  bassPresets: [],
};

export const libraryStore = createStore<LibraryState>(EMPTY_LIBRARY, "sm_library_v2");

const same = (a: Track, b: Track) => trackKey(a) === trackKey(b);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function toggleIn(list: Track[], track: Track): Track[] {
  return list.some((t) => same(t, track)) ? list.filter((t) => !same(t, track)) : [track, ...list];
}

export const isFavorite = (s: LibraryState, t: Track) => s.favorites.some((x) => same(x, t));
export const isSaved = (s: LibraryState, t: Track) => s.saved.some((x) => same(x, t));

/** Devuelve true si la pista queda en favoritos. */
export function toggleFavorite(track: Track): boolean {
  libraryStore.set((s) => ({ ...s, favorites: toggleIn(s.favorites, track) }));
  return isFavorite(libraryStore.get(), track);
}
export function toggleSaved(track: Track): boolean {
  libraryStore.set((s) => ({ ...s, saved: toggleIn(s.saved, track) }));
  return isSaved(libraryStore.get(), track);
}

export function addHistory(track: Track) {
  libraryStore.set((s) => ({
    ...s,
    history: [
      { track, at: Date.now(), count: (s.history.find((h) => same(h.track, track))?.count ?? 0) + 1 },
      ...s.history.filter((h) => !same(h.track, track)),
    ].slice(0, 100),
  }));
}
/** Las canciones que más se han escuchado (más veces primero; a igualdad, la más reciente). */
export function mostPlayed(history: HistoryEntry[], max: number, skip?: Track): Track[] {
  return history
    .filter((h) => !skip || !same(h.track, skip))
    .slice()
    .sort((a, b) => (b.count ?? 1) - (a.count ?? 1) || b.at - a.at)
    .slice(0, max)
    .map((h) => h.track);
}
export function addSearch(query: string) {
  const q = query.trim();
  if (q.length < 2) return;
  libraryStore.set((s) => ({
    ...s,
    searches: [q, ...s.searches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 10),
  }));
}
export function removeSearch(query: string) {
  libraryStore.set((s) => ({ ...s, searches: s.searches.filter((x) => x !== query) }));
}

export function createPlaylist(name: string): Playlist {
  const pl: Playlist = { id: uid(), name: name.trim() || "Mi playlist", tracks: [], createdAt: Date.now() };
  libraryStore.set((s) => ({ ...s, playlists: [pl, ...s.playlists] }));
  return pl;
}
const mapPlaylist = (id: string, fn: (p: Playlist) => Playlist) =>
  libraryStore.set((s) => ({ ...s, playlists: s.playlists.map((p) => (p.id === id ? fn(p) : p)) }));

export const renamePlaylist = (id: string, name: string) =>
  mapPlaylist(id, (p) => ({ ...p, name: name.trim() || p.name }));
export const deletePlaylist = (id: string) =>
  libraryStore.set((s) => ({ ...s, playlists: s.playlists.filter((p) => p.id !== id) }));
/** Devuelve false si la pista ya estaba en la playlist. */
export function addToPlaylist(id: string, track: Track): boolean {
  const pl = libraryStore.get().playlists.find((p) => p.id === id);
  if (!pl || pl.tracks.some((t) => same(t, track))) return false;
  mapPlaylist(id, (p) => ({ ...p, tracks: [...p.tracks, track] }));
  return true;
}
export const removeFromPlaylist = (id: string, track: Track) =>
  mapPlaylist(id, (p) => ({ ...p, tracks: p.tracks.filter((t) => !same(t, track)) }));

export const clearHistory = () => libraryStore.patch({ history: [] });
export const clearSearches = () => libraryStore.patch({ searches: [] });
export const clearLibrary = () => libraryStore.set(EMPTY_LIBRARY);

export function saveEqPreset(p: SavedEqPreset) {
  libraryStore.set((s) => ({ ...s, eqPresets: [p, ...s.eqPresets.filter((x) => x.name !== p.name)].slice(0, 30) }));
}
export const deleteEqPreset = (name: string) =>
  libraryStore.set((s) => ({ ...s, eqPresets: s.eqPresets.filter((x) => x.name !== name) }));
export function saveBassPreset(p: SavedBassPreset) {
  libraryStore.set((s) => ({
    ...s,
    bassPresets: [p, ...s.bassPresets.filter((x) => x.name !== p.name)].slice(0, 30),
  }));
}
export const deleteBassPreset = (name: string) =>
  libraryStore.set((s) => ({ ...s, bassPresets: s.bassPresets.filter((x) => x.name !== name) }));

/** Copia de seguridad de la biblioteca (listas y preferencias, nunca audio). */
export function importLibrary(json: string): boolean {
  try {
    const data: unknown = JSON.parse(json);
    if (typeof data !== "object" || data === null) return false;
    const d = data as Partial<LibraryState>;
    const arr = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
    libraryStore.set({
      favorites: arr(d.favorites),
      saved: arr(d.saved),
      history: arr(d.history),
      searches: arr(d.searches),
      playlists: arr(d.playlists),
      eqPresets: arr(d.eqPresets),
      bassPresets: arr(d.bassPresets),
    });
    return true;
  } catch {
    return false;
  }
}

export interface Settings {
  defaultVolume: number;
  autoplayNext: boolean;
  theme: "black" | "graphite";
  vizMode: string;
  vizSensitivity: number;
  djAnalysis: boolean;
}
export const settingsStore = createStore<Settings>(
  { defaultVolume: 0.8, autoplayNext: true, theme: "black", vizMode: "bars", vizSensitivity: 1, djAnalysis: true },
  "sm_settings_v2",
);
