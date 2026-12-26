import React, { useMemo } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { random, useCurrentFrame } from "remotion";
import { getState, AnimState } from "../state";
import { applyCamera, getCamera } from "./camera";
import {
  AIRWAY,
  AIR_PATHS,
  AIR_U_LARYNX,
  BRONCHUS,
  foodPosition,
  foodRotation,
  LUNG,
  P,
} from "./paths";
import {
  brainGeometry,
  bronchialTreeGeometry,
  diaphragmGeometry,
  fistGeometry,
  foodGeometry,
  headGeometry,
  heartGeometry,
  lungCloudPoints,
  lungGeometry,
  ribsGeometry,
  shoulderGeometry,
  spineGeometry,
  torsoGeometry,
  tracheaRingsGeometry,
} from "./anatomy";
import { COLORS, getGlowTexture, getRingTexture, makeFresnel, makePointsMaterial, makeShell } from "./materials";
import { cue, ramp, clamp01, FPS } from "../timeline";

const tmpColor = new THREE.Color();
const mixColor = (a: THREE.Color, b: THREE.Color, k: number) => tmpColor.copy(a).lerp(b, clamp01(k)).clone();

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

/* ================================================================== halo */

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
  return <sprite position={p} scale={[size, size, 1]} material={mat} renderOrder={20} />;
};

/* ================================================================== body */

const BodyShell: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(
    () => ({
      torso: torsoGeometry(),
      shoulders: [shoulderGeometry(-1), shoulderGeometry(1)],
      head: headGeometry(),
    }),
    [],
  );
  const shell = useMemo(() => makeShell("#A9C4E8"), []);
  const rim = useMemo(() => makeFresnel("#7DD3FC", 1.0, 2.6), []);
  // cyanosis: rim drifts towards violet as oxygen falls
  rim.uniforms.uColor.value.copy(mixColor(COLORS.cyanSoft, COLORS.hypoxia, (98 - s.o2) / 45));
  const heave = 1 + 0.012 * s.chestHeave + 0.008 * s.breath * s.breathing;
  const parts = [geo.torso, ...geo.shoulders, ...geo.head];
  return (
    <group scale={[heave, 1, heave]}>
      {parts.map((g, i) => (
        <React.Fragment key={i}>
          <mesh geometry={g} material={shell} renderOrder={10} />
          <mesh geometry={g} material={rim} renderOrder={11} />
        </React.Fragment>
      ))}
    </group>
  );
};

const Skeleton: React.FC = () => {
  const geo = useMemo(() => ({ ribs: ribsGeometry(), spine: spineGeometry() }), []);
  const bone = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#DCE6F2",
        roughness: 0.3,
        metalness: 0.05,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        emissive: new THREE.Color("#7C93B5"),
        emissiveIntensity: 0.3,
      }),
    [],
  );
  const spine = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#94A3B8",
        roughness: 0.4,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        emissive: new THREE.Color("#334155"),
        emissiveIntensity: 0.3,
      }),
    [],
  );
  return (
    <>
      <mesh geometry={geo.ribs} material={bone} renderOrder={6} />
      <mesh geometry={geo.spine} material={spine} renderOrder={5} />
    </>
  );
};

/* ================================================================== airway */

const Airway: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(
    () => ({
      tube: new THREE.TubeGeometry(AIRWAY, 160, 0.115, 20, false),
      rings: tracheaRingsGeometry(AIRWAY),
      bronchi: [new THREE.TubeGeometry(BRONCHUS(-1), 40, 0.08, 14, false), new THREE.TubeGeometry(BRONCHUS(1), 40, 0.08, 14, false)],
    }),
    [],
  );
  const tubeMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#E0F2FE",
        roughness: 0.25,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        emissive: new THREE.Color("#0EA5E9"),
        emissiveIntensity: 0.2,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const ringMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#D6ECFA",
        roughness: 0.3,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        emissive: new THREE.Color("#38BDF8"),
        emissiveIntensity: 0.25,
      }),
    [],
  );
  // airway glows hot while the blast travels up
  tubeMat.emissive.copy(mixColor(new THREE.Color("#0EA5E9"), COLORS.amber, s.blastVisible * 0.9));
  tubeMat.emissiveIntensity = 0.2 + 0.55 * s.blastVisible;
  return (
    <>
      <mesh geometry={geo.tube} material={tubeMat} renderOrder={4} />
      {geo.bronchi.map((g, i) => (
        <mesh key={i} geometry={g} material={tubeMat} renderOrder={4} />
      ))}
      <mesh geometry={geo.rings} material={ringMat} renderOrder={5} />
    </>
  );
};

