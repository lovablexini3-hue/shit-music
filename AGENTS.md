<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules (SHIT MUSIC)

- Audio engines (`src/audio/engine.ts`, `dj.ts`) are lazy singletons created only in event handlers or effects, never at module scope: the app is server-rendered and browsers require a user gesture for audio.
- UI never touches Web Audio nodes directly: pages read and write the stores in `src/audio/params.ts` (and per-deck stores), and the engines apply them. Keeps effect settings alive across pages and SSR-safe.
- Shared state uses `createStore`/`useStore` from `src/lib/store.ts` (optionally persisted to localStorage); no state library. Why: one persistent player across routes without context re-renders.
- Pure audio maths lives in `src/audio/analysis.ts` and is covered by `src/test/audio-rules.test.ts`; add a test there when a mixing, BPM, EQ or clip-editing rule changes.
- Music catalogue calls go through `src/music/musicHub.ts` from the browser (public CORS API, no key); no server function needed.
- Library, settings and Remix projects are stored on the device (localStorage / IndexedDB). No backend yet.
