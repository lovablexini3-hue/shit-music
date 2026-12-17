import { createFileRoute } from "@tanstack/react-router";
import { Save, SlidersVertical, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { eqResponseDb } from "@/audio/analysis";
import { applyEqPreset, EQ_MODES, EQ_PRESETS, eqFreqs, eqQ, eqStore, setEqMode } from "@/audio/params";
import { Chip, PageHeader, Panel, ResetButton } from "@/components/controls";
import { ABToggle, ProcessingNotice, themeColor, useProcessing } from "@/components/processing";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useStore } from "@/lib/store";
import { deleteEqPreset, libraryStore, saveEqPreset } from "@/music/library";

export const Route = createFileRoute("/ecualizador")({
  head: () => ({
    meta: [
      { title: "Equalizer Studio — SHIT MUSIC" },
      { name: "description", content: "Ecualizador profesional de 5, 10, 15 o 31 bandas con curva visual y presets guardables." },
      { property: "og:title", content: "Equalizer Studio — SHIT MUSIC" },
      { property: "og:description", content: "Ecualizador profesional de 5, 10, 15 o 31 bandas con curva visual y presets guardables." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EqPage,
});

const hz = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));

function Curve({ freqs, gains, q }: { freqs: number[]; gains: number[]; q: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (cv.width = Math.floor(cv.clientWidth * dpr));
    const h = (cv.height = Math.floor(cv.clientHeight * dpr));
    const x = (f: number) => (Math.log(f / 20) / Math.log(1000)) * w;
    const y = (d: number) => h / 2 - (d / 15) * (h / 2);
    g.clearRect(0, 0, w, h);
    g.strokeStyle = themeColor("--secondary");
    g.lineWidth = dpr;
    g.font = `${10 * dpr}px sans-serif`;
    g.fillStyle = themeColor("--line");
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      g.beginPath();
      g.moveTo(x(f), 0);
      g.lineTo(x(f), h);
      g.stroke();
      g.fillText(hz(f), x(f) + 3 * dpr, h - 4 * dpr);
    }
    for (const d of [-12, -6, 0, 6, 12]) {
      g.beginPath();
      g.moveTo(0, y(d));
      g.lineTo(w, y(d));
      g.stroke();
    }
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, themeColor("--primary-glow"));
    grad.addColorStop(1, themeColor("--primary-deep"));
    g.beginPath();
    for (let px = 0; px <= w; px += 2) {
      const f = 20 * Math.pow(1000, px / w);
      const py = y(eqResponseDb(f, freqs, gains, q));
      if (px === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.strokeStyle = grad;
    g.lineWidth = 2.5 * dpr;
    g.stroke();
    g.lineTo(w, y(0));
    g.lineTo(0, y(0));
    g.closePath();
    g.globalAlpha = 0.18;
    g.fillStyle = themeColor("--primary");
    g.fill();
    g.globalAlpha = 1;
  }, [freqs, gains, q]);
  return <canvas ref={ref} className="block h-44 w-full rounded-xl bg-background" role="img" aria-label="Curva del ecualizador" />;
}

function EqPage() {
  const p = useStore(eqStore);
  const lib = useStore(libraryStore);
  const { blocked } = useProcessing();
  const [name, setName] = useState("");
  const freqs = eqFreqs(p.mode);
  const gains = freqs.map((_, i) => (p.enabled ? (p.gains[i] ?? 0) : 0));

  return (
    <div>
      <PageHeader icon={SlidersVertical} title="Equalizer Studio" subtitle="Cada banda mueve un filtro real sobre el sonido.">
        <ABToggle />
        <label className="flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold">
          <Switch checked={p.enabled} disabled={blocked} onCheckedChange={(v) => eqStore.patch({ enabled: v })} aria-label="Activar ecualizador" />
          {p.enabled ? "Activado" : "Desactivado"}
        </label>
        <ResetButton onClick={() => applyEqPreset("Flat")} label="Reset" />
      </PageHeader>
      <ProcessingNotice />

      <div className="space-y-4">
        <Panel>
          <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Número de bandas">
            {EQ_MODES.map((m) => (
              <Chip key={m} active={p.mode === m} disabled={blocked} onClick={() => setEqMode(m)}>
                {m} bandas
              </Chip>
            ))}
          </div>
          <Curve freqs={freqs} gains={gains} q={eqQ(p.mode)} />
        </Panel>

        <Panel title="Presets">
          <div className="flex flex-wrap gap-2">
            {Object.keys(EQ_PRESETS).map((n) => (
              <Chip key={n} active={p.preset === n} disabled={blocked} onClick={() => applyEqPreset(n)}>
                {n}
              </Chip>
            ))}
            <Chip active={p.preset === "Custom"} disabled={blocked} onClick={() => eqStore.patch({ preset: "Custom", enabled: true })}>
              Custom
            </Chip>
            {lib.eqPresets.map((sp) => (
              <span key={sp.name} className="inline-flex items-center rounded-full border border-border bg-secondary/60">
                <button
                  type="button"
                  disabled={blocked}
                  className="min-h-10 pl-4 pr-1 text-sm font-semibold"
                  onClick={() => eqStore.set({ enabled: true, mode: sp.mode, gains: sp.gains, preset: "Custom" })}
                >
                  {sp.name}
                </button>
                <button type="button" aria-label={`Eliminar preset ${sp.name}`} className="grid h-10 w-9 place-items-center text-muted-foreground hover:text-foreground" onClick={() => deleteEqPreset(sp.name)}>
                  <X className="h-4 w-4" />
                </button>
              </span>
            ))}
          </div>
          <form
            className="mt-4 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              saveEqPreset({ name: name.trim(), mode: p.mode, gains: p.gains });
              toast(`Preset «${name.trim()}» guardado`);
              setName("");
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="Nombre de tu preset" aria-label="Nombre de tu preset" className="h-11 min-w-0 flex-1 rounded-full border border-input bg-card px-4 text-sm outline-hidden focus:border-primary sm:max-w-xs" />
            <button type="submit" disabled={!name.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold hover:bg-secondary disabled:opacity-40">
              <Save className="h-4 w-4" /> Guardar preset
            </button>
          </form>
        </Panel>

        <Panel title={`${p.mode} bandas`}>
          <div className="no-scrollbar -mx-1 overflow-x-auto px-1">
            <div className="flex gap-1" style={{ minWidth: `${freqs.length * 2.6}rem` }}>
              {freqs.map((f, i) => {
                const v = p.gains[i] ?? 0;
                return (
                  <div key={f} className="flex flex-1 flex-col items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums">{v > 0 ? "+" : ""}{v}</span>
                    <div className="h-52">
                      <Slider
                        orientation="vertical"
                        thumbLabel={`${hz(f)} Hz`}
                        value={[v]}
                        min={-12}
                        max={12}
                        step={0.5}
                        disabled={blocked}
                        onValueChange={(x) =>
                          eqStore.set((s) => ({ ...s, enabled: true, preset: "Custom", gains: freqs.map((_, k) => (k === i ? (x[0] ?? 0) : (s.gains[k] ?? 0))) }))
                        }
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">{hz(f)}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Ganancia en dB (de −12 a +12). Frecuencias en Hz.</p>
        </Panel>
      </div>
    </div>
  );
}
