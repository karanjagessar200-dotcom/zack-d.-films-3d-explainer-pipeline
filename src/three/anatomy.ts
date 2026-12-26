/**
 * Procedural, smooth-normal anatomy geometry for the EpiPen Short.
 * Every "random" value comes from Remotion's seeded random(), so geometry is identical on every worker.
 */
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ARC_LEN, ARC_START, lumenRadius, NECK, SPINE_Z, swellProfile, THIGH, TRACHEA, VESSEL, WEDGE } from "./paths";

const V = (x: number, y: number) => new THREE.Vector2(x, y);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smoothstep = THREE.MathUtils.smoothstep;

/** Lathe seams duplicate vertices; merge so surfaces stay watertight & smooth. */
const smoothLathe = (pts: THREE.Vector2[], segments: number) => {
  const g = new THREE.LatheGeometry(pts, segments);
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  return merged;
};

/** White RGBA vertex colours + a `fade` attribute that dissolve the open ends of a shell. */
const addFade = (g: THREE.BufferGeometry, axis: "x" | "y", lo: number, hi: number, soft: number, fadeLo = true, fadeHi = true) => {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 4);
  const fade = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const c = axis === "x" ? pos.getX(i) : pos.getY(i);
    const a = (fadeLo ? smoothstep(c, lo, lo + soft) : 1) * (fadeHi ? 1 - smoothstep(c, hi - soft, hi) : 1);
    col.set([1, 1, 1, a], i * 4);
    fade[i] = a;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 4));
  g.setAttribute("fade", new THREE.BufferAttribute(fade, 1));
  return g;
};

/* ================================================================== neck */

/**
 * Cut a soft window into the skin where the camera looks (medical-illustration convention): the skin stays as
 * a rim on the silhouette but no longer veils the windpipe. Angles are measured around the neck's own axis.
 */
const addWindow = (g: THREE.BufferGeometry, phiC: number, half: number, soft: number, yLo: number, yHi: number, ySoft: number, floor: number) => {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = g.attributes.color as THREE.BufferAttribute;
  const fade = g.attributes.fade as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const phi = Math.atan2(pos.getX(i), (pos.getZ(i) - NECK.axisZ) / NECK.zScale);
    const d = Math.abs(Math.atan2(Math.sin(phi - phiC), Math.cos(phi - phiC)));
    const y = pos.getY(i);
    const inside = (1 - smoothstep(d, half, half + soft)) * smoothstep(y, yLo, yLo + ySoft) * (1 - smoothstep(y, yHi - ySoft, yHi));
    const k = 1 - (1 - floor) * inside;
    fade.setX(i, fade.getX(i) * k);
    col.setW(i, col.getW(i) * k);
  }
  return g;
};

export const neckGeometry = () => {
  const prof = new THREE.SplineCurve([
    V(2.3, NECK.yBot),
    V(1.95, -2.7),
    V(1.7, -2.0),
    V(1.6, -1.0),
    V(1.56, 0.2),
    V(1.58, 1.4),
    V(1.66, 2.4),
    V(1.85, 3.3),
    V(2.05, NECK.yTop),
  ]).getPoints(70);
  const g = smoothLathe(prof, 96);
  g.scale(1, 1, NECK.zScale);
  g.translate(0, 0, NECK.axisZ);
  return addWindow(addFade(g, "y", NECK.yBot, NECK.yTop, 1.1), 0.4, 0.85, 0.5, -2.4, 3.6, 0.9, 0.12);
};

export const spineGeometry = () => {
  const parts: THREE.BufferGeometry[] = [];
  for (let y = NECK.yBot + 0.15; y < NECK.yTop - 0.1; y += 0.62) {
    const body = new THREE.CylinderGeometry(0.36, 0.38, 0.42, 28);
    body.translate(0, y, SPINE_Z);
    const spinous = new THREE.BoxGeometry(0.14, 0.16, 0.42);
    spinous.translate(0, y - 0.06, SPINE_Z - 0.5);
    const transverse = new THREE.BoxGeometry(1.0, 0.1, 0.14);
    transverse.translate(0, y, SPINE_Z - 0.22);
    parts.push(body, spinous, transverse);
  }
  return addFade(mergeGeometries(parts)!, "y", NECK.yBot, NECK.yTop, 1.1);
};

