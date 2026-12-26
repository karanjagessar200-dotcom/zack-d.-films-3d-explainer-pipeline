import { Easing, interpolate, spring } from "remotion";
import timestamps from "./data/timestamps.json";

/* ------------------------------------------------------------------ data */

export type Word = {
  word: string;
  start: number;
  end: number;
  section: string;
  pause: boolean;
};

export type CueId = keyof typeof timestamps.cues;

export const FPS = 60;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const TAIL_SECONDS = 0.4;

export const WORDS: Word[] = timestamps.words;
export const AUDIO_DURATION = timestamps.duration;
export const DURATION_SECONDS = AUDIO_DURATION + TAIL_SECONDS;
export const DURATION_IN_FRAMES = Math.ceil(DURATION_SECONDS * FPS);
export const CUES = timestamps.cues;
export const SECTIONS = timestamps.sections;

/** Seconds at which a cue word starts being spoken. */
export const cue = (id: CueId): number => CUES[id];

/* ------------------------------------------------------------------ easing */

export const CINE = Easing.bezier(0.22, 1, 0.36, 1);
export const POP_SPRING = { damping: 14, stiffness: 140, mass: 0.8 } as const;

/** Eased 0→1 progress between two times (seconds), clamped. */
export const ramp = (
  t: number,
  t0: number,
  t1: number,
  easing: (x: number) => number = CINE,
): number =>
  interpolate(t, [t0, t1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });

/** 0→1→0 window with eased in/out edges. */
export const windowed = (
  t: number,
  t0: number,
  t1: number,
  fadeIn = 0.25,
  fadeOut = 0.25,
): number => ramp(t, t0, t0 + fadeIn) * (1 - ramp(t, t1 - fadeOut, t1));

/** Snappy spring (callouts, pops) that starts at a given time in seconds. */
export const popAt = (frame: number, startSeconds: number): number =>
  spring({
    frame: frame - Math.round(startSeconds * FPS),
    fps: FPS,
    config: POP_SPRING,
  });

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Orbital drift. ω is quantised so the drift completes a whole number of
 * cycles over the video (≈0.0144 rad/frame for a 29 s cut): the last frame
 * matches frame 0 and the Short loops seamlessly.
 */
export const DRIFT_OMEGA =
  (2 * Math.PI * Math.max(1, Math.round((0.015 * DURATION_IN_FRAMES) / (2 * Math.PI)))) /
  DURATION_IN_FRAMES;
