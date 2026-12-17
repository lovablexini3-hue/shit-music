import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ListMusic, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { EmptyState, PageHeader } from "@/components/controls";
import { Cover, TrackRow } from "@/components/music";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useStore } from "@/lib/store";
import { createPlaylist, deletePlaylist, libraryStore, removeFromPlaylist, renamePlaylist, type Playlist } from "@/music/library";
import { playTrack } from "@/player/player";

export const Route = createFileRoute("/playlists")({
  validateSearch: z.object({ id: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Playlists — SHIT MUSIC" },
      { name: "description", content: "Crea playlists, ordénalas y reprodúcelas cuando quieras." },
      { property: "og:title", content: "Playlists — SHIT MUSIC" },
      { property: "og:description", content: "Crea playlists, ordénalas y reprodúcelas cuando quieras." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PlaylistsPage,
});

function Mosaic({ pl }: { pl: Playlist }) {
  const covers = pl.tracks.filter((t) => t.artwork).slice(0, 4);
  if (covers.length < 4) return <Cover track={covers[0] ?? null} className="w-full rounded-xl" />;
  return (
    <div className="grid aspect-square w-full grid-cols-2 overflow-hidden rounded-xl">
      {covers.map((t) => (
        <Cover key={t.id} track={t} className="w-full rounded-none" />
      ))}
    </div>
  );
}

function PlaylistDetail({ pl }: { pl: Playlist }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(pl.name);
  const first = pl.tracks[0];
  return (
    <div>
      <Link to="/playlists" className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Todas las playlists
      </Link>
      <div className="mb-6 grid gap-5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-end">
        <div className="w-40 sm:w-48">
          <Mosaic pl={pl} />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-primary-glow">Playlist</p>
          {editing ? (
            <form
              className="mt-2 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                renamePlaylist(pl.id, name);
                setEditing(false);
              }}
            >
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Nombre de la playlist" className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-card px-4 text-lg font-bold outline-hidden focus:border-primary" />
              <button type="submit" className="metal min-h-12 rounded-full px-5 font-bold">
                Guardar
              </button>
            </form>
          ) : (
            <h1 className="mt-1 truncate text-3xl font-extrabold sm:text-4xl">{pl.name}</h1>
          )}
          <p className="mt-1 text-sm text-muted-foreground">{pl.tracks.length} canciones</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={!first} onClick={() => first && void playTrack(first, pl.tracks)} className="metal inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-bold disabled:opacity-40">
              <Play className="h-4 w-4 fill-current" /> Reproducir
            </button>
            <button type="button" onClick={() => setEditing((v) => !v)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground">
              <Pencil className="h-4 w-4" /> Renombrar
            </button>
            <button
              type="button"
              onClick={() => {
                deletePlaylist(pl.id);
                toast(`Playlist «${pl.name}» eliminada`);
                void navigate({ to: "/playlists" });
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Trash2 className="h-4 w-4" /> Eliminar
            </button>
          </div>
        </div>
      </div>
      {pl.tracks.length === 0 ? (
        <EmptyState icon={ListMusic} title="Esta playlist está vacía" text="Abre el menú de cualquier canción y elige «Añadir a playlist».">
          <Link to="/buscar" className="metal inline-flex min-h-11 items-center rounded-full px-6 font-bold">
            Buscar música
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-0.5">
          {pl.tracks.map((t, i) => (
            <TrackRow
              key={`${t.source}:${t.id}`}
              track={t}
              list={pl.tracks}
              index={i}
              extraMenu={
                <DropdownMenuItem onSelect={() => removeFromPlaylist(pl.id, t)}>
                  <Trash2 className="h-4 w-4" /> Quitar de esta playlist
                </DropdownMenuItem>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PlaylistsPage() {
  const { id } = Route.useSearch();
  const { playlists } = useStore(libraryStore);
  const [name, setName] = useState("");
  const selected = id ? playlists.find((p) => p.id === id) : undefined;
  if (selected) return <PlaylistDetail key={selected.id} pl={selected} />;
  return (
    <div>
      <PageHeader icon={ListMusic} title="Playlists" subtitle="Tus listas, guardadas en este dispositivo" />
      <form
        className="mb-6 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const pl = createPlaylist(name || `Mi playlist ${playlists.length + 1}`);
          setName("");
          toast(`Playlist «${pl.name}» creada`);
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Nombre de la nueva playlist" aria-label="Nombre de la nueva playlist" className="h-12 min-w-0 flex-1 rounded-full border border-input bg-card px-5 outline-hidden placeholder:text-muted-foreground/70 focus:border-primary sm:max-w-sm" />
        <button type="submit" className="metal inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-bold">
          <Plus className="h-4 w-4" /> Crear playlist
        </button>
      </form>
      {playlists.length === 0 ? (
        <EmptyState icon={ListMusic} title="Todavía no hay playlists" text="Ponle nombre a tu primera lista y empieza a llenarla desde el menú de cada canción." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {playlists.map((pl) => (
            <Link key={pl.id} to="/playlists" search={{ id: pl.id }} className="rounded-2xl p-2 transition-colors hover:bg-card">
              <Mosaic pl={pl} />
              <span className="mt-3 block truncate font-bold">{pl.name}</span>
              <span className="block text-sm text-muted-foreground">{pl.tracks.length} canciones</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
