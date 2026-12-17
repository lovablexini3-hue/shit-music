import { createFileRoute } from "@tanstack/react-router";
import { Database, Palette, Play, Settings, Trash2, Upload, FileDown, AudioWaveform, Cloud } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

import { BASS_DEFAULT, bassStore, eqStore, LAB_DEFAULT, labStore, REBAJADO_DEFAULT, rebajadoStore, SPATIAL_DEFAULT, spatialStore } from "@/audio/params";
import { Chip, Field, Notice, PageHeader, Panel } from "@/components/controls";
import { Switch } from "@/components/ui/switch";
import { VIZ_MODES } from "@/components/visualizer";
import { deliverFile } from "@/lib/download";
import { useStore } from "@/lib/store";
import { clearHistory, clearLibrary, clearSearches, importLibrary, libraryStore, settingsStore } from "@/music/library";
import { setVolume } from "@/player/player";

export const Route = createFileRoute("/ajustes")({
  head: () => ({
    meta: [
      { title: "Configuración — SHIT MUSIC" },
      { name: "description", content: "Ajustes del reproductor, tema, visualizador y gestión de tu biblioteca." },
      { property: "og:title", content: "Configuración — SHIT MUSIC" },
      { property: "og:description", content: "Ajustes del reproductor, tema, visualizador y gestión de tu biblioteca." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

const ghost =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground";

function Row({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3">
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      {children}
    </div>
  );
}

function SettingsPage() {
  const s = useStore(settingsStore);
  const lib = useStore(libraryStore);
  const file = useRef<HTMLInputElement>(null);

  const backup = () => {
    const blob = new Blob([JSON.stringify(libraryStore.get(), null, 2)], { type: "application/json" });
    void deliverFile(blob, "shit-music-biblioteca.json");
    toast("Copia de tu biblioteca creada (listas y favoritos, sin audio).");
  };

  return (
    <div>
      <PageHeader icon={Settings} title="Configuración" subtitle="Preferencias guardadas en este dispositivo." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Reproductor" icon={Play}>
          <Field
            label="Volumen predeterminado"
            value={s.defaultVolume}
            min={0}
            max={1}
            step={0.01}
            display={`${Math.round(s.defaultVolume * 100)} %`}
            onChange={(v) => settingsStore.patch({ defaultVolume: v })}
            onCommit={(v) => setVolume(v)}
          />
          <div className="mt-2 divide-y divide-border">
            <Row title="Continuar con la cola" text="Al terminar una canción, pasa a la siguiente.">
              <Switch checked={s.autoplayNext} onCheckedChange={(v) => settingsStore.patch({ autoplayNext: v })} aria-label="Continuar con la cola" />
            </Row>
            <Row title="Análisis en el DJ Mixer" text="Mide la forma de onda y el BPM de cada canción cargada. Usa más datos y memoria.">
              <Switch checked={s.djAnalysis} onCheckedChange={(v) => settingsStore.patch({ djAnalysis: v })} aria-label="Análisis en el DJ Mixer" />
            </Row>
          </div>
          <Notice className="mt-3">La calidad de reproducción la decide el servicio de música: no ofrece niveles para elegir.</Notice>
        </Panel>

        <Panel title="Tema" icon={Palette}>
          <div className="grid grid-cols-2 gap-3" role="group" aria-label="Tema">
            {(
              [
                ["black", "Negro profundo", "bg-[oklch(0.12_0.003_196.8)]"],
                ["graphite", "Grafito", "bg-[oklch(0.169_0.005_173.7)]"],
              ] as const
            ).map(([id, label, swatch]) => (
              <button
                key={id}
                type="button"
                aria-pressed={s.theme === id}
                onClick={() => settingsStore.patch({ theme: id })}
                className={`rounded-2xl border p-3 text-left transition-colors ${s.theme === id ? "border-primary" : "border-border hover:border-line"}`}
              >
                <span className={`block h-14 rounded-xl border border-line ${swatch}`}>
                  <span className="metal m-2 inline-block h-4 w-10 rounded-full" />
                </span>
                <span className="mt-2 block font-semibold">{label}</span>
              </button>
            ))}
          </div>
        </Panel>

        <Panel title="Visualizador" icon={AudioWaveform}>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Visualizador predeterminado">
            {VIZ_MODES.map((m) => (
              <Chip key={m.id} active={s.vizMode === m.id} onClick={() => settingsStore.patch({ vizMode: m.id })}>
                {m.name}
              </Chip>
            ))}
          </div>
          <Field label="Sensibilidad" value={s.vizSensitivity} min={0.5} max={2} step={0.05} display={`${Math.round(s.vizSensitivity * 100)} %`} onChange={(v) => settingsStore.patch({ vizSensitivity: v })} />
        </Panel>

        <Panel title="Sonido" icon={AudioWaveform}>
          <Row title="Restaurar todos los efectos" text="Apaga Bass Engine, ecualizador, Rebajado, 8D y Effects Lab.">
            <button
              type="button"
              className={ghost}
              onClick={() => {
                bassStore.set(BASS_DEFAULT);
                eqStore.set({ enabled: true, mode: 10, gains: Array.from({ length: 10 }, () => 0), preset: "Flat" });
                rebajadoStore.set(REBAJADO_DEFAULT);
                spatialStore.set(SPATIAL_DEFAULT);
                labStore.set(LAB_DEFAULT);
                toast("Sonido restaurado al original.");
              }}
            >
              Restaurar
            </button>
          </Row>
        </Panel>

        <Panel title="Biblioteca" icon={Database} className="lg:col-span-2">
          <dl className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Favoritos", lib.favorites.length],
              ["Playlists", lib.playlists.length],
              ["Historial", lib.history.length],
              ["Guardadas", lib.saved.length],
            ].map(([label, n]) => (
              <div key={label} className="rounded-xl bg-background p-3">
                <dt className="text-xs uppercase tracking-widest text-muted-foreground">{label}</dt>
                <dd className="font-display text-2xl font-extrabold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghost} onClick={backup}>
              <FileDown className="h-4 w-4" /> Copia de seguridad
            </button>
            <button type="button" className={ghost} onClick={() => file.current?.click()}>
              <Upload className="h-4 w-4" /> Restaurar copia
            </button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Archivo de copia de seguridad"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                toast(importLibrary(await f.text()) ? "Biblioteca restaurada." : "Ese archivo no es una copia válida de la biblioteca.");
              }}
            />
            <button type="button" className={ghost} onClick={() => { clearHistory(); toast("Historial borrado."); }}>
              <Trash2 className="h-4 w-4" /> Borrar historial
            </button>
            <button type="button" className={ghost} onClick={() => { clearSearches(); toast("Búsquedas recientes borradas."); }}>
              <Trash2 className="h-4 w-4" /> Borrar búsquedas
            </button>
            <button
              type="button"
              className={ghost}
              onClick={() => {
                if (window.confirm("¿Borrar favoritos, playlists, historial y presets de este dispositivo?")) {
                  clearLibrary();
                  toast("Biblioteca vaciada.");
                }
              }}
            >
              <Trash2 className="h-4 w-4" /> Vaciar biblioteca
            </button>
          </div>
        </Panel>

        <Panel title="Cuenta y sincronización" icon={Cloud} className="lg:col-span-2">
          <p className="text-sm text-muted-foreground">
            Ahora mismo todo se guarda solo en este dispositivo y no hay cuentas. La sincronización entre dispositivos no está activada; usa la copia de seguridad para llevar tu biblioteca a otro equipo.
          </p>
        </Panel>
      </div>
    </div>
  );
}
