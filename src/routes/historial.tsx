import { createFileRoute, Link } from "@tanstack/react-router";
import { History, Trash2 } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/controls";
import { TrackRow } from "@/components/music";
import { useStore } from "@/lib/store";
import { clearHistory, libraryStore } from "@/music/library";

export const Route = createFileRoute("/historial")({
  head: () => ({
    meta: [
      { title: "Historial — SHIT MUSIC" },
      { name: "description", content: "Todo lo que has escuchado recientemente, ordenado por día." },
      { property: "og:title", content: "Historial — SHIT MUSIC" },
      { property: "og:description", content: "Todo lo que has escuchado recientemente, ordenado por día." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HistoryPage,
});

function dayLabel(at: number): string {
  const d = new Date(at);
  const today = new Date();
  const diff = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Ayer";
  return d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
}

function HistoryPage() {
  const { history } = useStore(libraryStore);
  const tracks = history.map((h) => h.track);
  const groups: { label: string; items: { i: number; at: number }[] }[] = [];
  history.forEach((h, i) => {
    const label = dayLabel(h.at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push({ i, at: h.at });
    else groups.push({ label, items: [{ i, at: h.at }] });
  });
  return (
    <div>
      <PageHeader icon={History} title="Historial" subtitle="Últimas reproducciones en este dispositivo">
        {history.length > 0 ? (
          <button type="button" onClick={clearHistory} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-5 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground">
            <Trash2 className="h-4 w-4" /> Borrar historial
          </button>
        ) : null}
      </PageHeader>
      {history.length === 0 ? (
        <EmptyState icon={History} title="Tu historial está vacío" text="Cada canción que reproduzcas quedará anotada aquí.">
          <Link to="/buscar" className="metal inline-flex min-h-11 items-center rounded-full px-6 font-bold">
            Buscar música
          </Link>
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className="mb-2 px-2 text-sm font-bold uppercase tracking-widest text-muted-foreground first-letter:uppercase">{g.label}</h2>
              <div className="space-y-0.5">
                {g.items.map(({ i }) => {
                  const t = tracks[i];
                  return t ? <TrackRow key={`${t.source}:${t.id}`} track={t} list={tracks} /> : null;
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
