/**
 * Single source of truth for every animated value in the Short.
 * Pure function of the frame → shared by the 3D scene AND the 2D HUD,
 * so callouts stay locked to the 3D parts they point at.
 */
import { CueId, cue, FPS, lerp, ramp, clamp01, SECTIONS, AUDIO_DURATION, DURATION_SECONDS } from "./timeline";
import { FOOD_U_LIPS } from "./three/paths";

export const LIFT_MAX = 0.42; // diaphragm travel (world units)

export type AnimState = {
  t: number;
  breathing: number; // 0 = blocked, 1 = normal tidal breathing
  breath: number; // -1..1 current breath phase (sin)
  flowAlpha: number; // airflow particles in the airway
  foodU: number; // position along the airway path (0 = outside mouth)
  foodVisible: boolean;
  foodFlight: number; // seconds since the food left the mouth (-1 = not launched)
  o2: number; // displayed blood O2 %
  o2Visible: number;
  heartPhase: number; // integrated beats
  heartBpm: number;
  brainDanger: number;
  cloudGlow: number; // residual-air cloud brightness
  cloudHypoxia: number; // 0..1 desaturation of the air cloud (oxygen used up)
  pressure: number; // 0..1 (cyan → amber → red)
  lift: number; // diaphragm lift (world units)
  squeeze: number; // 0..1 lung compression
  fist: { x: number; y: number; z: number; visible: number };
  arrow: number; // thrust arrow visibility
  blast: number; // 0..1 progress of the air blast up the trachea
  blastVisible: number;
  slamRing: number; // 0..1 shockwave progress (-1 = hidden)
  launchRing: number;
  shake: number; // camera shake amplitude
  chestHeave: number; // choking struggle heave
};

const c = (id: CueId) => cue(id);

/** bpm schedule; integrated numerically so phase stays continuous. */
const bpmAt = (t: number): number => {
  const racing = ramp(t, c("heart") - 0.2, c("heart") + 0.6);
  const calm = ramp(t, c("launching") + 0.2, c("because"));
  return lerp(lerp(72, 138, racing), 72, calm);
};

const heartPhaseAt = (frame: number): number => {
  let phase = 0;
  for (let f = 0; f < frame; f++) phase += bpmAt(f / FPS) / 60 / FPS;
  return phase;
};

