import React, { useMemo } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { random, useCurrentFrame } from "remotion";
import { AnimState, getState } from "../state";
import { applyCamera, CameraState, getCamera } from "./camera";
import {
  BOLUS_C,
  CAPILLARIES,
  epiPoint,
  FACE_X,
  lumenRadius,
  mucosaArc,
  neckFillY,
  NEEDLE_LEN,
  T,
  THIGH,
  THIGH_CAPS,
  TRACHEA,
  v3,
  VESSEL,
  WAVE_PATH,
} from "./paths";
import {
  cartilageGeometry,
  coilGeometry,
  createMucosaGeometry,
  createRibbonGeometry,
  discGeometry,
  MucosaParams,
  neckGeometry,
  neckVesselGeometry,
  spineGeometry,
  thighCutGeometry,
  thighLayerGeometry,
  tracheaWallGeometry,
  tubesGeometry,
  updateMucosa,
  updateRibbon,
} from "./anatomy";
import {
  COLORS,
  getGlowTexture,
  getMuscleTexture,
  getRingTexture,
  getThighCutTexture,
  makeFillVesselMaterial,
  makeFresnel,
  makePathMaterial,
  makePointsMaterial,
  makeShell,
  withVertexGlow,
} from "./materials";
import { clamp01 } from "../timeline";

const tmpColor = new THREE.Color();
const CAP_RED = new THREE.Color("#7F1D1D");
const CAP_BLUE = new THREE.Color("#0B3B5B");
const mixColor = (a: THREE.Color, b: THREE.Color, k: number) => tmpColor.copy(a).lerp(b, clamp01(k)).clone();
const frac = (x: number) => x - Math.floor(x);
const smoothstep = THREE.MathUtils.smoothstep;

/* ================================================================== camera */

const CameraRig: React.FC<{ frame: number }> = ({ frame }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  // Mutating in render is idempotent here: the pose is a pure function of the frame.
  applyCamera(camera, getCamera(frame));
  return null;
};

/* ================================================================== lights */

const StudioLights: React.FC = () => (
  <>
    <ambientLight intensity={0.45} />
    {/* crisp top-front key */}
    <directionalLight position={[2.5, 7, 6]} intensity={1.8} color="#FFFFFF" />
    {/* cool cyan/white back rim */}
    <directionalLight position={[-3.5, 2.5, -6]} intensity={1.4} color="#BAE6FD" />
    <directionalLight position={[4, -1, -5]} intensity={0.5} color="#7DD3FC" />
  </>
);

/* ================================================================== sprites */

const Halo: React.FC<{
  position: THREE.Vector3 | [number, number, number];
  size: number;
  color: THREE.ColorRepresentation;
  opacity: number;
}> = ({ position, size, color, opacity }) => {
  const mat = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    [],
  );
  mat.color.set(color);
  mat.opacity = clamp01(opacity);
  if (opacity <= 0.002) return null;
  const p = Array.isArray(position) ? position : ([position.x, position.y, position.z] as [number, number, number]);
  return <sprite position={p} scale={[size, size, 1]} material={mat} renderOrder={25} />;
};

/** Camera-facing expanding shockwave (sprite), so it never reads as a flat line edge-on. */
const ShockRing: React.FC<{ progress: number; position: [number, number, number]; size: number; color: string }> = ({ progress, position, size, color }) => {
  const mat = useMemo(
    () => new THREE.SpriteMaterial({ map: getRingTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    [color],
  );
  if (progress < 0) return null;
  mat.opacity = Math.pow(1 - progress, 1.4);
  const k = size * (0.3 + 1.2 * (1 - Math.pow(1 - progress, 2)));
  return <sprite position={position} scale={[k, k, 1]} material={mat} renderOrder={26} />;
};

/* ================================================================== particles */

const usePointBuffers = (n: number) =>
  useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(n), 1));
    return g;
  }, [n]);

const attrs = (g: THREE.BufferGeometry) => ({
  pos: g.attributes.position as THREE.BufferAttribute,
  col: g.attributes.aColor as THREE.BufferAttribute,
  size: g.attributes.aSize as THREE.BufferAttribute,
  done: () => {
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
  },
});

