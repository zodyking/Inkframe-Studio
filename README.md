<div align="center">

<img src="docs/promo/banner.webp" alt="Inkframe Studio: Create Anime & Manga Series With AI" width="100%">

<br><br>

<a href="https://github.com/zodyking/Inkframe-Studio/releases/latest/download/InkframeStudio.exe"><img src="docs/download-windows.svg" width="440" alt="Download for Windows"></a>

<sub><b>Free</b> · Windows 10 / 11 · Portable, no install · <a href="https://github.com/zodyking/Inkframe-Studio/releases/latest">Release notes</a></sub>

<br><br>

<img src="docs/promo/character-editor.webp" alt="Design every character" width="100%">
<img src="docs/promo/character.webp" alt="Build a cast fans remember" width="100%">
<img src="docs/promo/world.webp" alt="Map whole worlds" width="100%">
<img src="docs/promo/manga.webp" alt="Storyboard manga pages" width="100%">
<img src="docs/promo/anime.webp" alt="Edit episodes on a timeline" width="100%">
<img src="docs/promo/voice.webp" alt="Give every character a voice" width="100%">
<img src="docs/promo/connections.webp" alt="Use the AI you already have" width="100%">

</div>

## An assistant that knows your story

Ask for anything: "generate abilities for Kaito" finds Kaito and writes them. Prompts carry only what a task needs (who's in the shot, their outfit, what's been revealed so far), so you spend fewer tokens. Every change is versioned and undoable.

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

<div align="center">
<br>

### Start your series today

<a href="https://github.com/zodyking/Inkframe-Studio/releases/latest/download/InkframeStudio.exe"><img src="docs/download-windows.svg" width="360" alt="Download for Windows"></a>

<br><br>
</div>

<details>
<summary><b>Build from source</b></summary>

```sh
npm install && npm run build && npm start   # http://127.0.0.1:8797
```

`npm run dev` for development, `npm test` for tests, `sh desktop/build.sh` for `dist/InkframeStudio.exe`. Every push to `main` builds the exe and publishes it to the latest release (bump `version` in `package.json` for a new release).

- `shared/schema.js`: one schema drives the editor, wiki, assistant tools and context compiler.
- `shared/compile.js`: context compiler, prompt builders, lossless optimizer.
- `server/`: Node (no framework), SQLite (`node:sqlite`), version history, encrypted key storage, provider adapters, assistant agent.
- `web/`: React UI.
- `desktop/`: Windows shell (Go + WebView2).

Everything you make (records, images, audio, video, settings and keys) lives in one encrypted file, `Documents\InkFrame Studio\InkFrame Studio.vault` (AES-256-GCM; the key is protected by Windows for your account). Video exports go to `Documents\InkFrame Studio\Exports`. Older installs are moved in automatically on first launch. Override the folder with `INKFRAME_HOME`.

</details>

## Notices

ChatGPT sign-in uses OpenAI's Sign-in with ChatGPT DevKit (`server/vendor/chatgpt-devkit`), licensed for **noncommercial use only**. Remove that folder before any commercial release; the rest of the app keeps working.
