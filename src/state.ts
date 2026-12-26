/**
 * One pure function, getState(frame), drives every animated value of the Short.
 * The 3D scene, the camera and the 2D HUD all read it, so they can never drift apart.
 */
import { Easing, spring } from "remotion";
import { CINE, clamp01, cue, CueId, DURATION_IN_FRAMES, FPS, lerp, POP_SPRING, ramp } from "./timeline";

const at = (id: CueId, o = 0) => cue(id) + o;
const SINE = Easing.inOut(Easing.sin);
const SMOOTH = Easing.inOut(Easing.cubic);

/** The auto-injector fires on "thigh" – the climax hit. */
export const T_TRIGGER = at("thigh", 0.02);
/** Hard cut from inside the windpipe to the thigh, in the beat after "shut". */
export const T_CUT = at("shut", 0.62);
/** Scene 2 cuts: inside → outside on "blood vessels to leak", back inside on "throat tissue to swell shut". */
export const T_OUT = at("blood", -0.06);
export const T_IN = at("throat", -0.04);

/** Airway closure S: 0 = wide open … 0.9 = almost shut. Already squeezing on frame 0. */
export const swellAt = (t: number) =>
  0.4 +
  0.15 * ramp(t, 0, at("close", 0.3), Easing.out(Easing.quad)) +
  0.1 * ramp(t, at("floods"), at("swell", -0.1), SINE) +
  0.23 * ramp(t, at("swell", -0.1), at("shut", 0.35), CINE) +
  0.02 * ramp(t, at("shut", 0.35), at("squeezes"), Easing.linear) -
  0.58 * ramp(t, at("squeezes", 0.25), at("relaxes", 0.6), SMOOTH) -
  0.27 * ramp(t, at("relaxes", 0.6), at("stopping", 0.4), CINE);

/** Oxygen rush once the airway relaxes. */
export const rushAt = (t: number) => ramp(t, at("relaxes", -0.15), at("relaxes", 0.85), CINE);

const bpmAt = (t: number) =>
  100 + 28 * ramp(t, at("floods"), at("shut")) + 6 * ramp(t, at("jamming"), at("absorption")) - 40 * ramp(t, at("squeezes"), at("stopping"), SINE);

/* ---------------------------------------------- integrated quantities (built once) */

const N = DURATION_IN_FRAMES + 2;
const HEART = new Float64Array(N);
const AIR = new Float64Array(N);
for (let f = 1; f < N; f++) {
  const t = (f - 0.5) / FPS;
  HEART[f] = HEART[f - 1] + bpmAt(t) / 60 / FPS;
  const open = 1 - swellAt(t);
  AIR[f] = AIR[f - 1] + (0.2 * open * open + 1.5 * rushAt(t)) / FPS;
}
const table = (arr: Float64Array, frame: number) => arr[Math.max(0, Math.min(N - 1, Math.round(frame)))];

/** Lub-dub envelope of the heartbeat phase. */
const beatEnv = (phase: number) => {
  const f = phase - Math.floor(phase);
  const g = (c: number, w: number) => Math.exp(-(((f - c) / w) ** 2));
  return Math.max(g(0, 0.06), g(1, 0.06), 0.65 * g(0.2, 0.06));
};

/* ---------------------------------------------- epinephrine wave (C¹ Hermite) */

type HKey = { t: number; v: number; d: number };
const hermite = (t: number, keys: HKey[]) => {
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b.t) {
      const h = b.t - a.t;
      const s = (t - a.t) / h;
      const s2 = s * s;
      const s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * a.v + (s3 - 2 * s2 + s) * h * a.d + (-2 * s3 + 3 * s2) * b.v + (s3 - s2) * h * b.d;
    }
  }
  return keys[keys.length - 1].v;
};

/** 0→1 along the vessel to the neck (arrives on "Within"), 1→2 climbing the neck vessel. */
const EPI_KEYS: HKey[] = [
  { t: at("absorption", -0.1), v: 0, d: 0 },
  { t: at("within"), v: 1, d: 0.62 },
  { t: at("within", 1.15), v: 2, d: 0 },
];
export const epiAt = (t: number) => hermite(t, EPI_KEYS);

const hit = (t: number, t0: number, amp: number, decay: number) => (t >= t0 ? amp * Math.exp(-(t - t0) * decay) : 0);
const progress = (t: number, t0: number, dur: number) => (t >= t0 && t <= t0 + dur ? (t - t0) / dur : -1);

