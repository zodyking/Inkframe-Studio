<div align="center">

<img src="web/public/logo.svg" width="88" alt="Inkframe Studio logo">

# Inkframe Studio

**From first ink to final frame.**<br>
Characters, worlds, manga and anime: one canon, one studio.

<br>

<a href="https://github.com/zodyking/komastudio/releases/latest/download/InkframeStudio.exe"><img src="docs/download-windows.svg" width="300" alt="Download for Windows"></a>

<sub>Windows 10 / 11 · 64-bit · Portable, no install · <a href="https://github.com/zodyking/komastudio/releases/latest">Release notes</a></sub>

<br><br>

<img src="docs/screenshots/overview.webp" alt="Series overview with the assistant open" width="100%">

</div>

## Studio

<table>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/character.webp" alt="Character wiki"><br><b>Characters</b><br><sub>Edit and wiki views, auto-linked infobox, spoiler-safe canon filter.</sub></td>
<td width="50%" valign="top"><img src="docs/screenshots/world.webp" alt="World map"><br><b>Worlds</b><br><sub>Generate, design or upload maps. Pin nations, cities and landmarks.</sub></td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/manga.webp" alt="Manga page editor"><br><b>Manga</b><br><sub>Chapters, pages and panels with layouts, lettering, AI storyboards and PDF export.</sub></td>
<td valign="top"><img src="docs/screenshots/anime.webp" alt="Anime shot editor"><br><b>Anime</b><br><sub>Episodes, scenes and shots. Adapt chapters, generate keyframes, play the animatic.</sub></td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/voice.webp" alt="Voice casting"><br><b>Voice</b><br><sub>Cast, audition and record every line with delivery direction.</sub></td>
<td valign="top"><img src="docs/screenshots/connections.webp" alt="AI connections"><br><b>Connections</b><br><sub>Sign in with ChatGPT, add API keys or run local models.</sub></td>
</tr>
</table>

**Assistant.** A chat that runs the whole app: "generate abilities for Kaito" finds Kaito and writes them. Every change is versioned and undoable.

**Smart context.** Prompts carry only what a task needs (who's in the shot, their outfit and form, facts revealed so far) and show how many tokens they save.

## AI connections

Everything works offline. Add any of these in **Settings › Connections**, then pick **Best quality**, **Balanced** or **Lowest cost**, or pin a provider and model per task (assistant, writing, quick tasks, images, voice, video).

| | Text | Images | Voice | Video |
|---|:---:|:---:|:---:|:---:|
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

## Build from source

```sh
npm install && npm run build && npm start   # http://127.0.0.1:8797
```

`npm run dev` for development, `npm test` for tests, `sh desktop/build.sh` for `dist/InkframeStudio.exe`. Every push to `main` builds the exe and publishes it to the latest release.

<details>
<summary>Project layout</summary>

- `shared/schema.js`: one schema drives the editor, wiki, assistant tools and context compiler.
- `shared/compile.js`: context compiler, prompt builders, lossless optimizer.
- `server/`: Node (no framework), SQLite (`node:sqlite`), version history, encrypted key storage, provider adapters, assistant agent.
- `web/`: React UI.
- `desktop/`: Windows shell (Go + WebView2).

Data lives in `~/Inkframe Studio` (override with `INKFRAME_HOME`); the Windows app keeps it in `InkframeData` next to the exe.

</details>

## Notices

ChatGPT sign-in uses OpenAI's Sign-in with ChatGPT DevKit (`server/vendor/chatgpt-devkit`), licensed for **noncommercial use only**. Remove that folder before any commercial release; the rest of the app keeps working.