const randomUnit = (seed: string) => {
  const u = random(seed + "u") * 2 - 1;
  const th = random(seed + "t") * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return new THREE.Vector3(r * Math.cos(th), u, r * Math.sin(th));
};

const DUST_N = 300;
/** Faint parallax dust around both sets (and the gap between them) for depth. */
const Dust: React.FC<{ frame: number }> = ({ frame }) => {
  const g = usePointBuffers(DUST_N);
  const mat = useMemo(() => makePointsMaterial(), []);
  const { pos, col, size, done } = attrs(g);
  for (let i = 0; i < DUST_N; i++) {
    const x = (random(`dx${i}`) - 0.5) * 12;
    const y = random(`dy${i}`) * 17.5 + frame * 0.0012 * (0.5 + random(`dv${i}`));
    const z = (random(`dz${i}`) - 0.5) * 12;
    pos.setXYZ(i, x, (y % 17.5) - 12, z);
    col.setXYZW(i, COLORS.cyanSoft.r, COLORS.cyanSoft.g, COLORS.cyanSoft.b, 0.12 + 0.18 * random(`da${i}`));
    size.setX(i, 0.025 + 0.03 * random(`ds${i}`));
  }
  done();
  return <points geometry={g} material={mat} renderOrder={0} frustumCulled={false} />;
};

/* ================================================================== neck */

const NeckShell: React.FC = () => {
  const geo = useMemo(() => neckGeometry(), []);
  const shell = useMemo(() => makeShell("#A9C4E8", true), []);
  const rim = useMemo(() => makeFresnel("#7DD3FC", 1.05, 2.4, true), []);
  return (
    <>
      <mesh geometry={geo} material={shell} renderOrder={30} />
      <mesh geometry={geo} material={rim} renderOrder={31} />
    </>
  );
};

const Spine: React.FC = () => {
  const geo = useMemo(() => ({ bones: spineGeometry(), discs: discGeometry() }), []);
  const mats = useMemo(
    () => ({
      bone: new THREE.MeshPhysicalMaterial({
        color: "#CBD5E1",
        roughness: 0.4,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        emissive: new THREE.Color("#475569"),
        emissiveIntensity: 0.35,
        vertexColors: true,
      }),
      disc: new THREE.MeshPhysicalMaterial({ color: "#93C5FD", roughness: 0.5, transparent: true, opacity: 0.14, depthWrite: false, vertexColors: true }),
    }),
    [],
  );
  return (
    <>
      <mesh geometry={geo.bones} material={mats.bone} renderOrder={1} />
      <mesh geometry={geo.discs} material={mats.disc} renderOrder={1} />
    </>
  );
};

/* ================================================================== windpipe */

const Trachea: React.FC<{ s: AnimState; wedge: number }> = ({ s, wedge }) => {
  const geo = useMemo(
    () => ({
      wall: tracheaWallGeometry(),
      rings: cartilageGeometry(),
      mucosa: createMucosaGeometry(),
      ribA: createRibbonGeometry(),
      ribB: createRibbonGeometry(),
    }),
    [],
  );
  const mats = useMemo(() => {
    const wall = makeShell("#F9D5DE", true);
    wall.opacity = 0.3;
    return {
      wall,
      wallRim: makeFresnel("#FDA4AF", 0.9, 2.2, true),
      ring: new THREE.MeshPhysicalMaterial({
        color: "#E2ECF7",
        roughness: 0.3,
        transparent: true,
        opacity: 0.55,
        emissive: new THREE.Color("#93C5FD"),
        emissiveIntensity: 0.25,
        vertexColors: true,
        clearcoat: 0.5,
      }),
      mucosa: withVertexGlow(
        new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.36,
          clearcoat: 0.8,
          clearcoatRoughness: 0.25,
          side: THREE.DoubleSide,
          transparent: true,
          emissive: new THREE.Color("#FF2B3A"),
          emissiveIntensity: 0.6,
        }),
        "mucosa-glow",
      ),
      rib: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.5,
        side: THREE.DoubleSide,
        transparent: true,
        emissive: new THREE.Color("#7F1D1D"),
        emissiveIntensity: 0.45,
      }),
    };
  }, []);
  const arc = mucosaArc(wedge);
  const p: MucosaParams = {
    S: s.swell,
    t: s.t,
    inflame: s.inflame,
    relax: s.relax,
    histamine: s.histamine,
    beat: s.beat,
    arcStart: arc.start,
    arcLen: arc.len,
  };
  updateMucosa(geo.mucosa, p);
  const cutOpen = wedge > 0.08;
  if (cutOpen) {
    updateRibbon(geo.ribA, arc.start, p);
    updateRibbon(geo.ribB, arc.start + arc.len, p);
  }
  mats.rib.emissiveIntensity = 0.15 + 0.5 * s.inflame;
  return (
    <>
      <mesh geometry={geo.mucosa} material={mats.mucosa} renderOrder={3} />
      {cutOpen ? (
        <>
          <mesh geometry={geo.ribA} material={mats.rib} renderOrder={3} />
          <mesh geometry={geo.ribB} material={mats.rib} renderOrder={3} />
        </>
      ) : null}
      <mesh geometry={geo.rings} material={mats.ring} renderOrder={4} />
      <mesh geometry={geo.wall} material={mats.wall} renderOrder={5} />
      <mesh geometry={geo.wall} material={mats.wallRim} renderOrder={6} />
    </>
  );
};

