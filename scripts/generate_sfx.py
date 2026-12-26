#!/usr/bin/env python3
"""Synthesise subtle, tactile SFX into public/sfx/ (deterministic, numpy only).

  whoosh.wav        soft air whoosh for camera transitions
  thump.wav         sub-bass impact (airway slams shut, injection climax)
  pop.wav           sub-bass thump + cork pop
  riser.wav         tension build (swelling, the drug racing up the body)
  heartbeat.wav     accelerating lub-dub, 5.6 s (histamine flood)
  inject.wav        auto-injector: trigger click + spring-loaded needle thwack
  hiss.wav          pressurised drug release
  rush.wav          airy oxygen rush as the airway opens
  tick.wav          soft UI tick for the end card
  tension_bed.wav   very low ambient drone, length = voiceover + 1 s

Usage: python3 scripts/generate_sfx.py
"""
from __future__ import annotations

import json
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "sfx"
SR = 48_000
rng = np.random.RandomState(1337)


def write(name: str, x: np.ndarray, peak: float = 0.9) -> None:
    x = np.asarray(x, dtype=np.float64)
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    # 4 ms fade in/out to avoid clicks
    f = int(0.004 * SR)
    x[:f] *= np.linspace(0, 1, f)
    x[-f:] *= np.linspace(1, 0, f)
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())
    print(f"  {name:18s} {len(x) / SR:5.2f}s")


def t_axis(sec: float) -> np.ndarray:
    return np.arange(int(sec * SR)) / SR