/* ================================================================== lungs */

const Lung: React.FC<{ side: -1 | 1; s: AnimState; frame: number }> = ({ side, s, frame }) => {
  const geo = useMemo(() => ({ lung: lungGeometry(side), tree: bronchialTreeGeometry(side) }), [side]);
  const lungMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#F7A1B5",
        roughness: 0.5,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        emissive: new THREE.Color("#BE185D"),
        emissiveIntensity: 0.18,
        clearcoat: 0.35,
      }),
    [],
  );
  const rim = useMemo(() => makeFresnel("#FDA4AF", 0.75, 2.2), []);
  const treeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#FBCFE8",
        roughness: 0.4,
        emissive: new THREE.Color("#38BDF8"),
        emissiveIntensity: 0.3,
      }),
    [],
  );

  // pressure: lungs flush amber → crimson
  const hot = s.pressure;
  lungMat.emissive.copy(hot < 0.5 ? mixColor(new THREE.Color("#BE185D"), COLORS.amber, hot * 2) : mixColor(COLORS.amber, COLORS.red, (hot - 0.5) * 2));
  lungMat.emissiveIntensity = 0.18 + 0.75 * hot;
  rim.uniforms.uColor.value.copy(mixColor(new THREE.Color("#FDA4AF"), COLORS.red, hot));
  rim.uniforms.uIntensity.value = 0.75 + 0.8 * hot;
  treeMat.emissive.copy(mixColor(COLORS.cyan, COLORS.amber, hot));

  const breathK = 0.035 * s.breath * s.breathing;
  const sy = 1 + breathK - 0.2 * s.squeeze;
  const sxz = 1 + breathK * 0.5 - 0.07 * s.squeeze;
  const apex = LUNG.apex(side);

  return (
    <group position={[apex.x, apex.y, apex.z]} scale={[sxz, sy, sxz]}>
      <mesh geometry={geo.tree} material={treeMat} />
      <LungCloud side={side} s={s} frame={frame} />
      <mesh geometry={geo.lung} material={lungMat} renderOrder={2} />
      <mesh geometry={geo.lung} material={rim} renderOrder={3} />
    </group>
  );
};

const CLOUD_N = 170;
const LungCloud: React.FC<{ side: -1 | 1; s: AnimState; frame: number }> = ({ side, s, frame }) => {
  const { geometry, base } = useMemo(() => {
    const base = lungCloudPoints(side, CLOUD_N);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(CLOUD_N * 3), 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(CLOUD_N * 4), 4));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(CLOUD_N), 1));
    return { geometry: g, base };
  }, [side]);
  const mat = useMemo(() => makePointsMaterial(), []);

  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const col = geometry.attributes.aColor as THREE.BufferAttribute;
  const size = geometry.attributes.aSize as THREE.BufferAttribute;
  let c = mixColor(COLORS.cyan, COLORS.hypoxia, s.cloudHypoxia);
  c = s.pressure < 0.5 ? mixColor(c, COLORS.amber, s.pressure * 2) : mixColor(COLORS.amber, COLORS.red, (s.pressure - 0.5) * 2);
  const t = frame / FPS;
  for (let i = 0; i < CLOUD_N; i++) {
    const b = base[i];
    const ph = random(`cp${side}${i}`) * Math.PI * 2;
    // agitation rises with pressure
    const amp = 0.018 + 0.03 * s.pressure;
    pos.setXYZ(i, b.x + Math.sin(t * 2.1 + ph) * amp, b.y + Math.sin(t * 1.7 + ph * 1.3) * amp, b.z + Math.cos(t * 1.9 + ph) * amp);
    const tw = 0.75 + 0.25 * Math.sin(t * 3 + ph * 2);
    col.setXYZW(i, c.r, c.g, c.b, clamp01(s.cloudGlow * 0.8 * tw));
    size.setX(i, 0.1 + 0.08 * random(`cs${side}${i}`));
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  size.needsUpdate = true;
  return <points geometry={geometry} material={mat} renderOrder={3} frustumCulled={false} />;
};

/* ================================================================== organs */

const Diaphragm: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(() => diaphragmGeometry(), []);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#E11D48",
        roughness: 0.45,
        transparent: true,
        opacity: 0.88,
        emissive: new THREE.Color("#9F1239"),
        emissiveIntensity: 0.3,
        side: THREE.DoubleSide,
        clearcoat: 0.4,
      }),
    [],
  );
  const flash = s.slamRing >= 0 ? 1 - s.slamRing : 0;
  mat.emissive.copy(mixColor(new THREE.Color("#9F1239"), COLORS.red, Math.max(flash, s.pressure * 0.6)));
  mat.emissiveIntensity = 0.3 + 1.2 * flash + 0.4 * s.pressure;
  const y = s.lift - 0.05 * s.breath * s.breathing;
  const dome = 1 + s.lift * 0.9;
  return (
    <group position={[0, y, 0]}>
      <group position={[0, -1.03, 0]} scale={[1 - s.lift * 0.08, dome, 1 - s.lift * 0.08]}>
        <mesh geometry={geo} material={mat} position={[0, 1.03, 0]} renderOrder={1} />
      </group>
    </group>
  );
};