const NeckVessels: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(() => ({ L: neckVesselGeometry(1.3), R: neckVesselGeometry(4.1), caps: tubesGeometry(CAPILLARIES, 0.03) }), []);
  const L = useMemo(() => makeFillVesselMaterial("vessel-l"), []);
  const R = useMemo(() => makeFillVesselMaterial("vessel-r"), []);
  const C = useMemo(() => makeFillVesselMaterial("vessel-caps"), []);
  for (const m of [L, R, C]) {
    m.mat.emissiveIntensity = 0.15 + 0.85 * s.vesselHeat * (0.65 + 0.35 * s.beat);
  }
  L.uniforms.uFillY.value = neckFillY(s.epiLeft);
  R.uniforms.uFillY.value = neckFillY(s.epi);
  C.uniforms.uFillY.value = Math.max(neckFillY(s.epi), neckFillY(s.epiLeft));
  const k = s.vessel;
  return (
    <>
      <group position={[-VESSEL.x, 0, VESSEL.z]} scale={[k, 1, k]}>
        <mesh geometry={geo.L} material={L.mat} renderOrder={2} />
      </group>
      <group position={[VESSEL.x, 0, VESSEL.z]} scale={[k, 1, k]}>
        <mesh geometry={geo.R} material={R.mat} renderOrder={2} />
      </group>
      <mesh geometry={geo.caps} material={C.mat} renderOrder={2} />
      {/* leaky, inflamed vessels glow */}
      {[-1, 1].map((side) => (
        <Halo
          key={side}
          position={[side * VESSEL.x, 1.0, VESSEL.z]}
          size={1.7}
          color="#F97316"
          opacity={0.3 * s.histamine * s.vesselHeat * (0.6 + 0.4 * s.beat)}
        />
      ))}
    </>
  );
};

