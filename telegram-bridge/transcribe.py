import json
import os
import sys
from pathlib import Path

from faster_whisper import WhisperModel

if len(sys.argv) != 2:
    raise SystemExit("usage: transcribe.py AUDIO_FILE")

audio = Path(sys.argv[1]).resolve()
if not audio.is_file():
    raise SystemExit("audio file not found")

data_dir = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "MotorbikeRentalBot"
model_dir = data_dir / "whisper-models"
model_dir.mkdir(parents=True, exist_ok=True)
model_name = os.environ.get("MOTORBIKE_VOICE_MODEL", "small")

model = WhisperModel(model_name, device="cpu", compute_type="int8", download_root=str(model_dir))
segments, info = model.transcribe(
    str(audio),
    beam_size=5,
    vad_filter=True,
    condition_on_previous_text=False,
    temperature=0,
)
text = " ".join(segment.text.strip() for segment in segments if segment.text.strip()).strip()
if not text:
    raise SystemExit("no speech detected")
if len(text) > 500:
    raise SystemExit("transcription is too long")

print(json.dumps({"text": text, "language": info.language}, ensure_ascii=False))
