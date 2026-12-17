import { queryOptions, useQuery } from "@tanstack/react-query";

import { searchTracks } from "./musicHub";

export const tracksQuery = (q: string, limit = 12) =>
  queryOptions({
    queryKey: ["tracks", q.trim().toLowerCase(), limit],
    queryFn: ({ signal }) => searchTracks(q, limit, signal),
    enabled: q.trim().length > 0,
    staleTime: 5 * 60_000,
    retry: 1,
  });

/** Búsqueda en el catálogo. Al cambiar el texto, la petición anterior se cancela. */
export const useTracks = (q: string, limit = 12) => useQuery(tracksQuery(q, limit));

export const GENRES = ["Electrónica", "House", "Lo-fi", "Hip hop", "Reggaetón", "Techno", "Rock", "Ambient"];
