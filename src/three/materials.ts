import * as THREE from "three";
import { random } from "remotion";
import { THIGH, VEIN } from "./paths";

export const COLORS = {
  cyan: new THREE.Color("#38BDF8"),
  cyanSoft: new THREE.Color("#7DD3FC"),
  ice: new THREE.Color("#E0F2FE"),
  amber: new THREE.Color("#F97316"),
  gold: new THREE.Color("#FBBF24"),
  red: new THREE.Color("#EF4444"),
  white: new THREE.Color("#FFFFFF"),
};

/* --------------------------------------------------------------- fresnel rim */

const fresnelVert = (faded: boolean) => /* glsl */ `
  ${faded ? "attribute float fade; varying float vFade;" : ""}
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    ${faded ? "vFade = fade;" : ""}
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const fresnelFrag = (faded: boolean) => /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPower;
  ${faded ? "varying float vFade;" : ""}
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower) * uIntensity ${faded ? "* vFade" : ""};
    gl_FragColor = vec4(uColor * f, f);
  }
`;

/**
 * Additive Fresnel rim – keeps translucent shells readable against the dark backdrop.
 * `faded` reads the geometry's `fade` attribute so open shell ends dissolve.
 */
export const makeFresnel = (color: THREE.ColorRepresentation, intensity = 1, power = 2.4, faded = false) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: fresnelVert(faded),
    fragmentShader: fresnelFrag(faded),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });

/** Translucent x-ray skin (spec: opacity .22, roughness .15, metalness .05, no depth write). */
export const makeShell = (color: THREE.ColorRepresentation = "#A9C4E8", faded = false) =>
  new THREE.MeshPhysicalMaterial({
    color,
    transparent: true,
    opacity: 0.22,
    roughness: 0.15,
    metalness: 0.05,
    depthWrite: false,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    side: THREE.FrontSide,
    vertexColors: faded,
  });

/* --------------------------------------------------------------- shader patches */

type Patch = {
  uniforms?: Record<string, THREE.IUniform>;
  vertexHead?: string;
  vertexMain?: string;
  fragHead?: string;
  fragEmissive?: string;
};

/** Inject small GLSL snippets into a built-in material (keeps PBR lighting, adds custom emissive logic). */
export const patchMaterial = <M extends THREE.Material>(mat: M, key: string, p: Patch): M => {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, p.uniforms ?? {});
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${p.vertexHead ?? ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${p.vertexMain ?? ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${p.fragHead ?? ""}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${p.fragEmissive ?? ""}`);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
};

/** Per-vertex emissive strength (attribute aGlow) – lets the swelling glow hottest where it bulges. */
export const withVertexGlow = <M extends THREE.MeshStandardMaterial>(mat: M, key: string) =>
  patchMaterial(mat, key, {
    vertexHead: "attribute float aGlow; varying float vGlow;",
    vertexMain: "vGlow = aGlow;",
    fragHead: "varying float vGlow;",
    fragEmissive: "totalEmissiveRadiance *= vGlow;",
  });

export type FillUniforms = { uFillY: THREE.IUniform<number>; uFillColor: THREE.IUniform<THREE.Color>; uFillGlow: THREE.IUniform<number> };

/** Vessel material whose blood turns cyan below a rising world-space level (the drug arriving). */
export const makeFillVesselMaterial = (key: string) => {
  const uniforms: FillUniforms = {
    uFillY: { value: -99 },
    uFillColor: { value: new THREE.Color("#22B8F0") },
    uFillGlow: { value: 0.75 },
  };
  const mat = new THREE.MeshPhysicalMaterial({
    color: "#991B1B",
    roughness: 0.3,
    clearcoat: 0.8,
    clearcoatRoughness: 0.2,
    transparent: true,
    opacity: 0.92,
    emissive: new THREE.Color("#DC2626"),
    emissiveIntensity: 0.4,
  });
  patchMaterial(mat, key, {
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexHead: "varying float vWY;",
    vertexMain: "vWY = (modelMatrix * vec4(transformed, 1.0)).y;",
    fragHead: "uniform float uFillY; uniform vec3 uFillColor; uniform float uFillGlow; varying float vWY;",
    fragEmissive: /* glsl */ `
      float fillK = smoothstep(uFillY + 0.1, uFillY - 0.1, vWY);
      float band = exp(-pow((vWY - uFillY) / 0.22, 2.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, uFillColor * 0.55, fillK * 0.7);
      totalEmissiveRadiance = mix(totalEmissiveRadiance, uFillColor * uFillGlow, fillK) + uFillColor * band * 1.6 * step(-50.0, uFillY);
    `,
  });
  return { mat, uniforms };
};

/* --------------------------------------------------------------- vessel highway */

const pathVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const pathFrag = /* glsl */ `
  uniform float uHead;
  uniform float uTrail;
  uniform vec3 uBase;
  uniform vec3 uFill;
  uniform float uBaseA;
  uniform float uFillA;
  uniform float uAlpha;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float u = vUv.x;
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.3);
    float filled = smoothstep(uHead + 0.002, uHead - 0.002, u);
    float head = exp(-pow((uHead - u) / uTrail, 2.0)) * filled;
    vec3 col = mix(uBase, uFill, filled) + vec3(0.85, 0.97, 1.0) * head * 1.3;
    float a = mix(uBaseA, uFillA, filled) * (0.5 + 0.5 * rim) + head * 0.9;
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * uAlpha);
  }