const HIST_N = 300;
/** Histamine: amber sparks surging out of the vessels into the windpipe lining on every heartbeat. */
const Histamine: React.FC<{ s: AnimState; wedge: number }> = ({ s, wedge }) => {
  const g = usePointBuffers(HIST_N);
  const mat = useMemo(() => makePointsMaterial(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: HIST_N }, (_, i) => {
        const onCap = random(`hc${i}`) < 0.55;
        const src = onCap
          ? CAPILLARIES[Math.floor(random(`hk${i}`) * CAPILLARIES.length)].getPointAt(0.1 + 0.85 * random(`hu${i}`))
          : v3((random(`hs${i}`) < 0.5 ? -1 : 1) * VESSEL.x, -0.2 + 2.5 * random(`hy${i}`), VESSEL.z);
        return {
          src,
          phiU: random(`hp${i}`),
          ty: TRACHEA.ySwell + (random(`ht${i}`) - 0.5) * 1.6,
          ph: random(`hph${i}`),
          jit: randomUnit(`hj${i}`),
          size: 0.06 + 0.06 * random(`hz${i}`),
          warm: random(`hw${i}`),
        };
      }),
    [],
  );
  if (s.histamine < 0.01) return null;
  const { pos, col, size, done } = attrs(g);
  // particles advance in surges synced to the heartbeat
  const hp = s.heartPhase;
  const surge = Math.floor(hp) + smoothstep(frac(hp), 0, 0.35);
  const adv = 0.28 * hp + 0.32 * surge;
  const p = new THREE.Vector3();
  const tgt = new THREE.Vector3();
  const arc = mucosaArc(wedge);
  for (let i = 0; i < HIST_N; i++) {
    const sd = seeds[i];
    const u = frac(sd.ph + adv);
    const phi = arc.start + arc.len * sd.phiU;
    const rT = lumenRadius(sd.ty, phi, s.swell, s.t) * 0.84;
    tgt.set(rT * Math.sin(phi), sd.ty, rT * Math.cos(phi));
    const e = 1 - (1 - u) ** 2;
    p.copy(sd.src).lerp(tgt, e).addScaledVector(sd.jit, 0.09 * Math.sin(Math.PI * u));
    pos.setXYZ(i, p.x, p.y, p.z);
    const c = mixColor(COLORS.amber, COLORS.gold, sd.warm);
    const a = Math.min(1, Math.pow(Math.sin(Math.PI * u), 0.7) * s.histamine * (0.75 + 0.5 * s.beat));
    col.setXYZW(i, c.r, c.g, c.b, a);
    size.setX(i, sd.size * (1 + 0.3 * s.beat));
  }
  done();
  return <points geometry={g} material={mat} renderOrder={7} frustumCulled={false} />;
};

const AIR_N = 180;
const TRAIL = 3;
/** Air trying to get down the windpipe: a trickle through the swelling, a cyan rush once it opens. */
const AirStream: React.FC<{ s: AnimState }> = ({ s }) => {
  const g = usePointBuffers(AIR_N * TRAIL);
  const mat = useMemo(() => makePointsMaterial(false), []);
  const seeds = useMemo(
    () => Array.from({ length: AIR_N }, (_, i) => ({ ph: random(`ap${i}`), th: random(`at${i}`) * Math.PI * 2, rho: Math.sqrt(random(`ar${i}`)) * 0.8 })),
    [],
  );
  const { pos, col, size, done } = attrs(g);
  const len = TRACHEA.yTop - TRACHEA.yBot;
  const open = 1 - s.swell;
  const speed = 0.2 * open * open + 1.5 * s.rush; // tube lengths per second (same as the integrated table)
  const trailGap = speed * len * 0.022;
  const c = mixColor(COLORS.cyanSoft, COLORS.cyan, 0.4 + 0.6 * s.rush);
  for (let i = 0; i < AIR_N; i++) {
    const sd = seeds[i];
    const head = TRACHEA.yTop - frac(sd.ph + s.air) * len;
    for (let k = 0; k < TRAIL; k++) {
      const y = head + k * trailGap;
      const r = lumenRadius(y, sd.th, s.swell, s.t) * sd.rho;
      pos.setXYZ(i * TRAIL + k, r * Math.sin(sd.th), y, r * Math.cos(sd.th));
      const end = smoothstep(y, TRACHEA.yBot, TRACHEA.yBot + 0.5) * (1 - smoothstep(y, TRACHEA.yTop - 0.6, TRACHEA.yTop));
      const past = 1 - smoothstep(y, TRACHEA.ySwell - 0.35, TRACHEA.ySwell + 0.35);
      const blocked = 1 - past * (1 - Math.pow(open, 1.3));
      const a = (0.32 + 0.68 * s.rush) * end * blocked * Math.pow(1 - k / TRAIL, 1.6);
      col.setXYZW(i * TRAIL + k, c.r, c.g, c.b, a);
      size.setX(i * TRAIL + k, (0.05 + 0.05 * s.rush) * (1 - 0.25 * k));
    }
  }
  done();
  return <points geometry={g} material={mat} renderOrder={8} frustumCulled={false} />;
};

