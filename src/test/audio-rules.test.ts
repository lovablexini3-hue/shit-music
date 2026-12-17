import { describe, expect, it } from "vitest";

import { crossfadeGains, encodeWav, eqResponseDb, estimateBpm, interpolateCurve, semitoneRatio } from "@/audio/analysis";
import { filterSetting } from "@/audio/dj";
import { clipEnd, splitClip, trimClip, type Clip } from "@/audio/remix";
import { tapScore } from "@/audio/synth";
import { mostPlayed, toggleIn } from "@/music/library";
import { mergeResults, normalizeTrack, songKey } from "@/music/musicHub";

describe("crossfader", () => {
  it("deja solo el deck A en un extremo y solo el B en el otro", () => {
    expect(crossfadeGains(0)).toEqual({ a: 1, b: expect.closeTo(0, 6) });
    expect(crossfadeGains(1).a).toBeCloseTo(0, 6);
    expect(crossfadeGains(1).b).toBeCloseTo(1, 6);
  });
  it("mantiene la potencia constante en el centro", () => {
    const g = crossfadeGains(0.5);
    expect(g.a * g.a + g.b * g.b).toBeCloseTo(1, 6);
  });
});

describe("BPM", () => {
  const clicks = (bpm: number, seconds: number, rate = 22050) => {
    const s = new Float32Array(rate * seconds);
    const gap = (60 / bpm) * rate;
    for (let t = 0; t < s.length; t += gap) for (let i = 0; i < 400; i++) s[Math.floor(t) + i] = Math.exp(-i / 80) * (i % 2 ? 1 : -1);
    return s;
  };
  it("mide 120 BPM en un pulso de 120", () => {
    expect(estimateBpm(clicks(120, 20), 22050)).toBeCloseTo(120, 0);
  });
  it("no inventa un BPM para el silencio ni para audio demasiado corto", () => {
    expect(estimateBpm(new Float32Array(22050 * 20), 22050)).toBeNull();
    expect(estimateBpm(clicks(120, 2), 22050)).toBeNull();
  });
});

describe("tono y ecualizador", () => {
  it("12 semitonos doblan la frecuencia y -12 la dividen", () => {
    expect(semitoneRatio(12)).toBeCloseTo(2);
    expect(semitoneRatio(-12)).toBeCloseTo(0.5);
  });
  it("un preset plano no cambia el sonido y uno con +6 dB sube esa banda", () => {
    expect(eqResponseDb(1000, [1000], [0], 1.4)).toBe(0);
    expect(eqResponseDb(1000, [1000], [6], 1.4)).toBeCloseTo(6, 1);
  });
  it("adapta la curva de 10 bandas a 31 sin salir de sus extremos", () => {
    const out = interpolateCurve([8, 7, 5, 2, 0, 0, 0, 0, 0, 0], [20, 31, 1000, 20000]);
    expect(out).toEqual([8, 8, 0, 0]);
  });
  it("el filtro del deck está abierto en el centro, pasa-bajos a la izquierda y pasa-altos a la derecha", () => {
    expect(filterSetting(0)).toEqual({ type: "lowpass", freq: 20000 });
    expect(filterSetting(-1).type).toBe("lowpass");
    expect(filterSetting(-1).freq).toBeCloseTo(200);
    expect(filterSetting(1).type).toBe("highpass");
  });
});

describe("Remix Studio", () => {
  const clip: Clip = { id: "c", bufferId: "b", start: 2, offset: 1, duration: 8, speed: 2, gain: 1, fadeIn: 0.5, fadeOut: 0.5 };
  it("a velocidad 2x un clip de 8 s ocupa 4 s", () => {
    expect(clipEnd(clip)).toBe(6);
  });
  it("dividir conserva todo el audio en dos partes contiguas", () => {
    const parts = splitClip(clip, 4);
    expect(parts).not.toBeNull();
    const [a, b] = parts as [Clip, Clip];
    expect(a.duration + b.duration).toBe(8);
    expect(clipEnd(a)).toBe(4);
    expect(b.start).toBe(4);
    expect(b.offset).toBe(5);
  });
  it("no divide ni recorta fuera del clip", () => {
    expect(splitClip(clip, 1)).toBeNull();
    expect(trimClip(clip, 7, "end")).toBeNull();
  });
  it("recortar el final acorta el clip hasta el cursor", () => {
    expect(clipEnd(trimClip(clip, 5, "end") as Clip)).toBe(5);
  });
  it("exporta WAV PCM de 16 bits con cabecera válida", () => {
    const wav = new DataView(encodeWav([new Float32Array([0, 1, -1]), new Float32Array([0, 0.5, -0.5])], 44100));
    expect(wav.byteLength).toBe(44 + 3 * 2 * 2);
    expect(wav.getUint32(24, true)).toBe(44100);
    expect(wav.getUint16(22, true)).toBe(2);
    expect(wav.getInt16(48, true)).toBe(32767);
  });
});

describe("biblioteca y catálogo", () => {
  const t = { id: "1", source: "audius", title: "A", artist: "B", artwork: "", duration: 10 };
  it("marcar favorito dos veces lo añade y lo quita", () => {
    expect(toggleIn(toggleIn([], t), t)).toEqual([]);
    expect(toggleIn([], t)).toEqual([t]);
  });
  it("no inventa artista ni duración cuando la API no los envía", () => {
    expect(normalizeTrack({ id: "x", title: "Tema" })).toMatchObject({ artist: "", duration: 0, artwork: "" });
    expect(normalizeTrack({ id: "x" })).toBeNull();
  });
  it("puntúa más alto los toques regulares al tempo pedido", () => {
    const even = Array.from({ length: 9 }, (_, i) => i * 0.5);
    expect(tapScore(even, 120)).toEqual({ score: 100, tappedBpm: 120 });
    expect(tapScore(even, 90)?.score ?? 100).toBeLessThan(60);
  });
});

describe("búsqueda en varios catálogos", () => {
  it("quita repetidos y pone primero el catálogo principal", () => {
    const t = (source: string, id: string) => ({ id, source, title: id, artist: "", artwork: "", duration: 0 });
    const out = mergeResults([t("audius", "a1"), t("ytmusic", "y1"), t("audius", "a2"), t("ytmusic", "y1"), t("ytmusic", "y2")]);
    expect(out.map((x) => x.id)).toEqual(["y1", "y2", "a1", "a2"]);
  });
});

describe("radio: lo que suena después", () => {
  const t = (source: string, id: string) => ({ id, source, title: id, artist: "", artwork: "", duration: 0 });
  it("los gustos son lo más escuchado, sin la canción que suena", () => {
    const history = [
      { track: t("ytmusic", "a"), at: 30, count: 1 },
      { track: t("ytmusic", "b"), at: 20, count: 5 },
      { track: t("ytmusic", "c"), at: 10, count: 9 },
      { track: t("ytmusic", "d"), at: 5 },
    ];
    expect(mostPlayed(history, 2).map((x) => x.id)).toEqual(["c", "b"]);
    expect(mostPlayed(history, 2, t("ytmusic", "c")).map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("la misma canción de YouTube y YouTube Music no se repite en la cola", () => {
    expect(songKey(t("youtube", "x"))).toBe(songKey(t("ytmusic", "x")));
    expect(songKey(t("audius", "x"))).not.toBe(songKey(t("ytmusic", "x")));
  });
});