const Heart: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(() => heartGeometry(), []);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#B91C1C",
        roughness: 0.35,
        emissive: new THREE.Color("#7F1D1D"),
        emissiveIntensity: 0.35,
        clearcoat: 0.6,
      }),
    [],
  );
  const f = s.heartPhase % 1;
  const beat = Math.max(Math.exp(-((f / 0.07) ** 2)), 0.65 * Math.exp(-(((f - 0.2) / 0.07) ** 2)), Math.exp(-(((f - 1) / 0.07) ** 2)));
  const racing = clamp01((s.heartBpm - 72) / 60);
  mat.color.copy(mixColor(new THREE.Color("#B91C1C"), new THREE.Color("#7E1D4F"), (98 - s.o2) / 50));
  mat.emissive.copy(mixColor(new THREE.Color("#7F1D1D"), COLORS.red, racing));
  mat.emissiveIntensity = 0.2 + (0.25 + 0.75 * racing) * beat;
  const k = 1 + (0.06 + 0.04 * racing) * beat;
  return (
    <>
      <mesh geometry={geo} material={mat} position={P.heart} scale={[k, k, k]} />
      <Halo position={P.heart} size={1.0} color="#EF4444" opacity={0.12 + 0.45 * racing * beat} />
    </>
  );
};

const Brain: React.FC<{ s: AnimState; frame: number }> = ({ s, frame }) => {
  const geo = useMemo(() => brainGeometry(), []);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#F9A8D4",
        roughness: 0.55,
        emissive: new THREE.Color("#DB2777"),
        emissiveIntensity: 0.15,
        clearcoat: 0.3,
      }),
    [],
  );
  const flicker = 0.7 + 0.3 * Math.sin(frame * 0.45) * Math.sin(frame * 0.13);
  const d = s.brainDanger * flicker;
  mat.emissive.copy(mixColor(new THREE.Color("#DB2777"), COLORS.red, s.brainDanger));
  mat.emissiveIntensity = 0.15 + 1.1 * d;
  mat.color.copy(mixColor(new THREE.Color("#F9A8D4"), new THREE.Color("#A78BFA"), (98 - s.o2) / 60));
  return (
    <>
      <mesh geometry={geo} material={mat} position={P.brain} />
      <Halo position={P.brain} size={1.9} color="#EF4444" opacity={0.55 * d} />
    </>
  );
};

const Food: React.FC<{ s: AnimState; frame: number }> = ({ s, frame }) => {
  const geo = useMemo(() => foodGeometry(), []);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#F59E0B",
        roughness: 0.6,
        emissive: new THREE.Color("#F97316"),
        emissiveIntensity: 0.55,
        clearcoat: 0.2,
      }),
    [],
  );
  if (!s.foodVisible) return null;
  const p = foodPosition(s);
  const t = frame / FPS;
  const appear = ramp(t, cue("jam") - 0.55, cue("jam") - 0.3);
  const impact = t > cue("jam") ? Math.exp(-(t - cue("jam")) * 8) : 0; // squash on lodging
  const sq = 1 - 0.25 * impact;
  const grow = 1 + 0.25 * clamp01(s.foodFlight); // flies toward camera
  return (
    <>
      <mesh
        geometry={geo}
        material={mat}
        position={p}
        rotation={foodRotation(s)}
        scale={[appear * grow * (2 - sq), appear * grow * sq, appear * grow * (2 - sq)]}
      />
      <Halo position={p} size={0.9} color="#F97316" opacity={0.55 * appear} />
    </>
  );
};

/* ================================================================== rescuer */

const Fist: React.FC<{ s: AnimState }> = ({ s }) => {
  const geo = useMemo(() => fistGeometry(), []);
  const shell = useMemo(() => {
    const m = makeShell("#FED7AA");
    m.opacity = 0.45;
    return m;
  }, []);
  const rim = useMemo(() => makeFresnel("#F97316", 1.3, 2.0), []);
  if (s.fist.visible <= 0.01) return null;
  shell.opacity = 0.45 * s.fist.visible;
  rim.uniforms.uIntensity.value = 1.3 * s.fist.visible;
  return (
    <group position={[s.fist.x, s.fist.y, s.fist.z]} rotation={[0.25, 0, 0]}>
      <mesh geometry={geo} material={shell} renderOrder={12} />
      <mesh geometry={geo} material={rim} renderOrder={13} />
    </group>
  );
};

