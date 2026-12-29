import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { addWind, buildBroadleafCanopy, buildConiferCanopy, foliageMaterial, windTime } from './foliage';
import { ARENA_HALF_SIZE, ARENA_SIZE } from './kart';
import {
  createBarkPBR,
  createBrushedSteelPBR,
  createConcretePBR,
  createContactShadowTexture,
  createDirtPBR,
  createGravelPBR,
  createMeadowGrassPBR,
  createMossyRockPBR,
  createMudPBR,
  createRockPBR,
  createWaterNormalMap,
  type PBRTextureSet,
} from './textures';

export interface GrassPatch {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface PondConfig {
  x: number;
  z: number;
  radius: number;
}

export interface ArenaHill {
  id: string;
  x: number;
  z: number;
  height: number;
  sigma: number;
}

interface MoundDef {
  x: number;
  z: number;
  height: number;
  sigma: number;
}

// 4 strategic driveable mountain hills scaled for the larger 240x240 playground
export const ARENA_HILLS: ArenaHill[] = [
  { id: 'hill-nw', x: -48, z: -48, height: 6.8, sigma: 13.5 },
  { id: 'hill-ne', x: 48, z: -48, height: 6.2, sigma: 13.2 },
  { id: 'hill-sw', x: -48, z: 48, height: 6.3, sigma: 13.2 },
  { id: 'hill-se', x: 48, z: 48, height: 6.9, sigma: 13.5 },
];

const ARENA_MOUNDS: MoundDef[] = [
  { x: -82, z: -76, height: 2.6, sigma: 22 },
  { x: 82, z: 74, height: 2.8, sigma: 23 },
  { x: -82, z: 28, height: 2.4, sigma: 21 },
  { x: 14, z: -80, height: 2.3, sigma: 21 },
  { x: -14, z: 80, height: 2.5, sigma: 22 },
];

export const POND_CONFIG: PondConfig = {
  x: 74,
  z: -58,
  radius: 17.5,
};

export const CENTER_RAMP = {
  x: 0,
  z: 0,
  halfW: 7.0,
  halfL: 14.5,
  peakHeight: 2.55,
};

export const GRASS_PATCHES: GrassPatch[] = [
  { id: 'grass-1', x: -24, z: -15, radius: 11.8 },
  { id: 'grass-2', x: 24, z: 15, radius: 11.8 },
  { id: 'grass-3', x: 40, z: -22, radius: 12.2 },
  { id: 'grass-4', x: 92, z: -26, radius: 11.6 },
  { id: 'grass-5', x: -84, z: -24, radius: 12.8 },
  { id: 'grass-6', x: 84, z: 24, radius: 12.6 },
  { id: 'grass-7', x: -36, z: 86, radius: 12.4 },
  { id: 'grass-8', x: 36, z: 86, radius: 12.2 },
];

export function getTerrainHeight(x: number, z: number): number {
  let h = 0;

  for (const hill of ARENA_HILLS) {
    const dx = x - hill.x;
    const dz = z - hill.z;
    const distSq = dx * dx + dz * dz;
    const s2 = hill.sigma * hill.sigma;
    if (distSq < s2 * 7.5) {
      h += hill.height * Math.exp(-distSq / (2 * s2));
    }
  }

  for (const m of ARENA_MOUNDS) {
    const dx = x - m.x;
    const dz = z - m.z;
    const distSq = dx * dx + dz * dz;
    const s2 = m.sigma * m.sigma;
    if (distSq < s2 * 7) {
      h += m.height * Math.exp(-distSq / (2 * s2));
    }
  }

  if (Math.abs(x - CENTER_RAMP.x) < CENTER_RAMP.halfW && Math.abs(z - CENTER_RAMP.z) < CENTER_RAMP.halfL) {
    const zDist = Math.abs(z - CENTER_RAMP.z) / CENTER_RAMP.halfL;
    const rampProfile = 1 - zDist * zDist;
    const xEdge = THREE.MathUtils.clamp((CENTER_RAMP.halfW - Math.abs(x - CENTER_RAMP.x)) / 1.4, 0, 1);
    h = Math.max(h, CENTER_RAMP.peakHeight * rampProfile * xEdge);
  }

  const pdx = x - POND_CONFIG.x;
  const pdz = z - POND_CONFIG.z;
  const pDist = Math.hypot(pdx, pdz);
  if (pDist < POND_CONFIG.radius + 7) {
    const t = THREE.MathUtils.clamp((POND_CONFIG.radius + 7 - pDist) / 10, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    h = THREE.MathUtils.lerp(h, -0.82, smooth);
  }

  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > ARENA_HALF_SIZE - 2) {
    const out = Math.min(34, edgeDist - (ARENA_HALF_SIZE - 2));
    const wave = 0.72 + 0.28 * Math.sin(Math.atan2(z, x) * 7.0);
    h += Math.pow(out / 26, 1.55) * 6.5 * wave;
  }

  return h;
}

export const getGroundHeight = getTerrainHeight;

export function isInPond(x: number, z: number): boolean {
  const dx = x - POND_CONFIG.x;
  const dz = z - POND_CONFIG.z;
  const r = POND_CONFIG.radius - 1.1;
  return dx * dx + dz * dz <= r * r;
}

export function getStealthGrassPatch(x: number, z: number): GrassPatch | null {
  for (const patch of GRASS_PATCHES) {
    const dx = x - patch.x;
    const dz = z - patch.z;
    const r = patch.radius - 0.9;
    if (dx * dx + dz * dz <= r * r) {
      return patch;
    }
  }
  return null;
}

export function isInStealthGrass(x: number, z: number): boolean {
  return getStealthGrassPatch(x, z) !== null;
}

function hash2(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function ridgeNoise(angle: number, freq: number, seed: number): number {
  const v =
    Math.sin(angle * freq + seed * 1.7) * 0.55 +
    Math.sin(angle * freq * 2.13 - seed * 2.3) * 0.3 +
    Math.sin(angle * freq * 4.07 + seed * 0.9) * 0.15;
  return 1 - Math.abs(v);
}

/**
 * Builds a short, thin, dense 9-blade curved grass clump (width ~0.045m, height 0.34–0.66m)
 * with darkened root AO -> natural sage-olive -> warm dry straw tips.
 * Replaces the old oversized triangular blades!
 */
function buildGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];

  const rootCol = new THREE.Color(0x3a4a2b);
  const midCol = new THREE.Color(0x5b6e42);
  const tipCol = new THREE.Color(0x8e8e62);

