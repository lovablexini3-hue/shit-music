import { createFileRoute } from "@tanstack/react-router";
import { Activity, AudioLines, Save, ShieldCheck, SlidersHorizontal, Speaker, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { applyBassPreset, BASS_DEFAULT, BASS_FREQS, BASS_PRESETS, bassStore, type BassParams } from "@/audio/params";
import { Chip, Field, Meter, PageHeader, Panel, ResetButton } from "@/components/controls";
import { ABToggle, ProcessingNotice, useLevels, useProcessing } from "@/components/processing";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { deleteBassPreset, libraryStore, saveBassPreset } from "@/music/library";

export const Route = createFileRoute("/bass")({
  head: () => ({
    meta: [
      { title: "Bass Engine — SHIT MUSIC" },
      { name: "description", content: "Motor de graves con perfiles, 12 frecuencias ajustables, medidores y protección contra clipping." },
      { property: "og:title", content: "Bass Engine — SHIT MUSIC" },
      { property: "og:description", content: "Motor de graves con perfiles, 12 frecuencias ajustables, medidores y protección contra clipping." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BassPage,
});

const set = (part: Partial<BassParams>) => bassStore.set((s) => ({ ...s, ...part, preset: "Custom Bass", enabled: true }));
const db = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`;
const pct = (v: number) => `${Math.round(v * 100)} %`;

function BassPage() {
  const p = useStore(bassStore);
  const lib = useStore(libraryStore);
  const { blocked } = useProcessing();
  const levels = useLevels();
  const [name, setName] = useState("");
  const off = blocked;

  return (
    <div>
      <PageHeader icon={Speaker} title="Bass Engine" subtitle="Graves reales sobre la música que suena, con protección contra picos.">
        <ABToggle />
        <label className="flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold">
          <Switch checked={p.enabled} disabled={off} onCheckedChange={(v) => bassStore.patch({ enabled: v })} aria-label="Activar Bass Engine" />
          {p.enabled ? "Activado" : "Desactivado"}
        </label>
        <ResetButton onClick={() => bassStore.set(BASS_DEFAULT)} label="Restaurar valores" />
      </PageHeader>
      <ProcessingNotice />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Perfiles" icon={AudioLines}>
          <div className="flex flex-wrap gap-2">
            {Object.keys(BASS_PRESETS).map((n) => (
              <Chip key={n} active={p.enabled && p.preset === n} disabled={off} onClick={() => applyBassPreset(n)}>
                {n}
              </Chip>
            ))}
            <Chip active={p.enabled && p.preset === "Custom Bass"} disabled={off} onClick={() => set({})}>
              Custom Bass
            </Chip>
          </div>
          {p.preset === 'Subwoofer 10"' ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Punto de partida orientativo para un subwoofer de 10 pulgadas: cada equipo responde distinto, ajusta el cruce y las bandas al tuyo.
            </p>
          ) : null}
          {lib.bassPresets.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {lib.bassPresets.map((sp) => (
                <span key={sp.name} className="inline-flex items-center rounded-full border border-border bg-secondary/60">
                  <button
                    type="button"
                    disabled={off}
                    className="min-h-10 pl-4 pr-1 text-sm font-semibold"
                    onClick={() => bassStore.set((s) => ({ ...s, ...(sp.params as Partial<BassParams>), preset: "Custom Bass", enabled: true }))}
                  >
                    {sp.name}
                  </button>
                  <button type="button" aria-label={`Eliminar perfil ${sp.name}`} className="grid h-10 w-9 place-items-center text-muted-foreground hover:text-foreground" onClick={() => deleteBassPreset(sp.name)}>
                    <X className="h-4 w-4" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          <form
            className="mt-4 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              const { enabled: _e, preset: _p, ...params } = p;
              saveBassPreset({ name: name.trim(), params });
              toast(`Perfil «${name.trim()}» guardado`);
              setName("");
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Nombre de tu perfil" aria-label="Nombre de tu perfil" className="h-11 min-w-0 flex-1 rounded-full border border-input bg-card px-4 text-sm outline-hidden focus:border-primary" />
            <button type="submit" disabled={!name.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold hover:bg-secondary disabled:opacity-40">
              <Save className="h-4 w-4" /> Guardar perfil
            </button>
          </form>
        </Panel>

        <Panel title="Medidores" icon={Activity}>
          <div className="space-y-3">
            <Meter label="Graves" level={levels.bass} />
            <Meter label="Pico" level={levels.peak} />
            <div
              role="status"
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold",
                levels.clip ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground",
              )}
            >
              <TriangleAlert className="h-4 w-4" />
              {levels.clip
                ? p.limiter
                  ? "Pico alto: el limitador lo está conteniendo"
                  : "Clipping: baja la ganancia o activa el limitador"
                : "Sin clipping"}
            </div>
            <Field label="Intensidad general" value={p.intensity} min={0} max={1} step={0.01} display={pct(p.intensity)} disabled={off} onChange={(v) => bassStore.patch({ intensity: v, enabled: true })} />
          </div>
        </Panel>

        <Panel title="Carácter" icon={SlidersHorizontal}>
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Field label="Bass Boost" value={p.boost} min={0} max={12} step={0.5} display={db(p.boost)} disabled={off} onChange={(v) => set({ boost: v })} />
            <Field label="Sub Bass" value={p.sub} min={0} max={12} step={0.5} display={db(p.sub)} disabled={off} onChange={(v) => set({ sub: v })} />
            <Field label="Punch" value={p.punch} min={0} max={10} step={0.5} display={db(p.punch)} disabled={off} onChange={(v) => set({ punch: v })} />
            <Field label="Kick Enhancer" value={p.kick} min={0} max={10} step={0.5} display={db(p.kick)} disabled={off} onChange={(v) => set({ kick: v })} />
            <Field label="Depth" value={p.depth} min={0} max={12} step={0.5} display={`${Math.round(60 - (p.depth / 12) * 25)} Hz`} disabled={off} onChange={(v) => set({ depth: v })} />
            <Field label="Warmth" value={p.warmth} min={0} max={8} step={0.5} display={db(p.warmth)} disabled={off} onChange={(v) => set({ warmth: v })} />
          </div>
        </Panel>

        <Panel title="Dinámica y protección" icon={ShieldCheck}>
          <div className="space-y-4">
            <Field label="Compressor" value={p.comp} min={0} max={1} step={0.01} display={pct(p.comp)} disabled={off} onChange={(v) => set({ comp: v })} />
            <Field label="Saturation" value={p.saturation} min={0} max={1} step={0.01} display={pct(p.saturation)} disabled={off} onChange={(v) => set({ saturation: v })} />
            <Field label="Bass Enhancer" value={p.enhancer} min={0} max={1} step={0.01} display={pct(p.enhancer)} disabled={off} onChange={(v) => set({ enhancer: v })} />
            <Field label="Crossover" value={p.crossover} min={60} max={250} step={5} display={`${p.crossover} Hz`} disabled={off} onChange={(v) => set({ crossover: v })} />
            <Field label="Input Gain" value={p.inGain} min={-12} max={12} step={0.5} display={db(p.inGain)} disabled={off} onChange={(v) => set({ inGain: v })} />
            <Field label="Output Gain" value={p.outGain} min={-12} max={12} step={0.5} display={db(p.outGain)} disabled={off} onChange={(v) => set({ outGain: v })} />
            <div className="grid grid-cols-2 gap-3">
              <label className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border px-3 text-sm font-semibold">
                Mono Bass
                <Switch checked={p.mono} disabled={off} onCheckedChange={(v) => set({ mono: v })} />
              </label>
              <label className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-border px-3 text-sm font-semibold">
                Limiter
                <Switch checked={p.limiter} disabled={off} onCheckedChange={(v) => bassStore.patch({ limiter: v })} />
              </label>
            </div>
          </div>
        </Panel>

        <Panel title="Frecuencias" icon={AudioLines} className="lg:col-span-2" action={<ResetButton onClick={() => set({ bands: BASS_FREQS.map(() => 0) })} label="Aplanar" />}>
          <div className="no-scrollbar -mx-1 overflow-x-auto px-1">
            <div className="grid min-w-[36rem] grid-cols-12 gap-1">
              {BASS_FREQS.map((f, i) => {
                const v = p.bands[i] ?? 0;
                return (
                  <div key={f} className="flex flex-col items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums">{v > 0 ? "+" : ""}{v}</span>
                    <div className="h-44">
                      <Slider
                        orientation="vertical"
                        thumbLabel={`${f} Hz`}
                        value={[v]}
                        min={-12}
                        max={12}
                        step={0.5}
                        disabled={off}
                        onValueChange={(x) => set({ bands: p.bands.map((b, k) => (k === i ? (x[0] ?? 0) : b)) })}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">{f} Hz</span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Un filtro pasa-altos fijo a 22 Hz protege los altavoces de infrasonidos.</p>
        </Panel>
      </div>
    </div>
  );
}
