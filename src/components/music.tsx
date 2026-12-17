import { Link } from "@tanstack/react-router";
import {
  Heart,
  ListPlus,
  ListMusic,
  Loader2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  BookmarkPlus,
  BookmarkCheck,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  addToPlaylist,
  createPlaylist,
  isFavorite,
  isSaved,
  libraryStore,
  toggleFavorite,
  toggleSaved,
} from "@/music/library";
import { formatTime, trackKey, type Track } from "@/music/types";
import { addToQueue, playerStore, playRadio, playTrack, togglePlay } from "@/player/player";

export function Cover({
  track,
  className,
  priority,
}: {
  track: Pick<Track, "artwork" | "title"> | null;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = track?.artwork ?? "";
  return (
    <div className={cn("relative aspect-square shrink-0 overflow-hidden rounded-lg bg-secondary", className)}>
      {src && failed !== src ? (
        <img
          src={src}
          alt={`Portada de ${track?.title ?? ""}`}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="grid h-full w-full place-items-center text-muted-foreground" aria-label="Sin portada">
          <Music2 className="h-1/3 w-1/3" />
        </div>
      )}
    </div>
  );
}

export function PlayingBars({ paused }: { paused?: boolean }) {
  return (
    <span className="flex h-4 items-end gap-0.5" aria-hidden>
      {[0, 0.25, 0.5].map((d) => (
        <span
          key={d}
          className={cn("w-1 rounded-full bg-primary-glow", paused ? "h-1" : "eq-bar h-4")}
          style={{ animationDelay: `${d}s` }}
        />
      ))}
    </span>
  );
}

export function useTrackStatus(track: Track | null) {
  const p = useStore(playerStore);
  const isCurrent = Boolean(track && p.current && trackKey(p.current) === trackKey(track));
  return { isCurrent, isPlaying: isCurrent && p.playing, isLoading: isCurrent && p.loading };
}

export function FavoriteButton({ track, className }: { track: Track; className?: string }) {
  const lib = useStore(libraryStore);
  const fav = isFavorite(lib, track);
  return (
    <button
      type="button"
      aria-label={fav ? "Quitar de favoritos" : "Añadir a favoritos"}
      aria-pressed={fav}
      onClick={() => {
        const now = toggleFavorite(track);
        toast(now ? "Añadida a tus favoritos" : "Quitada de tus favoritos");
      }}
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary",
        fav ? "text-primary-glow" : "text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      <Heart className={cn("h-5 w-5", fav && "fill-current")} />
    </button>
  );
}

export function TrackMenu({ track, extra }: { track: Track; extra?: ReactNode }) {
  const lib = useStore(libraryStore);
  const saved = isSaved(lib, track);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Más opciones para ${track.title}`}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      >
        <MoreHorizontal className="h-5 w-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          onSelect={() => toast(addToQueue(track) ? "Añadida a la cola" : "Ya estaba en la cola")}
        >
          <ListPlus className="h-4 w-4" /> Añadir a la cola
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => toast(toggleSaved(track) ? "Guardada en tu biblioteca" : "Quitada de tu biblioteca")}
        >
          {saved ? <BookmarkCheck className="h-4 w-4" /> : <BookmarkPlus className="h-4 w-4" />}
          {saved ? "Quitar de la biblioteca" : "Guardar en biblioteca"}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <ListMusic className="h-4 w-4" /> Añadir a playlist
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-72 w-56 overflow-y-auto">
            <DropdownMenuItem
              onSelect={() => {
                const pl = createPlaylist(`Mi playlist ${lib.playlists.length + 1}`);
                addToPlaylist(pl.id, track);
                toast(`Creada «${pl.name}» con esta canción`);
              }}
            >
              <Plus className="h-4 w-4" /> Nueva playlist
            </DropdownMenuItem>
            {lib.playlists.length > 0 ? <DropdownMenuSeparator /> : null}
            {lib.playlists.map((pl) => (
              <DropdownMenuItem
                key={pl.id}
                onSelect={() =>
                  toast(addToPlaylist(pl.id, track) ? `Añadida a «${pl.name}»` : `Ya estaba en «${pl.name}»`)
                }
              >
                <span className="truncate">{pl.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {extra ? (
          <>
            <DropdownMenuSeparator />
            {extra}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TrackRow({
  track,
  list,
  index,
  extraMenu,
  radio,
}: {
  track: Track;
  list?: Track[];
  index?: number;
  extraMenu?: ReactNode;
  /** Después de esta canción suenan relacionadas, no el resto de la lista. */
  radio?: boolean;
}) {
  const { isCurrent, isPlaying, isLoading } = useTrackStatus(track);
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-xl px-2 py-1.5 transition-colors hover:bg-card",
        isCurrent && "bg-card",
      )}
    >
      <button
        type="button"
        onClick={() => (isCurrent ? void togglePlay() : radio ? void playRadio(track) : void playTrack(track, list))}
        aria-label={`${isPlaying ? "Pausar" : "Reproducir"} ${track.title}`}
        className="grid min-w-0 grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 rounded-lg py-1 text-left focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/60"
      >
        <span className="grid w-6 place-items-center text-sm tabular-nums text-muted-foreground">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary-glow" />
          ) : isCurrent ? (
            <PlayingBars paused={!isPlaying} />
          ) : index !== undefined ? (
            index + 1
          ) : (
            <Play className="h-4 w-4" />
          )}
        </span>
        <Cover track={track} className="h-12 w-12 rounded-md" />
        <span className="min-w-0">
          <span className={cn("block truncate font-semibold", isCurrent && "text-primary-glow")}>
            {track.title}
          </span>
          <span className="block truncate text-sm text-muted-foreground">
            {track.artist || "Artista no indicado"}
          </span>
        </span>
      </button>
      <div className="flex items-center">
        {track.duration > 0 ? (
          <span className="hidden px-2 text-sm tabular-nums text-muted-foreground sm:block">
            {formatTime(track.duration)}
          </span>
        ) : null}
        <FavoriteButton track={track} />
        <TrackMenu track={track} extra={extraMenu} />
      </div>
    </div>
  );
}

export function TrackCard({ track, list, priority }: { track: Track; list?: Track[]; priority?: boolean }) {
  const { isCurrent, isPlaying, isLoading } = useTrackStatus(track);
  return (
    <button
      type="button"
      onClick={() => (isCurrent ? void togglePlay() : void playTrack(track, list))}
      aria-label={`${isPlaying ? "Pausar" : "Reproducir"} ${track.title}`}
      className="group w-36 shrink-0 snap-start rounded-2xl p-2 text-left transition-colors hover:bg-card focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/60 sm:w-44"
    >
      <div className="relative">
        <Cover track={track} className="w-full rounded-xl shadow-[var(--shadow-deep)]" {...(priority ? { priority } : {})} />
        <span
          className={cn(
            "metal absolute bottom-2 right-2 grid h-11 w-11 place-items-center rounded-full transition-transform group-hover:scale-105",
          )}
        >
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-5 w-5 fill-current" />
          ) : (
            <Play className="h-5 w-5 translate-x-0.5 fill-current" />
          )}
        </span>
      </div>
      <span className={cn("mt-3 block truncate text-sm font-bold", isCurrent && "text-primary-glow")}>
        {track.title}
      </span>
      <span className="block truncate text-xs text-muted-foreground">{track.artist || "Artista no indicado"}</span>
    </button>
  );
}

export function Shelf({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-extrabold">{title}</h2>
          {subtitle ? <p className="truncate text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function CardScroller({ children }: { children: ReactNode }) {
  return (
    <div className="no-scrollbar -mx-2 flex snap-x gap-1 overflow-x-auto pb-1">{children}</div>
  );
}

export function CardSkeletons({ count = 6 }: { count?: number }) {
  return (
    <CardScroller>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="w-36 shrink-0 p-2 sm:w-44">
          <Skeleton className="aspect-square w-full rounded-xl" />
          <Skeleton className="mt-3 h-4 w-4/5" />
          <Skeleton className="mt-2 h-3 w-3/5" />
        </div>
      ))}
    </CardScroller>
  );
}

export function RowSkeletons({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-1.5">
          <Skeleton className="h-12 w-12 rounded-md" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SeeAll({ to, label = "Ver todo" }: { to: "/favoritos" | "/historial" | "/playlists" | "/buscar"; label?: string }) {
  return (
    <Link to={to} className="shrink-0 text-sm font-semibold text-muted-foreground hover:text-foreground">
      {label}
    </Link>
  );
}
