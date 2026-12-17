# Web converter

Local web app for converting files (PDF, Word, PowerPoint, Excel, HTML, EPUB, ...) to
Markdown with [MarkItDown](../../packages/markitdown). Drag & drop, edit the Markdown,
preview, download `.md` / ZIP / PDF, or save straight into a folder (Chrome/Edge).

Uploaded `.md` files are opened as-is (not converted) and can be edited and saved back
into the same file with **שמור** or Ctrl+S. Saving in place needs Chrome or Edge; other
browsers can still download the edited file.

If such a file is changed by another program while it is open here, its card shows a
notice with **טען מחדש** (reload from disk) and **התעלם** (ignore); a deleted or moved file
is reported too. This also needs Chrome or Edge, and a file opened by clicking or dragging
(not from the plain file dialog fallback).

This app is **not** part of upstream MarkItDown — it lives only in this fork.

Files: `app.py` (Flask server: conversion, ZIP, PDF), `transcription.py` (passes transcription
requests to the transcriber service), `templates/index.html` (page markup),
`static/style.css` (page styles), `static/app.js` (browser-side behavior),
`static/toolbar.js` (Markdown formatting toolbar), `static/transcribe.js` (transcription panel),
`transcriber/` (the transcription service, see below).

The editor has a formatting toolbar (undo/redo, bold, italic, heading, strikethrough, lists,
task list, quote, code, table, link, image) with Ctrl+B, Ctrl+I and Ctrl+K shortcuts. Its icons
come from StackEdit and Material Design Icons (both Apache License 2.0).

## Hebrew transcription

Audio and video files (mp3, wav, m4a, ogg/opus, flac, webm, mp4, mkv, mov, ...) are transcribed
to Hebrew text instead of converted: pick a file in the **תמלול** panel, or drop it on the
page. Engines:

- **מודל מקומי (CPU)**: [ivrit-ai/whisper-large-v3-turbo-ct2](https://huggingface.co/ivrit-ai/whisper-large-v3-turbo-ct2)
  with faster-whisper, int8. Private and free, but slow: on a laptop CPU about twice the
  recording's length (a 76-second clip took ~2.5 minutes).
- **מודל מקומי (GPU)**: the same turbo model, or the more accurate
  [ivrit-ai/whisper-large-v3-ct2](https://huggingface.co/ivrit-ai/whisper-large-v3-ct2) (needs a
  card with 5 GB or more). Only when the transcriber runs with `docker-compose.gpu.yml`.
  Decodes several speech pieces at once (faster-whisper's batched pipeline; batch 4 on a
  card under 4 GB, 8 under 8 GB, else 16): a 12-minute lecture took ~2 minutes on a
  GeForce MX450 instead of ~4.
- **Google החינמי**: MarkItDown's own audio converter (free Google Web Speech API, `he-IL`).
  ffmpeg cuts the recording into 55-second pieces, since the free endpoint fails near a minute.
  The audio leaves the computer, and there are no timestamps.

**חותמות זמן** (on by default) puts `[m:ss]` before each segment. Long recordings run as background jobs with
progress and a cancel button; jobs run one at a time.

The transcription runs in its own service, `transcriber/` (Flask, port 5100), started by
the compose files next to the web app. Models are downloaded on first use (~1.6 GB for turbo,
~3 GB for full) into the `web-converter-models` Docker volume, so the first job takes a few
minutes longer.

### GPU

Add `docker-compose.gpu.yml` to either compose command:

```powershell
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
docker image prune -f
```

It builds the transcriber with the uv extra `gpu` (CUDA 12 cuBLAS and cuDNN 9 for CTranslate2;
no torch is needed) and passes the GPU in. Needs the NVIDIA driver on the host (Windows: Docker
Desktop with WSL 2). Check that the container sees the GPU:

```powershell
docker exec web-converter-transcriber .venv/bin/python -c "import ctranslate2; print(ctranslate2.get_cuda_device_count())"
```

It should print 1 or more; the page then enables **GPU**. Even a 2 GB card runs turbo (as int8):
on a GeForce MX450 a 76-second clip took ~22 seconds once the model was loaded.

### Without Docker

From `transcriber/`: `uv sync --extra cpu` (or `--extra gpu`), then `uv run server.py`. The web
app finds it at `http://127.0.0.1:5100`, or at `TRANSCRIBER_URL`.

## Run with uv

From this folder (`apps/web-converter`):

```powershell
.\run.ps1          # installs Chromium for PDF export if missing, opens the browser
uv run app.py      # or just start the server: http://127.0.0.1:5000
```

## Run with Docker

From this folder:

```powershell
docker compose up -d --build
docker image prune -f
```

Or from the repository root (Compose doesn't look for the file in subfolders):

```powershell
docker compose -f apps/web-converter/docker-compose.yml up -d --build
docker image prune -f
```

Then open http://127.0.0.1:5000. `docker-compose.yml` builds the image (from the repository
root, because it includes `packages/markitdown`), names the container `web-converter`, and
starts it again whenever Docker starts. Stop it with `docker compose down`.

The image holds a copy of the code: after changing it, run the same command again to
rebuild and replace the container. While developing, use dev mode instead. Both modes
use the same image, `web-converter:latest`, and are separate Compose projects, so stopping
one leaves the other running.

Each rebuild leaves the previous image without a name (about 2 GB each), so run
`docker image prune -f` after every `--build`: it removes only unnamed images.

## Dev mode (changes show without rebuilding)

From this folder:

```powershell
docker compose -f docker-compose.dev.yml up --build
docker image prune -f   # after the build, in another terminal
```

From the repository root: `docker compose -f apps/web-converter/docker-compose.dev.yml up --build`.

Open http://127.0.0.1:5050. The container runs this folder's `app.py`, `templates/` and
`static/`: after editing JS, CSS or HTML, refresh the page; after editing `app.py`, the
server restarts by itself. Rebuild (`--build`) only after changing dependencies, the
Dockerfile or `packages/markitdown`. Without Docker, `$env:DEBUG = "1"; uv run app.py`
does the same.

Notes:
- Keep the `127.0.0.1:` in the compose files' `ports`: the app converts any file or URL it is given and
  should not be reachable from other computers.
- The build uses `Dockerfile.dockerignore` (next to the Dockerfile), not the root
  `.dockerignore`, which belongs to the MarkItDown CLI image and excludes `apps/`.
- The root `Dockerfile` builds the MarkItDown command-line tool, not this app.