def onepole_lp(x: np.ndarray, cutoff_hz) -> np.ndarray:
    """One-pole low-pass with optional per-sample cutoff."""
    cut = np.broadcast_to(np.asarray(cutoff_hz, dtype=np.float64), x.shape)
    a = 1.0 - np.exp(-2.0 * np.pi * cut / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a[i] * (x[i] - acc)
        y[i] = acc
    return y


def bandpass(x: np.ndarray, lo, hi) -> np.ndarray:
    return onepole_lp(x, hi) - onepole_lp(onepole_lp(x, hi), lo)


def env_adsr(n: int, a: float, d: float, curve: float = 2.0) -> np.ndarray:
    t = np.arange(n) / SR
    att = np.clip(t / max(a, 1e-4), 0, 1)
    dec = np.clip(1 - (t - a) / max(d, 1e-4), 0, 1) ** curve
    return np.where(t < a, att, dec)


def sine_sweep(t: np.ndarray, f0: float, f1: float, k: float) -> np.ndarray:
    freq = f1 + (f0 - f1) * np.exp(-t * k)
    return np.sin(2 * np.pi * np.cumsum(freq) / SR)


def whoosh() -> np.ndarray:
    t = t_axis(0.75)
    noise = rng.randn(len(t))
    sweep = 300 + 2600 * np.sin(np.pi * np.clip(t / 0.75, 0, 1)) ** 2
    body = bandpass(noise, sweep * 0.35, sweep)
    env = np.sin(np.pi * np.clip(t / 0.75, 0, 1)) ** 1.6
    return body * env


def thump() -> np.ndarray:
    t = t_axis(0.9)
    sub = sine_sweep(t, 110, 38, 18) * env_adsr(len(t), 0.004, 0.85, 2.2)
    click = onepole_lp(rng.randn(len(t)), 1800) * env_adsr(len(t), 0.001, 0.035, 3)
    return sub + 0.35 * click


def pop() -> np.ndarray:
    t = t_axis(0.8)
    sub = sine_sweep(t, 140, 42, 22) * env_adsr(len(t), 0.003, 0.7, 2.4)
    # cork: short resonant burst around 700-900 Hz + bright transient
    cork = np.sin(2 * np.pi * (900 - 250 * t) * t) * env_adsr(len(t), 0.001, 0.09, 2)
    snap = bandpass(rng.randn(len(t)), 1200, 6000) * env_adsr(len(t), 0.0005, 0.02, 3)
    return sub + 0.45 * cork + 0.6 * snap


def riser() -> np.ndarray:
    dur = 1.6
    t = t_axis(dur)
    p = t / dur
    noise = bandpass(rng.randn(len(t)), 200 + 900 * p, 800 + 5000 * p**1.5)
    tone = np.sin(2 * np.pi * np.cumsum(70 + 160 * p**2) / SR)
    env = p**2.2
    return (noise + 0.5 * tone) * env


def heartbeat(total: float = 5.6) -> np.ndarray:
    out = np.zeros(int(total * SR))
    beat_t = 0.0
    interval = 0.66
    while beat_t < total - 0.4:
        for off, amp in ((0.0, 1.0), (0.17, 0.7)):  # lub-dub
            n = int(0.22 * SR)
            tt = np.arange(n) / SR
            b = sine_sweep(tt, 75, 42, 25) * env_adsr(n, 0.006, 0.2, 2.6) * amp
            s = int((beat_t + off) * SR)
            out[s : s + n] += b[: max(0, min(n, len(out) - s))]
        beat_t += interval
        interval = max(0.42, interval * 0.93)  # racing
    fade = np.clip((total - np.arange(len(out)) / SR) / 0.5, 0, 1)
    return onepole_lp(out, 500) * fade


def inject() -> np.ndarray:
    t = t_axis(0.9)
    n = len(t)
    # trigger click: two tight bright transients
    click = bandpass(rng.randn(n), 2500, 9000) * env_adsr(n, 0.0004, 0.012, 3)
    click2 = np.roll(click, int(0.018 * SR)) * 0.6
    # spring thwack: pitched, decaying metallic boing with a fast downward bend
    boing = np.sin(2 * np.pi * np.cumsum(420 * np.exp(-t * 9) + 160) / SR) * env_adsr(n, 0.002, 0.32, 2.4)
    ring = np.sin(2 * np.pi * 1320 * t) * np.sin(2 * np.pi * 7 * t) * env_adsr(n, 0.001, 0.22, 2.0)
    body = sine_sweep(t, 170, 55, 20) * env_adsr(n, 0.002, 0.25, 2.2)
    return click + click2 + 0.55 * boing + 0.18 * ring + 0.6 * body


def hiss() -> np.ndarray:
    dur = 1.8
    t = t_axis(dur)
    n = len(t)
    p = t / dur
    noise = bandpass(rng.randn(n), 2200 + 1200 * p, 9000 - 2500 * p)
    env = np.clip(t / 0.03, 0, 1) * (1 - p) ** 1.6
    flutter = 1 + 0.12 * np.sin(2 * np.pi * 23 * t)
    return noise * env * flutter


def rush() -> np.ndarray:
    dur = 3.2
    t = t_axis(dur)
    n = len(t)
    p = t / dur
    lo = 250 + 900 * p
    hi = 1400 + 3200 * np.sin(np.pi * np.clip(p * 1.1, 0, 1))
    air = bandpass(rng.randn(n), lo, hi)
    shimmer = sum(np.sin(2 * np.pi * f * t + ph) for f, ph in ((880, 0.0), (1320, 1.1), (1760, 2.3))) / 3
    env = np.clip(t / 0.35, 0, 1) ** 1.5 * np.clip((dur - t) / 1.6, 0, 1) ** 1.3
    return (air + 0.12 * shimmer * np.clip(t / 0.8, 0, 1)) * env


def tick() -> np.ndarray:
    t = t_axis(0.3)
    n = len(t)
    tone = np.sin(2 * np.pi * 1850 * t) * env_adsr(n, 0.001, 0.05, 2.5)
    pop_ = sine_sweep(t, 300, 90, 30) * env_adsr(n, 0.001, 0.09, 2.5)
    return 0.7 * tone + 0.5 * pop_


def tension_bed(sec: float) -> np.ndarray:
    t = t_axis(sec)
    lfo = 0.6 + 0.4 * np.sin(2 * np.pi * 0.11 * t)
    drone = (
        np.sin(2 * np.pi * 41.2 * t)
        + 0.6 * np.sin(2 * np.pi * 61.7 * t + 0.4)
        + 0.25 * np.sin(2 * np.pi * 82.4 * t * (1 + 0.002 * np.sin(2 * np.pi * 0.07 * t)))
    )
    air = np.convolve(rng.randn(len(t)), np.ones(400) / 400, mode="same") * 6
    fade = np.clip(t / 0.15, 0, 1) * np.clip((sec - t) / 0.6, 0, 1)
    return (drone * lfo + 0.3 * air) * fade


def main() -> None:
    ts = ROOT / "src" / "data" / "timestamps.json"
    dur = json.loads(ts.read_text())["duration"] + 1.0 if ts.exists() else 36.0
    print("SFX ->", OUT.relative_to(ROOT))
    write("whoosh.wav", whoosh(), 0.8)
    write("thump.wav", thump(), 0.95)
    write("pop.wav", pop(), 0.95)
    write("riser.wav", riser(), 0.8)
    write("heartbeat.wav", heartbeat(), 0.9)
    write("inject.wav", inject(), 0.95)
    write("hiss.wav", hiss(), 0.8)
    write("rush.wav", rush(), 0.8)
    write("tick.wav", tick(), 0.85)
    write("tension_bed.wav", tension_bed(dur), 0.7)


if __name__ == "__main__":
    main()