const ThrustArrow: React.FC<{ s: AnimState; frame: number }> = ({ s, frame }) => {
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#F97316", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    [],
  );
  if (s.arrow <= 0.01) return null;
  mat.opacity = 0.85 * s.arrow;
  const surge = Math.sin(frame * 0.35) * 0.04;
  // points up & into the abdomen, under the ribs
  return (
    <group position={[s.fist.x + 0.34, s.fist.y - 0.62 + surge, s.fist.z + 0.32 - surge]} rotation={[-0.75, 0, 0]} scale={0.62 * s.arrow}>
      <mesh material={mat} position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.6, 16]} />
      </mesh>
      <mesh material={mat} position={[0, 0.72, 0]}>
        <coneGeometry args={[0.14, 0.28, 20]} />
      </mesh>
    </group>
  );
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
  return <sprite position={position} scale={[k, k, 1]} material={mat} renderOrder={21} />;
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

const randomUnit = (seed: string) => {
  const u = random(seed + "u") * 2 - 1;
  const th = random(seed + "t") * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return new THREE.Vector3(r * Math.cos(th), u, r * Math.sin(th));
};

const FLOW_N = 120;
/** Tidal airflow streaming in/out of the airway (normal breathing). */
const AirFlow: React.FC<{ s: AnimState }> = ({ s }) => {
  const g = usePointBuffers(FLOW_N);
  const mat = useMemo(() => makePointsMaterial(), []);
  const seeds = useMemo(
    () => Array.from({ length: FLOW_N }, (_, i) => ({ u0: random(`fu${i}`), off: randomUnit(`fo${i}`), r: 0.4 + 0.6 * random(`fr${i}`) })),
    [],
  );
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = g.attributes.aColor as THREE.BufferAttribute;
  const size = g.attributes.aSize as THREE.BufferAttribute;
  for (let i = 0; i < FLOW_N; i++) {
    const sd = seeds[i];
    const path = i % 2 === 0 ? AIR_PATHS.L : AIR_PATHS.R;
    let u = (sd.u0 + 0.16 * s.breath + 1) % 1;
    u = Math.min(0.999, Math.max(0.001, u));
    const p = path.getPointAt(u);
    const rad = 0.06 + 0.28 * THREE.MathUtils.smoothstep(0.2 - u, 0, 0.2) + 0.22 * THREE.MathUtils.smoothstep(u, 0.86, 1);
    p.addScaledVector(sd.off, rad * sd.r);
    pos.setXYZ(i, p.x, p.y, p.z);
    const edge = THREE.MathUtils.smoothstep(u, 0.0, 0.1) * (1 - THREE.MathUtils.smoothstep(u, 0.9, 1));
    col.setXYZW(i, COLORS.cyanSoft.r, COLORS.cyanSoft.g, COLORS.cyanSoft.b, 0.85 * edge * s.flowAlpha);
    size.setX(i, 0.08);
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  size.needsUpdate = true;
  if (s.flowAlpha <= 0.01) return null;
  return <points geometry={g} material={mat} renderOrder={5} frustumCulled={false} />;
};

const BLAST_N = 200;
/** The trapped air rushing up the windpipe – piles up under the food, then fires it out. */
const AirBlast: React.FC<{ s: AnimState }> = ({ s }) => {
  const g = usePointBuffers(BLAST_N);
  const mat = useMemo(() => makePointsMaterial(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: BLAST_N }, (_, i) => ({
        d: random(`bd${i}`) * 0.55,
        v1: 0.55 + 0.3 * random(`bv${i}`),
        v2: 2.4 + 1.4 * random(`bw${i}`),
        gap: 0.012 + 0.07 * random(`bg${i}`),
        off: randomUnit(`bo${i}`),
        r: 0.3 + 0.7 * random(`br${i}`),
      })),
    [],
  );
  if (s.blastVisible <= 0.01) return null;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = g.attributes.aColor as THREE.BufferAttribute;
  const size = g.attributes.aSize as THREE.BufferAttribute;
  const t0 = cue("blasts") - 0.1;
  const tR = cue("launching") - 0.1;
  const pFood = 1 - AIR_U_LARYNX;
  const out = P.outside.clone().sub(P.lips).normalize();
  for (let i = 0; i < BLAST_N; i++) {
    const sd = seeds[i];
    const path = i % 2 === 0 ? AIR_PATHS.L : AIR_PATHS.R;
    const raw = (tt: number) => (tt - t0 - sd.d) * sd.v1;
    let p: number;
    if (s.t < tR) p = Math.min(raw(s.t), pFood - sd.gap);
    else p = Math.min(raw(tR), pFood - sd.gap) + (s.t - tR) * sd.v2;
    const u = 1 - p;
    let pt: THREE.Vector3;
    if (u >= 0) {
      pt = path.getPointAt(Math.min(1, u));
      pt.addScaledVector(sd.off, (0.045 + 0.2 * THREE.MathUtils.smoothstep(u, 0.85, 1)) * sd.r);
    } else {
      // spray out of the mouth
      pt = P.outside.clone().addScaledVector(out, -u * 3.5).addScaledVector(sd.off, -u * 2.2 * sd.r);
    }
    pos.setXYZ(i, pt.x, pt.y, pt.z);
    const heat = clamp01(p / pFood);
    const c = mixColor(COLORS.amber, COLORS.ice, heat * 0.85);
    const a = (p > 0 ? 1 : 0) * THREE.MathUtils.smoothstep(p, 0, 0.08) * (1 - THREE.MathUtils.smoothstep(-u, 0.15, 0.6)) * s.blastVisible;
    col.setXYZW(i, c.r, c.g, c.b, a);
    size.setX(i, 0.085 + 0.05 * (1 - heat));
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  size.needsUpdate = true;
  return <points geometry={g} material={mat} renderOrder={7} frustumCulled={false} />;
};

const DUST_N = 160;
/** Faint parallax dust in front of / behind the subject for depth. */
const Dust: React.FC<{ frame: number }> = ({ frame }) => {
  const g = usePointBuffers(DUST_N);
  const mat = useMemo(() => makePointsMaterial(), []);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = g.attributes.aColor as THREE.BufferAttribute;
  const size = g.attributes.aSize as THREE.BufferAttribute;
  for (let i = 0; i < DUST_N; i++) {
    const x = (random(`dx${i}`) - 0.5) * 12;
    const y = (random(`dy${i}`) - 0.5) * 12 + 0.6 + frame * 0.0012 * (0.5 + random(`dv${i}`));
    const z = (random(`dz${i}`) - 0.5) * 12;
    pos.setXYZ(i, x, ((y + 5.4) % 12) - 5.4, z);
    col.setXYZW(i, COLORS.cyanSoft.r, COLORS.cyanSoft.g, COLORS.cyanSoft.b, 0.12 + 0.18 * random(`da${i}`));
    size.setX(i, 0.025 + 0.03 * random(`ds${i}`));
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  size.needsUpdate = true;
  return <points geometry={g} material={mat} renderOrder={0} frustumCulled={false} />;
};

/* ================================================================== scene */

export const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const s = getState(frame);
  const lungGlow = s.cloudGlow * (1 - 0.6 * s.cloudHypoxia);
  const glowColor = s.pressure > 0.05 ? mixColor(COLORS.amber, COLORS.red, s.pressure) : mixColor(COLORS.cyan, COLORS.hypoxia, s.cloudHypoxia);
  const slamFlash = s.slamRing >= 0 ? 1 - s.slamRing : 0;
  return (
    <>
      <CameraRig frame={frame} />
      <StudioLights />
      <Dust frame={frame} />
      <Skeleton />
      <Airway s={s} />
      <Lung side={-1} s={s} frame={frame} />
      <Lung side={1} s={s} frame={frame} />
      <Halo position={LUNG.center(-1)} size={2.0 * (1 - 0.15 * s.squeeze)} color={glowColor} opacity={0.38 * lungGlow} />
      <Halo position={LUNG.center(1)} size={2.0 * (1 - 0.15 * s.squeeze)} color={glowColor} opacity={0.38 * lungGlow} />
      <Heart s={s} />
      <Diaphragm s={s} />
      <Halo position={[0, -0.8 + s.lift, 0.2]} size={3.2} color="#EF4444" opacity={0.6 * slamFlash} />
      <Brain s={s} frame={frame} />
      <Food s={s} frame={frame} />
      <AirFlow s={s} />
      <AirBlast s={s} />
      <Fist s={s} />
      <ThrustArrow s={s} frame={frame} />
      <ShockRing progress={s.slamRing} position={[0, -0.78 + s.lift, 0.2]} size={2.6} color="#EF4444" />
      <ShockRing progress={s.launchRing} position={[P.lips.x, P.lips.y, P.lips.z + 0.05]} size={1.1} color="#FDBA74" />
      <BodyShell s={s} />
    </>
  );
};

