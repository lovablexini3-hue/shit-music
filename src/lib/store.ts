import { useSyncExternalStore } from "react";

export interface Store<T> {
  get: () => T;
  getInitial: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  patch: (part: Partial<T>) => void;
  subscribe: (fn: () => void) => () => void;
}

function isPlain(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Estado compartido fuera de React. Con persistKey se guarda en el dispositivo. */
export function createStore<T>(initial: T, persistKey?: string): Store<T> {
  let value = initial;
  const canPersist = Boolean(persistKey) && typeof window !== "undefined";
  if (canPersist && persistKey) {
    try {
      const raw = window.localStorage.getItem(persistKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        value = isPlain(initial) && isPlain(parsed) ? ({ ...initial, ...parsed } as T) : (parsed as T);
      }
    } catch {
      value = initial;
    }
  }
  const subs = new Set<() => void>();
  const set: Store<T>["set"] = (next) => {
    const v = typeof next === "function" ? (next as (p: T) => T)(value) : next;
    if (Object.is(v, value)) return;
    value = v;
    if (canPersist && persistKey) {
      try {
        window.localStorage.setItem(persistKey, JSON.stringify(value));
      } catch {
        // almacenamiento lleno o bloqueado: el estado sigue en memoria
      }
    }
    subs.forEach((f) => f());
  };
  return {
    get: () => value,
    getInitial: () => initial,
    set,
    patch: (part) => set((prev) => ({ ...prev, ...part })),
    subscribe: (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getInitial);
}
