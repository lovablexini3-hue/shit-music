import type { Track } from "./types";

const DEFAULT_API = "https://musichub-railway12-production.up.railway.app";
const API: string =
  (import.meta.env["VITE_MUSICHUB_API"] as string | undefined)?.replace(/\/$/, "") || DEFAULT_API;

export const MUSIC_SOURCE = "youtube";
/** Catálogos en orden de prioridad. Solo se consultan los que el servicio tiene activos. */
export const SOURCE_PRIORITY = ["youtube", "ytmusic", "soundcloud", "jamendo", "archive"] as const;

export type MusicErrorKind = "network" | "timeout" | "unavailable" | "aborted" | "server";

export class MusicHubError extends Error {
  kind: MusicErrorKind;
  constructor(kind: MusicErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export function describeError(e: unknown): string {
  if (e instanceof MusicHubError) return e.message;
  if (e instanceof DOMException && e.name === "AbortError") return "Búsqueda cancelada.";
  return "No pudimos conectar con el servicio de música. Revisa tu conexión e inténtalo de nuevo.";
}

async function getJson(path: string, signal?: AbortSignal, timeoutMs = 20000): Promise<unknown> {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, timeoutMs);
  const onAbort = () => ctl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(API + path, { signal: ctl.signal });
    if (!res.ok) {
      throw new MusicHubError(
        "server",
        res.status === 404
          ? "Esta canción ya no está disponible."
          : "El servicio de música respondió con un error. Inténtalo en un momento.",
      );
    }
    return (await res.json()) as unknown;
  } catch (e) {
    if (e instanceof MusicHubError) throw e;
    if (timedOut) throw new MusicHubError("timeout", "El servicio de música tardó demasiado en responder.");
    if (signal?.aborted) throw new MusicHubError("aborted", "Búsqueda cancelada.");
    throw new MusicHubError(
      "network",
      typeof navigator !== "undefined" && !navigator.onLine
        ? "Sin conexión a internet. La música se reanudará cuando vuelvas a conectarte."
        : "No pudimos conectar con el servicio de música. Inténtalo de nuevo.",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Convierte un resultado de la API en una pista. No rellena datos que la API no envía. */
export function normalizeTrack(raw: unknown): Track | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const id = str(r["id"]);
  const title = str(r["title"]).trim();
  if (!id || !title) return null;
  const duration = Number(r["duration"]);
  const permalink = str(r["url"]);
  return {
    id,
    source: str(r["source"]) || MUSIC_SOURCE,
    title,
    artist: str(r["artist"]).trim(),
    artwork: str(r["thumbnail"]) || str(r["artwork"]),
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    ...(permalink ? { permalink } : {}),
  };
}

const YT_SOURCES = ["youtube", "ytmusic"];
/** YouTube y YouTube Music comparten canciones: la misma clave evita repetirlas. */
export const songKey = (t: Pick<Track, "id" | "source">) =>
  YT_SOURCES.includes(t.source) ? `yt:${t.id}` : `${t.source}:${t.id}`;

const sourceRank = (source: string) => {
  const i = (SOURCE_PRIORITY as readonly string[]).indexOf(source);
  return i < 0 ? SOURCE_PRIORITY.length : i;
};

/** Une los resultados de varios catálogos: en orden de prioridad y sin canciones repetidas. */
export function mergeResults(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => sourceRank(a.t.source) - sourceRank(b.t.source) || a.i - b.i)
    .map((x) => x.t)
    .filter((t) => (seen.has(songKey(t)) ? false : (seen.add(songKey(t)), true)));
}

/** De los catálogos que el servicio dice tener, los nuestros en orden de prioridad. */
export function pickSources(available: string[]): string[] {
  return SOURCE_PRIORITY.filter((s) => available.includes(s));
}

let sourcesReady: Promise<string> | null = null;
/** Valor de `source` para buscar: un catálogo que el servicio no conoce hace fallar toda la búsqueda. */
function searchSources(): Promise<string> {
  sourcesReady ??= getJson("/api/sources", undefined, 8000)
    .then((json) => {
      const list = (json as { sources?: unknown }).sources;
      const ids = (Array.isArray(list) ? list : [])
        .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && x["available"] !== false)
        .map((x) => str(x["id"]));
      return pickSources(ids).join(",") || "all";
    })
    .catch(() => {
      sourcesReady = null;
      return "all";
    });
  return sourcesReady;
}

