import * as THREE from "three";

export const COLORS = {
  cyan: new THREE.Color("#38BDF8"),
  cyanSoft: new THREE.Color("#7DD3FC"),
  ice: new THREE.Color("#E0F2FE"),
  hypoxia: new THREE.Color("#6D5BD0"),
  amber: new THREE.Color("#F97316"),
  red: new THREE.Color("#EF4444"),
  white: new THREE.Color("#FFFFFF"),
};

/* --------------------------------------------------------------- fresnel rim */

const fresnelVert = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const fresnelFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPower;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
    gl_FragColor = vec4(uColor * f * uIntensity, f * uIntensity);
  }
`;

/** Additive Fresnel rim – keeps translucent shells readable against the dark backdrop. */
export const makeFresnel = (color: THREE.ColorRepresentation, intensity = 1, power = 2.4) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: fresnelVert,
    fragmentShader: fresnelFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });

/** Translucent x-ray skin (spec: opacity .22, roughness .15, metalness .05, no depth write). */
export const makeShell = (color: THREE.ColorRepresentation = "#A9C4E8") =>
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
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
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

/** Soft additive glow points. Size attribute is in world units (≈ diameter). */
export const makePointsMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1920 / (2 * Math.tan((38 * Math.PI) / 360)) } },
    vertexShader: pointsVert,
    fragmentShader: pointsFrag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

/* --------------------------------------------------------------- glow sprite */

let ringTex: THREE.Texture | null = null;
/** Soft ring texture: camera-facing shockwaves read correctly from any angle. */
export const getRingTexture = (): THREE.Texture => {
  if (ringTex) return ringTex;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.62, "rgba(255,255,255,0.05)");
  g.addColorStop(0.8, "rgba(255,255,255,1)");
  g.addColorStop(0.88, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ringTex = new THREE.CanvasTexture(canvas);
  ringTex.colorSpace = THREE.SRGBColorSpace;
  return ringTex;
};

let glowTex: THREE.Texture | null = null;
/** Radial-gradient texture for additive halo sprites (cheap deterministic "bloom"). */
export const getGlowTexture = (): THREE.Texture => {
  if (glowTex) return glowTex;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.55)");
  g.addColorStop(0.6, "rgba(255,255,255,0.12)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  glowTex = new THREE.CanvasTexture(canvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
};
