/**
 * Shared world-space landmarks & curves (pure – no React).
 * Coordinates: Y up, body faces +Z, origin ≈ mid-chest. 1 unit ≈ 10 cm.
 */
import * as THREE from "three";
import { AnimState } from "../state";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const P = {
  outside: v(0, 3.14, 1.45),
  lips: v(0, 3.12, 0.6),
  oral: v(0, 3.12, 0.3),
  pharynx: v(0, 3.0, 0.02),
  throat: v(0, 2.76, -0.02),
  larynx: v(0, 2.45, 0.06),
  tracheaMid: v(0, 1.75, 0.06),
  carina: v(0, 0.98, 0.03),
  heart: v(0.12, -0.16, 0.16),
  brain: v(0, 3.62, -0.02),
  domeTop: v(0, -0.72, 0),
};

export const LUNG = {
  center: (side: -1 | 1) => v(0.6 * side, 0.15, -0.02),
  apex: (side: -1 | 1) => v(0.6 * side, 1.23, -0.02),
  hilum: (side: -1 | 1) => v(0.37 * side, 0.55, 0.0),
  bronchusMid: (side: -1 | 1) => v(0.21 * side, 0.8, 0.02),
};

/** Diaphragm dome: sphere cap scaled (1.3, 0.75, 0.8) centred at y = -1.47. */
export const DOME = { cx: 0, cy: -1.47, sx: 1.3, sy: 0.75, sz: 0.8, rimY: -1.03 };
export const domeHeight = (x: number, z: number, lift = 0) => {
  const q = 1 - (x / DOME.sx) ** 2 - (z / DOME.sz) ** 2;
  return Math.max(DOME.rimY, DOME.cy + DOME.sy * Math.sqrt(Math.max(0, q))) + lift;
};

const curve = (pts: THREE.Vector3[]) => new THREE.CatmullRomCurve3(pts, false, "centripetal");

/** Visible airway tube: lips → carina. */
export const AIRWAY = curve([P.lips, P.oral, P.pharynx, P.throat, P.larynx, P.tracheaMid, P.carina]);

/** Bronchus tubes: carina → hilum. */
export const BRONCHUS = (side: -1 | 1) => curve([P.carina, LUNG.bronchusMid(side), LUNG.hilum(side)]);

/** Full air path for particles: outside the mouth → deep in one lung. */
export const AIR_PATH = (side: -1 | 1) =>
  curve([
    P.outside,
    P.lips,
    P.oral,
    P.pharynx,
    P.throat,
    P.larynx,
    P.tracheaMid,
    P.carina,
    LUNG.bronchusMid(side),
    LUNG.hilum(side),
    LUNG.center(side),
  ]);

export const AIR_PATHS = { L: AIR_PATH(-1), R: AIR_PATH(1) };

/** Food path: in front of the mouth → wedged at the larynx (u = 1). */
export const FOOD_PATH = curve([v(0, 3.2, 1.25), P.lips, P.oral, P.pharynx, P.throat, P.larynx]);

/** Arc-length parameter of the lips on FOOD_PATH. */
export const FOOD_U_LIPS = (() => {
  const total = FOOD_PATH.getLength();
  const lens = FOOD_PATH.getLengths(400);
  const pts = FOOD_PATH.getSpacedPoints(400);
  let best = 0;
  let bestD = Infinity;
  pts.forEach((p, i) => {
    const d = p.distanceTo(P.lips);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return lens[Math.min(best, lens.length - 1)] / total;
})();

/** Same, on the full air path (where blast particles pile up under the food). */
export const AIR_U_LARYNX = (() => {
  const c = AIR_PATHS.L;
  const pts = c.getSpacedPoints(600);
  let best = 0;
  let bestD = Infinity;
  pts.forEach((p, i) => {
    const d = p.distanceTo(P.larynx);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best / 600;
})();

const FOOD_VEL = v(1.45, 2.3, 1.95);
const GRAVITY = -5.5;

export const foodPosition = (s: AnimState): THREE.Vector3 => {
  if (s.foodFlight < 0) return FOOD_PATH.getPointAt(Math.min(1, Math.max(0, s.foodU)));
  const tau = s.foodFlight;
  return P.lips
    .clone()
    .addScaledVector(FOOD_VEL, tau)
    .add(v(0, 0.5 * GRAVITY * tau * tau, 0));
};

export const foodRotation = (s: AnimState): [number, number, number] => {
  const tau = Math.max(0, s.foodFlight);
  return [0.4 + tau * 7, 0.8 + tau * 5, 0.2 + tau * 3];
};
