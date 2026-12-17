"""Hebrew transcription service for the web converter.

Jobs run one at a time on a background thread; the web app polls them for progress.

  POST   /jobs           multipart: file, engine (cpu | gpu | google), model (turbo | full)
  GET    /jobs/<id>      status, progress, and the segments from index ?since=N on
  DELETE /jobs/<id>      cancel
  GET    /health         GPU availability, for the page's engine picker

Run:  uv run server.py   (listens on http://127.0.0.1:5100)
"""

import os
import queue
import shutil
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from flask import Flask, jsonify, request

import engines

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 4 * 1024**3  # 4 GB: an hour or more of video

JOBS_DIR = Path(os.environ.get("JOBS_DIR") or tempfile.gettempdir()) / "transcriber-jobs"
KEEP_FINISHED_SECONDS = 3600
GPU = engines.gpu_info()


@dataclass
class Job:
    id: str
    filename: str
    engine: str
    model: str
    status: str = "queued"  # queued | running | done | error | cancelled
    stage: str = ""
    progress: float = 0.0
    duration: float | None = None
    segments: list = field(default_factory=list)
    error: str | None = None
    created: float = field(default_factory=time.time)
    finished: float | None = None
    cancel: threading.Event = field(default_factory=threading.Event)

    @property
    def dir(self) -> Path:
        return JOBS_DIR / self.id


jobs: dict[str, Job] = {}
pending: "queue.Queue[str]" = queue.Queue()


def _forget_old_jobs() -> None:
    now = time.time()
    for job_id, job in list(jobs.items()):
        if job.finished and now - job.finished > KEEP_FINISHED_SECONDS:
            jobs.pop(job_id, None)


def _run(job: Job) -> None:
    def set_stage(text: str) -> None:
        job.stage = text

    inputs = list(job.dir.glob("input*"))
    wav = str(job.dir / "audio.wav")
    set_stage("מכין את האודיו")
    engines.to_wav(str(inputs[0]), wav)
    job.duration = engines.wav_duration(wav)

    if job.engine == "google":
        segments = engines.google_segments(
            wav, workdir=str(job.dir), set_stage=set_stage, cancelled=job.cancel.is_set
        )
    else:
        segments = engines.whisper_segments(
            wav,
            device="cuda" if job.engine == "gpu" else "cpu",
            model=job.model,
            vram_mb=GPU["vram_mb"],
            set_stage=set_stage,
            cancelled=job.cancel.is_set,
        )
    for seg in segments:
        job.segments.append(seg)
        if job.duration:
            job.progress = min(1.0, seg["end"] / job.duration)


def worker() -> None:
    while True:
        job = jobs.get(pending.get())
        if job is None or job.cancel.is_set():
            continue
        job.status = "running"
        try:
            _run(job)
            job.status, job.progress, job.stage = "done", 1.0, ""
        except engines.Cancelled:
            job.status, job.stage = "cancelled", ""
        except Exception as e:
            job.status, job.stage = "error", ""
            job.error = f"{type(e).__name__}: {e}"
        finally:
            job.finished = time.time()
            shutil.rmtree(job.dir, ignore_errors=True)


@app.get("/health")
def health():
    return jsonify(GPU)


@app.post("/jobs")
def create_job():
    _forget_old_jobs()
    f = request.files.get("file")
    engine = request.form.get("engine", "cpu")
    model = request.form.get("model", "turbo")
    if not f or not f.filename:
        return jsonify(error="לא נבחר קובץ"), 400
    if engine not in ("cpu", "gpu", "google"):
        return jsonify(error="מנוע לא מוכר"), 400
    if model not in engines.MODELS:
        return jsonify(error="מודל לא מוכר"), 400
    if engine == "gpu" and not GPU["gpu"]:
        return jsonify(error="שירות התמלול רץ בלי GPU"), 400
    if engine == "gpu" and model == "full" and not GPU["full_ok"]:
        return jsonify(error="המודל המלא לא נכנס בזיכרון של כרטיס המסך הזה"), 400
    if engine != "gpu":
        model = "turbo"  # CPU runs only turbo; Google ignores the model

    job = Job(id=uuid.uuid4().hex, filename=f.filename, engine=engine, model=model)
    job.dir.mkdir(parents=True, exist_ok=True)
    f.save(job.dir / ("input" + Path(f.filename).suffix.lower()))
    jobs[job.id] = job
    pending.put(job.id)
    return jsonify(id=job.id), 202


@app.get("/jobs/<job_id>")
def get_job(job_id: str):
    job = jobs.get(job_id)
    if job is None:
        return jsonify(error="העבודה לא נמצאה"), 404
    since = max(0, request.args.get("since", 0, type=int))
    position = sum(1 for j in jobs.values() if j.status == "queued" and j.created < job.created)
    return jsonify(
        id=job.id,
        filename=job.filename,
        engine=job.engine,
        model=job.model,
        status=job.status,
        stage=job.stage,
        progress=round(job.progress, 4),
        duration=job.duration,
        position=position,
        error=job.error,
        segments=job.segments[since:],
        total=len(job.segments),
    )


@app.delete("/jobs/<job_id>")
def cancel_job(job_id: str):
    job = jobs.get(job_id)
    if job is None:
        return jsonify(error="העבודה לא נמצאה"), 404
    job.cancel.set()
    if job.status == "queued":
        job.status, job.finished = "cancelled", time.time()
        shutil.rmtree(job.dir, ignore_errors=True)
    return jsonify(status=job.status)


threading.Thread(target=worker, daemon=True, name="transcriber-worker").start()

if __name__ == "__main__":
    # Same conventions as ../app.py: localhost unless HOST is set (the image sets 0.0.0.0,
    # and Compose publishes no port, so only the web app can reach it); DEBUG=1 reloads.
    dev = os.environ.get("DEBUG") == "1"
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", 5100)),
        debug=False,
        use_reloader=dev,
        reloader_type="stat",
        threaded=True,
    )
