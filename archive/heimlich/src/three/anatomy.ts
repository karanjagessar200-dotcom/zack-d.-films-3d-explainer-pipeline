/**
 * Procedural, smooth-normal anatomy geometry. Every "random" value comes from
 * Remotion's seeded random(), so geometry is identical on every render worker.
 */
import * as THREE from "three";
import { random } from "remotion";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { domeHeight, LUNG, DOME } from "./paths";

const V = (x: number, y: number) => new THREE.Vector2(x, y);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Smooth deterministic pseudo-noise (sum of sines) in [-1, 1]. */
const organicNoise = (p: THREE.Vector3, f: number, seed: number) =>
  (Math.sin(p.x * f + seed) * Math.sin(p.y * f * 1.3 + seed * 1.7) * Math.sin(p.z * f * 0.9 + seed * 0.3) +
    0.5 * Math.sin(p.x * f * 2.1 + p.z * f * 1.7 + seed * 2.3) * Math.sin(p.y * f * 1.9 + seed)) /
  1.5;

const displace = (g: THREE.BufferGeometry, fn: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Vector3) => {
  g.computeVertexNormals();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const out = fn(p.clone(), n.clone());
    pos.setXYZ(i, out.x, out.y, out.z);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
};

/** Lathe seams duplicate vertices; merge so displaced surfaces stay watertight & smooth. */
const smoothLathe = (pts: THREE.Vector2[], segments: number) => {
  const g = new THREE.LatheGeometry(pts, segments);
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  return merged;
};

/* ------------------------------------------------------------------ body shell */

export const torsoGeometry = () => {
  const profile = [
    V(0.0, -2.75),
    V(0.88, -2.72),
    V(0.97, -2.55),
    V(0.95, -2.0),
    V(1.04, -1.4),
    V(1.15, -0.6),
    V(1.19, 0.2),
    V(1.18, 0.95),
    V(1.2, 1.5),
    V(1.17, 1.78),
    V(1.02, 1.97),
    V(0.66, 2.1),
    V(0.4, 2.19),
    V(0.33, 2.34),
    V(0.31, 2.7),
    V(0.3, 2.95),
  ];
  const g = smoothLathe(profile, 72);
  g.scale(1, 1, 0.62);
  g.computeVertexNormals();
  return g;
};

export const shoulderGeometry = (side: -1 | 1) => {
  const g = new THREE.CapsuleGeometry(0.27, 1.95, 10, 28);
  g.rotateZ(side * 0.06);
  g.translate(side * 1.43, 0.55, -0.02);
  return g;
};

export const headGeometry = () => {
  const skull = new THREE.SphereGeometry(0.6, 48, 32);
  skull.scale(0.84, 1.02, 0.94);
  skull.translate(0, 3.48, 0.02);
  const jaw = new THREE.SphereGeometry(0.42, 40, 24);
  jaw.scale(0.95, 0.74, 1.0);
  jaw.translate(0, 3.08, 0.2);
  const nose = new THREE.ConeGeometry(0.085, 0.24, 20);
  nose.rotateX(Math.PI / 2 + 0.35);
  nose.translate(0, 3.4, 0.62);
  return [skull, jaw, nose];
};

/* ------------------------------------------------------------------ skeleton */

export const ribsGeometry = () => {
  const parts: THREE.BufferGeometry[] = [];
  const count = 10;
  for (let i = 0; i < count; i++) {
    const y = 1.62 - i * 0.205;
    const k = i / (count - 1);
    const rx = 0.78 + 0.34 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) - 0.06 * k * k;
    const rz = rx * 0.6;
    const floating = i >= 8;
    const end = floating ? 0.15 : Math.PI / 2 - 0.2;
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      const steps = 22;
      const start = -Math.PI / 2 + 0.16;
      for (let s = 0; s <= steps; s++) {
        const th = start + ((end - start) * s) / steps;
        const along = (th - start) / (Math.PI - 0.36);
        pts.push(v3(side * rx * Math.cos(th), y - 0.82 * Math.pow(along, 1.25) + 0.1 * Math.sin(along * Math.PI), rz * Math.sin(th)));
      }
      parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.028 - 0.006 * k, 7, false));
    }
  }
  // sternum
  const sternum = new RoundedBoxGeometry(0.16, 1.25, 0.05, 3, 0.025);
  sternum.translate(0, 0.62, 0.68);
  parts.push(sternum.toNonIndexed());
  // clavicles
  for (const side of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([v3(side * 0.12, 1.82, 0.42), v3(side * 0.6, 1.92, 0.36), v3(side * 1.05, 1.9, 0.12)]);
    parts.push(new THREE.TubeGeometry(c, 20, 0.04, 8, false));
  }
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
};

