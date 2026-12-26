import * as THREE from "three";
import { Easing, random } from "remotion";
import { cue, CueId, DRIFT_OMEGA, FPS, HEIGHT, lerp, ramp, SECTIONS, WIDTH, DURATION_SECONDS } from "../timeline";
import { getState } from "../state";

export const FOV = 38;
/** Shift the projection so the camera target lands at y≈860 px, the centre of the Shorts safe zone (260–1460). */
export const VIEW_OFFSET_Y = 100;

type Shot = {
  target: [number, number, number];
  dist: number;
  az: number; // radians, 0 = front (+z)
  el: number; // radians
};

type Key = { t: number; shot: Shot; ease?: (x: number) => number };

/** Loop-safe start: leaves the frame-0 pose with zero velocity, matching the eased arrival at the end. */
const LOOP_EASE = Easing.bezier(0.45, 0, 0.36, 1);

const HOOK: Shot = { target: [0, 0.55, 0], dist: 7.6, az: 0.55, el: 0.1 };

const at = (id: CueId, offset = 0) => cue(id) + offset;

/** Shot list – every key is pinned to a spoken word, so cuts land on the beat. */
const keys = (): Key[] => [
  { t: 0, shot: HOOK, ease: LOOP_EASE },
  { t: SECTIONS.hook.end + 0.15, shot: { target: [0, 0.45, 0], dist: 5.7, az: 0.32, el: 0.06 } },
  // Stage 1 – blockage
  { t: at("jam", 0.15), shot: { target: [0, 2.68, 0.12], dist: 3.3, az: 1.1, el: 0.04 } },
  { t: at("oxygen", -0.2), shot: { target: [0, 2.2, 0.1], dist: 4.3, az: 0.95, el: 0.03 } },
  { t: at("heart", 0.35), shot: { target: [0.1, 0.1, 0.2], dist: 4.6, az: 0.32, el: 0.08 } },
  { t: at("fourMinutes", 0.1), shot: { target: [0.1, 0.25, 0.2], dist: 5.0, az: 0.18, el: 0.06 } },
  { t: at("brain", 0.1), shot: { target: [0, 3.42, 0.02], dist: 3.5, az: 0.5, el: 0.16 } },
  { t: SECTIONS.stage2.start, shot: { target: [0, 3.38, 0.02], dist: 3.2, az: 0.62, el: 0.14 } },
  // Stage 2 – trapped air & thrust
  { t: at("liter", 0.1), shot: { target: [0, 0.35, 0], dist: 5.8, az: -0.5, el: 0.08 } },
  { t: at("fist", -0.7), shot: { target: [0, 0.2, 0], dist: 5.6, az: -0.36, el: 0.06 } },
  { t: at("fist", 0.35), shot: { target: [0, -1.05, 0.6], dist: 6.0, az: 1.22, el: 0.06 } },
  { t: at("slams", 0.25), shot: { target: [0, -0.9, 0.5], dist: 5.2, az: 1.12, el: 0.05 } },
  // Stage 3 – squeeze, blast, launch
  { t: at("squeezed", 0.2), shot: { target: [0, -0.2, 0.2], dist: 6.0, az: 0.75, el: 0.06 } },
  { t: at("blasts"), shot: { target: [0, 0.6, 0.1], dist: 5.4, az: 0.78, el: 0.05 } },
  { t: at("launching"), shot: { target: [0, 2.3, 0.15], dist: 4.8, az: 1.0, el: 0.04 } },
  { t: at("cork", 0.2), shot: { target: [0, 3.0, 0.7], dist: 5.6, az: 0.72, el: 0.1 } },
  // Twist – pull back, then glide into the frame-0 shot for a seamless loop
  { t: SECTIONS.twist.start + 0.9, shot: { target: [0, 0.75, 0], dist: 9.6, az: 0.28, el: 0.12 } },
  { t: DURATION_SECONDS, shot: HOOK },
];

const KEYS = keys();

const mixShot = (a: Shot, b: Shot, k: number): Shot => ({
  target: [lerp(a.target[0], b.target[0], k), lerp(a.target[1], b.target[1], k), lerp(a.target[2], b.target[2], k)],
  dist: lerp(a.dist, b.dist, k),
  az: lerp(a.az, b.az, k),
  el: lerp(a.el, b.el, k),
});

export type CameraState = {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
};

export const getCamera = (frame: number): CameraState => {
  const t = frame / FPS;
  let shot = KEYS[KEYS.length - 1].shot;
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i];
    const b = KEYS[i + 1];
    if (t >= a.t && t < b.t) {
      shot = mixShot(a.shot, b.shot, ramp(t, a.t, b.t, a.ease));
      break;
    }
  }

  // Constant slow orbital drift (loop-safe ω) + breathing-scale vertical bob
  const az = shot.az + 0.16 * Math.sin(frame * DRIFT_OMEGA);
  const el = shot.el + 0.035 * Math.sin(frame * DRIFT_OMEGA * 2 + 0.6);
  const dist = shot.dist * (1 + 0.015 * Math.sin(frame * DRIFT_OMEGA * 3));

  const target = new THREE.Vector3(...shot.target);
  const position = new THREE.Vector3(
    target.x + dist * Math.cos(el) * Math.sin(az),
    target.y + dist * Math.sin(el),
    target.z + dist * Math.cos(el) * Math.cos(az),
  );

  // Deterministic impact shake (seeded noise, decays)
  const { shake } = getState(frame);
  if (shake > 0.001) {
    const j = (s: string) => (random(`${s}-${frame}`) - 0.5) * 2 * shake;
    position.add(new THREE.Vector3(j("x"), j("y"), j("z") * 0.5));
    target.add(new THREE.Vector3(j("tx") * 0.5, j("ty") * 0.5, 0));
  }

  const punch = Math.max(0, 1 - Math.abs(t - cue("slams")) / 0.35) * 2.5;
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