const searchCache = new Map<string, { at: number; tracks: Track[] }>();

export async function searchTracks(query: string, limit = 20, signal?: AbortSignal): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const key = `${q.toLowerCase()}|${limit}`;
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.tracks;
  const source = await searchSources();
  const json = await getJson(
    `/api/search?q=${encodeURIComponent(q)}&source=${source}&limit=${Math.min(25, limit)}`,
    signal,
  );
  const list = (json as { results?: unknown }).results;
  const tracks = (Array.isArray(list) ? list : [])
    .map(normalizeTrack)
    .filter((t): t is Track => t !== null);
  const unique = mergeResults(tracks);
  searchCache.set(key, { at: Date.now(), tracks: unique });
  return unique;
}

/**
 * Qué reproducir después de `seed`: canciones relacionadas que devuelve el catálogo.
 * `taste` (lo que más escucha la persona) se mezcla con la radio de la canción.
 */
export async function relatedTracks(
  seed: Track,
  taste: Track[] = [],
  exclude: Track[] = [],
  limit = 30,
  signal?: AbortSignal,
): Promise<Track[]> {
  const seedIsYt = YT_SOURCES.includes(seed.source);
  const ids = seedIsYt
    ? [seed.id, ...taste.filter((t) => YT_SOURCES.includes(t.source)).map((t) => t.id)]
    : [seed.id];
  const skip = [seed, ...exclude].filter((t) => YT_SOURCES.includes(t.source)).map((t) => t.id);
  const params = new URLSearchParams({
    source: seed.source,
    id: [...new Set(ids)].join(","),
    limit: String(limit),
  });
  if (!seedIsYt) params.set("q", `${seed.artist} ${seed.title}`.trim().slice(0, 200));
  if (skip.length > 0) params.set("exclude", [...new Set(skip)].slice(-200).join(","));
  let json: unknown;
  try {
    json = await getJson(`/api/related?${params.toString()}`, signal, 30000);
  } catch (e) {
    // 404: el catálogo no tiene relacionadas para esta canción.
    if (e instanceof MusicHubError && e.kind === "server") return [];
    throw e;
  }
  const list = (json as { results?: unknown }).results;
  const seen = new Set([seed, ...exclude].map(songKey));
  return (Array.isArray(list) ? list : [])
    .map(normalizeTrack)
    .filter((t): t is Track => t !== null)
    .filter((t) => (seen.has(songKey(t)) ? false : (seen.add(songKey(t)), true)));
}

const streamCache = new Map<string, { at: number; url: string }>();

/** Devuelve la URL de streaming de una pista. Lanza un error comprensible si no hay. */
export async function resolveStream(track: Pick<Track, "id" | "source">, signal?: AbortSignal): Promise<string> {
  const key = `${track.source}:${track.id}`;
  const hit = streamCache.get(key);
  if (hit && Date.now() - hit.at < 20 * 60_000) return hit.url;
  const json = (await getJson(
    `/api/resolve?source=${encodeURIComponent(track.source)}&id=${encodeURIComponent(track.id)}`,
    signal,
    60000,
  )) as Record<string, unknown>;
  const url = str(json["stream_url"]);
  if (!/^https?:\/\//.test(url)) {
    throw new MusicHubError("unavailable", "Esta canción no está disponible para reproducirse ahora.");
  }
  streamCache.set(key, { at: Date.now(), url });
  return url;
}

export function forgetStream(track: Pick<Track, "id" | "source">) {
  streamCache.delete(`${track.source}:${track.id}`);
}
