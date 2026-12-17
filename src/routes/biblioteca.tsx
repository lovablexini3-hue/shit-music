import { createFileRoute, Link } from "@tanstack/react-router";
import { Bookmark, FolderOpen, Heart, History, Library, ListMusic, Search, SlidersVertical, Speaker, X } from "lucide-react";
import { useEffect, useState } from "react";

import { bassStore, eqStore, type BassParams } from "@/audio/params";
import { listProjects, type Project } from "@/audio/remix";
import { EmptyState, PageHeader } from "@/components/controls";
import { TrackRow } from "@/components/music";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStore } from "@/lib/store";
import { deleteBassPreset, deleteEqPreset, libraryStore } from "@/music/library";
import { trackKey } from "@/music/types";
import { playerStore } from "@/player/player";
import { toast } from "sonner";

export const Route = createFileRoute("/biblioteca")({
  head: () => ({
    meta: [
      { title: "Biblioteca — SHIT MUSIC" },
      { name: "description", content: "Tu música guardada: canciones, favoritos, playlists, historial, cola, presets de audio y proyectos de remix." },
      { property: "og:title", content: "Biblioteca — SHIT MUSIC" },
      { property: "og:description", content: "Tu música guardada: canciones, favoritos, playlists, historial, cola, presets de audio y proyectos de remix." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LibraryPage,
});

function LibraryPage() {
  const lib = useStore(libraryStore);
  const { queue } = useStore(playerStore);
  const [projects, setProjects] = useState<Project[] | null>(null);
  useEffect(() => {
    listProjects().then(setProjects, () => setProjects([]));
  }, []);

  const tiles = [
    { to: "/favoritos", label: "Favoritos", n: lib.favorites.length, icon: Heart },
    { to: "/playlists", label: "Playlists", n: lib.playlists.length, icon: ListMusic },
    { to: "/historial", label: "Historial", n: lib.history.length, icon: History },
  ] as const;

  return (
    <div>
      <PageHeader icon={Library} title="Biblioteca" subtitle="Todo lo tuyo, guardado en este dispositivo." />
      <div className="mb-6 grid grid-cols-3 gap-3">
        {tiles.map((t) => (
          <Link key={t.to} to={t.to} className="steel rounded-2xl border border-border p-3 transition-colors hover:border-primary-mid sm:p-4">
            <t.icon className="h-5 w-5 text-primary-glow" />
            <span className="mt-3 block font-display text-2xl font-extrabold tabular-nums">{t.n}</span>
            <span className="block truncate text-sm text-muted-foreground">{t.label}</span>
          </Link>
        ))}
      </div>

      <Tabs defaultValue="saved">
        <TabsList className="no-scrollbar h-auto w-full justify-start gap-1 overflow-x-auto bg-transparent p-0">
          {[
            ["saved", "Canciones guardadas"],
            ["queue", "Cola"],
            ["searches", "Búsquedas"],
            ["presets", "Presets de audio"],
            ["projects", "Proyectos de Remix"],
          ].map(([v, label]) => (
            <TabsTrigger key={v} value={v ?? ""} className="min-h-10 shrink-0 rounded-full border border-border px-4 data-[state=active]:border-primary data-[state=active]:bg-card data-[state=active]:text-foreground">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="saved" className="mt-4">
          {lib.saved.length === 0 ? (
            <EmptyState icon={Bookmark} title="Sin canciones guardadas" text="Usa «Guardar en biblioteca» en el menú de una canción para tenerla siempre a mano." />
          ) : (
            <div className="space-y-0.5">
              {lib.saved.map((t, i) => (
                <TrackRow key={trackKey(t)} track={t} list={lib.saved} index={i} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="queue" className="mt-4">
          {queue.length === 0 ? (
            <EmptyState icon={ListMusic} title="La cola está vacía" text="Reproduce una canción o añade varias a la cola desde su menú." />
          ) : (
            <div className="space-y-0.5">
              {queue.map((t, i) => (
                <TrackRow key={`${trackKey(t)}-${i}`} track={t} index={i} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="searches" className="mt-4">
          {lib.searches.length === 0 ? (
            <EmptyState icon={Search} title="Sin búsquedas recientes" text="Las últimas búsquedas con resultados se guardan aquí." />
          ) : (
            <ul className="flex flex-wrap gap-2">
              {lib.searches.map((s) => (
                <li key={s}>
                  <Link to="/buscar" search={{ q: s }} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold">
                    <Search className="h-4 w-4 text-muted-foreground" /> {s}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="presets" className="mt-4">
          {lib.eqPresets.length + lib.bassPresets.length === 0 ? (
            <EmptyState icon={SlidersVertical} title="Sin presets guardados" text="Guarda tus ajustes desde Equalizer Studio o Bass Engine y aparecerán aquí." />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {lib.eqPresets.map((p) => (
                <li key={`eq-${p.name}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-xl bg-card p-3">
                  <SlidersVertical className="h-5 w-5 text-primary-glow" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block text-sm text-muted-foreground">Ecualizador · {p.mode} bandas</span>
                  </span>
                  <button type="button" className="min-h-10 rounded-full border border-border px-4 text-sm font-semibold hover:bg-secondary" onClick={() => { eqStore.set({ enabled: true, mode: p.mode, gains: p.gains, preset: "Custom" }); toast(`Preset «${p.name}» aplicado`); }}>
                    Aplicar
                  </button>
                  <button type="button" aria-label={`Eliminar ${p.name}`} className="grid h-10 w-10 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={() => deleteEqPreset(p.name)}>
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
              {lib.bassPresets.map((p) => (
                <li key={`bass-${p.name}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-xl bg-card p-3">
                  <Speaker className="h-5 w-5 text-primary-glow" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="block text-sm text-muted-foreground">Bass Engine</span>
                  </span>
                  <button type="button" className="min-h-10 rounded-full border border-border px-4 text-sm font-semibold hover:bg-secondary" onClick={() => { bassStore.set((s) => ({ ...s, ...(p.params as Partial<BassParams>), preset: "Custom Bass", enabled: true })); toast(`Perfil «${p.name}» aplicado`); }}>
                    Aplicar
                  </button>
                  <button type="button" aria-label={`Eliminar ${p.name}`} className="grid h-10 w-10 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={() => deleteBassPreset(p.name)}>
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="projects" className="mt-4">
          {projects === null ? (
            <p className="text-sm text-muted-foreground">Cargando proyectos…</p>
          ) : projects.length === 0 ? (
            <EmptyState icon={FolderOpen} title="Sin proyectos de Remix" text="Guarda un proyecto en Remix Studio para continuarlo más tarde.">
              <Link to="/remix" className="metal inline-flex min-h-11 items-center rounded-full px-6 font-bold">
                Abrir Remix Studio
              </Link>
            </EmptyState>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {projects.map((p) => (
                <li key={p.id}>
                  <Link to="/remix" search={{ proyecto: p.id }} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl bg-card p-3 hover:bg-secondary">
                    <FolderOpen className="h-5 w-5 text-primary-glow" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{p.name}</span>
                      <span className="block text-sm text-muted-foreground">
                        {p.tracks.length} pistas · {new Date(p.updatedAt).toLocaleDateString("es")}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
