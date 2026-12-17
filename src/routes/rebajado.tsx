import { createFileRoute } from "@tanstack/react-router";
import { Gauge } from "lucide-react";

import { semitoneRatio } from "@/audio/analysis";
import { applyRebajadoPreset, REBAJADO_DEFAULT, REBAJADO_PRESETS, rebajadoStore, type RebajadoParams } from "@/audio/params";
import { Chip, Field, Notice, PageHeader, Panel, ResetButton } from "@/components/controls";
import { ABToggle, ProcessingNotice, useProcessing } from "@/components/processing";
import { Switch } from "@/components/ui/switch";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/rebajado")({
  head: () => ({
    meta: [
      { title: "Rebajado Studio — SHIT MUSIC" },
      { name: "description", content: "Cambia velocidad y tono por separado: rebajado, slowed + reverb, nightcore y más, con comparación A/B." },
      { property: "og:title", content: "Rebajado Studio — SHIT MUSIC" },
      { property: "og:description", content: "Cambia velocidad y tono por separado: rebajado, slowed + reverb, nightcore y más, con comparación A/B." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RebajadoPage,
});

const set = (part: Partial<RebajadoParams>) => rebajadoStore.set((s) => ({ ...s, ...part, preset: "Personalizado", enabled: true }));
const pct = (v: number) => `${Math.round(v * 100)} %`;

function RebajadoPage() {
  const p = useStore(rebajadoStore);
  const { blocked } = useProcessing();
  const k = p.enabled ? p.intensity : 0;
  const speed = 1 + (p.speed - 1) * k;
  // Tono resultante: el de la cinta (si está vinculado) más el desplazamiento elegido.
  const semis = (p.linked ? 12 * Math.log2(speed) : 0) + p.pitch * k;

  return (
    <div>
      <PageHeader icon={Gauge} title="Rebajado Studio" subtitle="Velocidad y tono son controles distintos: úsalos juntos o por separado.">
        <ABToggle />
        <ResetButton onClick={() => rebajadoStore.set(REBAJADO_DEFAULT)} label="Original" />
      </PageHeader>
      <ProcessingNotice />
      {blocked ? <Notice className="mb-4">Con esta canción solo funciona la velocidad; el tono y los efectos necesitan procesar el audio.</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Perfiles" className="lg:col-span-2">
          <div className="flex flex-wrap gap-2">
            {Object.keys(REBAJADO_PRESETS).map((n) => (
              <Chip key={n} active={p.preset === n} onClick={() => applyRebajadoPreset(n)}>
                {n}
              </Chip>
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
            {[
              ["Velocidad", `${speed.toFixed(2)}x`],
              ["Tono", `${semis >= 0 ? "+" : ""}${semis.toFixed(1)} st`],
              ["Duración", `${Math.round(100 / speed)} %`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-background p-3">
                <dt className="text-xs uppercase tracking-widest text-muted-foreground">{label}</dt>
                <dd className="mt-1 font-display text-xl font-extrabold tabular-nums text-primary-glow">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel title="Velocidad y tono">
          <div className="space-y-4">
            <Field label="Velocidad" value={p.speed} min={0.5} max={1.5} step={0.01} display={`${p.speed.toFixed(2)}x`} onChange={(v) => set({ speed: v })} />
            <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border px-3 text-sm">
              <span>
                <span className="block font-semibold">Efecto cinta</span>
                <span className="block text-xs text-muted-foreground">El tono baja o sube junto con la velocidad (rebajado clásico).</span>
              </span>
              <Switch checked={p.linked} onCheckedChange={(v) => set({ linked: v })} aria-label="Efecto cinta" />
            </label>
            <Field label="Pitch" value={p.pitch} min={-12} max={12} step={0.5} display={`${p.pitch > 0 ? "+" : ""}${p.pitch} st (${semitoneRatio(p.pitch).toFixed(2)}x)`} disabled={blocked} onChange={(v) => set({ pitch: v })} />
            <Field label="Tono (oscuro ↔ brillante)" value={p.tone} min={-1} max={1} step={0.05} display={p.tone === 0 ? "Neutro" : p.tone < 0 ? `Oscuro ${pct(-p.tone)}` : `Brillante ${pct(p.tone)}`} disabled={blocked} onChange={(v) => set({ tone: v })} />
            <Field label="Intensidad" value={p.intensity} min={0} max={1} step={0.01} display={pct(p.intensity)} onChange={(v) => rebajadoStore.patch({ intensity: v, enabled: true })} />
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            El pitch independiente se calcula en tiempo real; con valores extremos puede sonar algo granulado. No hay pérdida al volver a 0.
          </p>
        </Panel>

        <Panel title="Ambiente y mezcla">
          <div className="space-y-4">
            <Field label="Graves" value={p.bass} min={0} max={12} step={0.5} display={`+${p.bass} dB`} disabled={blocked} onChange={(v) => set({ bass: v })} />
            <Field label="Reverb" value={p.reverb} min={0} max={1} step={0.01} display={pct(p.reverb)} disabled={blocked} onChange={(v) => set({ reverb: v })} />
            <Field label="Echo" value={p.echo} min={0} max={0.8} step={0.01} display={pct(p.echo)} disabled={blocked} onChange={(v) => set({ echo: v })} />
            <Field label="Volumen" value={p.volume} min={0} max={1.5} step={0.01} display={pct(p.volume)} disabled={blocked} onChange={(v) => set({ volume: v })} />
            <Field label="Panorama" value={p.pan} min={-1} max={1} step={0.05} display={p.pan === 0 ? "Centro" : p.pan < 0 ? `Izquierda ${pct(-p.pan)}` : `Derecha ${pct(p.pan)}`} disabled={blocked} onChange={(v) => set({ pan: v })} />
          </div>
        </Panel>
      </div>
    </div>
  );
}
