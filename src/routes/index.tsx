import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Disc3, Gauge, Heart, History, ListMusic, Orbit, Play, Scissors, SlidersVertical, Speaker, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

import { Chip } from "@/components/controls";
import { CardScroller, CardSkeletons, Cover, SeeAll, Shelf, TrackCard } from "@/components/music";
import { PlayButton } from "@/components/player-ui";
import { useStore } from "@/lib/store";
import { libraryStore } from "@/music/library";
import { GENRES, useTracks } from "@/music/queries";
import type { Track } from "@/music/types";
import { playerStore, playTrack } from "@/player/player";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SHIT MUSIC — Inicio" },
      { name: "description", content: "Tu música en streaming: continúa escuchando, descubre canciones y entra al DJ Mixer, Bass Engine y Remix Studio." },
      { property: "og:title", content: "SHIT MUSIC — Inicio" },
      { property: "og:description", content: "Streaming, DJ Mixer, Bass Engine y Remix Studio en una sola app." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

const STUDIO = [
  { to: "/dj", title: "DJ Mixer", text: "Dos decks, crossfader y transiciones", icon: Disc3 },
  { to: "/bass", title: "Bass Engine", text: "Graves profundos con protección", icon: Speaker },
  { to: "/remix", title: "Remix Studio", text: "Edita tus audios por pistas", icon: Scissors },
  { to: "/rebajado", title: "Rebajado Studio", text: "Velocidad y tono a tu gusto", icon: Gauge },
  { to: "/ecualizador", title: "Equalizer Studio", text: "De 5 a 31 bandas", icon: SlidersVertical },
  { to: "/audio-8d", title: "8D Audio", text: "Panorama que gira a tu alrededor", icon: Orbit },
] as const;

function RemoteShelf({ title, subtitle, query, priority }: { title: string; subtitle: string; query: string; priority?: boolean }) {
  const { data, isPending, isError, refetch } = useTracks(query, 12);
  return (
    <Shelf title={title} subtitle={subtitle}>
      {isPending ? (
        <CardSkeletons />
      ) : isError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 text-sm text-muted-foreground">
          <WifiOff className="h-4 w-4 text-primary-glow" />
          No pudimos cargar esta sección.
          <button type="button" onClick={() => void refetch()} className="font-semibold text-foreground underline underline-offset-4">
            Reintentar
          </button>
        </div>
      ) : data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted-foreground">
          El catálogo no devolvió canciones para «{query}».
        </p>
      ) : (
        <CardScroller>
          {data.map((t, i) => (
            <TrackCard key={t.id} track={t} list={data} {...(priority && i < 4 ? { priority: true } : {})} />
          ))}
        </CardScroller>
      )}
    </Shelf>
  );
}

function LocalShelf({ title, tracks, empty, icon: Icon, seeAll }: { title: string; tracks: Track[]; empty: string; icon: typeof Heart; seeAll: "/favoritos" | "/historial" }) {
  return (
    <Shelf title={title} action={tracks.length > 0 ? <SeeAll to={seeAll} /> : undefined}>
      {tracks.length === 0 ? (
        <p className="flex items-center gap-3 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted-foreground">
          <Icon className="h-4 w-4 shrink-0 text-primary-glow" /> {empty}
        </p>
      ) : (
        <CardScroller>
          {tracks.slice(0, 12).map((t) => (
            <TrackCard key={`${t.source}:${t.id}`} track={t} list={tracks} />
          ))}
        </CardScroller>
      )}
    </Shelf>
  );
}