/**
 * Where the camera is relative to the windpipe. The cut-away is open for outside shots and sealed (a full
 * tube) while the camera is inside it, so the lumen reads as a closing aperture, never a C-shaped slice.
 */
const airwayView = (cam: CameraState) => {
  const r = Math.hypot(cam.position.x, cam.position.z);
  const near = cam.position.y > TRACHEA.yBot - 1.3 ? 1 : 0;
  return {
    wedge: 1 - near * (1 - smoothstep(r, 0.6, 1.4)),
    inside: near * (1 - smoothstep(r, 0.7, 2.2)),
  };
};

const DEPTH_Y = TRACHEA.ySwell - 2.4;
const DepthCap: React.FC = () => {
  const mat = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgb(3,2,6)");
    g.addColorStop(0.6, "rgb(26,6,12)");
    g.addColorStop(1, "rgb(92,22,34)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex });
  }, []);
  return (
    <mesh position={[0, DEPTH_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat} renderOrder={2}>
      <circleGeometry args={[TRACHEA.rIn + 0.01, 48]} />
    </mesh>
  );
};

const AirwaySet: React.FC<{ s: AnimState; cam: CameraState }> = ({ s, cam }) => {
  const { wedge, inside } = airwayView(cam);
  return (
  <>
    {/* only while the tube is sealed: through an open cut it would read as a disc, not depth */}
    {wedge < 0.15 ? <DepthCap /> : null}
    <Spine />
    <NeckVessels s={s} />
    <Trachea s={s} wedge={wedge} />
    <Histamine s={s} wedge={wedge} />
    <AirStream s={s} />
    {/* the angry swelling glows; relief floods the pipe with cyan (both would wash out an inside view) */}
    <Halo
      position={[0, TRACHEA.ySwell, 0]}
      size={2.3 + 0.3 * s.beat}
      color="#EF4444"
      opacity={0.32 * s.inflame * (0.6 + 0.4 * s.beat) * (1 - inside)}
    />
    <Halo position={[0, 0.5, 0]} size={2.8} color="#38BDF8" opacity={0.42 * s.rush * (1 - 0.8 * inside)} />
    <ShockRing progress={s.arriveRing} position={[VESSEL.x, VESSEL.yBot + 0.25, VESSEL.z]} size={1.8} color="#7DD3FC" />
    <NeckShell />
  </>
  );
};

/* ================================================================== thigh */

const ThighSet: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(
    () => ({
      skin: thighLayerGeometry(THIGH.rSkin),
      fat: thighLayerGeometry(THIGH.rFat),
      muscle: thighLayerGeometry(THIGH.rMuscle),
      bone: thighLayerGeometry(THIGH.rBone, 40),
      cut: thighCutGeometry(),
      caps: tubesGeometry(THIGH_CAPS, 0.024, 30),
    }),
    [],
  );
  const mats = useMemo(
    () => ({
      skin: makeShell("#F5C7B8", true),
      skinRim: makeFresnel("#FBD5C5", 1.0, 2.4, true),
      fat: new THREE.MeshPhysicalMaterial({
        color: "#FDE68A",
        transparent: true,
        opacity: 0.2,
        roughness: 0.35,
        depthWrite: false,
        vertexColors: true,
        emissive: new THREE.Color("#F59E0B"),
        emissiveIntensity: 0.12,
      }),
      muscle: new THREE.MeshPhysicalMaterial({
        map: getMuscleTexture(),
        transparent: true,
        opacity: 0.6,
        roughness: 0.45,
        clearcoat: 0.3,
        depthWrite: false,
        vertexColors: true,
        side: THREE.DoubleSide,
        emissive: new THREE.Color("#7F1D1D"),
        emissiveIntensity: 0.35,
      }),
      bone: new THREE.MeshPhysicalMaterial({
        color: "#E2E8F0",
        roughness: 0.35,
        transparent: true,
        opacity: 0.8,
        vertexColors: true,
        emissive: new THREE.Color("#64748B"),
        emissiveIntensity: 0.3,
      }),
      cut: new THREE.MeshStandardMaterial({
        map: getThighCutTexture(),
        transparent: true,
        roughness: 0.6,
        emissive: new THREE.Color("#FFFFFF"),
        emissiveMap: getThighCutTexture(),
        emissiveIntensity: 0.3,
      }),
      caps: new THREE.MeshStandardMaterial({ color: "#7F1D1D", emissive: new THREE.Color("#EF4444"), emissiveIntensity: 0.3, roughness: 0.7 }),
    }),
    [],
  );
  // capillaries light up cyan as they soak up the drug
  mats.caps.color.copy(mixColor(CAP_RED, CAP_BLUE, s.absorb));
  mats.caps.emissive.copy(mixColor(COLORS.red, COLORS.cyan, s.absorb));
  mats.caps.emissiveIntensity = 0.25 + 0.9 * s.absorb;
  return (
    <group position={T}>
      <mesh geometry={geo.bone} material={mats.bone} renderOrder={2} />
      <mesh geometry={geo.caps} material={mats.caps} renderOrder={3} />
      <mesh geometry={geo.cut} material={mats.cut} renderOrder={4} />
      <mesh geometry={geo.muscle} material={mats.muscle} renderOrder={5} />
      <mesh geometry={geo.fat} material={mats.fat} renderOrder={6} />
      <mesh geometry={geo.skin} material={mats.skin} renderOrder={30} />
      <mesh geometry={geo.skin} material={mats.skinRim} renderOrder={31} />
    </group>
  );
};