export const spineGeometry = () => {
  const parts: THREE.BufferGeometry[] = [];
  for (let y = -2.55; y <= 2.85; y += 0.165) {
    const neck = y > 2.0;
    const r = neck ? 0.085 : 0.11;
    const g = new THREE.CylinderGeometry(r, r * 1.05, 0.11, 14, 1);
    const z = neck ? -0.12 - (y - 2.0) * 0.05 : -0.6 + 0.05 * Math.cos(y * 0.9);
    g.translate(0, y, z);
    parts.push(g.toNonIndexed());
    const spike = new THREE.BoxGeometry(0.04, 0.05, 0.12);
    spike.translate(0, y - 0.02, z - 0.11);
    parts.push(spike.toNonIndexed());
  }
  return mergeGeometries(parts)!;
};

/* ------------------------------------------------------------------ airway */

export const tracheaRingsGeometry = (curve: THREE.Curve<THREE.Vector3>) => {
  const parts: THREE.BufferGeometry[] = [];
  // rings only along the true trachea (larynx → carina)
  for (let u = 0.53; u <= 0.97; u += 0.036) {
    const p = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    const ring = new THREE.TorusGeometry(0.122, 0.013, 6, 28, Math.PI * 1.6);
    ring.rotateZ(Math.PI * 0.67 + Math.PI); // open (muscular) side faces the back
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), tan.clone().normalize());
    ring.applyQuaternion(q);
    ring.translate(p.x, p.y, p.z);
    parts.push(ring.toNonIndexed());
  }
  // larynx ("Adam's apple") shield
  const shield = new THREE.SphereGeometry(0.16, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.42);
  shield.scale(1.05, 0.9, 0.7);
  shield.rotateX(Math.PI / 2);
  const lp = curve.getPointAt(0.47);
  shield.translate(lp.x, lp.y, lp.z + 0.02);
  parts.push(shield.toNonIndexed());
  return mergeGeometries(parts)!;
};

/* ------------------------------------------------------------------ lungs */

/** Lung mesh in "lung-group" space: origin at the apex, so squeezing scales towards it. */
export const lungGeometry = (side: -1 | 1) => {
  const profile = [
    V(0.0, -0.74),
    V(0.25, -0.79),
    V(0.45, -0.86),
    V(0.58, -0.88),
    V(0.63, -0.74),
    V(0.63, -0.5),
    V(0.59, -0.15),
    V(0.52, 0.2),
    V(0.43, 0.5),
    V(0.32, 0.76),
    V(0.2, 0.95),
    V(0.09, 1.05),
    V(0.0, 1.08),
  ];
  const g = smoothLathe(profile, 56);
  const c = LUNG.center(side);
  const apex = LUNG.apex(side);
  const seed = side === -1 ? 3.1 : 7.4;
  displace(g, (p) => {
    // flatten the medial (heart-facing) side
    const medial = p.x * side < 0;
    let x = p.x * 0.84 * (medial ? 0.62 : 1);
    let z = p.z * 0.85;
    let y = p.y;
    // apex leans towards the midline, lateral wall bulges with the ribs
    const h = THREE.MathUtils.clamp((y + 0.8) / 1.9, 0, 1);
    x -= side * 0.1 * h * h;
    // cardiac notch on the left lung
    if (side === -1 && medial && y < 0.1 && z > 0) x *= 0.75;
    // organic lumps
    const n = organicNoise(v3(x, y, z), 5.2, seed) * 0.025;
    const len = Math.hypot(x, z) || 1;
    x += (x / len) * n;
    z += (z / len) * n;
    // conform the base onto the diaphragm dome
    const wx = x + c.x;
    const wz = z + c.z;
    const w = THREE.MathUtils.smoothstep(-y, 0.45, 0.76);
    const baseY = domeHeight(wx, wz) + 0.035 - c.y;
    y = THREE.MathUtils.lerp(y, baseY, w);
    // to apex-relative space
    return v3(x + c.x - apex.x, y + c.y - apex.y, z + c.z - apex.z);
  });
  return g;
};