`;

/** Tube shader: dim red vessel that fills with glowing cyan behind a travelling head (uv.x = path u). */
export const makePathMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: {
      uHead: { value: -1 },
      uTrail: { value: 0.03 },
      uBase: { value: new THREE.Color("#B91C1C") },
      uFill: { value: new THREE.Color("#38BDF8") },
      uBaseA: { value: 0.55 },
      uFillA: { value: 0.85 },
      uAlpha: { value: 1 },
    },
    vertexShader: pathVert,
    fragmentShader: pathFrag,
    transparent: true,
    depthWrite: false,
  });

/* --------------------------------------------------------------- particles */

const pointsVert = /* glsl */ `
  attribute vec4 aColor;
  attribute float aSize;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vColor = aColor;
    gl_PointSize = min(aSize * uScale / max(0.1, -mv.z), 70.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const pointsFrag = /* glsl */ `
  varying vec4 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    float core = smoothstep(1.0, 0.0, d);
    float a = pow(core, 1.8) * vColor.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor.rgb * a, a);
  }
`;

/**
 * Soft glow points. Size attribute is in world units (≈ diameter). Additive by default (sparks on dark);
 * `additive = false` blends normally (premultiplied) so a colour stays itself over bright tissue.
 */
export const makePointsMaterial = (additive = true) =>
  new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1920 / (2 * Math.tan((38 * Math.PI) / 360)) } },
    vertexShader: pointsVert,
    fragmentShader: pointsFrag,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    premultipliedAlpha: !additive,
  });

/* --------------------------------------------------------------- sprite textures */

