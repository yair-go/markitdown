# Transcription service for the web converter (see ../docker-compose.yml).
#
# Build from the REPOSITORY ROOT (it uses packages/markitdown):
#   docker build -f apps/web-converter/transcriber/Dockerfile -t web-converter-transcriber .
#   docker build -f apps/web-converter/transcriber/Dockerfile --build-arg EXTRA=gpu -t web-converter-transcriber:gpu .
#
# EXTRA=cpu (default) or gpu: the uv extra to install. The GPU image also needs the host's
# NVIDIA driver, passed in with `gpus` (docker-compose.gpu.yml) or `docker run --gpus all`.
# Files sent to the build: Dockerfile.dockerignore next to this file.

FROM python:3.12-slim-bookworm

COPY --from=ghcr.io/astral-sh/uv:0.7.20 /uv /uvx /bin/

ARG EXTRA=cpu

ENV DEBIAN_FRONTEND=noninteractive \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    HF_HOME=/models \
    HF_HUB_DISABLE_TELEMETRY=1

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /src
COPY packages/markitdown packages/markitdown
COPY apps/web-converter/transcriber/pyproject.toml apps/web-converter/transcriber/uv.lock apps/web-converter/transcriber/
WORKDIR /src/apps/web-converter/transcriber
RUN uv sync --locked --no-dev --extra ${EXTRA}

# CTranslate2 looks for cuBLAS / cuDNN on the library path; the "gpu" extra installs them here.
ENV LD_LIBRARY_PATH=/src/apps/web-converter/transcriber/.venv/lib/python3.12/site-packages/nvidia/cublas/lib:/src/apps/web-converter/transcriber/.venv/lib/python3.12/site-packages/nvidia/cudnn/lib

COPY apps/web-converter/transcriber/server.py apps/web-converter/transcriber/engines.py ./

# Models are downloaded on first use into /models (a volume, so it happens once).
RUN useradd --create-home --uid 1000 app && mkdir /models && chown app /models
USER app

ENV HOST=0.0.0.0 PORT=5100
EXPOSE 5100
CMD [".venv/bin/python", "server.py"]
