/**
 * World layout for the EpiPen Short.
 *
 *  - Airway set at the origin: windpipe along +y inside a translucent neck.
 *  - Thigh set at T (9 units below): horizontal muscle block along x.
 *  - WAVE_PATH: the vessel the epinephrine travels along, thigh → neck.
 *
 * Lathe convention used everywhere: x = r·sin φ, z = r·cos φ (φ = 0 faces +z).
 */
import * as THREE from "three";

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/* ================================================================ airway set */

export const TRACHEA = { yBot: -2.7, yTop: 3.3, rIn: 0.47, rOut: 0.62, ySwell: 1.0, wSwell: 0.62 };

/**
 * Cut-away: the front half of the windpipe is sliced off along the plane z = 0 (centre C = front, half-width
 * H = 90°), so both cut faces lie in one plane and show the lumen's hourglass profile. The static wall and
 * cartilage keep it open; the mucosa can seal it while the camera is inside the tube.
 */
export const WEDGE_C = 0;
export const WEDGE_H = Math.PI / 2;
export const WEDGE = { from: WEDGE_C - WEDGE_H, to: WEDGE_C + WEDGE_H };
export const ARC_START = WEDGE.to;
export const ARC_LEN = Math.PI * 2 - (WEDGE.to - WEDGE.from);
/** Mucosa arc for a wedge opening w ∈ [0, 1] (0 = sealed tube while the camera is inside it). */
export const mucosaArc = (w: number) => ({ start: WEDGE_C + WEDGE_H * w, len: Math.PI * 2 - 2 * WEDGE_H * w });

export const swellProfile = (y: number) => Math.exp(-(((y - TRACHEA.ySwell) / TRACHEA.wSwell) ** 2));

/**
 * Inner (mucosa) radius. S = closure: 0 = open … 0.9 = almost shut.
 * Lumpy, slowly writhing tissue so the closure reads as swollen flesh, not a clean hourglass.
 */
export const lumenRadius = (y: number, phi: number, S: number, t: number) => {
  const g = swellProfile(y);
  const lumps = 0.5 + 0.3 * Math.sin(phi * 3 + y * 2.1 + t * 0.9) + 0.2 * Math.sin(phi * 5 - y * 3.3 + 1.7 - t * 1.3);
  const folds = 0.012 * Math.sin(phi * 14 + y * 0.6);
  return TRACHEA.rIn * (1 - S * g * (0.78 + 0.22 * lumps)) + folds * (1 - 0.6 * S * g);
};

export const NECK = { axisZ: -0.45, zScale: 0.92, yBot: -3.3, yTop: 4.1 };
export const VESSEL = { x: 0.98, z: -0.3, r: 0.13, yBot: -2.6, yTop: 3.8 };
export const SPINE_Z = -1.3;

/** Branches from the neck vessels that wrap the windpipe – the histamine leaks out of these. */
export const CAPILLARIES: THREE.CatmullRomCurve3[] = (() => {
  const out: THREE.CatmullRomCurve3[] = [];
  const rV = Math.hypot(VESSEL.x, VESSEL.z);
  const arc = (a0: number, a1: number, y0: number, k: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      const a = lerp(a0, a1, u);
      const r = lerp(rV, 0.69, Math.min(1, u * 1.7));
      pts.push(v3(r * Math.sin(a), y0 + 0.22 * u + 0.05 * Math.sin(k * 1.7 + u * 3), r * Math.cos(a)));
    }
    out.push(new THREE.CatmullRomCurve3(pts));
  };
  [0.1, 0.5, 0.9, 1.3, 1.7].forEach((y, k) => {
    // alternate: hug the cut edge (visible in cross-section) / wrap toward the back
    const wrap = k % 2 === 0 ? 0.22 : 0.8;
    arc(Math.atan2(-VESSEL.x, VESSEL.z), -(Math.PI / 2 + wrap), y, k);
    arc(Math.atan2(VESSEL.x, VESSEL.z), Math.PI / 2 + wrap, y + 0.1, k + 3);
  });
  return out;
})();

/* ================================================================ thigh set */

export const T = v3(0, -9, 0);
export const THIGH = { half: 2.2, rSkin: 1.3, rFat: 1.22, rMuscle: 1.03, rBone: 0.32 };
/** Injection site (thigh-local x) – on the cut plane, textbook-cutaway style – and needle depth. */
export const INJ_X = 2.2;
/** Things drawn "on" the cross-section sit this far in front of it. */
export const FACE_X = INJ_X + 0.035;
export const NEEDLE_LEN = 0.78;
export const VEIN = { y: -0.42, z: 0.52, r: 0.075 };
/** Where the drug pools: at the needle tip, inside the muscle (thigh-local). */
export const BOLUS_C = v3(INJ_X, THIGH.rSkin - NEEDLE_LEN, 0);

/** Polar helper on the cross-section plane (thigh-local): angle measured from +y toward +z. */
const onFace = (r: number, th: number, x = FACE_X - 0.01) => v3(x, r * Math.cos(th), r * Math.sin(th));
export const VEIN_TH = Math.atan2(VEIN.z, VEIN.y);
export const VEIN_R = Math.hypot(VEIN.y, VEIN.z);

/** Capillaries on the cross-section that carry the drug from the pool into the vein, arcing around the femur. */
export const THIGH_CAPS: THREE.CatmullRomCurve3[] = [-2, -1, 0, 1, 2].map((k) => {
  const rB = Math.hypot(BOLUS_C.y, BOLUS_C.z) + 0.06 * k;
  const thB = Math.atan2(BOLUS_C.z, BOLUS_C.y) + 0.09 * k; // fan out around the pool
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const th = lerp(thB, VEIN_TH, u) + 0.05 * Math.sin(u * Math.PI * 3 + k);
    const r = lerp(rB, VEIN_R, u) + 0.1 * Math.sin(Math.PI * u) * (1 + 0.3 * k);
    pts.push(onFace(r, th));
  }
  return new THREE.CatmullRomCurve3(pts);
});

/** The epinephrine's route: thigh vein → up the body → right neck vessel (world space). */
export const WAVE_PATH = new THREE.CatmullRomCurve3(
  [
    T.clone().add(v3(FACE_X - 0.02, VEIN.y, VEIN.z)),
    T.clone().add(v3(1.1, VEIN.y, VEIN.z)),
    T.clone().add(v3(0, VEIN.y, VEIN.z)),
    T.clone().add(v3(-2.2, VEIN.y, VEIN.z)),
    T.clone().add(v3(-3.0, 0.3, 0.4)),
    v3(-3.15, -6.9, 0.25),
    v3(-2.3, -5.1, 0.05),
    v3(-0.6, -3.95, -0.15),
    v3(VESSEL.x, -3.05, VESSEL.z),
    v3(VESSEL.x, VESSEL.yBot, VESSEL.z),
  ],
  false,
  "centripetal",
);

export const NECK_FILL = { y0: VESSEL.yBot, y1: 2.7 };

/** epi ∈ [0, 2]: 0→1 along WAVE_PATH, 1→2 climbing the right neck vessel. */
export const epiPoint = (epi: number): THREE.Vector3 => {
  if (epi <= 1) return WAVE_PATH.getPointAt(clamp01(epi));
  return v3(VESSEL.x, lerp(NECK_FILL.y0, NECK_FILL.y1, clamp01(epi - 1)), VESSEL.z);
};

/** World y of the cyan fill inside a neck vessel for a given epi progress. */
export const neckFillY = (epi: number) => (epi <= 1 ? NECK_FILL.y0 - 0.6 : lerp(NECK_FILL.y0, NECK_FILL.y1, clamp01(epi - 1)));