function HomePage() {
  const lib = useStore(libraryStore);
  const player = useStore(playerStore);
  const [greeting, setGreeting] = useState("Hola");
  const [genre, setGenre] = useState(GENRES[0] ?? "Electrónica");
  useEffect(() => {
    const h = new Date().getHours();
    setGreeting(h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches");
  }, []);

  const recent = lib.history.map((h) => h.track);
  const resume = player.current ?? recent[0] ?? null;
  const seed = recent.find((t) => t.artist)?.artist ?? "";

  return (
    <div className="space-y-9">
      <section className="steel relative overflow-hidden rounded-3xl border border-border p-5 sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-primary-deep/40 blur-3xl" />
        <p className="text-sm font-semibold uppercase tracking-widest text-primary-glow">{greeting}</p>
        <h1 className="mt-2 max-w-2xl text-3xl font-extrabold leading-tight sm:text-5xl">
          Escucha, mezcla y lleva el sonido <span className="metal-text">más lejos</span>.
        </h1>
        {resume ? (
          <div className="relative mt-6 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl border border-border bg-background/70 p-3 sm:max-w-xl">
            <Cover track={resume} className="h-16 w-16 sm:h-20 sm:w-20" priority />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Continuar escuchando</p>
              <p className="truncate text-lg font-bold">{resume.title}</p>
              <p className="truncate text-sm text-muted-foreground">{resume.artist || "Artista no indicado"}</p>
            </div>
            {player.current ? (
              <PlayButton />
            ) : (
              <button type="button" aria-label={`Reproducir ${resume.title}`} onClick={() => void playTrack(resume, recent)} className="metal grid h-12 w-12 place-items-center rounded-full">
                <Play className="h-5 w-5 translate-x-0.5 fill-current" />
              </button>
            )}
          </div>
        ) : (
          <Link to="/buscar" className="metal relative mt-6 inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-bold">
            Buscar música <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </section>

      <section aria-label="Estudio" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {STUDIO.map((s) => (
          <Link
            key={s.to}
            to={s.to}
            className="group grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-border bg-card p-3 transition-colors hover:border-primary-mid sm:p-4"
          >
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-secondary text-primary-glow transition-colors group-hover:bg-primary-deep group-hover:text-foreground">
              <s.icon className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-bold">{s.title}</span>
              <span className="hidden truncate text-sm text-muted-foreground sm:block">{s.text}</span>
            </span>
          </Link>
        ))}
      </section>

      <LocalShelf title="Reproducido recientemente" tracks={recent} icon={History} seeAll="/historial" empty="Lo que escuches aparecerá aquí para volver a ponerlo rápido." />
      <LocalShelf title="Tus favoritos" tracks={lib.favorites} icon={Heart} seeAll="/favoritos" empty="Pulsa el corazón de una canción para guardarla en tus favoritos." />

      <Shelf title="Playlists" action={<SeeAll to="/playlists" label={lib.playlists.length > 0 ? "Ver todo" : "Crear playlist"} />}>
        {lib.playlists.length === 0 ? (
          <p className="flex items-center gap-3 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted-foreground">
            <ListMusic className="h-4 w-4 shrink-0 text-primary-glow" /> Crea tu primera playlist y añade canciones desde el menú de cada pista.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {lib.playlists.slice(0, 6).map((pl) => (
              <Link key={pl.id} to="/playlists" search={{ id: pl.id }} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl bg-card p-2 transition-colors hover:bg-secondary">
                <Cover track={pl.tracks[0] ?? null} className="h-14 w-14 rounded-md" />
                <span className="min-w-0">
                  <span className="block truncate font-bold">{pl.name}</span>
                  <span className="block text-sm text-muted-foreground">{pl.tracks.length} canciones</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </Shelf>

      <div className="space-y-3">
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Géneros">
          {GENRES.map((gname) => (
            <Chip key={gname} active={genre === gname} onClick={() => setGenre(gname)}>
              {gname}
            </Chip>
          ))}
        </div>
        <RemoteShelf title="Descubrir música" subtitle={`Resultados del catálogo para «${genre}»`} query={genre} priority />
      </div>
      <RemoteShelf title="Música popular" subtitle="Lo que devuelve el catálogo al buscar «top hits»" query="top hits" />
      <RemoteShelf
        title="Recomendaciones"
        subtitle={seed ? `Porque escuchaste a ${seed}` : "Escucha algo y afinaremos estas sugerencias"}
        query={seed || "chill"}
      />
    </div>
  );
}
