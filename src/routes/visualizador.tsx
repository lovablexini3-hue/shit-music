import { createFileRoute } from "@tanstack/react-router";
import { AudioWaveform } from "lucide-react";

import { Chip, Field, Notice, PageHeader } from "@/components/controls";
import { useProcessing } from "@/components/processing";
import { Visualizer, VIZ_MODES, type VizMode } from "@/components/visualizer";
import { useStore } from "@/lib/store";
import { settingsStore } from "@/music/library";

export const Route = createFileRoute("/visualizador")({
  head: () => ({
    meta: [
      { title: "Visualizer — SHIT MUSIC" },
      { name: "description", content: "Ocho visualizadores musicales en verde metálico que reaccionan al audio real." },
      { property: "og:title", content: "Visualizer — SHIT MUSIC" },
      { property: "og:description", content: "Ocho visualizadores musicales en verde metálico que reaccionan al audio real." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VizPage,
});

function VizPage() {
  const { vizMode, vizSensitivity } = useStore(settingsStore);
  const { hasTrack, processable } = useProcessing();
  const mode = VIZ_MODES.find((m) => m.id === vizMode) ?? VIZ_MODES[0];
  return (
    <div>
      <PageHeader icon={AudioWaveform} title="Visualizer" subtitle="El dibujo sale del espectro real de la canción que suena." />
      <div className="no-scrollbar -mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Tipo de visualizador">
        {VIZ_MODES.map((m) => (
          <Chip key={m.id} active={mode.id === m.id} onClick={() => settingsStore.patch({ vizMode: m.id })}>
            <span className="whitespace-nowrap">{m.name}</span>
          </Chip>
        ))}
      </div>
      {!mode.real ? (
        <Notice className="mb-4">Vinyl Rotation es una animación decorativa: gira mientras hay música, pero no dibuja el espectro.</Notice>
      ) : processable === false ? (
        <Notice className="mb-4">La fuente de esta canción no permite analizar su audio, así que el visualizador queda en reposo.</Notice>
      ) : !hasTrack || processable === null ? (
        <Notice className="mb-4">Reproduce una canción para ver el visualizador en movimiento.</Notice>
      ) : null}
      <div className="h-[46vh] min-h-64 overflow-hidden rounded-3xl border border-border bg-background p-3">
        <Visualizer mode={mode.id as VizMode} sensitivity={vizSensitivity} />
      </div>
      <div className="mt-4 max-w-md">
        <Field label="Sensibilidad" value={vizSensitivity} min={0.5} max={2} step={0.05} display={`${Math.round(vizSensitivity * 100)} %`} onChange={(v) => settingsStore.patch({ vizSensitivity: v })} />
      </div>
    </div>
  );
}
