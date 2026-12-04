import base64
import contextlib
import io
import json
import sys
import time
import wave

import numpy as np
from kokoro_onnx import Kokoro


def samples_to_wav_base64(samples: np.ndarray, sample_rate: int) -> str:
    clipped = np.clip(samples, -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(pcm16.tobytes())
    return base64.b64encode(buf.getvalue()).decode("ascii")


def extract_voice_names(kokoro: Kokoro) -> list[str]:
    try:
        if hasattr(kokoro, "get_voices"):
            return sorted(str(v) for v in kokoro.get_voices())
    except Exception:
        pass
    voices_obj = getattr(kokoro, "voices", None)
    if isinstance(voices_obj, dict):
        return sorted(str(k) for k in voices_obj.keys())
    files_obj = getattr(voices_obj, "files", None)
    if isinstance(files_obj, list):
        return sorted(str(f) for f in files_obj)
    return []


def emit_json(out_stream, payload: dict) -> None:
    out_stream.write(json.dumps(payload, ensure_ascii=False) + "\n")
    out_stream.flush()


def main() -> int:
    if len(sys.argv) < 3:
        sys.stderr.write("Usage: kokoro_worker.py <model_path> <voices_path>\n")
        return 2

    model_path = sys.argv[1]
    voices_path = sys.argv[2]
    json_out = sys.stdout

    with contextlib.redirect_stdout(sys.stderr):
        kokoro = Kokoro(model_path, voices_path)
        available_voices = extract_voice_names(kokoro)

    emit_json(json_out, {"ready": True, "voices": available_voices})

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue

        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            text = str(req.get("text", "")).strip()
            voice = str(req.get("voice", "af_heart")).strip() or "af_heart"
            lang = str(req.get("lang", "en-us")).strip() or "en-us"
            speed = float(req.get("speed", 1.0))

            if not text:
                raise ValueError("Empty text for Kokoro synthesis")

            t0 = time.perf_counter()
            with contextlib.redirect_stdout(sys.stderr):
                samples, sample_rate = kokoro.create(
                    text,
                    voice=voice,
                    speed=speed,
                    lang=lang,
                )
            audio_b64 = samples_to_wav_base64(samples, sample_rate)
            elapsed_ms = int(round((time.perf_counter() - t0) * 1000.0))

            emit_json(
                json_out,
                {
                    "id": req_id,
                    "ok": True,
                    "audioBase64": audio_b64,
                    "sampleRate": int(sample_rate),
                    "elapsedMs": elapsed_ms,
                },
            )
        except Exception as exc:
            emit_json(
                json_out,
                {
                    "id": req_id,
                    "ok": False,
                    "error": str(exc),
                },
            )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
