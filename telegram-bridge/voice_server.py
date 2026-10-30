import json
import os
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from faster_whisper import WhisperModel

DATA_DIR = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "MotorbikeRentalBot"
MODEL_DIR = DATA_DIR / "whisper-models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)
MODEL_NAME = os.environ.get("MOTORBIKE_VOICE_MODEL", "small")
CPU_THREADS = max(2, min(8, os.cpu_count() or 4))
MODEL = WhisperModel(
    MODEL_NAME,
    device="cpu",
    compute_type="int8",
    cpu_threads=CPU_THREADS,
    num_workers=1,
    download_root=str(MODEL_DIR),
)
PROMPT = "Motorbike rental records. Ravi. Ammar, Ammar, Ammar. Inshaf, Hamdan, Hafil, Shohan. Ringgit Malaysia. Today, today, tomorrow, yesterday. Nine a.m. for three hours. The bike went out. The bike returned and paid four hundred. Repair expense. Future booking."
HOTWORDS = "today tomorrow yesterday Ravi Ammar Ammar Ammar Inshaf Hamdan Hafil Shohan ringgit motorbike rental returned booking hours"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        return

    def send_json(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.send_json(200, {"ok": True, "model": MODEL_NAME}) if self.path == "/health" else self.send_json(404, {"error": "Not found"})

    def do_POST(self):
        if self.path != "/transcribe":
            return self.send_json(404, {"error": "Not found"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > 10_000_000:
                return self.send_json(413, {"error": "Voice note must be under 10 MB"})
            audio = self.rfile.read(length)
            if len(audio) != length:
                return self.send_json(400, {"error": "Incomplete voice note"})
            file_path = None
            try:
                with tempfile.NamedTemporaryFile(prefix="motorbike-voice-", suffix=".ogg", dir=DATA_DIR, delete=False) as temp:
                    temp.write(audio)
                    file_path = temp.name
                segments, info = MODEL.transcribe(
                    file_path,
                    language="en",
                    # Greedy decoding is substantially faster on CPU. The rental
                    # prompt and hotwords retain the domain-specific accuracy.
                    beam_size=1,
                    best_of=1,
                    vad_filter=True,
                    vad_parameters={"min_silence_duration_ms": 350},
                    condition_on_previous_text=False,
                    temperature=0,
                    initial_prompt=PROMPT,
                    hotwords=HOTWORDS,
                )
                text = " ".join(segment.text.strip() for segment in segments if segment.text.strip()).strip()
                if not text:
                    return self.send_json(422, {"error": "No clear speech was detected"})
                if len(text) > 500:
                    return self.send_json(422, {"error": "Voice message is too long"})
                return self.send_json(200, {"text": text, "language": info.language})
            finally:
                if file_path:
                    Path(file_path).unlink(missing_ok=True)
        except Exception:
            return self.send_json(500, {"error": "Local voice transcription failed"})


print(f"Voice transcription server ready with {MODEL_NAME} on {CPU_THREADS} CPU threads.", flush=True)
HTTPServer(("127.0.0.1", 8092), Handler).serve_forever()