export const discGeometry = () => {
  const parts: THREE.BufferGeometry[] = [];
  for (let y = NECK.yBot + 0.46; y < NECK.yTop - 0.1; y += 0.62) {
    const d = new THREE.CylinderGeometry(0.35, 0.35, 0.16, 28);
    d.translate(0, y, SPINE_Z);
    parts.push(d);
  }
  return addFade(mergeGeometries(parts)!, "y", NECK.yBot, NECK.yTop, 1.1);
};

/* ================================================================== windpipe */

export const RING_STEP = 0.27;

/** Translucent outer wall, open on the cut-away wedge, with faint ridges over each cartilage. */
export const tracheaWallGeometry = () => {
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 160; i++) {
    const y = lerp(TRACHEA.yBot, TRACHEA.yTop, i / 160);
    prof.push(V(TRACHEA.rOut + 0.014 * Math.cos(((y - TRACHEA.yBot - 0.3) * 2 * Math.PI) / RING_STEP), y));
  }
  const g = new THREE.LatheGeometry(prof, 72, ARC_START, ARC_LEN);
  return addFade(g, "y", TRACHEA.yBot, TRACHEA.yTop, 0.7);
};

/** C-shaped cartilage bands: open at the back (trachealis muscle) and skipping the cut-away. */
export const cartilageGeometry = () => {
  const parts: THREE.BufferGeometry[] = [];
  const gap = 0.62;
  const arcs: [number, number][] = [
    [WEDGE.to + 0.05, Math.PI - gap],
    [Math.PI + gap, Math.PI * 2 + WEDGE.from - 0.05],
  ];
  for (let y = TRACHEA.yBot + 0.3; y < TRACHEA.yTop - 0.15; y += RING_STEP) {
    for (const [a, b] of arcs) {
      const g = new THREE.TorusGeometry(0.585, 0.036, 8, 36, b - a);
      g.rotateX(Math.PI / 2); // into the XZ plane: arc u ∈ [0, A] ↔ φ ∈ [π/2 − A, π/2]
      g.rotateY(b - Math.PI / 2); // shift to φ ∈ [a, b]
      g.scale(1, 1.4, 1); // flat bands, not wires
      g.translate(0, y, 0);
      parts.push(g);
    }
  }
  return addFade(mergeGeometries(parts)!, "y", TRACHEA.yBot, TRACHEA.yTop, 0.7);
};

/* ---------------------------------------------------- mucosa (rebuilt every frame) */

