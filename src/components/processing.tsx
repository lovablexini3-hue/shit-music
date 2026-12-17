import { useEffect, useRef, useState } from "react";

import { peekEngine } from "@/audio/engine";
import { engineStore } from "@/audio/params";
import { Notice } from "@/components/controls";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { playerStore } from "@/player/player";

/** Estado real del procesamiento para la pista actual. */
export function useProcessing() {
  const { processable, bypass } = useStore(engineStore);
  const { current } = useStore(playerStore);
  return { hasTrack: Boolean(current), processable, bypass, blocked: processable === false };
}

export function ProcessingNotice() {
  const { hasTrack, processable, blocked } = useProcessing();
  if (blocked) {
    return (
      <Notice className="mb-4">
        Esta canción suena en directo: su fuente no permite procesar el audio, así que los efectos no se
        aplican y sus controles están desactivados.
      </Notice>
    );
  }
  if (!hasTrack || processable === null) {
    return (
      <Notice className="mb-4">
        Reproduce una canción para escuchar los cambios. Los ajustes se guardan y se aplican al sonido real
        en cuanto empiece la música.
      </Notice>
    );
  }
  return null;
}

/** Comparación A/B: original frente a procesado. */
export function ABToggle() {
  const { bypass, blocked } = useProcessing();
  return (
    <div className="inline-flex rounded-full border border-border bg-surface p-1" role="group" aria-label="Comparación A/B">
      {[
        { label: "A · Original", value: true },
        { label: "B · Procesado", value: false },
      ].map((o) => (
        <button
          key={o.label}
          type="button"
          disabled={blocked}
          aria-pressed={bypass === o.value}
          onClick={() => engineStore.patch({ bypass: o.value })}
          className={cn(
            "min-h-10 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-40",
            bypass === o.value ? "metal" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Llama a draw en cada cuadro mientras el componente está montado. */
export function useFrame(draw: (time: number) => void) {
  const ref = useRef(draw);
  ref.current = draw;
  useEffect(() => {
    let raf = 0;
    const loop = (t: number) => {
      ref.current(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

/** Niveles reales del motor (graves y pico del Bass Engine), actualizados ~15 veces por segundo. */
export function useLevels() {
  const [levels, setLevels] = useState({ bass: 0, peak: 0, clip: false });
  const last = useRef(0);
  const clipUntil = useRef(0);
  useFrame((t) => {
    if (t - last.current < 66) return;
    last.current = t;
    const engine = peekEngine();
    if (!engine || engine.paused || engineStore.get().processable !== true) {
      setLevels((l) => (l.bass === 0 && l.peak === 0 && !l.clip ? l : { bass: 0, peak: 0, clip: false }));
      return;
    }
    const peak = engine.bassPeak();
    if (peak >= 1) clipUntil.current = t + 900;
    setLevels({ bass: engine.bassLevel(), peak, clip: t < clipUntil.current });
  });
  return levels;
}

/** Lee una variable de color del tema para dibujar en canvas. */
export function themeColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#669B73";
}
