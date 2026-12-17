import { createFileRoute } from "@tanstack/react-router";
import { Headphones, Orbit, Speaker } from "lucide-react";
import { useRef } from "react";

import { applySpatialPreset, SPATIAL_DEFAULT, SPATIAL_PRESETS, spatialStore, type SpatialParams } from "@/audio/params";
import { Chip, Field, PageHeader, Panel, ResetButton } from "@/components/controls";
import { ABToggle, ProcessingNotice, themeColor, useFrame, useProcessing } from "@/components/processing";
import { Switch } from "@/components/ui/switch";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/audio-8d")({
  head: () => ({
    meta: [
      { title: "8D Audio — SHIT MUSIC" },
      { name: "description", content: "Efecto 8D por panorama estéreo: rotación, ancho, reverb espacial y modos para auriculares o altavoces." },
      { property: "og:title", content: "8D Audio — SHIT MUSIC" },
      { property: "og:description", content: "Efecto 8D por panorama estéreo: rotación, ancho, reverb espacial y modos para auriculares o altavoces." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SpatialPage,
});

const set = (part: Partial<SpatialParams>) => spatialStore.set((s) => ({ ...s, ...part, preset: "Personalizado", enabled: true }));
const pct = (v: number) => `${Math.round(v * 100)} %`;

/** Esquema del movimiento configurado (no mide el audio: dibuja los ajustes). */
function OrbitDiagram({ p }: { p: SpatialParams }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const phase = useRef(0);
  const last = useRef(0);
  useFrame((t) => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(cv.clientWidth * dpr);
    const h = Math.floor(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const dt = Math.min(0.05, (t - last.current) / 1000);
    last.current = t;
    const moving = p.enabled && p.motion !== "none";
    if (moving) phase.current += dt * p.rotation * Math.PI * 2;
    const cx = w / 2;
    const cy = h / 2;
    const rx = w * 0.38 * (moving ? p.depth * p.intensity : 0.02);
    const ry = p.motion === "circular" ? h * 0.3 * p.depth * p.intensity : 0;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = themeColor("--line");
    g.lineWidth = dpr;
    g.setLineDash([4 * dpr, 6 * dpr]);
    g.beginPath();
    g.ellipse(cx, cy, Math.max(1, w * 0.38), Math.max(1, h * 0.3), 0, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = themeColor("--secondary");
    g.beginPath();
    g.arc(cx, cy, 14 * dpr, 0, Math.PI * 2);
    g.fill();
    const x = cx + Math.sin(phase.current) * rx + (p.enabled ? p.pan * w * 0.3 : 0);
    const y = cy - Math.cos(phase.current) * ry;
    g.fillStyle = themeColor("--primary-glow");
    g.shadowColor = themeColor("--primary");
    g.shadowBlur = 18 * dpr;
    g.beginPath();
    g.arc(x, y, 9 * dpr, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
  });
  return <canvas ref={ref} className="block h-48 w-full rounded-xl bg-background" role="img" aria-label="Esquema del movimiento del sonido" />;
}

function SpatialPage() {
  const p = useStore(spatialStore);
  const { blocked } = useProcessing();
  return (
    <div>
      <PageHeader icon={Orbit} title="8D Audio" subtitle="Efecto estéreo panorámico: el sonido se mueve entre izquierda y derecha. No es Dolby Atmos.">
        <ABToggle />
        <label className="flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold">
          <Switch checked={p.enabled} disabled={blocked} onCheckedChange={(v) => spatialStore.patch({ enabled: v })} aria-label="Activar 8D Audio" />
          {p.enabled ? "Activado" : "Desactivado"}
        </label>
        <ResetButton onClick={() => spatialStore.set(SPATIAL_DEFAULT)} />
      </PageHeader>
      <ProcessingNotice />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Modos">
          <div className="flex flex-wrap gap-2">
            {Object.keys(SPATIAL_PRESETS).map((n) => (
              <Chip key={n} active={p.enabled && p.preset === n} disabled={blocked} onClick={() => applySpatialPreset(n)}>
                {n}
              </Chip>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Salida">
            {(
              [
                ["headphones", "Headphone Mode", Headphones],
                ["speakers", "Speaker Mode", Speaker],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                disabled={blocked}
                aria-pressed={p.output === id}
                onClick={() => spatialStore.patch({ output: id })}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-40 ${p.output === id ? "metal border-primary-glow/50" : "border-border text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {p.output === "headphones"
              ? "Con auriculares el movimiento se aplica completo."
              : "Con altavoces se reduce la profundidad y el ancho para que no se pierda el centro."}
          </p>
        </Panel>

        <Panel title="Movimiento configurado">
          <OrbitDiagram p={p} />
          <p className="mt-2 text-xs text-muted-foreground">Esquema de tus ajustes; el efecto real se escucha en la música.</p>
        </Panel>

        <Panel title="Rotación">
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Tipo de movimiento">
            {(
              [
                ["none", "Sin movimiento"],
                ["auto", "Auto Pan"],
                ["circular", "Circular"],
              ] as const
            ).map(([id, label]) => (
              <Chip key={id} active={p.motion === id} disabled={blocked} onClick={() => set({ motion: id })}>
                {label}
              </Chip>
            ))}
          </div>
          <div className="space-y-4">
            <Field label="Velocidad de rotación" value={p.rotation} min={0.02} max={1} step={0.01} display={`${(1 / p.rotation).toFixed(1)} s por vuelta`} disabled={blocked} onChange={(v) => set({ rotation: v })} />
            <Field label="Profundidad" value={p.depth} min={0} max={1} step={0.01} display={pct(p.depth)} disabled={blocked} onChange={(v) => set({ depth: v })} />
            <Field label="Intensidad" value={p.intensity} min={0} max={1} step={0.01} display={pct(p.intensity)} disabled={blocked} onChange={(v) => spatialStore.patch({ intensity: v, enabled: true })} />
          </div>
        </Panel>

        <Panel title="Espacio">
          <div className="space-y-4">
            <Field label="Panorama (balance)" value={p.pan} min={-1} max={1} step={0.05} display={p.pan === 0 ? "Centro" : p.pan < 0 ? `Izquierda ${pct(-p.pan)}` : `Derecha ${pct(p.pan)}`} disabled={blocked} onChange={(v) => set({ pan: v })} />
            <Field label="Ancho estéreo" value={p.width} min={0} max={2} step={0.05} display={p.width === 1 ? "Original" : p.width < 1 ? `Estrecho ${pct(p.width)}` : `Abierto ${pct(p.width)}`} disabled={blocked} onChange={(v) => set({ width: v })} />
            <Field label="Reverb" value={p.reverb} min={0} max={1} step={0.01} display={pct(p.reverb)} disabled={blocked} onChange={(v) => set({ reverb: v })} />
            <Field label="Echo" value={p.echo} min={0} max={0.8} step={0.01} display={pct(p.echo)} disabled={blocked} onChange={(v) => set({ echo: v })} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Tamaño de sala">
              <Chip active={p.room === "room"} disabled={blocked} onClick={() => set({ room: "room" })}>
                Sala
              </Chip>
              <Chip active={p.room === "hall"} disabled={blocked} onClick={() => set({ room: "hall" })}>
                Sala de conciertos
              </Chip>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
