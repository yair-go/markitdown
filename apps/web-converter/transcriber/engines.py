"""Transcription engines for Hebrew audio.

Each engine yields segments ({"start", "end", "text"}, seconds) from a 16 kHz mono WAV file,
so the server can report progress and partial text while a long recording is still running.
"""

import glob
import os
import subprocess
import wave
from typing import Callable, Iterator

FFMPEG = os.environ.get("FFMPEG_PATH", "ffmpeg")

# ivrit-ai's Hebrew fine-tunes of Whisper, converted for CTranslate2 (faster-whisper).
MODELS = {
    "turbo": "ivrit-ai/whisper-large-v3-turbo-ct2",  # ~1.6 GB, the only one offered on CPU
    "full": "ivrit-ai/whisper-large-v3-ct2",  # ~3 GB, more accurate, GPU only
}
FULL_MODEL_MIN_VRAM_MB = 5000
SMALL_GPU_VRAM_MB = 4000  # below this, run the GPU model as int8 to fit in memory


def gpu_batch_size(vram_mb: int | None) -> int:
    """How many 30-second pieces the GPU decodes at once (more memory -> bigger batches)."""
    if vram_mb is None:
        return 8
    if vram_mb < SMALL_GPU_VRAM_MB:
        return 4
    return 8 if vram_mb < 8000 else 16

# The free Google Web Speech endpoint fails on clips close to a minute, so stay under it.
GOOGLE_CHUNK_SECONDS = 55

Segment = dict
IsCancelled = Callable[[], bool]
SetStage = Callable[[str], None]


class Cancelled(Exception):
    pass


