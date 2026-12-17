import { createFileRoute } from "@tanstack/react-router";
import { PowerOff, RotateCcw, Sparkles } from "lucide-react";

import { LAB_DEFAULT, LAB_EFFECTS, labDefault, labGet, labStore, type LabEffectState } from "@/audio/params";
import { Field, PageHeader } from "@/components/controls";
import { ABToggle, ProcessingNotice, useProcessing } from "@/components/processing";
import { Switch } from "@/components/ui/switch";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/efectos")({
  head: () => ({
    meta: [
      { title: "Effects Lab — SHIT MUSIC" },
      { name: "description", content: "Catorce efectos reales: echo, reverb, chorus, flanger, phaser, tremolo, vibrato, distorsión, filtros, vinilo y lo-fi." },
      { property: "og:title", content: "Effects Lab — SHIT MUSIC" },
      { property: "og:description", content: "Catorce efectos reales: echo, reverb, chorus, flanger, phaser, tremolo, vibrato, distorsión, filtros, vinilo y lo-fi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EffectsPage,
});

const patch = (id: string, part: Partial<LabEffectState>) =>
  labStore.set((s) => ({ ...s, [id]: { ...labGet(s, id), ...part } }));

function EffectsPage() {
  const lab = useStore(labStore);
  const { blocked } = useProcessing();
  const active = LAB_EFFECTS.filter((e) => labGet(lab, e.id).on).length;
  return (
    <div>
      <PageHeader icon={Sparkles} title="Effects Lab" subtitle={active === 0 ? "Ningún efecto activo" : `${active} ${active === 1 ? "efecto activo" : "efectos activos"}`}>
        <ABToggle />
        <button
          type="button"
          onClick={() => labStore.set(LAB_DEFAULT)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <PowerOff className="h-4 w-4" /> Apagar y restaurar todo
        </button>
      </PageHeader>
      <ProcessingNotice />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {LAB_EFFECTS.map((def) => {
          const s = labGet(lab, def.id);
          const unit = def.param.unit;
          return (
            <section key={def.id} className={cn("steel rounded-2xl border p-4 transition-colors", s.on ? "border-primary-mid" : "border-border")}>
              <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-bold">{def.name}</h2>
                  <p className="text-xs text-muted-foreground">{def.about}</p>
                </div>
                <Switch checked={s.on} disabled={blocked} onCheckedChange={(v) => patch(def.id, { on: v })} aria-label={`Activar ${def.name}`} />
              </div>
              <div className="space-y-3">
                <Field label="Intensidad" value={s.amount} min={0} max={1} step={0.01} display={`${Math.round(s.amount * 100)} %`} disabled={blocked || !s.on} onChange={(v) => patch(def.id, { amount: v })} />
                <Field
                  label={def.param.label}
                  value={s.param}
                  min={def.param.min}
                  max={def.param.max}
                  step={def.param.step}
                  display={`${unit === "Hz" && s.param >= 1000 ? `${(s.param / 1000).toFixed(1)} k` : s.param}${unit === "x" ? "x" : ` ${unit}`}`}
                  disabled={blocked || !s.on}
                  onChange={(v) => patch(def.id, { param: v })}
                />
              </div>
              <button
                type="button"
                onClick={() => patch(def.id, { ...labDefault(def.id), on: s.on })}
                className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <RotateCcw className="h-4 w-4" /> Reset
              </button>
            </section>
          );
        })}
      </div>
    </div>
  );
}
