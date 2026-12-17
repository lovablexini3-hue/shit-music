import { createFileRoute, Link } from "@tanstack/react-router";
import { Heart, Play } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/controls";
import { TrackRow } from "@/components/music";
import { useStore } from "@/lib/store";
import { libraryStore } from "@/music/library";
import { playTrack } from "@/player/player";

export const Route = createFileRoute("/favoritos")({
  head: () => ({
    meta: [
      { title: "Favoritos — SHIT MUSIC" },
      { name: "description", content: "Las canciones que marcaste con el corazón, listas para reproducir." },
      { property: "og:title", content: "Favoritos — SHIT MUSIC" },
      { property: "og:description", content: "Las canciones que marcaste con el corazón, listas para reproducir." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FavoritesPage,
});

function FavoritesPage() {
  const { favorites } = useStore(libraryStore);
  const first = favorites[0];
  return (
    <div>
      <PageHeader icon={Heart} title="Favoritos" subtitle={`${favorites.length} canciones guardadas en este dispositivo`}>
        {first ? (
          <button type="button" onClick={() => void playTrack(first, favorites)} className="metal inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-bold">
            <Play className="h-4 w-4 fill-current" /> Reproducir todo
          </button>
        ) : null}
      </PageHeader>
      {favorites.length === 0 ? (
        <EmptyState icon={Heart} title="Aún no tienes favoritos" text="Pulsa el corazón de cualquier canción y la encontrarás aquí.">
          <Link to="/buscar" className="metal inline-flex min-h-11 items-center rounded-full px-6 font-bold">
            Buscar música
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-0.5">
          {favorites.map((t, i) => (
            <TrackRow key={`${t.source}:${t.id}`} track={t} list={favorites} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
