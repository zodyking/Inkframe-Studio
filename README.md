# Inkframe Studio

**From first ink to final frame.** Inkframe Studio is a production studio for anime and manga series: one canon database for characters, worlds and lore, with manga and anime pipelines that share it, and AI that knows all of it.

## What's inside

- **Characters** — profile, appearance, outfits, abilities, transformations, relationships, history and voice, with a reference sheet (front, three-quarter, side, back, face, expressions). Every record has an **Edit** view and a **Wiki** view, with auto-linked names, an infobox, appearances and a spoiler-safe "canon up to chapter/episode" filter.
- **World** — multiple worlds per series, each with a map. Make one instantly with the offline terrain generator, design one with the **Map wizard**, or upload your own. Nations, cities and landmarks nest in a tree and pin to real spots on the map.
- **Codex** — factions, items and lore.
- **Manga** — chapters → pages → panels with real page layouts, lettering (speech, thought, caption, SFX), per-panel cast with outfit/form/ability, AI storyboarding and print/PDF export.
- **Anime** — episodes → scenes → shots with camera, timing and dialogue. Adapt manga chapters at your own pace (the adaptation tracker shows what's covered), generate keyframes and animate them, play an animatic, copy a formatted script.
- **Voice** — cast every character, audition voices, AI casting from the voice description, record every line with delivery direction.
- **Assistant** — a chat that operates the whole app. "Generate abilities for Kaito" finds Kaito and writes them; "this character" means the open record. Every assistant change is versioned and undoable.

## Smart, lossless context

Nothing sends a whole character "book" to a model. The context compiler picks only what a task needs: the characters in the shot, only their chosen outfit and form, only the abilities in use, only relationships between people present, the location chain, and only facts already revealed at that chapter or episode. The optimizer then strips filler and duplicates and verifies that every content word survives. Each prompt shows its token count and how much smaller it is than full sheets.

## AI connections

Everything works offline. Add any of these in **Settings › Connections**, then pick **Best quality**, **Balanced** or **Lowest cost**, or pin a provider and model per task (assistant, writing, quick tasks, images, voice, video).

| | Text | Images | Voice | Video |
|---|---|---|---|---|
| ChatGPT (sign in with your plan) | ✓ | | | |
| OpenRouter | ✓ | ✓ | | |
| Anthropic | ✓ | | | |
| OpenAI | ✓ | ✓ | ✓ | |
| Google Gemini | ✓ | ✓ | ✓ | |
| ElevenLabs | | | ✓ | |
| fal | | ✓ | | ✓ |
| Ollama / LM Studio / any OpenAI-compatible server (local) | ✓ | | | |
| ComfyUI (local) | | ✓ | | |

Model lists are read live from each provider; presets pick the newest match. Claude is API-key only: Anthropic's "Sign in with Claude" is login-only and doesn't let apps use a Claude plan.

## Run

```sh
npm install
npm run build
npm start          # opens http://127.0.0.1:8797 in your browser
```

Development: `npm run dev` (Vite on :5173 with the API on :8797). Tests: `npm test`. Data lives in `~/Inkframe Studio` (override with `INKFRAME_HOME`).

### Windows app

`sh desktop/build.sh` produces `dist/InkframeStudio.exe`, a portable app that bundles Node and opens in a native window (needs the Microsoft Edge WebView2 Runtime, preinstalled on Windows 10/11). Data is kept in `InkframeData` next to the exe. GitHub Actions builds it on every push.

## Layout

- `shared/schema.js` — one schema drives the editor, wiki, assistant tools and context compiler.
- `shared/compile.js` — context compiler, prompt builders, lossless optimizer.
- `server/` — Node (no framework), SQLite (`node:sqlite`), version history, encrypted key storage, provider adapters, assistant agent.
- `web/` — React UI.
- `desktop/` — Windows shell (Go + WebView2).

## Notices

ChatGPT sign-in uses OpenAI's Sign-in with ChatGPT DevKit (`server/vendor/chatgpt-devkit`), licensed for **noncommercial use only**. Remove that folder before any commercial release; the rest of the app keeps working.
