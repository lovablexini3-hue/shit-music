import { Link, useRouterState } from "@tanstack/react-router";
import {
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useState } from "react";

import { Cover, FavoriteButton, PlayingBars } from "@/components/music";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { formatTime, trackKey } from "@/music/types";
import {
  clearQueue,
  cycleRepeat,
  next,
  playerStore,
  playTrack,
  previous,
  progressStore,
  removeFromQueue,
  seek,
  setVolume,
  togglePlay,
  toggleShuffle,
} from "@/player/player";

const iconBtn =
  "grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-40";

export function PlayButton({ size = "md" }: { size?: "md" | "lg" }) {
  const p = useStore(playerStore);
  return (
    <button
      type="button"
      onClick={() => void togglePlay()}
      disabled={!p.current}
      aria-label={p.playing ? "Pausar" : "Reproducir"}
      className={cn(
        "metal grid shrink-0 place-items-center rounded-full transition-transform hover:scale-105 active:scale-95 disabled:opacity-40",
        size === "lg" ? "h-16 w-16" : "h-12 w-12",
      )}
    >
      {p.loading ? (
        <Loader2 className={cn("animate-spin", size === "lg" ? "h-7 w-7" : "h-5 w-5")} />
      ) : p.playing ? (
        <Pause className={cn("fill-current", size === "lg" ? "h-7 w-7" : "h-5 w-5")} />
      ) : (
        <Play className={cn("translate-x-0.5 fill-current", size === "lg" ? "h-7 w-7" : "h-5 w-5")} />
      )}
    </button>
  );
}

export function TransportButtons({ large }: { large?: boolean }) {
  const p = useStore(playerStore);
  const RepeatIcon = p.repeat === "one" ? Repeat1 : Repeat;
  return (
    <div className={cn("flex items-center justify-center", large ? "gap-3 sm:gap-5" : "gap-1")}>
      <button
        type="button"
        className={cn(iconBtn, p.shuffle && "text-primary-glow")}
        aria-label="Aleatorio"
        aria-pressed={p.shuffle}
        onClick={toggleShuffle}
      >
        <Shuffle className="h-5 w-5" />
      </button>
      <button type="button" className={iconBtn} aria-label="Anterior" disabled={!p.current} onClick={() => void previous()}>
        <SkipBack className="h-5 w-5 fill-current" />
      </button>
      <PlayButton size={large ? "lg" : "md"} />
      <button type="button" className={iconBtn} aria-label="Siguiente" disabled={!p.current} onClick={() => void next()}>
        <SkipForward className="h-5 w-5 fill-current" />
      </button>
      <button
        type="button"
        className={cn(iconBtn, p.repeat !== "off" && "text-primary-glow")}
        aria-label={p.repeat === "off" ? "Repetir: desactivado" : p.repeat === "all" ? "Repetir: toda la cola" : "Repetir: esta canción"}
        aria-pressed={p.repeat !== "off"}
        onClick={cycleRepeat}
      >
        <RepeatIcon className="h-5 w-5" />
      </button>
    </div>
  );
}

export function SeekBar({ className }: { className?: string }) {
  const { time, duration } = useStore(progressStore);
  const { current } = useStore(playerStore);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? time;
  return (
    <div className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3", className)}>
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{formatTime(shown)}</span>
      <Slider
        thumbLabel="Posición de la canción"
        value={[Math.min(shown, duration || 0)]}
        min={0}
        max={duration > 0 ? duration : 1}
        step={0.5}
        disabled={!current || duration <= 0}
        onValueChange={(v) => setDrag(v[0] ?? 0)}
        onValueCommit={(v) => {
          seek(v[0] ?? 0);
          setDrag(null);
        }}
      />
      <span className="w-10 text-xs tabular-nums text-muted-foreground">
        {duration > 0 ? formatTime(duration) : "--:--"}
      </span>
    </div>
  );
}

export function VolumeControl({ className }: { className?: string }) {
  const { volume } = useStore(playerStore);
  const [before, setBefore] = useState(0.8);
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <button
        type="button"
        className={iconBtn}
        aria-label={volume === 0 ? "Activar sonido" : "Silenciar"}
        onClick={() => {
          if (volume > 0) {
            setBefore(volume);
            setVolume(0);
          } else setVolume(before || 0.8);
        }}
      >
        <Icon className="h-5 w-5" />
      </button>
      <Slider
        thumbLabel="Volumen"
        value={[volume]}
        min={0}
        max={1}
        step={0.01}
        onValueChange={(v) => setVolume(v[0] ?? 0)}
        className="min-w-20 flex-1"
      />
    </div>
  );
}