/* ---------------------------------------------- state */

export const getState = (frame: number) => {
  const t = frame / FPS;
  const swell = swellAt(t);
  const heartPhase = table(HEART, frame);
  const beat = beatEnv(heartPhase);
  const rush = rushAt(t);

  // ---- airway & neck
  const inflame = clamp01(
    0.72 + 0.28 * ramp(t, at("floods"), at("shut", 0.3), SINE) - 0.92 * ramp(t, at("squeezes", 0.2), at("stopping", 0.4), SMOOTH),
  );
  const vessel =
    1.1 +
    0.28 * ramp(t, at("floods", -0.1), at("leak", 0.4)) -
    0.58 * ramp(t, at("squeezes", -0.05), at("squeezes", 0.8)) +
    0.05 * ramp(t, at("squeezes", 0.8), at("stopping"), SINE);
  const vesselHeat = clamp01(0.45 + 0.55 * ramp(t, at("floods", -0.1), at("leak", 0.3)) - ramp(t, at("squeezes"), at("squeezes", 0.9)));
  const histamine = clamp01(0.4 + 0.6 * ramp(t, at("floods", -0.25), at("floods", 0.45)) - ramp(t, at("squeezes", 0.1), at("squeezes", 1.1)));
  const relax = ramp(t, at("relaxes", -0.25), at("relaxes", 1.1), SMOOTH);
  // ---- auto-injector
  const injVisible = ramp(t, at("jamming", -1.0), at("jamming", -0.8), Easing.linear);
  const approach = ramp(t, at("jamming", -0.95), at("jamming", -0.08), CINE);
  const jam = ramp(t, at("jamming", -0.08), at("jamming", 0.12), Easing.in(Easing.quad));
  const recoil = hit(t, T_TRIGGER, 0.07, 8) * Math.sin(Math.max(0, t - T_TRIGGER) * 38);
  const injY = lerp(lerp(3.4, 0.45, approach), 0, jam) + recoil;
  const needle =
    t < T_TRIGGER ? 0 : spring({ frame: frame - Math.round(T_TRIGGER * FPS), fps: FPS, config: POP_SPRING, durationInFrames: 16 });
  const plunger = ramp(t, at("injects"), at("injects", 1.8), Easing.inOut(Easing.quad));
  const bolus = ramp(t, at("injects", 0.05), at("epinephrine", 0.8));
  const spread = ramp(t, at("muscle", -0.5), at("absorption", 0.2), SINE);
  const absorb = ramp(t, at("absorption", -0.6), at("absorption", 0.5), SINE);

  // ---- the wave (its route only shows from the thigh scene until the drug has filled the neck vessel)
  const epi = epiAt(t);
  const pathAlpha = (t >= T_CUT ? 1 : 0) * (1 - ramp(t, at("squeezes", -0.3), at("squeezes", 0.5), SINE));
  const epiLeft = epiAt(t - 0.35);
  const calm = clamp01(epi - 1);

  // ---- impacts
  const shake = hit(t, at("shut", 0.25), 0.012, 7) + hit(t, at("jamming", 0.12), 0.05, 9) + hit(t, T_TRIGGER, 0.085, 6) + hit(t, at("within"), 0.03, 6);
  const flashRed = hit(t, at("shut", 0.25), 1, 5);
  const flashCyan = hit(t, T_TRIGGER, 1, 6);
  const flashCut = hit(t, T_CUT, 1, 14);

  const d = swellAt(t + 0.15) - swellAt(t - 0.15);
  const trend: "closing" | "opening" | "steady" = d > 0.004 ? "closing" : d < -0.004 ? "opening" : "steady";

  return {
    t,
    swell,
    heartPhase,
    beat,
    rush,
    air: table(AIR, frame),
    inflame,
    vessel,
    vesselHeat,
    histamine,
    relax,
    injVisible,
    injY,
    jam,
    needle,
    plunger,
    bolus,
    spread,
    absorb,
    epi,
    epiLeft,
    pathAlpha,
    calm,
    injectRing: progress(t, T_TRIGGER, 0.6),
    jamRing: progress(t, at("jamming", 0.12), 0.45),
    arriveRing: progress(t, at("within"), 0.7),
    shake,
    flashRed,
    flashCyan,
    flashCut,
    airwayPct: Math.round(100 * (1 - swell)),
    trend,
  };
};

export type AnimState = ReturnType<typeof getState>;