const radialTexture = (size: number, stops: [number, string][]) => {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

let ringTex: THREE.Texture | null = null;
/** Soft ring texture: camera-facing shockwaves read correctly from any angle. */
export const getRingTexture = (): THREE.Texture =>
  (ringTex ??= radialTexture(256, [
    [0, "rgba(255,255,255,0)"],
    [0.62, "rgba(255,255,255,0.05)"],
    [0.8, "rgba(255,255,255,1)"],
    [0.88, "rgba(255,255,255,0.35)"],
    [1, "rgba(255,255,255,0)"],
  ]));

let glowTex: THREE.Texture | null = null;
/** Radial-gradient texture for additive halo sprites (cheap deterministic "bloom"). */
export const getGlowTexture = (): THREE.Texture =>
  (glowTex ??= radialTexture(128, [
    [0, "rgba(255,255,255,1)"],
    [0.25, "rgba(255,255,255,0.55)"],
    [0.6, "rgba(255,255,255,0.12)"],
    [1, "rgba(255,255,255,0)"],
  ]));

/* --------------------------------------------------------------- thigh textures */

let muscleTex: THREE.Texture | null = null;
/** Muscle fibres running along the limb (u = around the cylinder). */
export const getMuscleTexture = (): THREE.Texture => {
  if (muscleTex) return muscleTex;
  const W = 512;
  const H = 8;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  for (let x = 0; x < W; x++) {
    const shade = 0.74 + 0.26 * (0.5 + 0.5 * Math.sin(x * 0.7 + random(`ms${x >> 3}`) * 6));
    const line = x % 9 === 0 || random(`ml${x}`) < 0.05 ? 0.55 : 1;
    const k = shade * line;
    ctx.fillStyle = `rgb(${Math.round(225 * k)},${Math.round(70 * k)},${Math.round(78 * k)})`;
    ctx.fillRect(x, 0, 1, H);
  }
  muscleTex = new THREE.CanvasTexture(canvas);
  muscleTex.colorSpace = THREE.SRGBColorSpace;
  muscleTex.wrapS = THREE.RepeatWrapping;
  muscleTex.repeat.set(3, 1);
  return muscleTex;
};

let cutTex: THREE.Texture | null = null;
/**
 * Cross-section of the thigh: skin, fat lobules, muscle fascicles (Voronoi), fascia,
 * femur with marrow, and the vein the drug leaves through. Seeded → identical everywhere.
 * Canvas u ↔ thigh-local -z, v ↔ thigh-local y.
 */
export const getThighCutTexture = (): THREE.Texture => {
  if (cutTex) return cutTex;
  const S = 512;
  const R = THIGH.rSkin;
  const canvas = document.createElement("canvas");
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(S, S);

  type Seed = { y: number; z: number; k: number };
  const seedsIn = (n: number, r0: number, r1: number, tag: string): Seed[] =>
    Array.from({ length: n }, (_, i) => {
      const r = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * random(`${tag}r${i}`));
      const a = random(`${tag}a${i}`) * Math.PI * 2;
      return { y: r * Math.sin(a), z: r * Math.cos(a), k: random(`${tag}k${i}`) };
    });
  const fasc = seedsIn(130, THIGH.rBone + 0.04, THIGH.rMuscle, "f");
  const comp = seedsIn(5, 0.55, 0.8, "c");
  const lob = seedsIn(70, THIGH.rMuscle, THIGH.rFat, "l");
  /** Nearest seed + true distance to the cell border (bisector with the 2nd nearest): constant-width lines. */
  const near2 = (seeds: Seed[], y: number, z: number) => {
    let d1 = 1e9;
    let d2 = 1e9;
    let a = seeds[0];
    let b = seeds[0];
    for (const s of seeds) {
      const d = (s.y - y) ** 2 + (s.z - z) ** 2;
      if (d < d1) {
        d2 = d1;
        b = a;
        d1 = d;
        a = s;
      } else if (d < d2) {
        d2 = d;
        b = s;
      }
    }
    const ab = Math.max(1e-6, Math.hypot(a.y - b.y, a.z - b.z));
    return { gap: (d2 - d1) / (2 * ab), k: a.k };
  };
  const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, k)));

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const y = (1 - (2 * (py + 0.5)) / S) * R;
      const z = -((2 * (px + 0.5)) / S - 1) * R;
      const r = Math.hypot(y, z);
      let c: number[] = [0, 0, 0, 0];
      if (r <= R) {
        if (r > THIGH.rFat) {
          c = mix([238, 176, 158, 255], [205, 128, 112, 255], (r - (R - 0.03)) / 0.03);
        } else if (r > THIGH.rMuscle + 0.02) {
          const v = near2(lob, y, z);
          c = mix([206, 152, 52, 255], [250, 214, 118 + 20 * v.k, 255], v.gap / 0.01);
        } else if (r > THIGH.rMuscle) {
          c = [246, 226, 220, 255];
        } else if (r > THIGH.rBone) {
          const v = near2(fasc, y, z);
          const cmp = near2(comp, y, z);
          const shade = 0.8 + 0.2 * v.k;
          c = mix([110, 16, 26, 255], [205 * shade, 44 * shade, 52 * shade, 255], v.gap / 0.008);
          // intermuscular septa: thin pale fascia between the compartments
          c = mix(mix(c, [226, 170, 176, 255], 0.55), c, (cmp.gap - 0.002) / 0.006);
          if (r < THIGH.rBone + 0.025) c = [246, 226, 220, 255];
        } else if (r > 0.19) {
          c = [238 + 8 * random(`bc${px >> 2}-${py >> 2}`), 241, 246, 255];
        } else {
          const sp = random(`mr${px >> 1}-${py >> 1}`);
          c = [246 - 30 * sp, 200 - 40 * sp, 112 - 20 * sp, 255];
        }
        // the vein that drains the injection site (+ its artery)
        const dv = Math.hypot(y - VEIN.y, z - VEIN.z);
        const da = Math.hypot(y - (VEIN.y + 0.08), z - (VEIN.z - 0.2));
        if (dv < VEIN.r) c = mix([120, 26, 40, 255], [150, 40, 60, 255], dv / VEIN.r);
        if (da < 0.055) c = [232, 58, 66, 255];
        // anti-aliased rim
        c[3] = 255 * Math.min(1, (R - r) * (S / (2 * R)));
      }
      const o = (py * S + px) * 4;
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = c[3];
    }
  }
  ctx.putImageData(img, 0, 0);
  cutTex = new THREE.CanvasTexture(canvas);
  cutTex.colorSpace = THREE.SRGBColorSpace;
  return cutTex;
};
