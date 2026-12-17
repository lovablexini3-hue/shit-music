import { createFileRoute, Link } from "@tanstack/react-router";
import { PlayCircle } from "lucide-react";

import { EmptyState, Notice } from "@/components/controls";
import { Cover, FavoriteButton, PlayingBars, TrackMenu, TrackRow } from "@/components/music";
import { QueueSheet, SeekBar, TransportButtons, VolumeControl } from "@/components/player-ui";
import { useProcessing } from "@/components/processing";
import { Visualizer } from "@/components/visualizer";
import { useStore } from "@/lib/store";
import { settingsStore } from "@/music/library";
import { playerStore } from "@/player/player";

export const Route = createFileRoute("/reproductor")({
  head: () => ({
    meta: [
      { title: "Reproductor — SHIT MUSIC" },
      { name: "description", content: "Reproductor completo con portada, cola, favoritos y espectro en vivo." },
      { property: "og:title", content: "Reproductor — SHIT MUSIC" },
      { property: "og:description", content: "Reproductor completo con portada, cola, favoritos y espectro en vivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PlayerPage,
});

function PlayerPage() {
  const p = useStore(playerStore);
  const { vizSensitivity } = useStore(settingsStore);
  const { processable } = useProcessing();
  if (!p.current) {
    return (
      <EmptyState icon={PlayCircle} title="Nada sonando todavía" text="Elige una canción y aquí tendrás el reproductor completo.">
        <Link to="/buscar" className="metal inline-flex min-h-11 items-center rounded-full px-6 font-bold">
          Buscar música
        </Link>
      </EmptyState>
    );
  }
  const upcoming = p.queue.slice(p.index + 1, p.index + 6);
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <section className="mx-auto w-full max-w-xl">
        <div className="relative mx-auto w-full max-w-sm">
          <Cover track={p.current} className="w-full rounded-3xl shadow-[var(--shadow-deep)]" priority />
        </div>
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary-glow">
              <PlayingBars paused={!p.playing} /> {p.loading ? "Cargando" : p.playing ? "Reproduciendo" : "En pausa"}
            </p>
            <h1 className="mt-1 truncate text-2xl font-extrabold sm:text-3xl">{p.current.title}</h1>
            <p className="truncate text-muted-foreground">{p.current.artist || "Artista no indicado"}</p>
          </div>
          <div className="flex items-center">
            <FavoriteButton track={p.current} />
            <TrackMenu track={p.current} />
          </div>
        </div>
        {p.error ? <Notice className="mt-4">{p.error}</Notice> : null}
        <SeekBar className="mt-5" />
        <div className="mt-4">
          <TransportButtons large />
        </div>
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <VolumeControl />
          <QueueSheet />
        </div>
        <div className="mt-6 h-24 overflow-hidden rounded-2xl border border-border bg-background p-2">
          <Visualizer mode="bars" sensitivity={vizSensitivity} />
        </div>
        {processable === false ? (
          <p className="mt-2 text-xs text-muted-foreground">Esta fuente no permite analizar el audio: el espectro queda en reposo.</p>
        ) : null}
      </section>
      <aside>
        <h2 className="mb-3 text-lg font-bold">A continuación</h2>
        {upcoming.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted-foreground">
            No hay más canciones en la cola. Añade algunas desde el menú de cada pista.
          </p>
        ) : (
          <div className="space-y-0.5">
            {upcoming.map((t) => (
              <TrackRow key={`${t.source}:${t.id}`} track={t} />
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}