def _ffmpeg(*args: str) -> None:
    proc = subprocess.run(
        [FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error", "-y", *args],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg נכשל: {proc.stderr.strip()[-500:] or proc.returncode}")


def to_wav(src: str, dst: str) -> None:
    """Any audio or video file -> 16 kHz mono 16-bit WAV (the sound track only)."""
    _ffmpeg("-i", src, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", dst)


def read_wav(path: str):
    """Our 16 kHz mono 16-bit WAV as float32 samples, the input Whisper expects.

    Passing samples instead of a path keeps faster-whisper from decoding the file with
    PyAV, whose newer releases no longer accept the arguments faster-whisper passes.
    """
    import numpy as np

    with wave.open(path, "rb") as w:
        frames = w.readframes(w.getnframes())
    return np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0


def wav_duration(path: str) -> float:
    with wave.open(path, "rb") as w:
        return w.getnframes() / float(w.getframerate())


# --- GPU detection ----------------------------------------------------------------------

def gpu_info() -> dict:
    """What the server can offer: is there a CUDA GPU, and does the full model fit on it."""
    try:
        import ctranslate2

        count = ctranslate2.get_cuda_device_count()
    except Exception:
        count = 0
    if not count:
        return {"gpu": False, "name": None, "vram_mb": None, "full_ok": False}

    name, vram_mb = None, None
    try:
        import pynvml  # from nvidia-ml-py, installed with the "gpu" extra

        pynvml.nvmlInit()
        handle = pynvml.nvmlDeviceGetHandleByIndex(0)
        name = pynvml.nvmlDeviceGetName(handle)
        if isinstance(name, bytes):
            name = name.decode()
        vram_mb = pynvml.nvmlDeviceGetMemoryInfo(handle).total // (1024 * 1024)
    except Exception:
        pass
    full_ok = vram_mb is None or vram_mb >= FULL_MODEL_MIN_VRAM_MB
    return {"gpu": True, "name": name, "vram_mb": vram_mb, "full_ok": full_ok}


# --- ivrit-ai Whisper (faster-whisper) ---------------------------------------------------

_loaded: dict = {}  # one model at a time: {"key": (...), "model": WhisperModel}


def _whisper_model(repo: str, device: str, compute_type: str):
    from faster_whisper import WhisperModel

    key = (repo, device, compute_type)
    if _loaded.get("key") != key:
        _loaded.clear()  # free the previous model before loading another
        _loaded["model"] = WhisperModel(
            repo,
            device=device,
            compute_type=compute_type,
            cpu_threads=os.cpu_count() or 4,
        )
        _loaded["key"] = key
    return _loaded["model"]


def whisper_segments(
    wav: str,
    *,
    device: str,
    model: str,
    vram_mb: int | None,
    set_stage: SetStage,
    cancelled: IsCancelled,
) -> Iterator[Segment]:
    if device == "cpu":
        model, compute_type = "turbo", "int8"
    elif vram_mb is not None and vram_mb < SMALL_GPU_VRAM_MB:
        compute_type = "int8_float16"
    else:
        compute_type = "float16"

    set_stage("טוען מודל (בפעם הראשונה הוא יורד, זה לוקח כמה דקות)")
    try:
        whisper = _whisper_model(MODELS[model], device, compute_type)
        options = dict(language="he", beam_size=5, vad_filter=True)
        if device == "cuda":
            # Batched: the speech pieces (cut at pauses by VAD) are decoded several at a time.
            # On a 12-minute lecture this took 135 s instead of 242 s, with the same text.
            # without_timestamps=False keeps short segments (~3 s) for the timestamps option.
            from faster_whisper import BatchedInferencePipeline

            segments, _info = BatchedInferencePipeline(whisper).transcribe(
                read_wav(wav),
                batch_size=gpu_batch_size(vram_mb),
                without_timestamps=False,
                **options,
            )
        else:
            segments, _info = whisper.transcribe(
                read_wav(wav),
                # Each 30-second window stands alone: avoids repetition loops on long
                # recordings. Turning it on also lost almost all punctuation in a test.
                condition_on_previous_text=False,
                **options,
            )
        set_stage("מתמלל")
        for s in segments:  # lazy: decoded piece by piece (batch by batch on the GPU)
            if cancelled():
                raise Cancelled
            text = s.text.strip()
            if text:
                yield {"start": s.start, "end": s.end, "text": text}
    except RuntimeError as e:
        if device == "cuda" and "out of memory" in str(e).lower():
            _loaded.clear()
            raise RuntimeError("אין מספיק זיכרון בכרטיס המסך. נסה את מודל הטורבו או CPU.") from e
        raise


# --- Free Google Web Speech, through MarkItDown's AudioConverter --------------------------

_TRANSCRIPT_MARK = "### Audio Transcript:"
_md = None


def _transcribe_chunk(path: str) -> str:
    global _md
    from markitdown import MarkItDown, StreamInfo

    if _md is None:
        _md = MarkItDown(enable_plugins=False)
    with open(path, "rb") as f:
        try:
            result = _md.convert_stream(
                f,
                stream_info=StreamInfo(extension=".wav", mimetype="audio/x-wav"),
                language="he-IL",  # passed through to recognize_google()
            )
        except Exception as e:
            # recognize_google() raises UnknownValueError for a chunk with no speech.
            if "UnknownValueError" in str(e):
                return ""
            raise
    markdown = result.markdown
    if _TRANSCRIPT_MARK not in markdown:
        # The converter quietly skips transcription when its dependencies are missing.
        raise RuntimeError("התמלול של Google לא זמין: חסרות התלויות audio-transcription של MarkItDown")
    # Google starts he-IL results with an invisible right-to-left mark (U+200F).
    text = markdown.split(_TRANSCRIPT_MARK, 1)[1].strip().strip("‎‏").strip()
    return "" if text == "[No speech detected]" else text


def google_segments(
    wav: str, *, workdir: str, set_stage: SetStage, cancelled: IsCancelled
) -> Iterator[Segment]:
    set_stage("חותך לקטעים")
    pattern = os.path.join(workdir, "chunk_%05d.wav")
    _ffmpeg("-i", wav, "-f", "segment", "-segment_time", str(GOOGLE_CHUNK_SECONDS), "-c", "copy", pattern)
    chunks = sorted(glob.glob(os.path.join(workdir, "chunk_*.wav")))

    set_stage("מתמלל (Google)")
    start, failures = 0.0, 0
    for i, path in enumerate(chunks):
        if cancelled():
            raise Cancelled
        length = wav_duration(path)
        try:
            text = _transcribe_chunk(path)
        except Exception as e:
            failures += 1
            # Nothing has worked so far (no internet?): stop instead of failing every chunk.
            if failures == i + 1 and (failures >= 2 or len(chunks) == 1):
                raise
            text = f"[שגיאה בקטע הזה: {type(e).__name__}]"
        if text:
            yield {"start": start, "end": start + length, "text": text}
        start += length
        os.remove(path)
