# markitdown fork: notes for Claude

My own app is `apps/web-converter`; the rest of the repository is upstream (microsoft/markitdown).

## Docker: no unnamed (dangling) images

Every rebuild leaves the previous image without a name, and they add up to many GB.

1. After every `docker compose up --build` or `docker build`, run `docker image prune -f`.
   It removes only images without a name: named images and running containers are not touched.
   Any run or build script in the project ends with it too.
2. Each image has one fixed name. Every service built in a compose file sets an explicit `image:`:
   - `web-converter:latest`: the web app, in both `docker-compose.yml` and
     `docker-compose.dev.yml` (dev mode reuses it, it doesn't build an image of its own).
   - `web-converter-transcriber:latest` (CPU) and `web-converter-transcriber:gpu`
     (from `docker-compose.gpu.yml`).
   Don't add new Compose project names (`-p`, or running from another folder) without a reason.

## Docker: no orphaned volumes

An unnamed volume is created anew each time its container is recreated, and the old one stays behind.

3. Data that must be kept (a database, uploaded files, models) lives only in a named volume:
   in compose, declare it under the top-level `volumes:` (as `web-converter-models` is);
   with `docker run`, always pass `-v name:/path`, also for images that declare a `VOLUME` themselves.
   An unnamed volume is fine only for temporary content that can be recreated (such as `node_modules`).
   After `docker compose down` or a rebuild, run `docker volume prune -f`. Since Docker 23 it removes
   only unnamed volumes that no container uses, so named ones such as `web-converter-models` stay.