export const getState = (frame: number): AnimState => {
  const t = frame / FPS;
  const end = AUDIO_DURATION;

  /* ---- breathing / airflow ------------------------------------------ */
  const blockedK = ramp(t, c("jam"), c("jam") + 0.5);
  const restoredK = ramp(t, c("launching") + 0.4, c("cough") + 0.8);
  const breathing = (1 - blockedK) * (1 - restoredK) + restoredK;
  // breath period chosen so the cycle is identical on the first & last frame
  const breathPeriod = DURATION_SECONDS / Math.max(1, Math.round(DURATION_SECONDS / 3.4));
  const breath = Math.sin((2 * Math.PI * t) / breathPeriod);
  const flowAlpha = 1 - ramp(t, c("jam") - 0.1, c("jam") + 0.6) + ramp(t, c("launching") + 0.8, c("cough") + 0.6);

  /* ---- food ---------------------------------------------------------- */
  const U_STUCK = 1; // wedged at the larynx
  const U_MOUTH = FOOD_U_LIPS;
  const U_START = 0.2; // just in front of the lips
  const fall = ramp(t, c("jam") - 0.55, c("jam") + 0.05, (x) => x * x * (3 - 2 * x));
  const wobble = t > c("jam") ? -Math.abs(Math.exp(-(t - c("jam")) * 6) * Math.sin((t - c("jam")) * 38) * 0.03) : 0;
  const struggle = t > c("jam") + 0.4 && t < c("launching") ? -Math.abs(Math.sin(t * 21)) * 0.006 : 0;
  const tL = c("launching");
  const exitK = ramp(t, tL - 0.12, tL + 0.08, (x) => x * x);
  let foodU = Math.min(1, lerp(U_START, U_STUCK, fall) + wobble + struggle);
  foodU = lerp(foodU, U_MOUTH, exitK);
  const foodFlight = t >= tL + 0.08 ? t - (tL + 0.08) : -1;
  const foodVisible = t > c("jam") - 0.55 && (foodFlight < 0 || foodFlight < 1.5);

  /* ---- oxygen / heart / brain --------------------------------------- */
  const o2Drop = ramp(t, c("oxygen") - 0.2, c("dying") + 0.4, (x) => x);
  const o2Back = ramp(t, c("launching") + 0.3, c("because"));
  const o2 = lerp(lerp(98, 61, o2Drop), 98, o2Back);
  const o2Visible = ramp(t, c("oxygen") - 0.4, c("oxygen")) * (1 - ramp(t, c("squeezed") - 0.4, c("squeezed")));

  const brainDanger =
    ramp(t, c("brain") - 0.3, c("dying") + 0.2) * (1 - ramp(t, SECTIONS.stage2.start, c("liter")));

  /* ---- residual air cloud ------------------------------------------- */
  const hookSpike = ramp(t, c("hookHidden") - 0.15, c("hookHidden") + 0.25) * (1 - ramp(t, c("hookHidden") + 0.5, SECTIONS.stage1.start));
  const dim = ramp(t, c("oxygen") - 0.3, c("dying"), (x) => x);
  const trapped = ramp(t, SECTIONS.stage2.start, c("liter") + 0.2);
  const released = ramp(t, c("blasts") + 0.3, c("launching") + 0.6);
  const settle = ramp(t, c("cough"), end - 0.2);
  let cloudGlow = 0.85 + 0.45 * hookSpike;
  cloudGlow = lerp(cloudGlow, 0.32, dim);
  cloudGlow = lerp(cloudGlow, 1.15, trapped);
  cloudGlow = lerp(cloudGlow, 0.35, released);
  cloudGlow = lerp(cloudGlow, 0.85, settle);
  const cloudHypoxia = dim * (1 - trapped * 0.75) * (1 - settle);

  /* ---- Heimlich thrust ---------------------------------------------- */
  const slam = c("slams");
  const slamK = ramp(t, slam - 0.08, slam + 0.18, (x) => 1 - Math.pow(1 - x, 3));
  const overshoot = t > slam ? Math.exp(-(t - slam) * 5) * Math.sin((t - slam) * 22) * 0.05 : 0;
  const squeezeK = ramp(t, c("squeezed") - 0.1, c("pressure") + 0.3);
  const relaxK = ramp(t, c("launching") + 0.25, c("cough") + 0.6);
  const lift = (lerp(0, 0.6, slamK) + 0.4 * squeezeK) * LIFT_MAX * (1 - relaxK) + overshoot * (1 - relaxK);
  const squeeze = clamp01(lift / LIFT_MAX);

  const pressure = clamp01(
    (0.25 * slamK + 0.45 * ramp(t, c("pressure") - 0.2, c("pressure") + 0.5) + 0.3 * ramp(t, c("pressure") + 0.5, c("blasts"))) *
      (1 - ramp(t, c("launching"), c("launching") + 0.7)),
  );

  // fist: approach → contact → thrust → hold → retract
  const approach = ramp(t, c("fist") - 0.45, c("fist") + 0.45);
  const thrust = ramp(t, slam - 0.14, slam + 0.02, (x) => x * x);
  const retract = ramp(t, c("launching") + 0.5, c("cough") + 0.4);
  const fist = {
    x: 0,
    y: lerp(lerp(-2.25, -1.55, approach), -1.25, thrust),
    z: lerp(lerp(3.4, 1.02, approach), 0.68, thrust) + retract * 2.8,
    visible: approach * (1 - ramp(t, c("cough"), c("cough") + 0.6)),
  };
  const arrow = ramp(t, c("ribs") - 0.5, c("ribs")) * (1 - ramp(t, slam + 0.4, slam + 0.9));

  /* ---- blast & rings ------------------------------------------------- */
  const blast = clamp01((t - (c("blasts") - 0.1)) / (tL + 0.55 - (c("blasts") - 0.1)));
  const blastVisible = t > c("blasts") - 0.1 && t < tL + 1.2 ? 1 - ramp(t, tL + 0.5, tL + 1.2) : 0;
  const slamRing = t >= slam && t < slam + 0.7 ? (t - slam) / 0.7 : -1;
  const launchRing = t >= tL + 0.05 && t < tL + 0.65 ? (t - tL - 0.05) / 0.6 : -1;

  const shakeSlam = t > slam ? Math.exp(-(t - slam) * 5.5) : 0;
  const shakeLaunch = t > tL ? Math.exp(-(t - tL) * 5.5) : 0;
  const shake = 0.11 * shakeSlam + 0.09 * shakeLaunch;

  const chestHeave =
    t > c("jam") + 0.3 && t < slam ? Math.sin(t * 9) * 0.5 + 0.5 : 0; // futile gasps

  return {
    t,
    breathing,
    breath,
    flowAlpha: clamp01(flowAlpha),
    foodU,
    foodVisible,
    foodFlight,
    o2,
    o2Visible,
    heartPhase: heartPhaseAt(frame),
    heartBpm: bpmAt(t),
    brainDanger,
    cloudGlow,
    cloudHypoxia,
    pressure,
    lift,
    squeeze,
    fist,
    arrow,
    blast,
    blastVisible,
    slamRing,
    launchRing,
    shake,
    chestHeave,
  };
};
