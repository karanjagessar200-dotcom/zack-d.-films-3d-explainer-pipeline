# 3D x-ray explainer Shorts pipeline (Remotion + Three.js)

Current Short: **EpiPen**. A 1080×1920 / 60 fps YouTube Short, ~31 s, in a 3D x-ray explainer style:
**how an epinephrine auto-injector stops an allergic reaction from closing the airway.**

| Time | Scene |
|---|---|
| 0:00–0:04 | Hook: a half-cut x-ray windpipe, inflamed walls squeezing the lumen into an hourglass. Callout: "AIRWAY CLOSING". |
| 0:04–0:12 | The camera dives into the lumen. Amber histamine pours out of the vessels, then cuts outside on "blood vessels to leak" and back inside as the tissue swells to a pinhole. |
| 0:12–0:20 | Hard cut to a thigh cross-section. A generic yellow/orange auto-injector jams in, a spring-loaded needle fires, a cyan dose spreads through the muscle and drains into the vein. |
| 0:20–0:31 | The cyan wave rides up to the neck. The vessels constrict, the swelling recedes and cyan oxygen rushes down the open windpipe. Subscribe badge; the camera glides back to the opening pose. |
| 0:30–0:31 | Safety card above the subscribe badge: "AFTER USING AN AUTO-INJECTOR · ALWAYS CALL 112" (`src/hud/Disclaimer.tsx`). |

## Pipeline

```bash
npm i
pip install edge-tts numpy          # Python deps for audio
npm run assets                      # voiceover + word timestamps + SFX
npm run typecheck
npm run qa                          # 4 QA stills; inspect them before rendering
npm run render                      # out/final_short.mp4 (H.264, CRF 18)
npm run master                      # full→TV range yuv420p + loudness for YouTube
npm run dev                         # Remotion Studio preview
```

| Step | File | Output |
|---|---|---|
| Script + cue words | `scripts/script.json` | Source of truth for narration and sync. Per-sentence `pause_after`, `outro_silence` and the cue words. |
| Voiceover | `scripts/generate_audio.py` | `public/voiceover.mp3` and `src/data/timestamps.json` (`words[{word,start,end}]`, `sections`, `cues`) |
| SFX | `scripts/generate_sfx.py` | `public/sfx/*.wav`: whoosh, thump, pop, riser, heartbeat, inject click, hiss, rush, tick, tension bed |

ElevenLabs is used instead of edge-tts when `ELEVENLABS_API_KEY` is in `.env`
(optional `ELEVENLABS_VOICE_ID`).

The narration is used word for word. At the house rate (+13 %) it runs only ~21 s, so the voice runs at −10 %.
Each sentence is synthesised separately and short pauses are placed between them. The 1.8 s of outro silence is
baked into the mp3, so the duration formula `ceil((audio + 0.4) × 60)` still holds.

## How the code is organised

- `src/timeline.ts`: FPS, duration, cue lookup, easing helpers, loop-safe drift ω.
- `src/state.ts`: **one pure function `getState(frame)`** that drives every animated value. That covers the airway
  closure, heartbeat, histamine, injector, needle spring, dose, the epinephrine wave (C¹ Hermite), vessel
  constriction and the oxygen rush. It also holds the cut times (`T_OUT`, `T_IN`, `T_CUT`). The 3D scene, the camera and
  the 2D HUD all read it, so they never drift apart.
- `src/three/camera.ts`: shot list pinned to spoken words; two keys at the same time make a hard cut. It adds orbital
  drift and seeded impact shake, and `projectToScreen()` reuses the exact camera so SVG callouts sit on the 3D parts.
- `src/three/paths.ts`: world layout. Airway set at the origin, thigh set 9 units below, and the vessel route between them.
- `src/three/anatomy.ts`, `materials.ts`, `Scene.tsx`: procedural anatomy, x-ray shell/Fresnel/points shaders and the R3F scene.
  - The windpipe is cut in half along a plane, so both cut faces show the hourglass. While the camera is inside
    the tube, the lining seals into a full tube; this is derived from the camera position, so the view never shows a
    C-shaped slice.
  - The thigh cross-section is a seeded Voronoi canvas texture (fascicles, septa, fat lobules, femur, vein).
    The injection is drawn on the cut plane, the usual textbook-cutaway convention.
- `src/hud/`: word-by-word captions, leader-line callouts, the AIRWAY OPEN meter, the subscribe badge and the
  final-second 112 safety card. All are clamped to the Shorts safe zone 140–940 × 260–1460.

All motion is driven by `useCurrentFrame()`: no CSS transitions, `useFrame`, or `Math.random()`.
To change the narration, edit `scripts/script.json` (keep the cue words), then run `npm run assets`.

The previous Short (Heimlich maneuver) is kept in `archive/heimlich/`.

Fonts: Inter by The Inter Project Authors (Rasmus Andersson), SIL Open Font License 1.1. The license notice is
embedded in the font files in `public/fonts/`.

## Medical notes

This is a simplified explainer, not medical advice. "Pure epinephrine" is a fixed dose of epinephrine solution
(typically 0.3 mg adult / 0.15 mg child). Epinephrine counters the *effects* of the reaction; it does not switch off
the immune system. After using an auto-injector, always call emergency services: symptoms can return
(a biphasic reaction). The video ends on that message ("ALWAYS CALL 112"). 112 is the emergency number in Europe;
change the text in `src/hud/Disclaimer.tsx` for other audiences (e.g. 911 in the US). The injector is deliberately
generic, with no brand trade dress.
