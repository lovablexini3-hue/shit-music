import { createFileRoute, Link } from "@tanstack/react-router";
import { Clock, Search, SearchX, WifiOff, X } from "lucide-react";
import { useEffect } from "react";
import { z } from "zod";

import { EmptyState, PageHeader } from "@/components/controls";
import { RowSkeletons, TrackRow } from "@/components/music";
import { useStore } from "@/lib/store";
import { addSearch, clearSearches, libraryStore, removeSearch } from "@/music/library";
import { describeError } from "@/music/musicHub";
import { GENRES, useTracks } from "@/music/queries";

export const Route = createFileRoute("/buscar")({
  validateSearch: z.object({ q: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Buscar — SHIT MUSIC" },
      { name: "description", content: "Busca canciones y artistas y reprodúcelos al instante por streaming." },
      { property: "og:title", content: "Buscar — SHIT MUSIC" },
      { property: "og:description", content: "Busca canciones y artistas y reprodúcelos al instante por streaming." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q = "" } = Route.useSearch();
  const lib = useStore(libraryStore);
  const { data, isPending, isError, error, refetch, isFetching } = useTracks(q, 25);

  useEffect(() => {
    if (data && data.length > 0) addSearch(q);
  }, [data, q]);

  if (!q.trim()) {
    return (
      <div>
        <PageHeader icon={Search} title="Buscar" subtitle="Escribe arriba una canción o un artista." />
        {lib.searches.length > 0 ? (
          <section className="mb-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Búsquedas recientes</h2>
              <button type="button" onClick={clearSearches} className="text-sm font-semibold text-muted-foreground hover:text-foreground">
                Borrar todo
              </button>
            </div>
            <ul className="flex flex-wrap gap-2">
              {lib.searches.map((s) => (
                <li key={s} className="flex items-center rounded-full border border-border bg-card">
                  <Link to="/buscar" search={{ q: s }} className="flex min-h-10 items-center gap-2 pl-4 pr-1 text-sm font-semibold">
                    <Clock className="h-4 w-4 text-muted-foreground" /> {s}
                  </Link>
                  <button type="button" aria-label={`Quitar ${s}`} onClick={() => removeSearch(s)} className="grid h-10 w-10 place-items-center rounded-full text-muted-foreground hover:text-foreground">
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <h2 className="mb-3 text-lg font-bold">Explorar géneros</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {GENRES.map((g) => (
            <Link key={g} to="/buscar" search={{ q: g }} className="steel flex min-h-20 items-end rounded-2xl border border-border p-4 text-lg font-extrabold transition-colors hover:border-primary-mid">
              {g}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h1 className="min-w-0 truncate text-2xl font-extrabold">Resultados para «{q}»</h1>
        {data && !isFetching ? <span className="shrink-0 text-sm text-muted-foreground">{data.length} canciones</span> : null}
      </div>
      {isPending ? (
        <RowSkeletons count={8} />
      ) : isError ? (
        <EmptyState icon={WifiOff} title="No se pudo buscar" text={describeError(error)}>
          <button type="button" onClick={() => void refetch()} className="metal min-h-11 rounded-full px-6 font-bold">
            Reintentar
          </button>
        </EmptyState>
      ) : data.length === 0 ? (
        <EmptyState icon={SearchX} title="Sin resultados" text={`No encontramos canciones para «${q}». Prueba con otro nombre o revisa la ortografía.`} />
      ) : (
        <div className="space-y-0.5">
          {data.map((t, i) => (
            <TrackRow key={`${t.source}:${t.id}`} track={t} index={i} radio />
          ))}
        </div>
      )}
    </div>
  );
}