/** Bronchial tree inside a lung (apex-relative space, same as lungGeometry). */
export const bronchialTreeGeometry = (side: -1 | 1) => {
  const apex = LUNG.apex(side);
  const c = LUNG.center(side);
  const start = LUNG.hilum(side).clone().sub(apex);
  const centre = c.clone().sub(apex);
  const parts: THREE.BufferGeometry[] = [];
  const inside = (p: THREE.Vector3) => {
    const d = p.clone().sub(centre);
    const rx = d.x * side < 0 ? 0.28 : 0.46; // keep branches out of the heart notch
    return (d.x / rx) ** 2 + ((d.y + 0.05) / 0.82) ** 2 + (d.z / 0.44) ** 2 < 1;
  };
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number, seed: string) => {
    let to = from.clone().addScaledVector(dir, len);
    for (let tries = 0; tries < 4 && !inside(to); tries++) {
      len *= 0.7;
      to = from.clone().addScaledVector(dir, len);
    }
    const mid = from.clone().lerp(to, 0.5).add(v3((random(seed + "mx") - 0.5) * 0.05, (random(seed + "my") - 0.5) * 0.05, 0));
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([from, mid, to]), 6, r, 6, false));
    const tip = new THREE.SphereGeometry(r, 8, 6);
    tip.translate(to.x, to.y, to.z);
    parts.push(tip);
    if (depth === 0) return;
    for (const k of [-1, 1]) {
      const axis = v3(random(seed + k + "a") - 0.5, random(seed + k + "b") - 0.5, random(seed + k + "c") - 0.5).normalize();
      const nd = dir
        .clone()
        .applyAxisAngle(axis, 0.45 + random(seed + k + "ang") * 0.35)
        .applyAxisAngle(v3(0, 0, 1), k * 0.35)
        .normalize();
      grow(to, nd, len * (0.66 + random(seed + k + "l") * 0.12), r * 0.68, depth - 1, seed + k);
    }
  };
  // three lobar bronchi: upper, middle, lower
  const lobes: [THREE.Vector3, number][] = [
    [v3(side * 0.35, 0.85, 0.05), 0.42],
    [v3(side * 0.75, -0.15, 0.2), 0.36],
    [v3(side * 0.35, -0.95, -0.05), 0.5],
  ];
  lobes.forEach(([d, l], i) => grow(start, d.normalize(), l, 0.042, 3, `tree${side}${i}`));
  return mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
};

/** Seeded points uniformly inside a lung (apex-relative). */
export const lungCloudPoints = (side: -1 | 1, n: number) => {
  const apex = LUNG.apex(side);
  const c = LUNG.center(side);
  const pts: THREE.Vector3[] = [];
  let i = 0;
  while (pts.length < n && i < n * 20) {
    i++;
    const x = (random(`cl${side}x${i}`) - 0.5) * 2;
    const y = (random(`cl${side}y${i}`) - 0.5) * 2;
    const z = (random(`cl${side}z${i}`) - 0.5) * 2;
    if (x * x + y * y + z * z > 1) continue;
    const medialShrink = x * side < 0 ? 0.55 : 0.92;
    pts.push(v3(c.x + x * 0.5 * medialShrink - apex.x, c.y + y * 0.78 - 0.04 - apex.y, c.z + z * 0.42 - apex.z));
  }
  return pts;
};

/* ------------------------------------------------------------------ organs */

export const diaphragmGeometry = () => {
  const g = new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, 0.95);
  g.scale(DOME.sx, DOME.sy, DOME.sz);
  g.translate(DOME.cx, DOME.cy, 0);
  // muscular ripples
  return displace(g, (p, n) => {
    const radial = Math.min(1, Math.hypot(p.x / DOME.sx, p.z / DOME.sz) * 1.6);
    return p.addScaledVector(n, Math.sin(Math.atan2(p.z, p.x) * 18) * 0.008 * radial * radial);
  });
};