/** Generic auto-injector (no branding): yellow barrel, orange needle end, spring-driven plunger. */
const Injector: React.FC<{ s: AnimState }> = ({ s }) => {
  const coil = useMemo(() => coilGeometry(), []);
  const m = useMemo(() => {
    const body = new THREE.MeshPhysicalMaterial({
      color: "#FACC15",
      transparent: true,
      opacity: 0.36,
      roughness: 0.18,
      clearcoat: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
      emissive: new THREE.Color("#CA8A04"),
      emissiveIntensity: 0.3,
    });
    return {
      body,
      bodyRim: makeFresnel("#FDE047", 1.0, 2.0),
      tip: new THREE.MeshPhysicalMaterial({ color: "#F97316", roughness: 0.3, clearcoat: 0.8, emissive: new THREE.Color("#C2410C"), emissiveIntensity: 0.4 }),
      cap: new THREE.MeshPhysicalMaterial({ color: "#334155", roughness: 0.35, clearcoat: 0.6, emissive: new THREE.Color("#1E293B"), emissiveIntensity: 0.3 }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#E0F2FE", transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide }),
      liquid: new THREE.MeshStandardMaterial({ color: "#38BDF8", emissive: new THREE.Color("#38BDF8"), emissiveIntensity: 1.1, transparent: true, opacity: 0.92 }),
      rubber: new THREE.MeshStandardMaterial({ color: "#1F2937", roughness: 0.6 }),
      coil: new THREE.MeshStandardMaterial({ color: "#CBD5E1", metalness: 0.9, roughness: 0.25, emissive: new THREE.Color("#64748B"), emissiveIntensity: 0.35 }),
      needle: new THREE.MeshStandardMaterial({ color: "#F1F5F9", metalness: 0.95, roughness: 0.15, emissive: new THREE.Color("#E2E8F0"), emissiveIntensity: 0.4 }),
    };
  }, []);
  if (s.injVisible <= 0.01) return null;
  const liquidH = 0.84 * (1 - s.plunger);
  const plungerTop = 0.62 + liquidH + 0.07;
  const coilLen = 2.28 - plungerTop + 0.5 * Math.max(0, s.needle - 1);
  const tipY = 0.06 - NEEDLE_LEN * s.needle;
  const needleLen = 1.2;
  return (
    <group position={[T.x + FACE_X, T.y + THIGH.rSkin + s.injY, T.z]}>
      <mesh position={[0, 0.21, 0]} material={m.tip} renderOrder={12}>
        <cylinderGeometry args={[0.25, 0.232, 0.42, 48]} />
      </mesh>
      <mesh position={[0, 1.37, 0]} material={m.body} renderOrder={14}>
        <cylinderGeometry args={[0.245, 0.245, 1.9, 48, 1, true]} />
      </mesh>
      <mesh position={[0, 1.37, 0]} material={m.bodyRim} renderOrder={15}>
        <cylinderGeometry args={[0.245, 0.245, 1.9, 48, 1, true]} />
      </mesh>
      <mesh position={[0, 2.43, 0]} material={m.cap} renderOrder={12}>
        <cylinderGeometry args={[0.2, 0.245, 0.22, 48]} />
      </mesh>
      {/* internals, visible through the barrel */}
      <mesh position={[0, 1.06, 0]} material={m.glass} renderOrder={11}>
        <cylinderGeometry args={[0.135, 0.135, 0.98, 32, 1, true]} />
      </mesh>
      <mesh position={[0, 0.62 + liquidH / 2, 0]} scale={[1, Math.max(0.001, liquidH), 1]} material={m.liquid} renderOrder={10}>
        <cylinderGeometry args={[0.115, 0.115, 1, 32]} />
      </mesh>
      <mesh position={[0, plungerTop - 0.035, 0]} material={m.rubber} renderOrder={10}>
        <cylinderGeometry args={[0.12, 0.12, 0.07, 32]} />
      </mesh>
      <mesh geometry={coil} position={[0, plungerTop, 0]} scale={[1, coilLen, 1]} material={m.coil} renderOrder={10} />
      <mesh position={[0, tipY + needleLen / 2, 0]} material={m.needle} renderOrder={10}>
        <cylinderGeometry args={[0.02, 0.006, needleLen, 12]} />
      </mesh>
      <Halo position={[0, 0.62 + liquidH / 2, 0]} size={0.9} color="#38BDF8" opacity={0.35 * (1 - 0.7 * s.plunger)} />
    </group>
  );
};

const BOLUS_N = 260;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** The dose, on the cross-section: a cyan pool at the needle tip spreads through the muscle, then drains
 *  along the capillaries into the vein. */
const Bolus: React.FC<{ s: AnimState }> = ({ s }) => {
  const g = usePointBuffers(BOLUS_N);
  const mat = useMemo(() => makePointsMaterial(false), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: BOLUS_N }, (_, i) => ({
        ang: random(`ba${i}`) * Math.PI * 2,
        r: Math.pow(random(`br${i}`), 0.55),
        st: random(`bs${i}`),
        dx: random(`bx${i}`),
        tw: random(`bt${i}`) * Math.PI * 2,
        cap: THIGH_CAPS[i % THIGH_CAPS.length],
      })),
    [],
  );
  if (s.bolus <= 0.005) return null;
  const { pos, col, size, done } = attrs(g);
  const q = new THREE.Vector3();
  for (let i = 0; i < BOLUS_N; i++) {
    const sd = seeds[i];
    const R = (0.06 + 0.2 * s.bolus + 0.32 * s.spread) * sd.r;
    let y = BOLUS_C.y + Math.cos(sd.ang) * R * 0.85;
    let z = BOLUS_C.z + Math.sin(sd.ang) * R * 1.25;
    // stay inside the muscle ring (outside the femur, inside the fascia)
    const rr = Math.max(1e-4, Math.hypot(y, z));
    const lim = clamp(rr, THIGH.rBone + 0.08, THIGH.rMuscle - 0.06);
    y *= lim / rr;
    z *= lim / rr;
    // absorption: slide along a capillary into the vein, staggered
    const k = smoothstep(s.absorb, sd.st * 0.5, sd.st * 0.5 + 0.5);
    sd.cap.getPointAt(k, q);
    const c0 = sd.cap.getPointAt(0);
    const w = (1 - k) * (1 - k);
    y = q.y + (y - c0.y) * w;
    z = q.z + (z - c0.z) * w;
    pos.setXYZ(i, T.x + FACE_X + 0.012 + 0.02 * sd.dx, T.y + y, T.z + z);
    const c = mixColor(COLORS.cyanSoft, COLORS.cyan, 0.35 + 0.65 * sd.r);
    const a = Math.min(1, s.bolus * 1.6) * (1 - 0.3 * s.spread) * (1 - smoothstep(k, 0.8, 1)) * (0.75 + 0.25 * Math.sin(s.t * 5 + sd.tw));
    col.setXYZW(i, c.r, c.g, c.b, a);
    size.setX(i, 0.06 + 0.045 * (1 - sd.r));
  }
  done();
  return (
    <>
      <points geometry={g} material={mat} renderOrder={9} frustumCulled={false} />
      <Halo
        position={[T.x + FACE_X + 0.05, T.y + BOLUS_C.y, T.z + BOLUS_C.z]}
        size={0.5 + 1.2 * s.bolus + 0.6 * s.spread}
        color="#38BDF8"
        opacity={0.5 * Math.min(1, s.bolus * 1.5) * (1 - 0.75 * s.absorb)}
      />
    </>
  );
};

