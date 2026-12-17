export interface Track {
  id: string;
  source: string;
  title: string;
  /** Vacío cuando la API no lo envía: la interfaz no inventa un nombre. */
  artist: string;
  artwork: string;
  /** Segundos; 0 cuando la API no lo informa. */
  duration: number;
  permalink?: string;
}

export const trackKey = (t: Pick<Track, "id" | "source">) => `${t.source}:${t.id}`;

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m % 60).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
