import * as THREE from "three";
import { Easing, random } from "remotion";
import { cue, CueId, DRIFT_OMEGA, DURATION_SECONDS, FPS, HEIGHT, lerp, ramp, SECTIONS, WIDTH } from "../timeline";
import { AnimState, getState, T_CUT, T_IN, T_OUT, T_TRIGGER } from "../state";
import { epiPoint, T } from "./paths";

export const FOV = 38;
/** Shift the projection so the camera target lands at y≈860 px, the centre of the Shorts safe zone (260–1460). */
export const VIEW_OFFSET_Y = 100;

type Vec3 = [number, number, number];
/** A fixed point, or "epi": track the head of the epinephrine wave. */
type Target = Vec3 | "epi";

type Shot = {
  target: Target;
  dist: number;
  az: number; // radians, 0 = front (+z): the windpipe's cut plane faces the front
  el: number; // radians
};

/** ease shapes the move from this key to the next. Two keys at the same t make a hard cut. */
type Key = { t: number; shot: Shot; ease?: (x: number) => number };

/** Loop-safe start: leaves the frame-0 pose with zero velocity, matching the eased arrival at the end. */
const LOOP_EASE = Easing.bezier(0.45, 0, 0.36, 1);
/** Long, steady pushes (no lurch after a cut or a settle). */
const STEADY = Easing.inOut(Easing.sin);
const AFTER_CUT = Easing.out(Easing.quad);

/** 3/4 cut-away: the left cut face shows the swollen wall in cross-section, the neck outline frames it. */
const HOOK: Shot = { target: [0, 1.0, 0], dist: 7.2, az: 0.35, el: 0.24 };
/** On the windpipe's axis, looking down the (sealed) tube at the closing aperture. */
const INSIDE = (dist: number, az: number, el = 1.47, y = 0.95): Shot => ({ target: [0, y, 0], dist, az, el });
const th = (x: number, y: number, z: number): Vec3 => [T.x + x, T.y + y, T.z + z];

const at = (id: CueId, offset = 0) => cue(id) + offset;

/** Shot list – every key is pinned to a spoken word, so moves land on the beat. */
const keys = (): Key[] => [
  { t: 0, shot: HOOK, ease: LOOP_EASE },
  { t: at("close", -0.1), shot: { target: [0, 0.95, 0], dist: 6.2, az: 0.45, el: 0.34 } },
  // ---- Scene 2: dive in through the top of the windpipe (the cut-away seals as the camera enters)
  { t: at("minutes", 0.3), shot: INSIDE(2.0, 0.55), ease: STEADY },
  { t: T_OUT, shot: INSIDE(1.75, 0.95) },
  // cut outside on "blood vessels to leak"
  { t: T_OUT, shot: { target: [0.5, 1.0, -0.2], dist: 6.2, az: 0.75, el: 0.12 }, ease: AFTER_CUT },
  { t: T_IN, shot: { target: [0.45, 1.0, -0.15], dist: 5.4, az: 0.65, el: 0.15 } },
  // cut back inside for "throat tissue to swell shut"
  { t: T_IN, shot: INSIDE(2.05, 0.6), ease: AFTER_CUT },
  { t: T_CUT, shot: INSIDE(1.6, 0.85, 1.48) },
  // ---- Scene 3: hard cut to the thigh, then push in on the injector
  { t: T_CUT, shot: { target: th(1.5, 1.35, 0), dist: 11.0, az: 1.12, el: 0.32 }, ease: AFTER_CUT },
  { t: at("jamming", -0.1), shot: { target: th(1.8, 1.4, 0), dist: 10.0, az: 1.2, el: 0.3 } },
  { t: at("epipen", 0.1), shot: { target: th(2.0, 1.5, 0.1), dist: 8.6, az: 1.28, el: 0.26 } },
  { t: at("outer"), shot: { target: th(2.1, 1.05, 0.1), dist: 6.8, az: 1.34, el: 0.2 } },
  { t: at("thigh", 0.1), shot: { target: th(2.15, 0.85, 0.1), dist: 6.2, az: 1.37, el: 0.18 } },
  { t: at("epinephrine"), shot: { target: th(2.2, 0.55, 0.15), dist: 5.4, az: 1.42, el: 0.12 } },
  { t: at("muscle"), shot: { target: th(2.0, 0.3, 0.2), dist: 6.6, az: 1.25, el: 0.16 } },
  { t: at("absorption", -0.1), shot: { target: th(0.9, -0.3, 0.4), dist: 7.4, az: 0.95, el: 0.14 } },
  // ---- ride the cyan wave up to the neck
  { t: SECTIONS.stage2.end + 0.05, shot: { target: "epi", dist: 6.6, az: 0.7, el: 0.12 } },
  { t: at("within", -0.15), shot: { target: "epi", dist: 6.8, az: 0.9, el: 0.1 } },
  // ---- Scene 4: relief
  { t: at("within", 0.55), shot: { target: [0.4, 0.5, -0.1], dist: 7.6, az: 0.7, el: 0.1 } },
  { t: at("squeezes", 0.1), shot: { target: [0.55, 1.0, -0.2], dist: 5.8, az: 0.8, el: 0.12 } },
  { t: at("relaxes", -0.5), shot: { target: [0.4, 1.0, -0.1], dist: 5.4, az: 0.6, el: 0.16 } },
  // dive back in with the rushing air
  { t: at("relaxes", 0.45), shot: INSIDE(1.95, 0.6), ease: STEADY },
  { t: at("stopping", -0.1), shot: INSIDE(1.7, 0.95, 1.48, 0.75) },
  // rise out through the top, then settle back toward the opening shot
  { t: at("stopping", 0.6), shot: { target: [0, 1.0, 0], dist: 5.0, az: 0.6, el: 1.15 } },
  { t: at("closing", -0.3), shot: { target: [0, 0.9, 0], dist: 7.2, az: 0.5, el: 0.24 } },
  // glide back into the frame-0 shot so the replay starts on the same pose
  { t: DURATION_SECONDS, shot: HOOK },
];