export const MUC = { ny: 120, np: 72 };
export const createMucosaGeometry = () => {
  const { ny, np } = MUC;
  const n = (ny + 1) * (np + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  g.setAttribute("aGlow", new THREE.BufferAttribute(new Float32Array(n), 1));
  const idx: number[] = [];
  for (let i = 0; i < ny; i++) {
    for (let j = 0; j < np; j++) {
      const a = i * (np + 1) + j;
      const b = a + 1;
      const c = a + np + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  g.setIndex(idx);
  return g;
};

const HEALTHY = new THREE.Color("#F4A3B4");
const INFLAMED = new THREE.Color("#E0263A");
const MUSCLE_BAND = new THREE.Color("#9F1239");
const AMBER = new THREE.Color("#FB923C");

export type MucosaParams = {
  S: number;
  t: number;
  inflame: number;
  relax: number;
  histamine: number;
  beat: number;
  arcStart: number;
  arcLen: number;
};

const RIDGE = new THREE.Color("#C9707F");
/** 1 on a cartilage ring, 0 between rings – the lining shows faint ring ridges. */
const ringRidge = (y: number) => 0.5 + 0.5 * Math.cos(((y - TRACHEA.yBot - 0.3) * 2 * Math.PI) / RING_STEP);

const tmp = new THREE.Color();

/** Inner lining: bulges inward around the swelling, glows hottest where it is thickest. */
export const updateMucosa = (g: THREE.BufferGeometry, p: MucosaParams) => {
  const { ny, np } = MUC;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = g.attributes.color as THREE.BufferAttribute;
  const glow = g.attributes.aGlow as THREE.BufferAttribute;
  let k = 0;
  for (let i = 0; i <= ny; i++) {
    const y = lerp(TRACHEA.yBot, TRACHEA.yTop, i / ny);
    const sw = swellProfile(y);
    const end = smoothstep(y, TRACHEA.yBot, TRACHEA.yBot + 0.7) * (1 - smoothstep(y, TRACHEA.yTop - 0.7, TRACHEA.yTop));
    const ridge = ringRidge(y);
    // smooth muscle between the rings: darker while constricted, fading as it relaxes
    const band = (1 - ridge) * (1 - p.relax) * (0.25 + 0.75 * p.inflame);
    for (let j = 0; j <= np; j++) {
      const phi = p.arcStart + (p.arcLen * j) / np;
      const r = lumenRadius(y, phi, p.S, p.t) + 0.008 * ridge * (1 - sw * p.S);
      pos.setXYZ(k, r * Math.sin(phi), y, r * Math.cos(phi));
      const heat = p.inflame * (0.3 + 0.7 * sw);
      // histamine "hot spots" pulsing in the swollen tissue
      const spot = Math.pow(0.5 + 0.5 * Math.sin(phi * 7 + y * 9 + p.t * 2.2), 6) * sw * p.histamine;
      tmp.copy(HEALTHY).lerp(RIDGE, 0.18 * (1 - ridge)).lerp(INFLAMED, Math.min(1, heat * 1.15)).lerp(MUSCLE_BAND, band * 0.12).lerp(AMBER, spot * 0.45);
      col.setXYZW(k, tmp.r, tmp.g, tmp.b, end);
      glow.setX(k, heat * (0.55 + 0.45 * p.beat) * (0.35 + 0.65 * sw) + spot * 0.8);
      k++;
    }
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  glow.needsUpdate = true;
  g.computeVertexNormals();
  if (p.arcLen > Math.PI * 2 - 1e-3) {
    // sealed tube: weld the seam's normals so no shading line shows
    const nor = g.attributes.normal as THREE.BufferAttribute;
    const n = new THREE.Vector3();
    for (let i = 0; i <= ny; i++) {
      const a = i * (np + 1);
      const b = a + np;
      n.set(nor.getX(a) + nor.getX(b), nor.getY(a) + nor.getY(b), nor.getZ(a) + nor.getZ(b)).normalize();
      nor.setXYZ(a, n.x, n.y, n.z);
      nor.setXYZ(b, n.x, n.y, n.z);
    }
  }
  g.computeBoundingSphere();
};

/* ---------------------------------------------------- cut faces of the wall */

/** 4 vertices across the wall: lumen surface, swollen tissue, cartilage band, outer adventitia. */
const RIB_COLS = 4;

export const createRibbonGeometry = () => {
  const { ny } = MUC;
  const n = (ny + 1) * RIB_COLS;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  const idx: number[] = [];
  for (let i = 0; i < ny; i++) {
    for (let c = 0; c < RIB_COLS - 1; c++) {
      const a = i * RIB_COLS + c;
      const b = a + 1;
      const d = a + RIB_COLS;
      const e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  g.setIndex(idx);
  return g;
};

const SUBMUCOSA = new THREE.Color("#F7B8C4");
const CARTILAGE = new THREE.Color("#E6EEF8");
const ADVENTITIA = new THREE.Color("#F2C9D2");

export const updateRibbon = (g: THREE.BufferGeometry, phi: number, p: MucosaParams) => {
  const { ny } = MUC;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = g.attributes.color as THREE.BufferAttribute;
  const sx = Math.sin(phi);
  const cz = Math.cos(phi);
  for (let i = 0; i <= ny; i++) {
    const y = lerp(TRACHEA.yBot, TRACHEA.yTop, i / ny);
    const end = smoothstep(y, TRACHEA.yBot, TRACHEA.yBot + 0.7) * (1 - smoothstep(y, TRACHEA.yTop - 0.7, TRACHEA.yTop));
    const rIn = lumenRadius(y, phi, p.S, p.t);
    const radii = [rIn, (rIn + 0.53) / 2, 0.545, TRACHEA.rOut];
    const heat = p.inflame * (0.3 + 0.7 * swellProfile(y));
    const ringPhase = ((y - TRACHEA.yBot - 0.3) / RING_STEP) % 1;
    const onRing = Math.exp(-(((ringPhase > 0.5 ? ringPhase - 1 : ringPhase) / 0.16) ** 2));
    for (let c = 0; c < RIB_COLS; c++) {
      const r = radii[c];
      pos.setXYZ(i * RIB_COLS + c, r * sx, y, r * cz);
      if (c === 0) tmp.copy(HEALTHY).lerp(INFLAMED, Math.min(1, heat * 1.2));
      else if (c === 1) tmp.copy(SUBMUCOSA).lerp(INFLAMED, heat * 0.85);
      else if (c === 2) tmp.copy(SUBMUCOSA).lerp(CARTILAGE, onRing);
      else tmp.copy(ADVENTITIA).lerp(CARTILAGE, onRing * 0.6);
      col.setXYZW(i * RIB_COLS + c, tmp.r, tmp.g, tmp.b, end);
    }
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  g.computeVertexNormals(); // planar strip: normals follow the winding, so double-sided lighting stays correct
  g.computeBoundingSphere();
};

/* ================================================================== vessels */

/** Vertical neck vessel centred on its own axis (the group sets x/z so it can dilate in place). */
export const neckVesselGeometry = (seed: number) => {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const y = lerp(VESSEL.yBot, VESSEL.yTop, i / 8);
    pts.push(new THREE.Vector3(0.05 * Math.sin(i * 1.3 + seed), y, 0.04 * Math.cos(i * 0.9 + seed)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, VESSEL.r, 18, false);
};

export const tubesGeometry = (curves: THREE.Curve<THREE.Vector3>[], radius: number, segs = 40) =>
  mergeGeometries(curves.map((c) => new THREE.TubeGeometry(c, segs, radius, 8, false)))!;

/* ================================================================== thigh */

const alongX = (g: THREE.BufferGeometry) => {
  g.rotateZ(-Math.PI / 2); // cylinder axis y → +x
  return g;
};

/** Open cylinder along x that dissolves toward the hip (-x); the +x end is capped by the cut face. */
export const thighLayerGeometry = (r: number, radial = 96) =>
  addFade(alongX(new THREE.CylinderGeometry(r, r, THIGH.half * 2, radial, 24, true)), "x", -THIGH.half, THIGH.half, 1.5, true, false);

export const thighCutGeometry = () => {
  const g = new THREE.CircleGeometry(THIGH.rSkin, 128);
  g.rotateY(Math.PI / 2); // faces +x; local x ↔ -z (matches the texture mapping)
  g.translate(THIGH.half + 0.001, 0, 0);
  return g;
};

/** Compression spring, unit height (scaled in y as it extends). */
export const coilGeometry = () => {
  class Helix extends THREE.Curve<THREE.Vector3> {
    constructor() {
      super();
    }
    getPoint(u: number, target = new THREE.Vector3()) {
      const a = u * Math.PI * 2 * 9;
      return target.set(0.105 * Math.cos(a), u, 0.105 * Math.sin(a));
    }
  }
  return new THREE.TubeGeometry(new Helix(), 360, 0.016, 6, false);
};