  const bladeCount = 6;
  for (let i = 0; i < bladeCount; i++) {
    const rot = (i / bladeCount) * Math.PI * 2 + (hash2(i, 3.1) - 0.5) * 0.4;
    const h = 0.38 + hash2(i, 7.3) * 0.34;
    const w = 0.056 + hash2(i, 5.7) * 0.026;
    const lean = 0.12 + hash2(i, 9.2) * 0.18;
    const offR = 0.05 + hash2(i, 1.9) * 0.19;
    const bx = Math.cos(rot) * offR;
    const bz = Math.sin(rot) * offR;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const perpX = -sin;
    const perpZ = cos;

    // Lower segment (base -> mid bend)
    const p0L = [bx - perpX * w, 0, bz - perpZ * w];
    const p0R = [bx + perpX * w, 0, bz + perpZ * w];
    const mY = h * 0.54;
    const mOff = lean * 0.38;
    const p1L = [bx + cos * mOff - perpX * w * 0.65, mY, bz + sin * mOff - perpZ * w * 0.65];
    const p1R = [bx + cos * mOff + perpX * w * 0.65, mY, bz + sin * mOff + perpZ * w * 0.65];
    // Tapered arching tip
    const tip = [bx + cos * lean, h, bz + sin * lean];

    positions.push(...p0L, ...p0R, ...p1L, ...p0R, ...p1R, ...p1L);
    colors.push(
      rootCol.r, rootCol.g, rootCol.b,
      rootCol.r, rootCol.g, rootCol.b,
      midCol.r, midCol.g, midCol.b,
      rootCol.r, rootCol.g, rootCol.b,
      midCol.r, midCol.g, midCol.b,
      midCol.r, midCol.g, midCol.b
    );

    positions.push(...p1L, ...p1R, ...tip);
    colors.push(
      midCol.r, midCol.g, midCol.b,
      midCol.r, midCol.g, midCol.b,
      tipCol.r, tipCol.g, tipCol.b
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an irregular, angular, partly-flat-bottomed rock geometry variant
 * with crevice darkening and subtle upward-facing moss vertex mask.
 */
function buildRealisticBoulderGeometry(variant = 0): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.18, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const sA = 1.7 + variant * 2.13;
  const sB = 3.1 + variant * 1.47;
  const sx = variant === 1 ? 1.35 : variant === 2 ? 0.92 : 1.12;
  const sy = variant === 1 ? 0.62 : variant === 2 ? 1.18 : 0.88;
  const sz = variant === 1 ? 1.1 : variant === 2 ? 0.98 : 1.04;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = Math.sin(v.x * 2.6 + sA) * Math.cos(v.z * 2.3 - sB) * 0.22;
    const n2 = Math.sin(v.y * 4.1 + v.x * 2.2 - sA) * 0.13;
    // Slight angular rock shelf faceting
    const ledge = Math.round(v.y * 4) / 4 * 0.08;
    const flattenBottom = v.y < -0.35 ? 0.45 : 1.0;
    const scale = 0.86 + n1 + n2;
    pos.setXYZ(i, v.x * scale * sx, (v.y * scale + ledge) * flattenBottom * sy, v.z * scale * sz);
  }
  geo.computeVertexNormals();
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const stoneCol = new THREE.Color(0xf4f1ea);
  const mossCol = new THREE.Color(0x6c8050);
  const baseAo = new THREE.Color(0x7d786d);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const up = THREE.MathUtils.clamp((norm.getY(i) - 0.38) * 1.65, 0, 1);
    const ao = THREE.MathUtils.clamp((pos.getY(i) + 0.5) * 0.9, 0, 1);
    c.copy(baseAo).lerp(stoneCol, ao * 0.72 + 0.28).lerp(mossCol, up * 0.58);
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

/**
 * Generates an RGBA splat map DataTexture (192x192) controlling the 4-layer ground PBR blend:
 *   R = packed dirt + dual worn wheel-rut tracks
 *   G = damp pond-bank mud
 *   B = crushed hill/ramp/perimeter gravel
 *   base (1 - R - G - B) = natural meadow grass
 */
function createTerrainSplatDataTexture(terrainSize: number): THREE.DataTexture {
  const res = 192;
  const data = new Uint8Array(res * res * 4);
  const half = terrainSize * 0.5;

  for (let j = 0; j < res; j++) {
    const vz = ((j / (res - 1)) * 2 - 1) * half;
    for (let i = 0; i < res; i++) {
      const vx = ((i / (res - 1)) * 2 - 1) * half;
      const rCenter = Math.hypot(vx, vz);
      const wy = getTerrainHeight(vx, vz);
      const noise = Math.sin(vx * 0.14) * Math.cos(vz * 0.13) * 0.5 + Math.sin(vx * 0.06 - vz * 0.08) * 0.5;

      // R: Dirt loop road + cross lanes + darker twin wheel-rut tracks!
      const loopDist = Math.abs(rCenter - 68);
      let dirt = THREE.MathUtils.clamp(1 - (loopDist - 2.6) / 4.8, 0, 1);
      // Center cross approach lanes
      const crossX = THREE.MathUtils.clamp(1 - (Math.abs(vx) - 3.2) / 3.8, 0, 1) * (Math.abs(vz) < 74 ? 1 : 0);
      const crossZ = THREE.MathUtils.clamp(1 - (Math.abs(vz) - 3.2) / 3.8, 0, 1) * (Math.abs(vx) < 74 ? 1 : 0);
      dirt = Math.max(dirt, Math.max(crossX, crossZ) * 0.85);
      // Dual parallel wheel-rut emphasis inside the dirt loop
      const rutA = Math.exp(-Math.pow((rCenter - 66.4) / 0.95, 2));
      const rutB = Math.exp(-Math.pow((rCenter - 69.6) / 0.95, 2));
      const rutAlpha = Math.max(rutA, rutB);
      dirt = THREE.MathUtils.clamp(dirt + rutAlpha * 0.35 + (noise * 0.12 - 0.04) * dirt, 0, 1);

      // G: Damp dark mud around pond basin & wet dips
      const pDist = Math.hypot(vx - POND_CONFIG.x, vz - POND_CONFIG.z);
      const mudRing = THREE.MathUtils.clamp(1 - (pDist - (POND_CONFIG.radius - 0.5)) / 6.8, 0, 1);
      const lowDip = wy < 0.05 ? THREE.MathUtils.clamp((-wy + 0.05) * 1.4, 0, 0.9) : 0;
      const mud = THREE.MathUtils.clamp(Math.max(mudRing, lowDip) + noise * 0.1 * mudRing, 0, 1);

      // B: Crushed stone gravel on hill flanks, ramp aprons & valley edge
      let gravel = 0;
      if (wy > 1.25 && Math.abs(vx) < ARENA_HALF_SIZE && Math.abs(vz) < ARENA_HALF_SIZE) {
        const slopeBand = Math.sin(THREE.MathUtils.clamp((wy - 1.25) / 3.4, 0, 1) * Math.PI);
        gravel = Math.max(gravel, slopeBand * 0.85);
      }
      // Ramp gravel apron
      if (Math.abs(vx) < 10.5 && Math.abs(vz) < 14.5) {
        gravel = Math.max(gravel, 0.45 * THREE.MathUtils.clamp(1 - (Math.abs(vx) - 6) / 4.5, 0, 1));
      }
      // Rim gravel transition near boundary fence
      const edgeDist = Math.max(Math.abs(vx), Math.abs(vz));
      if (edgeDist > ARENA_HALF_SIZE - 8) {
        gravel = Math.max(gravel, THREE.MathUtils.clamp((edgeDist - (ARENA_HALF_SIZE - 8)) / 9, 0, 0.82));
      }
      gravel = THREE.MathUtils.clamp(gravel + noise * 0.14 * gravel, 0, 1);

      // A stores wheel-rut darkening factor (0 = normal, 1 = deep tire rut)
      const idx = (j * res + i) * 4;
      data[idx] = Math.round(dirt * 255);
      data[idx + 1] = Math.round(mud * 255);
      data[idx + 2] = Math.round(gravel * 255);
      data[idx + 3] = Math.round(rutAlpha * 255);
    }
  }

  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft volumetric-style radial cloud billboard texture with warm sunlit tops.
 */
function createCloudBillboardTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const puffs = [
    [68, 76, 46, 32],
    [116, 56, 58, 42],
    [168, 66, 50, 36],
    [198, 82, 34, 24],
    [98, 82, 54, 28],
    [150, 86, 52, 26],
  ];
  for (const [cx, cy, rx, ry] of puffs) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const grad = ctx.createRadialGradient(0, -rx * 0.25, rx * 0.1, 0, 0, rx);
    grad.addColorStop(0, 'rgba(255, 253, 248, 0.88)');
    grad.addColorStop(0.55, 'rgba(226, 232, 240, 0.56)');
    grad.addColorStop(1, 'rgba(203, 213, 225, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an atmospheric Rayleigh/Mie sky dome ShaderMaterial responding to weather.
 */
function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunPower: { value: number };
    uTime: { value: number };
  };
} {
  const uniforms = {
    uZenithColor: { value: new THREE.Color(0x3b6a9c) },
    uHorizonColor: { value: new THREE.Color(0xd6e1e8) },
    uGroundColor: { value: new THREE.Color(0x535c43) },
    uSunColor: { value: new THREE.Color(0xffe8c0) },
    uSunDir: { value: new THREE.Vector3(92, 46, 68).normalize() },
    uSunPower: { value: 1.48 },
    uTime: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uSunPower;
      uniform float uTime;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        return vnoise(p) * 0.65 + vnoise(p * 2.15 + vec2(3.1, -1.7)) * 0.35;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        vec3 sDir = normalize(uSunDir);
        float h = dir.y;
        float rayleigh = pow(clamp(h, 0.0, 1.0), 0.5);
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uZenithColor, rayleigh)
          : mix(uHorizonColor, uGroundColor, pow(clamp(-h, 0.0, 1.0), 0.48));

        // Warm Mie forward-scattering sky glow concentrated around the sun side of the horizon
        float sunAmt = max(dot(dir, sDir), 0.0);
        float horizonBand = exp(-abs(h) * 7.2);
        vec3 horizTint = mix(uHorizonColor, uSunColor, (0.14 + 0.42 * pow(sunAmt, 3.0)) * clamp(uSunPower, 0.0, 1.4));
        col = mix(col, horizTint, horizonBand * 0.52);

        // Drifting soft clouds with silver-gold backlit sun rims (2-octave fast GPU shader!)
        if (h > 0.025) {
          vec2 drift = vec2(uTime * 0.0085, uTime * 0.003);
          vec2 skyUv = dir.xz / (h + 0.16) * 1.1;
          float cloudDensity = smoothstep(0.46, 0.84, fbm(skyUv * 1.6 + drift + vec2(1.7, -0.9)));
          float cloudMask = cloudDensity * smoothstep(0.025, 0.22, h) * (1.0 - smoothstep(0.76, 1.0, h) * 0.28);
          float silverRim = (1.0 - cloudDensity * 0.55) * pow(sunAmt, 6.0);
          vec3 cloudCol = mix(
            mix(uHorizonColor, vec3(0.97, 0.96, 0.94), 0.55),
            uSunColor * 1.28,
            clamp((0.28 * pow(sunAmt, 2.0) + silverRim * 0.95) * uSunPower, 0.0, 1.0)
          );
          col = mix(col, cloudCol, cloudMask * 0.48);
        }

        // Real multi-stage sunlight sky bloom: wide atmospheric scatter + golden corona + solar disc
        col += uSunColor * pow(sunAmt, 4.0) * 0.16 * uSunPower;
        col += uSunColor * pow(sunAmt, 16.0) * 0.34 * uSunPower;
        col += uSunColor * pow(sunAmt, 96.0) * 0.65 * uSunPower;
        col += uSunColor * pow(sunAmt, 520.0) * 2.15 * uSunPower;
        // Subtle crisp solar core disc edge
        col += uSunColor * smoothstep(0.9990, 0.9996, sunAmt) * 2.4 * uSunPower;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(680, 40, 24), mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

function buildMountainRange(options: {
  innerRadius: number;
  peakRadius: number;
  outerRadius: number;
  radialSegments: number;
  maxHeight: number;
  minHeight: number;
  seed: number;
  distant: boolean;
  hazeBlend?: number;
  hazeColor?: number;
  rockPBR: PBRTextureSet;
}): THREE.Mesh {
  const {
    innerRadius,
    peakRadius,
    outerRadius,
    radialSegments,
    maxHeight,
    minHeight,
    seed,
    distant,
    hazeBlend = distant ? 0.48 : 0.08,
    hazeColor = 0xcfe2f2,
    rockPBR,
  } = options;

  const ringCount = 7;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const meadowGreen = new THREE.Color(distant ? 0x627362 : 0x5c6d4a);
  const forestGreen = new THREE.Color(distant ? 0x4b5e54 : 0x45583d);
  const screeBrown = new THREE.Color(0x877d6d);
  const graniteBrown = new THREE.Color(distant ? 0x7b7d82 : 0x857c71);
  const slateGray = new THREE.Color(distant ? 0x8a95a2 : 0x798087);
  const snowWhite = new THREE.Color(0xe6eaee);
  const snowBlue = new THREE.Color(0xc2cedb);
  const aerialHaze = new THREE.Color(hazeColor);

  const ringFractions = [0.0, 0.18, 0.36, 0.56, 0.72, 0.87, 1.0];

  for (let i = 0; i <= radialSegments; i++) {
    const t = i / radialSegments;
    const angle = t * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Multi-octave jagged ridge & gully profile
    const oct1 = ridgeNoise(angle, distant ? 6 : 7, seed);
    const oct2 = ridgeNoise(angle, distant ? 13 : 14, seed + 3.7);
    const oct3 = ridgeNoise(angle, distant ? 23 : 26, seed + 7.9);
    const gully = 0.82 + 0.18 * Math.sin(angle * 31 + seed * 4.2);
    const asymValley =
      0.35 +
      0.65 * (0.5 + 0.5 * Math.sin(angle * (distant ? 3 : 4) + seed * 1.1)) *
      (0.7 + 0.3 * Math.cos(angle * 7 - seed * 0.6));

    const ridgeFactor =
      Math.pow(Math.max(0, oct1 * 0.54 + oct2 * 0.3 + oct3 * 0.16), 1.38) * asymValley * gully;
    const peakHeight = minHeight + ridgeFactor * (maxHeight - minHeight);

    const baseRadJitter = (hash2(i % radialSegments, seed + 1.2) - 0.5) * (distant ? 30 : 18);
    const crestRadShift = Math.sin(angle * 9 + seed * 1.5) * (distant ? 24 : 14);
    const shoulderWave = 0.85 + 0.3 * ridgeNoise(angle, 15, seed + 5.1);

    const totalSpan = outerRadius - innerRadius;
    const peakOffset = (peakRadius - innerRadius) / totalSpan;
    const ringRadii = ringFractions.map((f, r) => {
      const baseR = innerRadius + f * totalSpan + baseRadJitter * (1 - Math.abs(f - 0.5));
      if (r === 3 || r === 4) return baseR + crestRadShift * (r === 4 ? 1 : 0.5);
      return baseR;
    });

    const ringHeights = [
      -3.0,
      peakHeight * 0.22 * shoulderWave,
      peakHeight * 0.48 * shoulderWave,
      peakHeight * (0.76 + (hash2(i % radialSegments, seed + 2.4) - 0.5) * 0.14),
      peakHeight,
      peakHeight * (0.54 + (hash2(i % radialSegments, seed + 4.8) - 0.5) * 0.16) * (0.9 + peakOffset * 0.1),
      -5.0,
    ];

    for (let r = 0; r < ringCount; r++) {
      positions.push(cosA * ringRadii[r], ringHeights[r], sinA * ringRadii[r]);
      uvs.push(t * (distant ? 34 : 24), (r / (ringCount - 1)) * 5);
    }
  }

  for (let i = 0; i < radialSegments; i++) {
    for (let r = 0; r < ringCount - 1; r++) {
      const a = i * ringCount + r;
      const b = (i + 1) * ringCount + r;
      const c = (i + 1) * ringCount + (r + 1);
      const d = i * ringCount + (r + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const col = new THREE.Color();
  const tmpColor = new THREE.Color();

  for (let v = 0; v < posAttr.count; v++) {
    const y = posAttr.getY(v);
    const ny = Math.abs(normAttr.getY(v));
    const slope = 1 - THREE.MathUtils.clamp(ny, 0, 1);
    const hNorm = THREE.MathUtils.clamp(y / maxHeight, 0, 1);

    if (distant) {
      if (hNorm < 0.24) {
        col.copy(meadowGreen).lerp(forestGreen, hNorm / 0.24);
      } else if (hNorm < 0.56) {
        const rockMix = THREE.MathUtils.clamp((hNorm - 0.24) / 0.34 + slope * 0.38, 0, 1);
        tmpColor.copy(graniteBrown).lerp(slateGray, 0.5);
        col.copy(forestGreen).lerp(tmpColor, rockMix);
      } else {
        const snowLine = 0.56 + slope * 0.22;
        const snowMix = THREE.MathUtils.clamp((hNorm - snowLine) / 0.2, 0, 1);
        tmpColor.copy(slateGray).lerp(graniteBrown, 0.32);
        const capCol = snowWhite.clone().lerp(snowBlue, Math.min(1, slope * 1.4));
        col.copy(tmpColor).lerp(capCol, snowMix);
      }
    } else {
      if (hNorm < 0.34) {
        col.copy(meadowGreen).lerp(forestGreen, hNorm / 0.34);
      } else if (hNorm < 0.62) {
        const screeMix = THREE.MathUtils.clamp((hNorm - 0.34) / 0.28 + slope * 0.35, 0, 1);
        col.copy(forestGreen).lerp(screeBrown, screeMix);
      } else {
        const rockMix = THREE.MathUtils.clamp((hNorm - 0.52) / 0.3 + slope * 0.5, 0, 1);
        tmpColor.copy(graniteBrown).lerp(slateGray, 0.5);
        col.copy(screeBrown).lerp(tmpColor, rockMix);
      }
      if (hNorm > 0.8 && slope < 0.56) {
        col.lerp(snowBlue, ((hNorm - 0.8) / 0.2) * 0.46);
      }
    }

    // Subtle aerial-perspective atmospheric haze separating layered mountain ridges
    col.lerp(aerialHaze, hazeBlend * (0.65 + 0.35 * (1 - hNorm)));

    colors[v * 3] = col.r;
    colors[v * 3 + 1] = col.g;
    colors[v * 3 + 2] = col.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    map: rockPBR.map,
    normalMap: rockPBR.normalMap,
    normalScale: new THREE.Vector2(distant ? 1.2 : 1.45, distant ? 1.2 : 1.45),
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    fog: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export class ValleyEnvironment {
  public readonly group = new THREE.Group();
  private skyDome: ReturnType<typeof createSkyDome>;
  private cloudsGroup: THREE.Group;
  private grassInstanced: THREE.InstancedMesh;
  private patchRustle: number[] = GRASS_PATCHES.map(() => 0);
  private waterNormalTex: THREE.CanvasTexture;
  private waterFoamMat: THREE.MeshBasicMaterial;
  private waterMat: THREE.MeshStandardMaterial;
  private waterReflector: Reflector | null = null;
  private volumetricGroup!: THREE.Group;
  private volumetricShaftMat!: THREE.ShaderMaterial;
  private groundMistGroup!: THREE.Group;
  private groundMistTex!: THREE.CanvasTexture;
  private groundMistMat!: THREE.MeshBasicMaterial;
  private groundMistPlanes: Array<{ mesh: THREE.Mesh; speedX: number; speedZ: number }> = [];
  private planarReflectionsEnabled = false;
  private waterSunUniforms = {
    uSunDir: { value: new THREE.Vector3(92, 46, 68).normalize() },
    uSunColor: { value: new THREE.Color(0xffe8c0) },
    uSunPower: { value: 1.48 },
    uWaterTime: { value: 0 },
  };
  private sunGlowSprite!: THREE.Sprite;
  private windTime = 0;
  private grassUpdateAccum = 0;
  private dummy = new THREE.Object3D();
  private grassPBR: PBRTextureSet;
  private dirtPBR: PBRTextureSet;
  private mudPBR: PBRTextureSet;
  private gravelPBR: PBRTextureSet;
  private mossyRockPBR: PBRTextureSet;
  private rockPBR: PBRTextureSet;
  private barkPBR: PBRTextureSet;
  private concretePBR: PBRTextureSet;
  private tarmacPBR: PBRTextureSet;
  private steelPBR: PBRTextureSet;
  private splatTex: THREE.DataTexture;
  private contactShadowTex: THREE.CanvasTexture;
  private cloudTex: THREE.CanvasTexture;
  private pollenPoints: THREE.Points;
  private pollenBaseY: Float32Array;
  private terrainMat: THREE.MeshStandardMaterial;
  private terrainPuddleUniforms = {
    uPuddleStrength: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(92, 46, 68).normalize() },
    uSunColor: { value: new THREE.Color(0xffe8c0) },
  };
  private ambientGrassInst!: THREE.InstancedMesh;
  private ambientGrassMax = 0;
  private flowersInst!: THREE.InstancedMesh;
  private logsInst!: THREE.InstancedMesh;
  private shrubsInst!: THREE.InstancedMesh;
  private reedsInst!: THREE.InstancedMesh;
  private qualityTier: 'low' | 'medium' | 'high' = 'high';
  private skyClouds: Array<{ mesh: THREE.Mesh; speedX: number; speedZ: number }> = [];
  private mountainMistGroup: THREE.Group;
  private cloudMat: THREE.MeshBasicMaterial;
  private mistMat: THREE.MeshBasicMaterial;
  private readonly dayCloudCol = new THREE.Color(0xf1efe9);
  private readonly sunsetCloudCol = new THREE.Color(0xe8d4be);
  private readonly dayMistCol = new THREE.Color(0xd6dee4);
  private readonly sunsetMistCol = new THREE.Color(0xdcc5ae);

  constructor(scene: THREE.Scene) {
    this.contactShadowTex = createContactShadowTexture();
    const aoPlacements: Array<[number, number, number, number, number]> = [];
    this.grassPBR = createMeadowGrassPBR(18, 18);
    this.dirtPBR = createDirtPBR(18, 18);
    this.mudPBR = createMudPBR(14, 14);
    this.gravelPBR = createGravelPBR(22, 22);
    this.mossyRockPBR = createMossyRockPBR(2, 2);
    this.rockPBR = createRockPBR(2, 2);
    this.barkPBR = createBarkPBR(1, 2);
    this.concretePBR = createConcretePBR(2, 2, false);
    this.tarmacPBR = createConcretePBR(1, 2, true);
    this.steelPBR = createBrushedSteelPBR(1, 1);

    // 0. Atmospheric Rayleigh/Mie Sky Dome + Radiant Sun Halo Sprite
    this.skyDome = createSkyDome();
    this.group.add(this.skyDome.mesh);
    const sunHaloTex = this.createSunHaloTexture();
    const sunHaloMat = new THREE.SpriteMaterial({
      map: sunHaloTex,
      color: 0xffe8c0,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.sunGlowSprite = new THREE.Sprite(sunHaloMat);
    this.sunGlowSprite.scale.set(220, 220, 1);
    this.sunGlowSprite.position.copy(this.skyDome.uniforms.uSunDir.value).multiplyScalar(610);
    this.group.add(this.sunGlowSprite);

    // 1. Displaced terrain with GPU 4-layer PBR splat blend (grass + dirt + mud + gravel + worn tracks)
    const terrainSize = ARENA_SIZE + 56;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, 56, 56);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, getTerrainHeight(pos.getX(i), pos.getZ(i)));
    }
    terrainGeo.computeVertexNormals();

    this.splatTex = createTerrainSplatDataTexture(terrainSize);
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: this.grassPBR.map,
      normalMap: this.grassPBR.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: this.grassPBR.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.85,
    });
    const splatTex = this.splatTex;
    const dirtMap = this.dirtPBR.map;
    const mudMap = this.mudPBR.map;
    const gravelMap = this.gravelPBR.map;
    const tPuddle = this.terrainPuddleUniforms;
    this.terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSplat = { value: splatTex };
      shader.uniforms.uDirt = { value: dirtMap };
      shader.uniforms.uMud = { value: mudMap };
      shader.uniforms.uGravel = { value: gravelMap };
      shader.uniforms.uTerrainSize = { value: terrainSize };
      shader.uniforms.uPuddleStrength = tPuddle.uPuddleStrength;
      shader.uniforms.uSunDir = tPuddle.uSunDir;
      shader.uniforms.uSunColor = tPuddle.uSunColor;
      shader.vertexShader =
        'varying vec2 vWorldXZ;\nvarying vec3 vTerrainWorldPos;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 twp = modelMatrix * vec4(transformed, 1.0);
          vWorldXZ = twp.xz;
          vTerrainWorldPos = twp.xyz;`
        );
      shader.fragmentShader =
        `uniform sampler2D uSplat;
         uniform sampler2D uDirt;
         uniform sampler2D uMud;
         uniform sampler2D uGravel;
         uniform float uTerrainSize;
         uniform float uPuddleStrength;
         uniform vec3 uSunDir;
         uniform vec3 uSunColor;
         varying vec2 vWorldXZ;
         varying vec3 vTerrainWorldPos;\n` +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            vec2 splatUv = clamp((vWorldXZ / uTerrainSize) + 0.5, 0.0, 1.0);
            vec4 splat = texture2D(uSplat, splatUv);
            vec2 tileUv = vWorldXZ * 0.085;
            vec2 tileUvMacro = vWorldXZ * 0.019;
            float macro = 0.88 + 0.24 * fract(sin(dot(floor(tileUvMacro * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
            vec3 dirtCol = texture2D(uDirt, tileUv).rgb;
            vec3 mudCol = texture2D(uMud, tileUv * 0.9).rgb;
            vec3 gravCol = texture2D(uGravel, tileUv * 1.35).rgb;
            // Subtle worn tire-track darkening inside the dirt loop
            dirtCol *= (1.0 - splat.a * 0.26);
            // Wet shiny mud puddles mask inside damp pond-bank mud zones
            float puddleNoise = sin(vWorldXZ.x * 0.24) * cos(vWorldXZ.y * 0.22) * 0.5 + 0.5;
            float puddleMask = smoothstep(0.38, 0.72, splat.g * puddleNoise) * uPuddleStrength;
            mudCol *= (1.0 - puddleMask * 0.34);
            diffuseColor.rgb = mix(diffuseColor.rgb * macro, dirtCol, splat.r * 0.92);
            diffuseColor.rgb = mix(diffuseColor.rgb, gravCol, splat.b * 0.88);
            diffuseColor.rgb = mix(diffuseColor.rgb, mudCol, splat.g * 0.94);`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            vec2 rSplatUv = clamp((vWorldXZ / uTerrainSize) + 0.5, 0.0, 1.0);
            float mudW = texture2D(uSplat, rSplatUv).g;
            float pNoise = sin(vWorldXZ.x * 0.24) * cos(vWorldXZ.y * 0.22) * 0.5 + 0.5;
            float pMask = smoothstep(0.38, 0.72, mudW * pNoise) * uPuddleStrength;
            roughnessFactor = mix(roughnessFactor, 0.34, mudW * 0.8);
            roughnessFactor = mix(roughnessFactor, 0.06, pMask);`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            if (uPuddleStrength > 0.01) {
              vec2 eSplatUv = clamp((vWorldXZ / uTerrainSize) + 0.5, 0.0, 1.0);
              float eMud = texture2D(uSplat, eSplatUv).g;
              if (eMud > 0.18) {
                float eNoise = sin(vWorldXZ.x * 0.24) * cos(vWorldXZ.y * 0.22) * 0.5 + 0.5;
                float ePuddle = smoothstep(0.38, 0.72, eMud * eNoise) * uPuddleStrength;
                if (ePuddle > 0.02) {
                  vec3 tView = normalize(cameraPosition - vTerrainWorldPos);
                  vec3 tRefl = reflect(-tView, vec3(0.0, 1.0, 0.0));
                  float tFres = pow(1.0 - max(tView.y, 0.0), 3.0);
                  float tSpec = pow(max(dot(tRefl, normalize(uSunDir)), 0.0), 64.0);
                  totalEmissiveRadiance += (vec3(0.42, 0.54, 0.66) * tFres * 0.28 + uSunColor * tSpec * 1.15) * ePuddle;
                }
              }
            }`
          );
    };
    this.terrainMat.customProgramCacheKey = () => 'terrain-splat-puddle-v2';
    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    this.group.add(terrainMesh);

    // Outer distant valley meadow floor seamlessly meeting expanded alpine mountains
    const outerGeo = new THREE.PlaneGeometry(1360, 1360);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x5d6a49,
      roughness: 0.96,
    });
    const outerFloor = new THREE.Mesh(outerGeo, outerMat);
    outerFloor.position.y = -0.35;
    this.group.add(outerFloor);

    // 1b. Grand Central Concrete/Steel Victory Arch + Textured Tarmac Jump Ramp
    const archGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.concretePBR.map,
      normalMap: this.concretePBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.concretePBR.roughnessMap,
      color: 0xa8a49c,
      roughness: 0.86,
      metalness: 0.08,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      map: this.steelPBR.map,
      normalMap: this.steelPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.steelPBR.roughnessMap,
      color: 0x6d7480,
      roughness: 0.42,
      metalness: 0.85,
      envMapIntensity: 1.2,
    });
    const amberBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xd9a246,
      emissive: 0xb06a1a,
      emissiveIntensity: 0.55,
      roughness: 0.32,
      metalness: 0.72,
    });

    const archHalfSpan = 7.4;
    aoPlacements.push([-archHalfSpan, 0, 0, 4.4, 4.8], [archHalfSpan, 0, 0, 4.4, 4.8]);
    const pillarGeo = new THREE.BoxGeometry(2.15, 13.5, 2.45);
    const basePlinthGeo = new THREE.BoxGeometry(3.4, 1.4, 3.6);
    for (const side of [-1, 1]) {
      const px = side * archHalfSpan;
      const plinth = new THREE.Mesh(basePlinthGeo, concreteMat);
      plinth.position.set(px, 0.7, 0);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      const buttress = new THREE.Mesh(new THREE.BoxGeometry(2.7, 5.2, 3.0), concreteMat);
      buttress.position.set(px, 2.6, 0);
      buttress.castShadow = true;
      const pillar = new THREE.Mesh(pillarGeo, concreteMat);
      pillar.position.set(px, 7.2, 0);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      // Steel reinforcement collars wrapping concrete pillars
      for (const cy of [4.2, 8.8, 12.0]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.34, 2.72), steelMat);
        band.position.set(px, cy, 0);
        archGroup.add(band);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.72, 3.0), steelMat);
      cap.position.set(px, 14.1, 0);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), amberBeaconMat);
      beacon.position.set(px, 14.85, 0);
      archGroup.add(plinth, buttress, pillar, cap, beacon);
    }

    const beam = new THREE.Mesh(new THREE.BoxGeometry(archHalfSpan * 2 + 2.8, 1.9, 2.7), concreteMat);
    beam.position.set(0, 13.1, 0);
    beam.castShadow = true;
    const truss = new THREE.Mesh(new THREE.BoxGeometry(archHalfSpan * 2 + 3.2, 0.55, 3.0), steelMat);
    truss.position.set(0, 12.05, 0);
    const signPanel = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.85, 0.32), steelMat);
    signPanel.position.set(0, 14.8, 0);
    const signAccent = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.14, 0.36), amberBeaconMat);
    signAccent.position.set(0, 14.1, 0);
    archGroup.add(beam, truss, signPanel, signAccent);

    // Textured dark tarmac jump ramp matching CENTER_RAMP math
    const rampGeo = new THREE.PlaneGeometry(CENTER_RAMP.halfW * 2, CENTER_RAMP.halfL * 2, 8, 22);
    rampGeo.rotateX(-Math.PI / 2);
    const rPos = rampGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i);
      const rz = rPos.getZ(i);
      const zDist = Math.abs(rz) / CENTER_RAMP.halfL;
      const rampProfile = 1 - zDist * zDist;
      const xEdge = THREE.MathUtils.clamp((CENTER_RAMP.halfW - Math.abs(rx)) / 1.4, 0, 1);
      rPos.setY(i, CENTER_RAMP.peakHeight * rampProfile * xEdge + 0.06);
    }
    rampGeo.computeVertexNormals();
    const rampMat = new THREE.MeshStandardMaterial({
      map: this.tarmacPBR.map,
      normalMap: this.tarmacPBR.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: this.tarmacPBR.roughnessMap,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.1,
    });
    const rampMesh = new THREE.Mesh(rampGeo, rampMat);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    archGroup.add(rampMesh);

    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xc9a03d,
      emissive: 0x5c4212,
      emissiveIntensity: 0.14,
      roughness: 0.62,
    });
    for (const side of [-1, 1]) {
      const sGeo = new THREE.PlaneGeometry(0.42, CENTER_RAMP.halfL * 2, 1, 20);
      sGeo.rotateX(-Math.PI / 2);
      const sPos = sGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < sPos.count; i++) {
        const rz = sPos.getZ(i);
        const zDist = Math.abs(rz) / CENTER_RAMP.halfL;
        sPos.setY(i, CENTER_RAMP.peakHeight * (1 - zDist * zDist) * 0.7 + 0.1);
      }
      const sMesh = new THREE.Mesh(sGeo, stripeMat);
      sMesh.position.x = side * (CENTER_RAMP.halfW - 0.75);
      archGroup.add(sMesh);
    }
    this.group.add(archGroup);

    // 2. Realistic Reflective Pond Water with Dual-Layer Normal Ripples & Cattail Reeds
    const sandGeo = new THREE.RingGeometry(POND_CONFIG.radius - 2.0, POND_CONFIG.radius + 3.8, 48);
    sandGeo.rotateX(-Math.PI / 2);
    const sandMat = new THREE.MeshStandardMaterial({
      map: this.rockPBR.map,
      normalMap: this.rockPBR.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0xa69474,
      roughness: 0.94,
    });
    const sandShore = new THREE.Mesh(sandGeo, sandMat);
    sandShore.position.set(POND_CONFIG.x, 0.02, POND_CONFIG.z);
    sandShore.receiveShadow = true;
    this.group.add(sandShore);

    this.waterNormalTex = createWaterNormalMap();
    const waterGeo = new THREE.CircleGeometry(POND_CONFIG.radius + 0.65, 48);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x356470,
      normalMap: this.waterNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      transparent: true,
      opacity: 0.88,
      roughness: 0.05,
      metalness: 0.42,
      envMapIntensity: 1.65,
      depthWrite: false,
    });
    const wUniforms = this.waterSunUniforms;
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = wUniforms.uSunDir;
      shader.uniforms.uSunColor = wUniforms.uSunColor;
      shader.uniforms.uSunPower = wUniforms.uSunPower;
      shader.uniforms.uWaterTime = wUniforms.uWaterTime;
      shader.vertexShader =
        'varying vec3 vWaterWorldPos;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader =
        `uniform vec3 uSunDir;
         uniform vec3 uSunColor;
         uniform float uSunPower;
         uniform float uWaterTime;
         varying vec3 vWaterWorldPos;\n` +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
          // Analytic dual-layer rippling water normal for real sparkling sunlight reflection path
          float wx = sin(vWaterWorldPos.x * 1.45 + uWaterTime * 1.7) * cos(vWaterWorldPos.z * 1.15 - uWaterTime * 1.25);
          float wz = cos(vWaterWorldPos.x * 1.1 - uWaterTime * 1.35) * sin(vWaterWorldPos.z * 1.55 + uWaterTime * 1.5);
          vec3 wNorm = normalize(vec3(wx * 0.095, 1.0, wz * 0.095));
          vec3 wRefl = reflect(-wViewDir, wNorm);
          float sunSpec = max(dot(wRefl, normalize(uSunDir)), 0.0);
          float fresnel = pow(1.0 - max(dot(wViewDir, wNorm), 0.0), 3.2);
          // Subtle sky reflection sheen + crisp golden sun sparkles dancing toward camera
          vec3 skyTint = vec3(0.45, 0.62, 0.78) * fresnel * 0.34;
          vec3 sunGlint = uSunColor * (pow(sunSpec, 190.0) * 3.8 + pow(sunSpec, 26.0) * 0.42) * uSunPower;
          totalEmissiveRadiance += skyTint + sunGlint;`
        );
    };
    this.waterMat.customProgramCacheKey = () => 'water-sun-glint-v1';
    const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    waterMesh.position.set(POND_CONFIG.x, -0.1, POND_CONFIG.z);
    this.group.add(waterMesh);

    // Real GPU planar reflection plane beneath water surface (toggled ON strictly on High desktop!)
    const reflGeo = new THREE.CircleGeometry(POND_CONFIG.radius + 0.5, 36);
    this.waterReflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x8fb4c8,
    });
    this.waterReflector.rotation.x = -Math.PI / 2;
    this.waterReflector.position.set(POND_CONFIG.x, -0.14, POND_CONFIG.z);
    this.waterReflector.visible = false;
    this.group.add(this.waterReflector);

    const foamGeo = new THREE.RingGeometry(POND_CONFIG.radius - 0.55, POND_CONFIG.radius + 0.35, 48);
    foamGeo.rotateX(-Math.PI / 2);
    this.waterFoamMat = new THREE.MeshBasicMaterial({
      color: 0xd8e0e4,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const foamRing = new THREE.Mesh(foamGeo, this.waterFoamMat);
    foamRing.position.set(POND_CONFIG.x, -0.07, POND_CONFIG.z);
    this.group.add(foamRing);

    // 2b. Irregular partly-buried mossy rocks (3 distinct shapes with rock+moss PBR!)
    const rockGeos = [
      buildRealisticBoulderGeometry(0),
      buildRealisticBoulderGeometry(1),
      buildRealisticBoulderGeometry(2),
    ];
    const boulderGeo = rockGeos[0];
    const rockMat = new THREE.MeshStandardMaterial({
      map: this.mossyRockPBR.map,
      normalMap: this.mossyRockPBR.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: this.mossyRockPBR.roughnessMap,
      vertexColors: true,
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
    });
    const pondRockCount = 18;
    for (let v = 0; v < 3; v++) {
      const count = Math.floor(pondRockCount / 3);
      const pr = new THREE.InstancedMesh(rockGeos[v], rockMat, count);
      pr.castShadow = true;
      pr.receiveShadow = true;
      for (let k = 0; k < count; k++) {
        const i = v * count + k;
        const ang = (i / pondRockCount) * Math.PI * 2 + hash2(i, 2.2) * 0.28;
        const dist = POND_CONFIG.radius + 1.6 + (hash2(i, 9) - 0.5) * 2.4;
        const rx = POND_CONFIG.x + Math.cos(ang) * dist;
        const rz = POND_CONFIG.z + Math.sin(ang) * dist;
        const sy = 0.52 + hash2(i, 3) * 0.65;
        const s = 0.72 + hash2(i, 5) * 0.95;
        // Partly buried deep into bank so nothing floats!
        const rgy = getGroundHeight(rx, rz);
        this.dummy.position.set(rx, rgy - sy * 0.28, rz);
        this.dummy.rotation.set(hash2(i, 1) * 0.35, ang + hash2(i, 4) * 1.4, hash2(i, 2) * 0.35);
        this.dummy.scale.set(s * 1.25, sy, s);
        this.dummy.updateMatrix();
        pr.setMatrixAt(k, this.dummy.matrix);
        aoPlacements.push([rx, rgy, rz, s * 2.8, s * 2.4]);
      }
      pr.instanceMatrix.needsUpdate = true;
      this.group.add(pr);
    }

    // Partly-buried hill flank mossy rocks + small scattered track-edge stones
    const hillDecorCount = ARENA_HILLS.length * 5 + 24;
    const hillRocks = new THREE.InstancedMesh(rockGeos[1], rockMat, hillDecorCount);
    hillRocks.castShadow = false;
    hillRocks.receiveShadow = true;
    let hRockIdx = 0;
    for (let hi = 0; hi < ARENA_HILLS.length; hi++) {
      const hill = ARENA_HILLS[hi];
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2 + hi * 0.8 + 0.35;
        const dist = hill.sigma * 1.12 + hash2(hi, k) * 3.4;
        const rx = hill.x + Math.cos(ang) * dist;
        const rz = hill.z + Math.sin(ang) * dist;
        const s = 0.6 + hash2(hi + 3, k + 2) * 0.6;
        const rgy = getTerrainHeight(rx, rz);
        this.dummy.position.set(rx, rgy - s * 0.22, rz);
        this.dummy.rotation.set((hash2(hi, k + 1) - 0.5) * 0.38, ang, (hash2(hi, k + 4) - 0.5) * 0.35);
        this.dummy.scale.set(s * 1.3, s * 0.78, s * 1.05);
        this.dummy.updateMatrix();
        hillRocks.setMatrixAt(hRockIdx++, this.dummy.matrix);
        aoPlacements.push([rx, rgy, rz, s * 2.6, s * 2.2]);
      }
    }
    for (let i = 0; i < 24; i++) {
      const ang = hash2(i, 41.2) * Math.PI * 2;
      const rad = 52 + hash2(i, 43.7) * 20;
      const rx = Math.cos(ang) * rad;
      const rz = Math.sin(ang) * rad;
      const s = 0.35 + hash2(i, 47.1) * 0.55;
      const rgy = getTerrainHeight(rx, rz);
      this.dummy.position.set(rx, rgy - s * 0.24, rz);
      this.dummy.rotation.set((hash2(i, 49) - 0.5) * 0.3, hash2(i, 53) * Math.PI * 2, (hash2(i, 57) - 0.5) * 0.3);
      this.dummy.scale.set(s * 1.25, s * 0.72, s);
      this.dummy.updateMatrix();
      hillRocks.setMatrixAt(hRockIdx++, this.dummy.matrix);
      aoPlacements.push([rx, rgy, rz, s * 2.3, s * 2.0]);
    }
    hillRocks.instanceMatrix.needsUpdate = true;
    this.group.add(hillRocks);

    // 3. Dense Short, Thin Instanced Grass (100% GPU Wind Shader — Zero CPU Per-Frame Cost!)
    const isMobileEnv =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768);
    const tuftGeo = buildGrassTuftGeometry();
    const bladeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    addWind(bladeMat, 0.22, 0);

    const shade = new THREE.Color();
    const grassPalette = [0xa4b384, 0xbabfa0, 0xc9c298, 0x90a173, 0xb3b790];

    // 3a. Ambient short meadow grass covering the open field (skips dirt tracks, pond & ramp)
    const ambientTarget = isMobileEnv ? 380 : 760;
    const ambientGrass = new THREE.InstancedMesh(tuftGeo, bladeMat, ambientTarget);
    ambientGrass.castShadow = false;
    ambientGrass.receiveShadow = false;
    let ambIdx = 0;
    for (let attempt = 0; attempt < ambientTarget * 3 && ambIdx < ambientTarget; attempt++) {
      const gx = (hash2(attempt, 101.3) - 0.5) * (ARENA_SIZE - 8);
      const gz = (hash2(attempt, 107.7) - 0.5) * (ARENA_SIZE - 8);
      const rC = Math.hypot(gx, gz);
      if (Math.abs(rC - 44) < 4.5) continue; // keep worn dirt loop clear
      if ((Math.abs(gx) < 3.6 && Math.abs(gz) < 46) || (Math.abs(gz) < 3.6 && Math.abs(gx) < 46)) continue;
      if (Math.abs(gx) < 8 && Math.abs(gz) < 13) continue; // keep ramp clear
      if (Math.hypot(gx - POND_CONFIG.x, gz - POND_CONFIG.z) < POND_CONFIG.radius + 1.8) continue;

      const gy = getTerrainHeight(gx, gz) - 0.02;
      const sx = 0.85 + hash2(ambIdx, 113.1) * 0.7;
      const sy = 0.65 + hash2(ambIdx, 119.3) * 0.58;
      this.dummy.position.set(gx, gy, gz);
      this.dummy.rotation.set(
        (hash2(ambIdx, 127.7) - 0.5) * 0.14,
        hash2(ambIdx, 131.9) * Math.PI * 2,
        (hash2(ambIdx, 137.3) - 0.5) * 0.14
      );
      this.dummy.scale.set(sx, sy, sx);
      this.dummy.updateMatrix();
      ambientGrass.setMatrixAt(ambIdx, this.dummy.matrix);
      shade.setHex(grassPalette[ambIdx % grassPalette.length]);
      ambientGrass.setColorAt(ambIdx, shade);
      ambIdx++;
    }
    ambientGrass.count = ambIdx;
    ambientGrass.instanceMatrix.needsUpdate = true;
    if (ambientGrass.instanceColor) ambientGrass.instanceColor.needsUpdate = true;
    this.ambientGrassInst = ambientGrass;
    this.ambientGrassMax = ambIdx;
    this.group.add(ambientGrass);

    // 3b. Dense wild stealth grass patches (slender clumps scaled taller for clear readability)
    const tuftsPerPatch = isMobileEnv ? 52 : 88;
    const totalBlades = GRASS_PATCHES.length * tuftsPerPatch;
    this.grassInstanced = new THREE.InstancedMesh(tuftGeo, bladeMat, totalBlades);
    this.grassInstanced.castShadow = false;
    this.grassInstanced.receiveShadow = false;

    let bladeIdx = 0;
    GRASS_PATCHES.forEach((patch) => {
      const padGeo = new THREE.CircleGeometry(patch.radius, 32);
      padGeo.rotateX(-Math.PI / 2);
      const padMat = new THREE.MeshStandardMaterial({
        color: 0x4c6632,
        roughness: 0.96,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(patch.x, getGroundHeight(patch.x, patch.z) + 0.04, patch.z);
      this.group.add(pad);

      for (let b = 0; b < tuftsPerPatch; b++) {
        const ang = hash2(bladeIdx, 1.3) * Math.PI * 2;
        const radNorm = Math.sqrt(hash2(bladeIdx, 2.7));
        const rad = radNorm * (patch.radius - 0.3);
        const bx = patch.x + Math.cos(ang) * rad;
        const bz = patch.z + Math.sin(ang) * rad;
        const by = getGroundHeight(bx, bz) - 0.02;
        const centerBoost = 1.18 - radNorm * 0.32;
        const scaleY = (1.15 + hash2(bladeIdx, 4.1) * 0.55) * centerBoost;
        const scaleX = 1.05 + hash2(bladeIdx, 5.9) * 0.55;

        shade.setHex(grassPalette[Math.floor(hash2(bladeIdx, 6.6) * grassPalette.length)]);
        this.grassInstanced.setColorAt(bladeIdx, shade);

        this.dummy.position.set(bx, by, bz);
        this.dummy.rotation.set(
          (hash2(bladeIdx, 9.1) - 0.5) * 0.14,
          hash2(bladeIdx, 7.2) * Math.PI * 2,
          (hash2(bladeIdx, 9.7) - 0.5) * 0.14
        );
        this.dummy.scale.set(scaleX, scaleY, scaleX);
        this.dummy.updateMatrix();
        this.grassInstanced.setMatrixAt(bladeIdx, this.dummy.matrix);
        bladeIdx++;
      }
    });

    this.grassInstanced.instanceMatrix.needsUpdate = true;
    if (this.grassInstanced.instanceColor) {
      this.grassInstanced.instanceColor.needsUpdate = true;
    }
    this.group.add(this.grassInstanced);

    // 4. Natural Craggy Perimeter Embankment Boulders
    const rimRockCount = 86;
    const rimRocks = new THREE.InstancedMesh(boulderGeo, rockMat, rimRockCount);
    rimRocks.castShadow = false;
    rimRocks.receiveShadow = true;
    for (let i = 0; i < rimRockCount; i++) {
      const t = i / rimRockCount;
      const side = Math.floor(t * 4);
      const frac = (t * 4 - side) * 2 - 1;
      const spread = ARENA_HALF_SIZE + 3.2 + (hash2(i, 11) - 0.5) * 2.4;
      let rx = 0;
      let rz = 0;
      if (side === 0) {
        rx = frac * ARENA_HALF_SIZE;
        rz = -spread;
      } else if (side === 1) {
        rx = spread;
        rz = frac * ARENA_HALF_SIZE;
      } else if (side === 2) {
        rx = frac * ARENA_HALF_SIZE;
        rz = spread;
      } else {
        rx = -spread;
        rz = frac * ARENA_HALF_SIZE;
      }
      const s = 1.65 + hash2(i, 14) * 2.3;
      const sy = 0.72 + hash2(i, 15) * 1.15;
      const rgy = getGroundHeight(rx, rz);
      this.dummy.position.set(rx, rgy + sy * 0.22, rz);
      this.dummy.rotation.set(hash2(i, 16) * 0.5, hash2(i, 17) * Math.PI, hash2(i, 18) * 0.4);
      this.dummy.scale.set(s * 1.25, sy, s);
      this.dummy.updateMatrix();
      aoPlacements.push([rx, rgy, rz, s * 2.9, s * 2.5]);
      rimRocks.setMatrixAt(i, this.dummy.matrix);
    }
    rimRocks.instanceMatrix.needsUpdate = true;
    this.group.add(rimRocks);

    // 5. Lush Mixed Forest (flared-root tapered trunks, denser pines & 3-limb broadleaf oaks!)
    const pineCount = isMobileEnv ? 30 : 48;
    const oakCount = isMobileEnv ? 30 : 48;
    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.92, 5.4, 9, 4);
    const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const py = tPos.getY(i) + 2.7;
      // Wide grounded root flare below y = 1.1m
      const flare = py < 1.1 ? 1 + Math.pow((1.1 - py) / 1.1, 2) * 0.42 : 1;
      tPos.setX(i, tPos.getX(i) * flare);
      tPos.setZ(i, tPos.getZ(i) * flare);
      tPos.setY(i, py);
    }
    trunkGeo.computeVertexNormals();
    const trunkMat = new THREE.MeshStandardMaterial({
      map: this.barkPBR.map,
      normalMap: this.barkPBR.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: this.barkPBR.roughnessMap,
      roughness: 0.95,
      metalness: 0.02,
    });
    const canopyGeo = buildConiferCanopy();
    const oakCanopyGeo = buildBroadleafCanopy();
    const canopyMat = foliageMaterial('needle');
    const oakCanopyMat = foliageMaterial('leaf');
    const pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCount);
    const pineFoliage = new THREE.InstancedMesh(canopyGeo, canopyMat, pineCount);
    const oakTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, oakCount);
    const oakFoliage = new THREE.InstancedMesh(oakCanopyGeo, oakCanopyMat, oakCount);
    // 3 spreading limbs per oak tree for richer natural silhouette
    const branchGeo = new THREE.CylinderGeometry(0.1, 0.24, 3.2, 6);
    branchGeo.translate(0, 1.6, 0);
    const oakBranches = new THREE.InstancedMesh(branchGeo, trunkMat, oakCount * 3);

    const treeColor = new THREE.Color();
    let branchIdx = 0;
    for (let i = 0; i < pineCount; i++) {
      const ang = (i / pineCount) * Math.PI * 2 + (hash2(i, 21) - 0.5) * 0.14;
      const dist = i % 3 === 0 ? 82 + hash2(i, 22) * 14 : i % 3 === 1 ? 96 + hash2(i, 22) * 18 : 114 + hash2(i, 22) * 26;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const ty = getGroundHeight(tx, tz) - 0.45;
      const s = 0.92 + hash2(i, 23) * 1.1;
      this.dummy.position.set(tx, ty, tz);
      this.dummy.rotation.set(0, hash2(i, 24) * Math.PI * 2, 0);
      this.dummy.scale.set(s * 0.98, s * 1.2, s * 0.98);
      this.dummy.updateMatrix();
      pineTrunks.setMatrixAt(i, this.dummy.matrix);
      pineFoliage.setMatrixAt(i, this.dummy.matrix);
      const tone = hash2(i, 25);
      treeColor.setHex(tone < 0.35 ? 0xd4dbca : tone < 0.72 ? 0xffffff : 0xc6d4bc);
      pineFoliage.setColorAt(i, treeColor);
      aoPlacements.push([tx, ty + 0.45, tz, s * 5.6, s * 5.6]);
    }
    for (let i = 0; i < oakCount; i++) {
      const ang = ((i + 0.5) / oakCount) * Math.PI * 2 + (hash2(i, 31) - 0.5) * 0.14;
      const dist = i % 3 === 0 ? 80 + hash2(i, 32) * 14 : i % 3 === 1 ? 94 + hash2(i, 32) * 20 : 110 + hash2(i, 32) * 24;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const ty = getGroundHeight(tx, tz) - 0.45;
      const s = 0.96 + hash2(i, 33) * 0.92;
      const rotY = hash2(i, 34) * Math.PI * 2;
      this.dummy.position.set(tx, ty, tz);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      oakTrunks.setMatrixAt(i, this.dummy.matrix);
      oakFoliage.setMatrixAt(i, this.dummy.matrix);

      // 3 spreading limbs rising radially from trunk into crown
      for (let bi = 0; bi < 3; bi++) {
        const bAng = rotY + (bi / 3) * Math.PI * 2 + 0.25;
        this.dummy.position.set(tx, ty + 3.0 * s, tz);
        this.dummy.rotation.set(Math.cos(bAng) * 0.55, bAng, Math.sin(bAng) * 0.55);
        this.dummy.scale.setScalar(s);
        this.dummy.updateMatrix();
        oakBranches.setMatrixAt(branchIdx++, this.dummy.matrix);
      }

      const tone = hash2(i, 35);
      // Natural mix of sunlit sage, olive green, and warm autumn-gold oak
      treeColor.setHex(tone < 0.36 ? 0xe8e5d0 : tone < 0.72 ? 0xcad2ba : 0xdec590);
      oakFoliage.setColorAt(i, treeColor);
      aoPlacements.push([tx, ty + 0.45, tz, s * 6.5, s * 6.5]);
    }
    pineTrunks.instanceMatrix.needsUpdate = true;
    pineFoliage.instanceMatrix.needsUpdate = true;
    oakTrunks.instanceMatrix.needsUpdate = true;
    oakFoliage.instanceMatrix.needsUpdate = true;
    oakBranches.instanceMatrix.needsUpdate = true;
    if (pineFoliage.instanceColor) pineFoliage.instanceColor.needsUpdate = true;
    if (oakFoliage.instanceColor) oakFoliage.instanceColor.needsUpdate = true;
    this.group.add(pineTrunks, pineFoliage, oakTrunks, oakFoliage, oakBranches);

    // 5a. Real Outdoor Playground / Motorsport Park Details:
    // Split-rail cedar fences along valley edge + pond benches + tire barrier stacks + wildflowers + reeds
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x8a6a4b,
      roughness: 0.92,
      metalness: 0.02,
    });
    const postGeo = new THREE.BoxGeometry(0.28, 1.5, 0.28);
    const railGeo = new THREE.BoxGeometry(6.8, 0.16, 0.14);
    const fenceCount = 68;
    const posts = new THREE.InstancedMesh(postGeo, woodMat, fenceCount);
    const railsTop = new THREE.InstancedMesh(railGeo, woodMat, fenceCount);
    const railsBot = new THREE.InstancedMesh(railGeo, woodMat, fenceCount);
    for (let i = 0; i < fenceCount; i++) {
      const ang = (i / fenceCount) * Math.PI * 2;
      const fx = Math.cos(ang) * (ARENA_HALF_SIZE - 1.2);
      const fz = Math.sin(ang) * (ARENA_HALF_SIZE - 1.2);
      const fy = getGroundHeight(fx, fz);
      this.dummy.position.set(fx, fy + 0.72, fz);
      this.dummy.rotation.set(0, -ang + Math.PI / 2, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      posts.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.set(fx, fy + 1.15, fz);
      this.dummy.updateMatrix();
      railsTop.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.set(fx, fy + 0.65, fz);
      this.dummy.updateMatrix();
      railsBot.setMatrixAt(i, this.dummy.matrix);
    }
    posts.instanceMatrix.needsUpdate = true;
    railsTop.instanceMatrix.needsUpdate = true;
    railsBot.instanceMatrix.needsUpdate = true;
    this.group.add(posts, railsTop, railsBot);

    // Park benches facing the alpine pond
    const benchGeo = new THREE.BoxGeometry(2.6, 0.16, 0.65);
    const benches = new THREE.InstancedMesh(benchGeo, woodMat, 4);
    for (let i = 0; i < 4; i++) {
      const ang = -0.8 + i * 0.55;
      const bx = POND_CONFIG.x + Math.cos(ang) * (POND_CONFIG.radius + 4.4);
      const bz = POND_CONFIG.z + Math.sin(ang) * (POND_CONFIG.radius + 4.4);
      const bgy = getGroundHeight(bx, bz);
      this.dummy.position.set(bx, bgy + 0.52, bz);
      this.dummy.rotation.set(0, -ang + Math.PI / 2, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      benches.setMatrixAt(i, this.dummy.matrix);
      aoPlacements.push([bx, bgy, bz, 3.2, 1.9]);
    }
    benches.instanceMatrix.needsUpdate = true;
    this.group.add(benches);

    // Instanced tire barrier stacks (2 draw calls instead of 18 individual Meshes!)
    const tireStackGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.42, 12);
    const tireDarkMat = new THREE.MeshStandardMaterial({ color: 0x26282b, roughness: 0.92 });
    const tireRedMat = new THREE.MeshStandardMaterial({ color: 0x8a4238, roughness: 0.88 });
    const barrierPositions: Array<[number, number]> = [
      [-10.2, 1.8], [-10.2, -1.8], [10.2, 1.8], [10.2, -1.8],
      [-10.9, 0], [10.9, 0],
    ];
    const tireDarkInst = new THREE.InstancedMesh(tireStackGeo, tireDarkMat, barrierPositions.length * 2);
    const tireRedInst = new THREE.InstancedMesh(tireStackGeo, tireRedMat, barrierPositions.length);
    tireDarkInst.receiveShadow = true;
    tireRedInst.receiveShadow = true;
    let tdIdx = 0;
    let trIdx = 0;
    for (const [bx, bz] of barrierPositions) {
      const by = getGroundHeight(bx, bz);
      aoPlacements.push([bx, by, bz, 2.2, 2.2]);
      for (let h = 0; h < 3; h++) {
        this.dummy.position.set(bx, by + 0.22 + h * 0.4, bz);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        if (h === 1) tireRedInst.setMatrixAt(trIdx++, this.dummy.matrix);
        else tireDarkInst.setMatrixAt(tdIdx++, this.dummy.matrix);
      }
    }
    tireDarkInst.instanceMatrix.needsUpdate = true;
    tireRedInst.instanceMatrix.needsUpdate = true;
    this.group.add(tireDarkInst, tireRedInst);

    // Lakeside cattails / reeds ringing pond shore
    const reedGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.9, 5);
    const reedMat = new THREE.MeshStandardMaterial({ color: 0x5c723c, roughness: 0.9 });
    const reedCount = 32;
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
    for (let i = 0; i < reedCount; i++) {
      const ang = (i / reedCount) * Math.PI * 2 + hash2(i, 77) * 0.2;
      const dist = POND_CONFIG.radius + 0.4 + hash2(i, 78) * 1.1;
      const rx = POND_CONFIG.x + Math.cos(ang) * dist;
      const rz = POND_CONFIG.z + Math.sin(ang) * dist;
      this.dummy.position.set(rx, getGroundHeight(rx, rz) + 0.78, rz);
      this.dummy.rotation.set((hash2(i, 79) - 0.5) * 0.2, ang, (hash2(i, 80) - 0.5) * 0.2);
      this.dummy.scale.set(1, 0.7 + hash2(i, 81) * 0.6, 1);
      this.dummy.updateMatrix();
      reeds.setMatrixAt(i, this.dummy.matrix);
    }
    reeds.instanceMatrix.needsUpdate = true;
    this.reedsInst = reeds;
    this.group.add(reeds);

    // Subtle natural meadow wildflowers (tiny warm white/cream/gold/lavender specks)
    const flowerCount = 96;
    const flowerGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
    const fCol = new THREE.Color();
    for (let i = 0; i < flowerCount; i++) {
      const ang = hash2(i, 85) * Math.PI * 2;
      const rad = 16 + hash2(i, 86) * 58;
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;
      this.dummy.position.set(fx, getGroundHeight(fx, fz) + 0.22, fz);
      this.dummy.rotation.set(0, hash2(i, 87) * Math.PI, 0);
      this.dummy.scale.set(1, 0.7, 1);
      this.dummy.updateMatrix();
      flowers.setMatrixAt(i, this.dummy.matrix);
      const t = i % 3;
      fCol.setHex(t === 0 ? 0xe6e1cf : t === 1 ? 0xcab56a : 0xa99fb2);
      flowers.setColorAt(i, fCol);
    }
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    this.flowersInst = flowers;
    this.group.add(flowers);

    // 5b. Fallen moss-bark logs & natural underbrush shrubs around valley perimeter & hills
    const logCount = 16;
    const logGeo = new THREE.CylinderGeometry(0.32, 0.42, 4.8, 8);
    logGeo.rotateZ(Math.PI / 2);
    const logs = new THREE.InstancedMesh(logGeo, trunkMat, logCount);
    logs.receiveShadow = true;
    for (let i = 0; i < logCount; i++) {
      const ang = (i / logCount) * Math.PI * 2 + 0.4;
      const dist = 68 + hash2(i, 61) * 18;
      const lx = Math.cos(ang) * dist;
      const lz = Math.sin(ang) * dist;
      this.dummy.position.set(lx, getGroundHeight(lx, lz) + 0.24, lz);
      this.dummy.rotation.set(0.05, hash2(i, 62) * Math.PI, 0.08);
      this.dummy.scale.setScalar(0.85 + hash2(i, 63) * 0.5);
      this.dummy.updateMatrix();
      logs.setMatrixAt(i, this.dummy.matrix);
    }
    logs.instanceMatrix.needsUpdate = true;
    this.logsInst = logs;
    this.group.add(logs);

    const shrubCount = 46;
    const shrubGeo = buildRealisticBoulderGeometry();
    const shrubMat = new THREE.MeshStandardMaterial({
      color: 0x4b603c,
      roughness: 0.94,
      metalness: 0.02,
    });
    const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
    shrubs.receiveShadow = true;
    for (let i = 0; i < shrubCount; i++) {
      const ang = (i / shrubCount) * Math.PI * 2 + hash2(i, 66) * 0.3;
      const dist = 76 + hash2(i, 67) * 20;
      const sx = Math.cos(ang) * dist;
      const sz = Math.sin(ang) * dist;
      const s = 0.72 + hash2(i, 68) * 0.85;
      const sgy = getGroundHeight(sx, sz);
      this.dummy.position.set(sx, sgy + s * 0.35, sz);
      this.dummy.rotation.set(0, hash2(i, 69) * Math.PI * 2, 0);
      this.dummy.scale.set(s * 1.4, s * 0.65, s * 1.25);
      this.dummy.updateMatrix();
      shrubs.setMatrixAt(i, this.dummy.matrix);
      aoPlacements.push([sx, sgy, sz, s * 2.8, s * 2.5]);
    }
    shrubs.instanceMatrix.needsUpdate = true;
    this.shrubsInst = shrubs;
    this.group.add(shrubs);

    // 5c. Single-draw-call static AO contact shadows under trees, boulders, arch pillars & props (mobile-safe!)
    if (aoPlacements.length > 0) {
      const aoGeo = new THREE.PlaneGeometry(1, 1);
      aoGeo.rotateX(-Math.PI / 2);
      const aoMat = new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoPlacements.length);
      aoInst.castShadow = false;
      aoInst.receiveShadow = false;
      for (let i = 0; i < aoPlacements.length; i++) {
        const [ax, ay, az, sx, sz] = aoPlacements[i];
        this.dummy.position.set(ax, ay + 0.055, az);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(sx, 1, sz);
        this.dummy.updateMatrix();
        aoInst.setMatrixAt(i, this.dummy.matrix);
      }
      aoInst.instanceMatrix.needsUpdate = true;
      this.group.add(aoInst);
    }

    // 6. Monumental Three-Layer Mountain Ranges framing the entire horizon (clearly visible above trees!)
    this.group.add(
      buildMountainRange({
        innerRadius: 158,
        peakRadius: 205,
        outerRadius: 270,
        radialSegments: 116,
        minHeight: 24,
        maxHeight: 68,
        seed: 1.7,
        distant: false,
        hazeBlend: 0.04,
        rockPBR: this.rockPBR,
      })
    );
    this.group.add(
      buildMountainRange({
        innerRadius: 220,
        peakRadius: 295,
        outerRadius: 390,
        radialSegments: 124,
        minHeight: 54,
        maxHeight: 132,
        seed: 3.9,
        distant: true,
        hazeBlend: 0.14,
        rockPBR: this.rockPBR,
      })
    );
    this.group.add(
      buildMountainRange({
        innerRadius: 315,
        peakRadius: 420,
        outerRadius: 560,
        radialSegments: 132,
        minHeight: 96,
        maxHeight: 215,
        seed: 7.1,
        distant: true,
        hazeBlend: 0.28,
        rockPBR: this.rockPBR,
      })
    );

    // 7. Soft Volumetric-Style Sky Clouds (billboard layers replacing dodecahedron blobs!)
    this.cloudTex = createCloudBillboardTexture();
    this.cloudMat = new THREE.MeshBasicMaterial({
      map: this.cloudTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    const cloudPlaneGeo = new THREE.PlaneGeometry(58, 28);
    this.cloudsGroup = new THREE.Group();

    const cloudCoords: Array<[number, number, number, number, number]> = [
      [-145, 76, -110, 1.8, 1.6],
      [78, 86, -145, 2.1, 1.2],
      [148, 74, 42, 1.75, 1.8],
      [-125, 82, 72, 1.9, 1.4],
      [18, 92, 152, 1.85, 1.5],
      [-38, 84, -46, 1.35, 2.0],
      [56, 88, 60, 1.5, 1.4],
      [-190, 72, -18, 1.9, 1.7],
      [178, 84, -85, 1.7, 1.3],
      [0, 96, -195, 2.25, 1.1],
    ];
    for (const [cx, cy, cz, scale, speed] of cloudCoords) {
      const m = new THREE.Mesh(cloudPlaneGeo, this.cloudMat);
      m.position.set(cx, cy, cz);
      m.scale.setScalar(scale);
      m.lookAt(0, cy - 10, 0);
      this.cloudsGroup.add(m);
      this.skyClouds.push({ mesh: m, speedX: speed, speedZ: speed * 0.24 });
    }
    this.group.add(this.cloudsGroup);

    // 7b. Subtle low valley mist belt hugging only the foothill base (keeps mountain peaks crystal clear!)
    this.mistMat = new THREE.MeshBasicMaterial({
      color: 0xd4dee6,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.mountainMistGroup = new THREE.Group();
    const mistRingGeo = new THREE.CylinderGeometry(162, 144, 15, 48, 1, true);
    const mistRing = new THREE.Mesh(mistRingGeo, this.mistMat);
    mistRing.position.y = 4;
    this.mountainMistGroup.add(mistRing);
    this.group.add(this.mountainMistGroup);

    // 8. Subtle sunlit floating atmospheric pollen / dust motes
    const moteCount = 120;
    const motePos = new Float32Array(moteCount * 3);
    this.pollenBaseY = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      const mx = (hash2(i, 71.1) - 0.5) * ARENA_SIZE * 0.92;
      const mz = (hash2(i, 83.4) - 0.5) * ARENA_SIZE * 0.92;
      const my = getTerrainHeight(mx, mz) + 1.4 + hash2(i, 91.7) * 9.5;
      motePos[i * 3] = mx;
      motePos[i * 3 + 1] = my;
      motePos[i * 3 + 2] = mz;
      this.pollenBaseY[i] = my;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xf7e8c0,
      size: 0.34,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      fog: true,
    });
    this.pollenPoints = new THREE.Points(moteGeo, moteMat);
    this.group.add(this.pollenPoints);

    // Volumetric Fog: additive crepuscular sun-shaft god rays + drifting low-lying valley mist
    this.volumetricGroup = new THREE.Group();
    this.volumetricShaftMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xffe7bd) },
        uOpacity: { value: 0.075 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          // Soft radial Fresnel edge fade + smooth top/bottom vertical fade
          float edge = pow(abs(dot(vNormalW, vViewDir)), 1.65);
          float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          float shimmer = 0.85 + 0.15 * sin(uTime * 0.45 + vUv.x * 12.0);
          float alpha = edge * vFade * uOpacity * shimmer;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const shaftGeo = new THREE.ConeGeometry(16, 72, 14, 1, true);
    const shaftPositions: Array<[number, number]> = [
      [-42, -32],
      [38, -28],
      [-22, 44],
      [52, 36],
      [0, -4],
      [-64, 16],
    ];
    for (let i = 0; i < shaftPositions.length; i++) {
      const [sx, sz] = shaftPositions[i];
      const shaft = new THREE.Mesh(shaftGeo, this.volumetricShaftMat);
      shaft.position.set(sx, 28, sz);
      shaft.rotation.set(0.32, i * 0.7, -0.26);
      this.volumetricGroup.add(shaft);
    }
    this.group.add(this.volumetricGroup);

    // Drifting low-lying ground mist sheets (volumetric depth haze near terrain)
    this.groundMistGroup = new THREE.Group();
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = 128;
    mistCanvas.height = 128;
    const mCtx = mistCanvas.getContext('2d')!;
    const mg = mCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
    mg.addColorStop(0, 'rgba(232, 238, 245, 0.48)');
    mg.addColorStop(0.55, 'rgba(218, 228, 238, 0.2)');
    mg.addColorStop(1, 'rgba(218, 228, 238, 0)');
    mCtx.fillStyle = mg;
    mCtx.fillRect(0, 0, 128, 128);
    this.groundMistTex = new THREE.CanvasTexture(mistCanvas);
    this.groundMistMat = new THREE.MeshBasicMaterial({
      map: this.groundMistTex,
      color: 0xd8e4ee,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mistGeo = new THREE.PlaneGeometry(66, 66);
    mistGeo.rotateX(-Math.PI / 2);
    const mistSpots: Array<[number, number, number]> = [
      [-56, -42, 2.2],
      [62, -52, 1.4],
      [-48, 56, 2.5],
      [58, 48, 2.1],
      [0, -68, 1.8],
      [0, 68, 1.8],
      [-86, 0, 2.8],
      [86, 0, 2.8],
    ];
    for (let i = 0; i < mistSpots.length; i++) {
      const [mx, mz, mh] = mistSpots[i];
      const plane = new THREE.Mesh(mistGeo, this.groundMistMat);
      plane.position.set(mx, mh, mz);
      this.groundMistGroup.add(plane);
      this.groundMistPlanes.push({
        mesh: plane,
        speedX: (i % 2 === 0 ? 1 : -1) * (0.9 + (i % 3) * 0.3),
        speedZ: (i % 3 === 0 ? 0.5 : -0.4),
      });
    }
    this.group.add(this.groundMistGroup);

    scene.add(this.group);
  }

  private createSunHaloTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
    g.addColorStop(0, 'rgba(255, 250, 232, 0.96)');
    g.addColorStop(0.14, 'rgba(255, 228, 170, 0.56)');
    g.addColorStop(0.36, 'rgba(255, 200, 128, 0.18)');
    g.addColorStop(1, 'rgba(255, 190, 110, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    // Subtle warm horizontal atmospheric glare streak
    const streak = ctx.createLinearGradient(0, cy, size, cy);
    streak.addColorStop(0, 'rgba(255, 232, 180, 0)');
    streak.addColorStop(0.5, 'rgba(255, 240, 205, 0.26)');
    streak.addColorStop(1, 'rgba(255, 232, 180, 0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, cy - 10, size, 20);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public setSkyDomeVisible(visible: boolean): void {
    this.skyDome.mesh.visible = visible;
    this.sunGlowSprite.visible = visible;
  }

  public setPlanarReflectionsEnabled(enabled: boolean): void {
    this.planarReflectionsEnabled = enabled;
    if (this.waterReflector) {
      this.waterReflector.visible = enabled;
    }
    // Let the underlying GPU planar reflector shine through clearly on High desktop
    this.waterMat.opacity = enabled ? 0.54 : 0.88;
  }

  public setQualityTier(tier: 'low' | 'medium' | 'high'): void {
    this.qualityTier = tier;
    if (tier === 'low') {
      this.ambientGrassInst.count = 0;
      this.ambientGrassInst.visible = false;
      this.flowersInst.visible = false;
      this.logsInst.visible = false;
      this.shrubsInst.visible = false;
      this.reedsInst.visible = false;
      this.pollenPoints.visible = false;
      this.cloudsGroup.visible = false;
      this.mountainMistGroup.visible = false;
      this.volumetricGroup.visible = false;
      this.groundMistGroup.visible = false;
      this.terrainPuddleUniforms.uPuddleStrength.value = 0;
      if (this.waterReflector) this.waterReflector.visible = false;
      this.waterMat.opacity = 0.9;
    } else if (tier === 'medium') {
      this.ambientGrassInst.count = Math.floor(this.ambientGrassMax * 0.55);
      this.ambientGrassInst.visible = true;
      this.flowersInst.visible = false;
      this.logsInst.visible = true;
      this.shrubsInst.visible = true;
      this.reedsInst.visible = true;
      this.pollenPoints.visible = false;
      this.cloudsGroup.visible = true;
      this.mountainMistGroup.visible = false;
      this.volumetricGroup.visible = false;
      this.groundMistGroup.visible = true;
      this.terrainPuddleUniforms.uPuddleStrength.value = 0.65;
      if (this.waterReflector) this.waterReflector.visible = false;
      this.waterMat.opacity = 0.86;
    } else {
      this.ambientGrassInst.count = this.ambientGrassMax;
      this.ambientGrassInst.visible = true;
      this.flowersInst.visible = true;
      this.logsInst.visible = true;
      this.shrubsInst.visible = true;
      this.reedsInst.visible = true;
      this.pollenPoints.visible = true;
      this.cloudsGroup.visible = true;
      this.mountainMistGroup.visible = true;
      this.volumetricGroup.visible = true;
      this.groundMistGroup.visible = true;
      this.terrainPuddleUniforms.uPuddleStrength.value = 1.0;
      if (this.waterReflector) this.waterReflector.visible = this.planarReflectionsEnabled;
      this.waterMat.opacity = this.planarReflectionsEnabled ? 0.54 : 0.88;
    }
  }

  public triggerGrassRustle(patchId: string, strength = 1): void {
    const idx = GRASS_PATCHES.findIndex((p) => p.id === patchId);
    if (idx >= 0) {
      this.patchRustle[idx] = Math.min(1.4, Math.max(this.patchRustle[idx], strength));
    }
  }

  public setSunsetBlend(blend: number): void {
    const t = THREE.MathUtils.clamp(blend, 0, 1);
    this.cloudMat.color.copy(this.dayCloudCol).lerp(this.sunsetCloudCol, t);
    this.mistMat.color.copy(this.dayMistCol).lerp(this.sunsetMistCol, t);
    this.mistMat.opacity = THREE.MathUtils.lerp(0.24, 0.34, t);
  }

  public setWeatherAtmosphere(opts: {
    cloudColor: number;
    cloudEmissive?: number;
    mistColor: number;
    mistOpacity: number;
    wetness: number;
    pollenVisible: boolean;
    skyZenith?: number;
    skyHorizon?: number;
    sunColor?: number;
    sunPower?: number;
    sunDir?: THREE.Vector3;
    groundColor?: number;
  }): void {
    this.cloudMat.color.setHex(opts.cloudColor);
    this.mistMat.color.setHex(opts.mistColor);
    this.mistMat.opacity = opts.mistOpacity;
    // Wet ground look during Rain / Monsoon
    this.terrainMat.roughness = THREE.MathUtils.lerp(0.94, 0.36, opts.wetness);
    this.terrainMat.metalness = THREE.MathUtils.lerp(0.02, 0.18, opts.wetness);
    this.waterMat.normalScale.setScalar(THREE.MathUtils.lerp(0.42, 0.78, opts.wetness));
    this.waterFoamMat.opacity = THREE.MathUtils.lerp(0.2, 0.38, opts.wetness);
    this.pollenPoints.visible = opts.pollenVisible;

    if (opts.skyZenith !== undefined) {
      this.skyDome.uniforms.uZenithColor.value.setHex(opts.skyZenith);
    }
    if (opts.skyHorizon !== undefined) {
      this.skyDome.uniforms.uHorizonColor.value.setHex(opts.skyHorizon);
    }
    if (opts.groundColor !== undefined) {
      this.skyDome.uniforms.uGroundColor.value.setHex(opts.groundColor);
    }
    if (opts.sunColor !== undefined) {
      this.skyDome.uniforms.uSunColor.value.setHex(opts.sunColor);
      this.waterSunUniforms.uSunColor.value.setHex(opts.sunColor);
      this.terrainPuddleUniforms.uSunColor.value.setHex(opts.sunColor);
      this.volumetricShaftMat.uniforms.uColor.value.setHex(opts.sunColor);
      (this.sunGlowSprite.material as THREE.SpriteMaterial).color.setHex(opts.sunColor);
    }
    this.volumetricShaftMat.uniforms.uOpacity.value =
      opts.wetness > 0.5 ? 0.045 : 0.072 * (opts.sunPower ?? 1.0);
    this.groundMistMat.color.setHex(opts.mistColor);
    this.groundMistMat.opacity = THREE.MathUtils.clamp(opts.mistOpacity * 0.85, 0.08, 0.34);
    if (opts.sunPower !== undefined) {
      this.skyDome.uniforms.uSunPower.value = opts.sunPower;
      this.waterSunUniforms.uSunPower.value = opts.sunPower;
      (this.sunGlowSprite.material as THREE.SpriteMaterial).opacity = THREE.MathUtils.clamp(opts.sunPower * 0.48, 0, 0.78);
    }
    if (opts.sunDir !== undefined) {
      this.skyDome.uniforms.uSunDir.value.copy(opts.sunDir).normalize();
      this.waterSunUniforms.uSunDir.value.copy(this.skyDome.uniforms.uSunDir.value);
      this.terrainPuddleUniforms.uSunDir.value.copy(this.skyDome.uniforms.uSunDir.value);
      this.sunGlowSprite.position.copy(this.skyDome.uniforms.uSunDir.value).multiplyScalar(610);
    }
  }

  public update(dt: number): void {
    windTime.value += dt;
    this.skyDome.uniforms.uTime.value += dt;
    this.waterSunUniforms.uWaterTime.value += dt;
    const wrapLimit = 225;
    for (const c of this.skyClouds) {
      c.mesh.position.x += c.speedX * dt;
      c.mesh.position.z += c.speedZ * dt;
      if (c.mesh.position.x > wrapLimit) c.mesh.position.x = -wrapLimit;
      if (c.mesh.position.z > wrapLimit) c.mesh.position.z = -wrapLimit;
    }
    this.mountainMistGroup.rotation.y += dt * 0.0045;
    this.volumetricShaftMat.uniforms.uTime.value += dt;
    if (this.groundMistGroup.visible) {
      const mWrap = 112;
      for (const mp of this.groundMistPlanes) {
        mp.mesh.position.x += mp.speedX * dt;
        mp.mesh.position.z += mp.speedZ * dt;
        if (mp.mesh.position.x > mWrap) mp.mesh.position.x = -mWrap;
        if (mp.mesh.position.x < -mWrap) mp.mesh.position.x = mWrap;
        if (mp.mesh.position.z > mWrap) mp.mesh.position.z = -mWrap;
        if (mp.mesh.position.z < -mWrap) mp.mesh.position.z = mWrap;
      }
    }

    // Continuous smooth water normal-map drift (zero CPU canvas redraw cost!)
    this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + dt * 0.022) % 1;
    this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y + dt * 0.015) % 1;

    for (let i = 0; i < this.patchRustle.length; i++) {
      if (this.patchRustle[i] > 0) {
        this.patchRustle[i] = Math.max(0, this.patchRustle[i] - dt * 2.2);
      }
    }

    this.windTime += dt;
    this.grassUpdateAccum += dt;
    // Grass sway runs 100% on GPU via addWind(bladeMat, ...); CPU drifts pollen only on High
    if (this.qualityTier === 'high' && this.pollenPoints.visible && this.grassUpdateAccum >= 0.06) {
      this.grassUpdateAccum = 0;
      const mPos = this.pollenPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.pollenBaseY.length; i++) {
        mPos.setY(i, this.pollenBaseY[i] + Math.sin(this.windTime * 0.9 + i * 0.7) * 0.65);
      }
      mPos.needsUpdate = true;
      this.pollenPoints.rotation.y += dt * 0.005;
    }
  }

  public dispose(): void {
    this.grassPBR.dispose();
    this.dirtPBR.dispose();
    this.mudPBR.dispose();
    this.gravelPBR.dispose();
    this.mossyRockPBR.dispose();
    this.rockPBR.dispose();
    this.barkPBR.dispose();
    this.concretePBR.dispose();
    this.tarmacPBR.dispose();
    this.steelPBR.dispose();
    this.splatTex.dispose();
    this.contactShadowTex.dispose();
    this.waterNormalTex.dispose();
    this.cloudTex.dispose();
    this.groundMistTex.dispose();
    this.volumetricShaftMat.dispose();
    this.groundMistMat.dispose();
    if (this.waterReflector) {
      this.waterReflector.getRenderTarget().dispose();
    }
    this.pollenPoints.geometry.dispose();
    (this.pollenPoints.material as THREE.Material).dispose();
    const sMat = this.sunGlowSprite.material as THREE.SpriteMaterial;
    sMat.map?.dispose();
    sMat.dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m.dispose();
        }
      }
    });
  }
}