export const heartGeometry = () => {
  // ventricles: tapered body, apex pointing down & to the patient's left (+x)
  const ven = new THREE.SphereGeometry(0.3, 48, 32);
  displace(ven, (p) => {
    const k = THREE.MathUtils.clamp((0.3 - p.y) / 0.6, 0, 1);
    const taper = 1 - 0.5 * k * k;
    const out = v3(p.x * taper * 1.05, p.y * 1.25, p.z * taper * 0.85);
    // interventricular groove
    out.addScaledVector(v3(0, 0, 1), -0.03 * Math.exp(-(((p.x - p.y * 0.2) / 0.05) ** 2)) * Math.max(0, p.z / 0.3));
    return out.applyAxisAngle(v3(0, 0, 1), 0.62).applyAxisAngle(v3(1, 0, 0), 0.2);
  });
  const parts: THREE.BufferGeometry[] = [ven.toNonIndexed()];
  for (const [x, y, z, r] of [
    [-0.15, 0.24, -0.06, 0.13],
    [0.13, 0.27, -0.12, 0.11],
  ] as const) {
    const a = new THREE.SphereGeometry(r, 24, 16);
    a.translate(x, y, z);
    parts.push(a.toNonIndexed());
  }
  // aortic arch: up, then over to the left and down behind
  const aorta = new THREE.CatmullRomCurve3([v3(-0.03, 0.2, -0.02), v3(-0.04, 0.36, -0.08), v3(0.0, 0.43, -0.2), v3(0.06, 0.36, -0.32), v3(0.07, 0.12, -0.38)]);
  parts.push(new THREE.TubeGeometry(aorta, 30, 0.048, 12, false).toNonIndexed());
  // pulmonary trunk
  const pulm = new THREE.CatmullRomCurve3([v3(0.06, 0.2, 0.14), v3(0.12, 0.36, 0.08), v3(0.2, 0.4, -0.02)]);
  parts.push(new THREE.TubeGeometry(pulm, 16, 0.045, 12, false).toNonIndexed());
  return mergeGeometries(parts)!;
};

export const brainGeometry = () => {
  const g = new THREE.SphereGeometry(0.46, 96, 64);
  return displace(g, (p, n) => {
    const gyri =
      Math.sin(p.x * 26 + Math.sin(p.y * 9) * 2) * Math.sin(p.y * 22 + Math.sin(p.z * 11) * 2) * Math.sin(p.z * 24) * 0.022;
    const fissure = Math.exp(-((p.x / 0.035) ** 2)) * 0.05 * Math.max(0, p.y + 0.15);
    const out = p.addScaledVector(n, gyri - fissure);
    return v3(out.x * 0.8, out.y * 0.76, out.z);
  });
};

export const foodGeometry = () => {
  const ico = new THREE.IcosahedronGeometry(0.17, 4);
  ico.deleteAttribute("normal");
  ico.deleteAttribute("uv");
  const g = mergeVertices(ico, 1e-4); // weld so normals are smooth, not faceted
  return displace(g, (p, n) => p.addScaledVector(n, organicNoise(p, 14, 2.2) * 0.035 + organicNoise(p, 31, 5.1) * 0.012));
};

/* ------------------------------------------------------------------ rescuer fist */

export const fistGeometry = () => {
  const parts: THREE.BufferGeometry[] = [];
  const palm = new RoundedBoxGeometry(0.5, 0.36, 0.38, 4, 0.12);
  parts.push(palm.toNonIndexed());
  for (let i = 0; i < 4; i++) {
    const k = new THREE.SphereGeometry(0.078, 16, 12);
    k.translate(-0.18 + i * 0.12, 0.08 - Math.abs(i - 1.5) * 0.015, -0.17);
    parts.push(k.toNonIndexed());
  }
  const thumb = new THREE.CapsuleGeometry(0.06, 0.24, 6, 12);
  thumb.rotateZ(Math.PI / 2);
  thumb.translate(0.0, 0.2, -0.08);
  parts.push(thumb.toNonIndexed());
  const arm = new THREE.CylinderGeometry(0.14, 0.17, 0.9, 24, 1, true);
  arm.rotateX(Math.PI / 2 - 0.35);
  arm.translate(0.02, -0.15, 0.55);
  parts.push(arm.toNonIndexed());
  return mergeGeometries(parts)!;
};
