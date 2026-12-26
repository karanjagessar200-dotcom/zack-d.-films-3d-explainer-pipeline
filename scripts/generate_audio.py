#!/usr/bin/env python3
"""Voiceover + word timestamps for the MainShort composition.

Outputs
  public/voiceover.mp3         narration
  src/data/timestamps.json     { duration, words:[{word,start,end,section,pause}], sections, cues }

Engine
  ElevenLabs (/with-timestamps) when ELEVENLABS_API_KEY is set in the env or .env,
  otherwise edge-tts (voice/rate from script.json).

Pacing
  If any section in script.json has "pause_after", every section is synthesised on
  its own, trimmed to its last word and joined with exactly that much silence. This
  gives deliberate beats between scenes without changing a single word.
  "outro_silence" appends silence after the last word (room for the end card), so the
  video length stays exactly ceil((audio + 0.4 s) * 60).

Usage
  python3 scripts/generate_audio.py [--script scripts/script.json]
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import re
import ssl
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MP3_OUT = ROOT / "public" / "voiceover.mp3"
JSON_OUT = ROOT / "src" / "data" / "timestamps.json"

WORD_RE = re.compile(r"[A-Za-z0-9']+")
PAUSE_CHARS = ",.!?;:—–…"
SR = 48_000


def load_dotenv() -> None:
    env = ROOT / ".env"
    if not env.exists():
        return
    for line in env.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


def ssl_context() -> ssl.SSLContext:
    """Honour SSL_CERT_FILE / REQUESTS_CA_BUNDLE (corporate or sandbox proxies)."""
    cafile = os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
    if cafile and Path(cafile).exists():
        return ssl.create_default_context(cafile=cafile)
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def norm(token: str) -> str:
    return re.sub(r"[^a-z0-9']", "", token.lower().replace("’", "'"))


def section_tokens(sec: dict) -> list[dict]:
    """Spoken tokens of one section; em-dashes split words and count as pauses."""
    text = sec["text"]
    out = []
    matches = list(WORD_RE.finditer(text))
    for i, m in enumerate(matches):
        rest = text[m.end() :].lstrip(" ")
        out.append(
            {
                "word": m.group(0),
                "section": sec["id"],
                "pause": (not rest) or rest[0] in PAUSE_CHARS or i == len(matches) - 1,
            }
        )
    return out


def run(cmd: list[str]) -> str:
    return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout.strip()


def probe_duration(path: Path) -> float:
    return float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]))


# --------------------------------------------------------------------------- engines
async def edge_synth(text: str, voice: str, rate: str, out: Path) -> list[dict]:
    import edge_tts
    import edge_tts.communicate as communicate

    communicate.SSL_CTX = ssl_context()  # the library pins certifi; respect proxy CA
    comm = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
    bounds = []
    with open(out, "wb") as fh:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                fh.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                bounds.append({"text": chunk["text"], "start": start, "end": start + chunk["duration"] / 1e7})
    return bounds


def eleven_synth(text: str, out: Path) -> list[dict]:
    key = os.environ["ELEVENLABS_API_KEY"]
    voice_id = os.environ.get("ELEVENLABS_VOICE_ID", "pNInz6obpgDQGcFmaJgB")
    body = json.dumps(
        {
            "text": text,
            "model_id": os.environ.get("ELEVENLABS_MODEL", "eleven_multilingual_v2"),
            "voice_settings": {"stability": 0.45, "similarity_boost": 0.8, "speed": 1.0},
        }
    ).encode()
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps",
        data=body,
        headers={"xi-api-key": key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, context=ssl_context(), timeout=120) as resp:
        data = json.loads(resp.read())
    out.write_bytes(base64.b64decode(data["audio_base64"]))
    al = data["alignment"]
    bounds, cur = [], None
    for ch, s, e in zip(al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"]):
        if WORD_RE.fullmatch(ch):
            if cur is None:
                cur = {"text": "", "start": s, "end": e}
            cur["text"] += ch
            cur["end"] = e
        elif cur is not None:
            bounds.append(cur)
            cur = None
    if cur:
        bounds.append(cur)
    return bounds


def synth(text: str, spec: dict, out: Path) -> list[dict]:
    if os.environ.get("ELEVENLABS_API_KEY"):
        return eleven_synth(text, out)
    return asyncio.run(edge_synth(text, spec["voice"], spec["rate"], out))


# --------------------------------------------------------------------------- alignment
def align(tokens: list[dict], bounds: list[dict], offset: float = 0.0) -> list[dict]:
    """Greedy sequential alignment of script tokens to engine word boundaries."""
    words, b = [], 0
    for tok in tokens:
        target = norm(tok["word"])
        hit = None
        for look in range(b, min(b + 4, len(bounds))):
            if norm(bounds[look]["text"]) == target:
                hit = look
                break
        if hit is None:
            hit = min(b, len(bounds) - 1)
            print(f"  ! alignment fallback for '{tok['word']}' -> '{bounds[hit]['text']}'")
        bd = bounds[hit]
        words.append(
            {
                "word": tok["word"],
                "start": round(bd["start"] + offset, 3),
                "end": round(bd["end"] + offset, 3),
                "section": tok["section"],
                "pause": tok["pause"],
            }
        )
        b = hit + 1
    return words


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", default=str(ROOT / "scripts" / "script.json"))
    args = ap.parse_args()

    load_dotenv()
    spec = json.loads(Path(args.script).read_text())
    sections = spec["sections"]
    engine = "ElevenLabs" if os.environ.get("ELEVENLABS_API_KEY") else f"edge-tts ({spec['voice']} @ {spec['rate']})"
    per_section = any("pause_after" in s for s in sections)
    print(f"Engine: {engine}  |  mode: {'per-section' if per_section else 'single pass'}")
    MP3_OUT.parent.mkdir(parents=True, exist_ok=True)

    words: list[dict] = []
    if not per_section:
        tokens = [t for s in sections for t in section_tokens(s)]
        bounds = synth(" ".join(s["text"] for s in sections), spec, MP3_OUT)
        words = align(tokens, bounds)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            parts, cursor = [], 0.0
            for i, sec in enumerate(sections):
                mp3 = Path(tmp) / f"s{i}.mp3"
                bounds = synth(sec["text"], spec, mp3)
                seg_words = align(section_tokens(sec), bounds, offset=cursor)
                # keep the natural lead-in, cut the engine's trailing silence
                keep = min(probe_duration(mp3), bounds[-1]["end"] + 0.12)
                wav = Path(tmp) / f"s{i}.wav"
                run(["ffmpeg", "-y", "-v", "error", "-i", str(mp3), "-t", f"{keep:.3f}", "-ar", str(SR), "-ac", "1", str(wav)])
                parts.append(wav)
                words += seg_words
                cursor += keep
                gap = float(sec.get("pause_after", 0.0))
                if gap > 0 and i < len(sections) - 1:
                    sil = Path(tmp) / f"gap{i}.wav"
                    run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"anullsrc=r={SR}:cl=mono", "-t", f"{gap:.3f}", str(sil)])
                    parts.append(sil)
                    cursor += gap
            outro = float(spec.get("outro_silence", 0.0))
            if outro > 0:
                sil = Path(tmp) / "outro.wav"
                run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"anullsrc=r={SR}:cl=mono", "-t", f"{outro:.3f}", str(sil)])
                parts.append(sil)
            listing = Path(tmp) / "list.txt"
            listing.write_text("".join(f"file '{p}'\n" for p in parts))
            run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(listing), "-c:a", "libmp3lame", "-b:a", "192k", str(MP3_OUT)])

    duration = probe_duration(MP3_OUT)
    sec_spans = {}
    for w in words:
        s = sec_spans.setdefault(w["section"], {"start": w["start"], "end": w["end"]})
        s["end"] = w["end"]

    cues = {}
    for cue in spec["cues"]:
        match = next((w for w in words if w["section"] == cue["section"] and norm(w["word"]) == norm(cue["word"])), None)
        if match is None:
            sys.exit(f"Cue '{cue['id']}' word '{cue['word']}' not found in {cue['section']}")
        cues[cue["id"]] = match["start"]

    JSON_OUT.parent.mkdir(parents=True, exist_ok=True)
    JSON_OUT.write_text(
        json.dumps(
            {
                "duration": round(duration, 3),
                "words": words,
                "sections": sec_spans,
                "cues": cues,
            },
            indent=2,
        )
    )
    print(f"Script: {len(words)} words  |  voiceover {duration:.2f}s (last word {words[-1]['end']:.2f}s)  |  video ≈ {duration + 0.4:.2f}s")
    for sid, s in sec_spans.items():
        print(f"  {sid:7s} {s['start']:6.2f} -> {s['end']:6.2f}")


if __name__ == "__main__":
    main()
