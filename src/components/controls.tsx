import type { LucideIcon } from "lucide-react";
import { Info, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="flex min-w-0 items-center gap-4">
        <div className="metal grid h-14 w-14 shrink-0 place-items-center rounded-2xl">
          <Icon className="h-7 w-7" />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  icon: Icon,
  action,
  children,
  className,
}: {
  title?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("steel min-w-0 rounded-2xl border border-border p-4 sm:p-5", className)}>
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-2 text-base font-bold">
            {Icon ? <Icon className="h-4 w-4 shrink-0 text-primary-glow" /> : null}
            <span className="truncate">{title}</span>
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Field({
  label,
  value,
  min,
  max,
  step,
  onChange,
  onCommit,
  display,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  display?: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-foreground">{display ?? value}</span>
      </div>
      <Slider
        thumbLabel={label}
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled ?? false}
        onValueChange={(v) => onChange(v[0] ?? value)}
        {...(onCommit ? { onValueCommit: (v: number[]) => onCommit(v[0] ?? value) } : {})}
      />
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  disabled,
}: {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active ?? false}
      className={cn(
        "min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors disabled:opacity-40",
        active
          ? "metal border-primary-glow/50"
          : "border-border bg-secondary/60 text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function ResetButton({ onClick, label = "Restaurar" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      <RotateCcw className="h-4 w-4" />
      {label}
    </button>
  );
}

export function Notice({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-xl border border-line bg-card px-4 py-3 text-sm text-muted-foreground",
        className,
      )}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary-glow" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-full bg-secondary">
        <Icon className="h-6 w-6 text-primary-glow" />
      </div>
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

/** Medidor horizontal. level 0..1; los últimos tramos avisan de saturación en blanco. */
export function Meter({ level, label, segments = 20 }: { level: number; label?: string; segments?: number }) {
  const lit = Math.round(Math.min(1, level) * segments);
  return (
    <div className="flex items-center gap-2" role="meter" aria-label={label} aria-valuenow={Math.round(level * 100)}>
      {label ? <span className="w-10 shrink-0 text-xs text-muted-foreground">{label}</span> : null}
      <div className="flex h-3 flex-1 gap-0.5">
        {Array.from({ length: segments }, (_, i) => (
          <span
            key={i}
            className={cn(
              "flex-1 rounded-xs",
              i >= lit
                ? "bg-secondary"
                : i >= segments - 2
                  ? "bg-foreground"
                  : i >= segments - 6
                    ? "bg-primary-glow"
                    : "bg-primary-mid",
            )}
          />
        ))}
      </div>
    </div>
  );
}
