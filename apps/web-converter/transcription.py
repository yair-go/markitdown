"""Hebrew transcription: passes requests from the page to the transcriber service.

The transcription itself runs in transcriber/ (its own container in Docker Compose, or
`uv run server.py` there). Its address comes from TRANSCRIBER_URL.
"""

import os

import requests
from flask import Blueprint, Response, jsonify, request

TRANSCRIBER_URL = os.environ.get("TRANSCRIBER_URL", "http://127.0.0.1:5100").rstrip("/")
MAX_UPLOAD = 4 * 1024**3  # an hour or more of video; the rest of the app keeps its own limit

bp = Blueprint("transcription", __name__, url_prefix="/api/transcribe")


class _Body:
    """The incoming request body, read in pieces, with a length so requests sends Content-Length."""

    def __init__(self, stream, length: int):
        self.stream, self.length = stream, length

    def __len__(self) -> int:
        return self.length

    def read(self, size: int = -1) -> bytes:
        return self.stream.read(size)


def _forward(method: str, path: str, **kwargs) -> Response:
    if ".." in path:
        return jsonify(error="כתובת לא תקינה"), 400
    try:
        res = requests.request(method, TRANSCRIBER_URL + path, **kwargs)
    except requests.ConnectionError:
        return jsonify(error="שירות התמלול לא פועל"), 503
    except requests.Timeout:
        return jsonify(error="שירות התמלול לא ענה בזמן"), 504
    return Response(res.content, status=res.status_code, content_type=res.headers.get("Content-Type"))


@bp.get("/health")
def health():
    return _forward("GET", "/health", timeout=5)


@bp.post("")
def create():
    request.max_content_length = MAX_UPLOAD
    length = request.content_length
    if not length:
        return jsonify(error="לא נבחר קובץ"), 400
    # Stream the multipart body as-is instead of buffering a large video here.
    return _forward(
        "POST",
        "/jobs",
        data=_Body(request.stream, length),
        headers={"Content-Type": request.content_type},
        timeout=(5, 600),
    )


@bp.get("/<job_id>")
def status(job_id: str):
    return _forward("GET", f"/jobs/{job_id}", params={"since": request.args.get("since", 0)}, timeout=10)


@bp.delete("/<job_id>")
def cancel(job_id: str):
    return _forward("DELETE", f"/jobs/{job_id}", timeout=10)