/* ================================================================== the wave */

const WavePath: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(() => new THREE.TubeGeometry(WAVE_PATH, 500, 0.085, 10, false), []);
  const mat = useMemo(() => makePathMaterial(), []);
  if (s.pathAlpha <= 0.002) return null;
  mat.uniforms.uHead.value = s.epi <= 0 ? -1 : Math.min(1.02, s.epi);
  mat.uniforms.uAlpha.value = s.pathAlpha;
  return <mesh geometry={geo} material={mat} renderOrder={8} />;
};

const WAVE_N = 110;
const WaveParticles: React.FC<{ s: AnimState }> = ({ s }) => {
  const g = usePointBuffers(WAVE_N);
  const mat = useMemo(() => makePointsMaterial(), []);
  const seeds = useMemo(
    () => Array.from({ length: WAVE_N }, (_, i) => ({ lag: i * 0.0055 + random(`wl${i}`) * 0.004, jit: randomUnit(`wj${i}`), r: random(`wr${i}`) })),
    [],
  );
  if (s.epi <= 0.001 || s.epi >= 1.995) return null;
  const { pos, col, size, done } = attrs(g);
  const fadeOut = 1 - smoothstep(s.epi, 1.75, 1.99);
  for (let i = 0; i < WAVE_N; i++) {
    const sd = seeds[i];
    const e = s.epi - sd.lag;
    const p = epiPoint(Math.max(0, e)).addScaledVector(sd.jit, 0.05 * sd.r);
    pos.setXYZ(i, p.x, p.y, p.z);
    const a = e <= 0 ? 0 : Math.exp(-sd.lag * 8) * fadeOut;
    col.setXYZW(i, COLORS.ice.r * 0.5 + COLORS.cyan.r * 0.5, COLORS.ice.g * 0.5 + COLORS.cyan.g * 0.5, COLORS.ice.b * 0.5 + COLORS.cyan.b * 0.5, a);
    size.setX(i, 0.12 * (1 - 0.5 * Math.min(1, sd.lag / 0.6)));
  }
  done();
  const head = epiPoint(s.epi);
  return (
    <>
      <points geometry={g} material={mat} renderOrder={9} frustumCulled={false} />
      <Halo position={head} size={1.4} color="#7DD3FC" opacity={0.85 * fadeOut} />
    </>
  );
};

/* ================================================================== scene */

export const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const s = getState(frame);
  const cam = getCamera(frame);
  // only build what the camera can see (the sets are 9 units apart)
  const showAirway = cam.position.y > -6.5 || cam.target.y > -6;
  const showThigh = cam.position.y < -2.5 || cam.target.y < -3;
  const skin = [T.x + FACE_X, T.y + THIGH.rSkin + 0.02, T.z + 0.05] as [number, number, number];
  return (
    <>
      <CameraRig frame={frame} />
      <StudioLights />
      <Dust frame={frame} />
      {showAirway ? <AirwaySet s={s} cam={cam} /> : null}
      {showThigh ? (
        <>
          <ThighSet s={s} />
          <Bolus s={s} />
          <Injector s={s} />
          <ShockRing progress={s.jamRing} position={skin} size={1.3} color="#FFFFFF" />
          <ShockRing progress={s.injectRing} position={skin} size={3.0} color="#38BDF8" />
          <Halo position={skin} size={2.4} color="#E0F2FE" opacity={0.8 * s.flashCyan} />
        </>
      ) : null}
      <WavePath s={s} />
      <WaveParticles s={s} />
    </>
  );
};
