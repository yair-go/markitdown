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

Files: `app.py` (Flask server: conversion, ZIP, PDF), `templates/index.html` (page markup),
`static/style.css` (page styles), `static/app.js` (browser-side behavior),
`static/toolbar.js` (Markdown formatting toolbar).

The editor has a formatting toolbar (undo/redo, bold, italic, heading, strikethrough, lists,
task list, quote, code, table, link, image) with Ctrl+B, Ctrl+I and Ctrl+K shortcuts. Its icons
come from StackEdit and Material Design Icons (both Apache License 2.0).

## Run with uv

From this folder (`apps/web-converter`):

```powershell
.\run.ps1          # installs Chromium for PDF export if missing, opens the browser
uv run app.py      # or just start the server: http://127.0.0.1:5000
```

## Run with Docker

Build from the **repository root**, because the image includes `packages/markitdown`:

```powershell
docker build -f apps/web-converter/Dockerfile -t web-converter .
docker run --rm -p 127.0.0.1:5000:5000 web-converter
```

Then open http://127.0.0.1:5000.

The image holds a copy of the code: after changing it, build again and replace the
container. While developing, use dev mode instead.

## Dev mode (changes show without rebuilding)

From this folder:

```powershell
docker compose -f docker-compose.dev.yml up --build
```

Open http://127.0.0.1:5050. The container runs this folder's `app.py`, `templates/` and
`static/`: after editing JS, CSS or HTML, refresh the page; after editing `app.py`, the
server restarts by itself. Rebuild (`--build`) only after changing dependencies, the
Dockerfile or `packages/markitdown`. Without Docker, `$env:DEBUG = "1"; uv run app.py`
does the same.

Notes:
- Keep the `127.0.0.1:` in `-p`: the app converts any file or URL it is given and
  should not be reachable from other computers.
- The build uses `Dockerfile.dockerignore` (next to the Dockerfile), not the root
  `.dockerignore`, which belongs to the MarkItDown CLI image and excludes `apps/`.
- The root `Dockerfile` builds the MarkItDown command-line tool, not this app.