const KEYS = keys();

const resolve = (tg: Target, s: AnimState): THREE.Vector3 => (tg === "epi" ? epiPoint(s.epi) : new THREE.Vector3(...tg));

export type CameraState = {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
};

export const getCamera = (frame: number): CameraState => {
  const t = frame / FPS;
  const s = getState(frame);
  let a = KEYS[KEYS.length - 1];
  let b = a;
  let k = 0;
  for (let i = 0; i < KEYS.length - 1; i++) {
    if (t >= KEYS[i].t && t < KEYS[i + 1].t) {
      a = KEYS[i];
      b = KEYS[i + 1];
      k = ramp(t, a.t, b.t, a.ease);
      break;
    }
  }
  const target = resolve(a.shot.target, s).lerp(resolve(b.shot.target, s), k);
  const baseAz = lerp(a.shot.az, b.shot.az, k);
  const baseEl = lerp(a.shot.el, b.shot.el, k);
  const baseDist = lerp(a.shot.dist, b.shot.dist, k);

  // Constant slow orbital drift (loop-safe ω) + gentle bob
  const az = baseAz + 0.16 * Math.sin(frame * DRIFT_OMEGA);
  const el = baseEl + 0.035 * Math.sin(frame * DRIFT_OMEGA * 2 + 0.6);
  const dist = baseDist * (1 + 0.015 * Math.sin(frame * DRIFT_OMEGA * 3));

  const position = new THREE.Vector3(
    target.x + dist * Math.cos(el) * Math.sin(az),
    target.y + dist * Math.sin(el),
    target.z + dist * Math.cos(el) * Math.cos(az),
  );

  // Deterministic impact shake (seeded noise, decays)
  if (s.shake > 0.001) {
    const j = (c: string) => (random(`${c}-${frame}`) - 0.5) * 2 * s.shake;
    position.add(new THREE.Vector3(j("x"), j("y"), j("z") * 0.5));
    target.add(new THREE.Vector3(j("tx") * 0.5, j("ty") * 0.5, 0));
  }

  // FOV punch-in on the injection
  const punch = Math.max(0, 1 - Math.abs(t - T_TRIGGER) / 0.3) * 2.5;
  return { position, target, fov: FOV - punch };
};

/** Apply a CameraState to a THREE camera (used by the R3F rig AND the HUD projector). */
export const applyCamera = (cam: THREE.PerspectiveCamera, s: CameraState) => {
  cam.fov = s.fov;
  cam.aspect = WIDTH / HEIGHT;
  cam.near = 0.05;
  cam.far = 100;
  cam.position.copy(s.position);
  cam.up.set(0, 1, 0);
  cam.lookAt(s.target);
  cam.setViewOffset(WIDTH, HEIGHT, 0, VIEW_OFFSET_Y, WIDTH, HEIGHT);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
};

const projector = new THREE.PerspectiveCamera(FOV, WIDTH / HEIGHT, 0.05, 100);

/** Project a world-space point to composition pixels for 2D callouts. */
export const projectToScreen = (frame: number, p: THREE.Vector3): { x: number; y: number; behind: boolean } => {
  applyCamera(projector, getCamera(frame));
  const v = p.clone().project(projector);
  return { x: ((v.x + 1) / 2) * WIDTH, y: ((1 - v.y) / 2) * HEIGHT, behind: v.z > 1 };
};