export function QueueSheet() {
  const p = useStore(playerStore);
  return (
    <Sheet>
      <SheetTrigger className={iconBtn} aria-label="Cola de reproducción">
        <ListMusic className="h-5 w-5" />
      </SheetTrigger>
      <SheetContent side="right" className="flex w-full flex-col gap-0 border-border bg-surface p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border p-4">
          <SheetTitle>Cola de reproducción</SheetTitle>
          <SheetDescription>
            {p.queue.length === 0
              ? "Sin canciones en cola"
              : p.radio
                ? `${p.queue.length} canciones · relacionadas con lo que suena y con lo que más escuchas`
                : `${p.queue.length} canciones`}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {p.queue.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Busca una canción y pulsa «Añadir a la cola» para preparar lo siguiente.
            </p>
          ) : (
            p.queue.map((t, i) => {
              const cur = i === p.index;
              return (
                <div
                  key={`${trackKey(t)}-${i}`}
                  className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-xl px-2 py-1.5", cur && "bg-card")}
                >
                  <button
                    type="button"
                    onClick={() => (cur ? void togglePlay() : void playTrack(t))}
                    className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 text-left"
                    aria-label={`Reproducir ${t.title}`}
                  >
                    <Cover track={t} className="h-11 w-11 rounded-md" />
                    <span className="min-w-0">
                      <span className={cn("flex items-center gap-2 truncate text-sm font-semibold", cur && "text-primary-glow")}>
                        {cur ? <PlayingBars paused={!p.playing} /> : null}
                        <span className="truncate">{t.title}</span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{t.artist || "Artista no indicado"}</span>
                    </span>
                  </button>
                  {cur ? (
                    <span className="px-3 text-xs text-muted-foreground">Sonando</span>
                  ) : (
                    <button type="button" className={iconBtn} aria-label={`Quitar ${t.title} de la cola`} onClick={() => removeFromQueue(i)}>
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
        {p.queue.length > 1 ? (
          <div className="border-t border-border p-3">
            <button
              type="button"
              onClick={clearQueue}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Trash2 className="h-4 w-4" /> Vaciar la cola
            </button>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Reproductor persistente de escritorio. */
export function PlayerBar() {
  const p = useStore(playerStore);
  return (
    <div className="hidden h-24 shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-4 border-t border-border bg-background px-4 lg:grid">
      <div className="flex min-w-0 items-center gap-3">
        {p.current ? (
          <>
            <Link to="/reproductor" aria-label="Abrir reproductor completo">
              <Cover track={p.current} className="h-14 w-14 rounded-md" priority />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{p.current.title}</p>
              <p className="truncate text-xs text-muted-foreground">
                {p.error ?? (p.current.artist || "Artista no indicado")}
              </p>
            </div>
            <FavoriteButton track={p.current} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Elige una canción para empezar a escuchar.</p>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <TransportButtons />
        <SeekBar />
      </div>
      <div className="flex min-w-0 items-center justify-end gap-1">
        <QueueSheet />
        <Link to="/reproductor" className={iconBtn} aria-label="Reproductor completo">
          <Maximize2 className="h-5 w-5" />
        </Link>
        <VolumeControl className="w-40" />
      </div>
    </div>
  );
}

/** Reproductor compacto fijo en móvil. */
export function MiniPlayer() {
  const p = useStore(playerStore);
  const { time, duration } = useStore(progressStore);
  const onPlayerPage = useRouterState({ select: (s) => s.location.pathname === "/reproductor" });
  if (!p.current || onPlayerPage) return null;
  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  return (
    <div className="relative mx-2 mb-1 shrink-0 overflow-hidden rounded-xl border border-border bg-card lg:hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-2">
        <Link to="/reproductor" className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3" aria-label="Abrir reproductor completo">
          <Cover track={p.current} className="h-11 w-11 rounded-md" priority />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{p.current.title}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {p.error ?? (p.current.artist || "Artista no indicado")}
            </span>
          </span>
        </Link>
        <div className="flex items-center">
          <button type="button" className={cn(iconBtn, "text-foreground")} aria-label={p.playing ? "Pausar" : "Reproducir"} onClick={() => void togglePlay()}>
            {p.loading ? <Loader2 className="h-5 w-5 animate-spin" /> : p.playing ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 fill-current" />}
          </button>
          <button type="button" className={iconBtn} aria-label="Siguiente" onClick={() => void next()}>
            <SkipForward className="h-5 w-5 fill-current" />
          </button>
        </div>
      </div>
      <div className="h-0.5 bg-secondary" role="progressbar" aria-label="Progreso" aria-valuenow={Math.round(pct)}>
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
