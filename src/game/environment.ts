import * as THREE from 'three';
import { ARENA_HALF_SIZE, ARENA_SIZE } from './kart';
import { createMeadowGrassPBR, createRockPBR, type PBRTextureSet } from './textures';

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

// 4 strategic driveable mountain hills replacing the old blue cover boxes!
export const ARENA_HILLS: ArenaHill[] = [
  { id: 'hill-nw', x: -30, z: -30, height: 6.4, sigma: 10.8 },
  { id: 'hill-ne', x: 30, z: -30, height: 5.8, sigma: 10.6 },
  { id: 'hill-sw', x: -30, z: 30, height: 5.9, sigma: 10.6 },
  { id: 'hill-se', x: 30, z: 30, height: 6.5, sigma: 10.8 },
];

// Additional subtle low rolling grass mounds around the open valley floor
const ARENA_MOUNDS: MoundDef[] = [
  { x: -52, z: -48, height: 2.3, sigma: 16 },
  { x: 52, z: 46, height: 2.4, sigma: 17 },
  { x: -52, z: 18, height: 2.1, sigma: 15 },
  { x: 8, z: -50, height: 2.0, sigma: 15 },
  { x: -8, z: 50, height: 2.2, sigma: 16 },
];

// Scenic shallow pond (talab) placed in the open northeast quadrant
export const POND_CONFIG: PondConfig = {
  x: 48,
  z: -38,
  radius: 14.5,
};

// Central dual-sided driveable jump ramp inside the center ring (leading under the Victory Arch!)
export const CENTER_RAMP = {
  x: 0,
  z: 0,
  halfW: 5.8,
  halfL: 11.5,
  peakHeight: 2.35,
};

// 8 tall swaying grass stealth patches (~9.5-11.2 radius) big enough to completely hide entire karts
export const GRASS_PATCHES: GrassPatch[] = [
  { id: 'grass-1', x: -16, z: -10, radius: 9.8 },
  { id: 'grass-2', x: 16, z: 10, radius: 9.8 },
  { id: 'grass-3', x: 26, z: -14, radius: 10.2 }, // near NE hill & pond
  { id: 'grass-4', x: 62, z: -18, radius: 9.6 },  // far edge of pond
  { id: 'grass-5', x: -54, z: -16, radius: 10.8 },
  { id: 'grass-6', x: 54, z: 16, radius: 10.6 },
  { id: 'grass-7', x: -24, z: 56, radius: 10.4 },
  { id: 'grass-8', x: 24, z: 56, radius: 10.2 },
];

/**
 * Returns the smooth driveable terrain elevation at (x, z), including
 * the 4 strategic mountain hills, gentle valley mounds, shallow pond basin,
 * and rising perimeter embankments.
 */
export function getTerrainHeight(x: number, z: number): number {
  let h = 0;

  // 4 strategic driveable mountain hills (smooth Gaussian ramp on all sides)
  for (const hill of ARENA_HILLS) {
    const dx = x - hill.x;
    const dz = z - hill.z;
    const distSq = dx * dx + dz * dz;
    const s2 = hill.sigma * hill.sigma;
    if (distSq < s2 * 7.5) {
      h += hill.height * Math.exp(-distSq / (2 * s2));
    }
  }

  // Gentle driveable mounds inside the arena
  for (const m of ARENA_MOUNDS) {
    const dx = x - m.x;
    const dz = z - m.z;
    const distSq = dx * dx + dz * dz;
    const s2 = m.sigma * m.sigma;
    if (distSq < s2 * 7) {
      h += m.height * Math.exp(-distSq / (2 * s2));
    }
  }

  // Smooth central dual-sided jump ramp leading up to the Grand Arch landmark
  if (Math.abs(x - CENTER_RAMP.x) < CENTER_RAMP.halfW && Math.abs(z - CENTER_RAMP.z) < CENTER_RAMP.halfL) {
    const zDist = Math.abs(z - CENTER_RAMP.z) / CENTER_RAMP.halfL; // 0 at center crest, 1 at entry
    const rampProfile = 1 - zDist * zDist; // smooth launch curve on both N and S sides
    const xEdge = THREE.MathUtils.clamp((CENTER_RAMP.halfW - Math.abs(x - CENTER_RAMP.x)) / 1.4, 0, 1);
    h = Math.max(h, CENTER_RAMP.peakHeight * rampProfile * xEdge);
  }

  // Smooth shallow depression for the pond basin
  const pdx = x - POND_CONFIG.x;
  const pdz = z - POND_CONFIG.z;
  const pDist = Math.hypot(pdx, pdz);
  if (pDist < POND_CONFIG.radius + 7) {
    const t = THREE.MathUtils.clamp((POND_CONFIG.radius + 7 - pDist) / 10, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    h = THREE.MathUtils.lerp(h, -0.58, smooth);
  }

  // Subtle rise beyond the playable arena edge to feel like a natural valley bowl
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

function createWaterTexture(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture } {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, tex };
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
  } = options;

  // 6 rings per radial slice for realistic foothill shoulders, steep cliff faces, and rugged ridge crests
  const ringCount = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  const meadowGreen = new THREE.Color(distant ? 0x5c8b78 : 0x469e50);
  const forestGreen = new THREE.Color(distant ? 0x4b746f : 0x2d6e3f);
  const graniteBrown = new THREE.Color(distant ? 0x6f7582 : 0x6b5748);
  const slateGray = new THREE.Color(distant ? 0x7a8ca3 : 0x6c7076);
  const snowWhite = new THREE.Color(distant ? 0xe5effa : 0xf4f8fc);
  const snowBlue = new THREE.Color(distant ? 0xc8ddf2 : 0xdbeafe);

  const ringFractions = [0.0, 0.24, 0.5, 0.72, 0.88, 1.0];

  for (let i = 0; i <= radialSegments; i++) {
    const t = i / radialSegments;
    const angle = t * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Multi-octave asymmetric ridged noise so no two peaks ever look repeated
    const oct1 = ridgeNoise(angle, distant ? 5 : 6, seed);
    const oct2 = ridgeNoise(angle, distant ? 10 : 12, seed + 3.7);
    const oct3 = ridgeNoise(angle, distant ? 19 : 21, seed + 7.9);
    const asymValley =
      0.38 +
      0.62 * (0.5 + 0.5 * Math.sin(angle * (distant ? 3 : 4) + seed * 1.1)) *
      (0.72 + 0.28 * Math.cos(angle * 7 - seed * 0.6));

    const ridgeFactor =
      Math.pow(Math.max(0, oct1 * 0.58 + oct2 * 0.28 + oct3 * 0.14), 1.32) * asymValley;
    const peakHeight = minHeight + ridgeFactor * (maxHeight - minHeight);

    const baseRadJitter = (hash2(i % radialSegments, seed + 1.2) - 0.5) * (distant ? 28 : 18);
    const crestRadShift = Math.sin(angle * 8 + seed * 1.5) * (distant ? 22 : 14);
    const shoulderWave = 0.86 + 0.28 * ridgeNoise(angle, 14, seed + 5.1);

    // Radial profile from inner valley skirt -> foothills -> cliff -> jagged crest -> outer slope
    const totalSpan = outerRadius - innerRadius;
    const peakOffset = (peakRadius - innerRadius) / totalSpan;
    const ringRadii = ringFractions.map((f, r) => {
      const baseR = innerRadius + f * totalSpan + baseRadJitter * (1 - Math.abs(f - 0.5));
      if (r === 2 || r === 3) return baseR + crestRadShift * (r === 3 ? 1 : 0.45);
      return baseR;
    });

    const ringHeights = [
      -3.0,
      peakHeight * 0.28 * shoulderWave,
      peakHeight * (0.64 + (hash2(i % radialSegments, seed + 2.4) - 0.5) * 0.14),
      peakHeight,
      peakHeight * (0.5 + (hash2(i % radialSegments, seed + 4.8) - 0.5) * 0.16) * (0.9 + peakOffset * 0.1),
      -5.0,
    ];

    for (let r = 0; r < ringCount; r++) {
      positions.push(cosA * ringRadii[r], ringHeights[r], sinA * ringRadii[r]);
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

  // Convert to non-indexed flat facets so each face gets crisp height+slope vertex colors!
  const indexedGeo = new THREE.BufferGeometry();
  indexedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  indexedGeo.setIndex(indices);
  const geo = indexedGeo.toNonIndexed();
  indexedGeo.dispose();
  geo.computeVertexNormals();

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const faceColor = new THREE.Color();
  const tmpColor = new THREE.Color();

  for (let v = 0; v < posAttr.count; v += 3) {
    // Average height & upward normal across the flat triangle facet
    const avgY = (posAttr.getY(v) + posAttr.getY(v + 1) + posAttr.getY(v + 2)) / 3;
    const ny = Math.abs(normAttr.getY(v)); // 1 = flat plateau, 0 = vertical cliff
    const slope = 1 - THREE.MathUtils.clamp(ny, 0, 1); // higher = steeper rock face
    const hNorm = THREE.MathUtils.clamp(avgY / maxHeight, 0, 1);

    const facetNoise = (hash2(v * 0.13, seed * 2.1) - 0.5) * 0.08;

    if (distant) {
      // Distant alpine peaks: lush green bases -> rugged slate/granite cliffs -> sunlit snow caps
      if (hNorm < 0.24) {
        faceColor.copy(meadowGreen).lerp(forestGreen, hNorm / 0.24);
      } else if (hNorm < 0.58) {
        const rockMix = THREE.MathUtils.clamp((hNorm - 0.24) / 0.34 + slope * 0.35, 0, 1);
        tmpColor.copy(graniteBrown).lerp(slateGray, 0.5 + facetNoise * 2);
        faceColor.copy(forestGreen).lerp(tmpColor, rockMix);
      } else {
        // Snow clings to top ridges and gentler upper faces, exposing rock on sheer cliffs
        const snowLine = 0.58 + slope * 0.24;
        const snowMix = THREE.MathUtils.clamp((hNorm - snowLine) / 0.2, 0, 1);
        tmpColor.copy(slateGray).lerp(graniteBrown, 0.35);
        const capCol = snowWhite.clone().lerp(snowBlue, Math.min(1, slope * 1.4));
        faceColor.copy(tmpColor).lerp(capCol, snowMix);
      }
    } else {
      // Foreground/mid foothills: rolling earthy meadow-green ridges with rocky mid slopes
      if (hNorm < 0.38) {
        faceColor.copy(meadowGreen).lerp(forestGreen, hNorm / 0.38);
      } else {
        const rockMix = THREE.MathUtils.clamp((hNorm - 0.38) / 0.35 + slope * 0.45, 0, 1);
        tmpColor.copy(graniteBrown).lerp(slateGray, 0.45 + facetNoise * 2);
        faceColor.copy(forestGreen).lerp(tmpColor, rockMix);
      }
      // Very light frost dusting only on highest foothill crests
      if (hNorm > 0.84 && slope < 0.6) {
        faceColor.lerp(snowBlue, ((hNorm - 0.84) / 0.16) * 0.45);
      }
    }

    faceColor.offsetHSL(0, 0, facetNoise);
    for (let k = 0; k < 3; k++) {
      colors[(v + k) * 3] = faceColor.r;
      colors[(v + k) * 3 + 1] = faceColor.g;
      colors[(v + k) * 3 + 2] = faceColor.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
    fog: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

interface BladeMeta {
  patchIdx: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  scaleX: number;
  scaleY: number;
  phase: number;
}

export class ValleyEnvironment {
  public readonly group = new THREE.Group();
  private cloudsGroup: THREE.Group;
  private grassInstanced: THREE.InstancedMesh;
  private blades: BladeMeta[] = [];
  private patchRustle: number[] = GRASS_PATCHES.map(() => 0);
  private waterTex: THREE.CanvasTexture;
  private waterCtx: CanvasRenderingContext2D;
  private waterCanvas: HTMLCanvasElement;
  private waterTime = 0;
  private windTime = 0;
  private dummy = new THREE.Object3D();
  private grassPBR: PBRTextureSet;
  private rockPBR: PBRTextureSet;
  private pollenPoints: THREE.Points;
  private pollenBaseY: Float32Array;
  private terrainMat: THREE.MeshStandardMaterial;
  private skyClouds: Array<{ mesh: THREE.Group; speedX: number; speedZ: number }> = [];
  private mountainMistGroup: THREE.Group;
  private cloudMat: THREE.MeshLambertMaterial;
  private mistMat: THREE.MeshBasicMaterial;
  private readonly dayCloudCol = new THREE.Color(0xfaf9f6);
  private readonly dayCloudEmissive = new THREE.Color(0xe0f2fe);
  private readonly sunsetCloudCol = new THREE.Color(0xffd6a5);
  private readonly sunsetCloudEmissive = new THREE.Color(0xf97316);
  private readonly dayMistCol = new THREE.Color(0xe0f2fe);
  private readonly sunsetMistCol = new THREE.Color(0xfdba74);

  constructor(scene: THREE.Scene) {
    // 1. Displaced natural grass terrain with realistic rocky slopes & grass-capped hills
    const terrainSize = ARENA_SIZE + 56;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, 72, 72);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const vColor = new THREE.Color();
    const meadowCol = new THREE.Color(0xffffff); // neutral white so grass map shines cleanly
    const rockSlopeCol = new THREE.Color(0x9a8c7a); // earthy rocky gray-brown slope
    const grassCapCol = new THREE.Color(0xc8f7c5); // bright sunlit grass cap on peak

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const vy = getTerrainHeight(vx, vz);
      pos.setY(i, vy);

      // Blend slope colors on the 4 driveable mountain hills
      if (vy > 1.35 && Math.abs(vx) < ARENA_HALF_SIZE && Math.abs(vz) < ARENA_HALF_SIZE) {
        if (vy < 4.3) {
          const t = (vy - 1.35) / (4.3 - 1.35);
          const blend = Math.sin(t * Math.PI); // strongest rocky band mid-slope
          vColor.copy(meadowCol).lerp(rockSlopeCol, blend * 0.85);
        } else {
          const capT = THREE.MathUtils.clamp((vy - 4.3) / 1.8, 0, 1);
          vColor.copy(rockSlopeCol).lerp(grassCapCol, capT);
        }
      } else {
        vColor.copy(meadowCol);
      }

      colors[i * 3] = vColor.r;
      colors[i * 3 + 1] = vColor.g;
      colors[i * 3 + 2] = vColor.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    this.grassPBR = createMeadowGrassPBR(14, 14);
    this.rockPBR = createRockPBR();
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: this.grassPBR.map,
      bumpMap: this.grassPBR.bumpMap,
      bumpScale: 0.22,
      roughnessMap: this.grassPBR.roughnessMap,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    this.group.add(terrainMesh);

    // Outer distant valley meadow floor seamlessly meeting the mountain base
    const outerGeo = new THREE.PlaneGeometry(780, 780);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x3b8c52,
      roughness: 0.98,
    });
    const outerFloor = new THREE.Mesh(outerGeo, outerMat);
    outerFloor.position.y = -0.3;
    this.group.add(outerFloor);

    // Subtle stadium center ring & battle guide markings seated on terrain height
    const whiteLineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const ringGeo = new THREE.RingGeometry(19.2, 20.8, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, whiteLineMat);
    ring.position.y = getGroundHeight(0, 0) + 0.08;
    this.group.add(ring);

    const centerDotGeo = new THREE.CircleGeometry(2.8, 24);
    centerDotGeo.rotateX(-Math.PI / 2);
    const centerDot = new THREE.Mesh(centerDotGeo, whiteLineMat);
    centerDot.position.y = getGroundHeight(0, 0) + 0.08;
    this.group.add(centerDot);

    // 1b. Grand Central Landmark: Stone/Wood Victory Arch + Dual-Sided Jump Ramp!
    const archGroup = new THREE.Group();
    const pillarMat = new THREE.MeshStandardMaterial({
      map: this.rockPBR.map,
      bumpMap: this.rockPBR.bumpMap,
      bumpScale: 0.25,
      color: 0xd6d3d1,
      roughness: 0.82,
      metalness: 0.08,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0.72,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.3,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });

    // Twin tall stone pillars framing the ramp cleanly (zero collision blocking inside ramp lane)
    const archHalfSpan = 7.4;
    const pillarGeo = new THREE.BoxGeometry(2.1, 13.5, 2.4);
    const basePlinthGeo = new THREE.BoxGeometry(3.2, 1.4, 3.4);
    for (const side of [-1, 1]) {
      const px = side * archHalfSpan;
      const plinth = new THREE.Mesh(basePlinthGeo, pillarMat);
      plinth.position.set(px, 0.7, 0);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(px, 7.2, 0);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      // Glowing golden lantern cap
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.85, 2.9), goldTrimMat);
      cap.position.set(px, 14.1, 0);
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      beacon.position.set(px, 15.2, 0);
      archGroup.add(plinth, pillar, cap, beacon);
    }

    // Overhead arched crossbeam spanning the arena center
    const beam = new THREE.Mesh(new THREE.BoxGeometry(archHalfSpan * 2 + 2.6, 1.9, 2.6), pillarMat);
    beam.position.set(0, 13.1, 0);
    beam.castShadow = true;
    const beamTrim = new THREE.Mesh(new THREE.BoxGeometry(archHalfSpan * 2 + 3.0, 0.45, 2.9), goldTrimMat);
    beamTrim.position.set(0, 12.1, 0);
    const crestBanner = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.1, 0.35), bannerMat);
    crestBanner.position.set(0, 14.9, 0);
    const crestStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), goldTrimMat);
    crestStar.position.set(0, 16.5, 0);
    archGroup.add(beam, beamTrim, crestBanner, crestStar);

    // Visual deck surface of the driveable dual-sided Jump Ramp matching CENTER_RAMP height math
    const rampGeo = new THREE.PlaneGeometry(CENTER_RAMP.halfW * 2, CENTER_RAMP.halfL * 2, 6, 18);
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
      color: 0xd97706,
      roughness: 0.72,
      metalness: 0.14,
    });
    const rampMesh = new THREE.Mesh(rampGeo, rampMat);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    archGroup.add(rampMesh);

    // Bright yellow painted side stripes along the ramp edges for instant readability
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (const side of [-1, 1]) {
      const sGeo = new THREE.PlaneGeometry(0.55, CENTER_RAMP.halfL * 2, 1, 18);
      sGeo.rotateX(-Math.PI / 2);
      const sPos = sGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < sPos.count; i++) {
        const rz = sPos.getZ(i);
        const zDist = Math.abs(rz) / CENTER_RAMP.halfL;
        sPos.setY(i, CENTER_RAMP.peakHeight * (1 - zDist * zDist) * 0.7 + 0.1);
      }
      const sMesh = new THREE.Mesh(sGeo, stripeMat);
      sMesh.position.x = side * (CENTER_RAMP.halfW - 0.85);
      archGroup.add(sMesh);
    }

    this.group.add(archGroup);

    // 2. Scenic Shallow Pond (Talab) with sandy shore, rocks & animated turquoise water
    const sandGeo = new THREE.RingGeometry(POND_CONFIG.radius - 1.5, POND_CONFIG.radius + 3.6, 36);
    sandGeo.rotateX(-Math.PI / 2);
    const sandMat = new THREE.MeshStandardMaterial({
      color: 0xe6cfa3,
      roughness: 0.95,
    });
    const sandShore = new THREE.Mesh(sandGeo, sandMat);
    sandShore.position.set(POND_CONFIG.x, 0.04, POND_CONFIG.z);
    sandShore.receiveShadow = true;
    this.group.add(sandShore);

    const waterSetup = createWaterTexture();
    this.waterCanvas = waterSetup.canvas;
    this.waterCtx = waterSetup.ctx;
    this.waterTex = waterSetup.tex;
    this.drawWaterFrame(0);

    const waterGeo = new THREE.CircleGeometry(POND_CONFIG.radius + 0.4, 36);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      map: this.waterTex,
      color: 0x38d2e8,
      transparent: true,
      opacity: 0.84,
      roughness: 0.09,
      metalness: 0.32,
      emissive: 0x064e63,
      emissiveIntensity: 0.14,
      depthWrite: false,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(POND_CONFIG.x, -0.1, POND_CONFIG.z);
    this.group.add(waterMesh);

    // Decorative shoreline rocks around the outer edge of the pond (procedural granite PBR!)
    const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      map: this.rockPBR.map,
      bumpMap: this.rockPBR.bumpMap,
      bumpScale: 0.28,
      roughnessMap: this.rockPBR.roughnessMap,
      color: 0xa8aeb3,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true,
    });
    const pondRockCount = 14;
    const pondRocks = new THREE.InstancedMesh(rockGeo, rockMat, pondRockCount);
    pondRocks.castShadow = true;
    pondRocks.receiveShadow = true;
    for (let i = 0; i < pondRockCount; i++) {
      const ang = (i / pondRockCount) * Math.PI * 2 + 0.2;
      const dist = POND_CONFIG.radius + 2.2 + (hash2(i, 9) - 0.5) * 1.4;
      const rx = POND_CONFIG.x + Math.cos(ang) * dist;
      const rz = POND_CONFIG.z + Math.sin(ang) * dist;
      const sy = 0.45 + hash2(i, 3) * 0.65;
      const s = 0.7 + hash2(i, 5) * 0.9;
      this.dummy.position.set(rx, getGroundHeight(rx, rz) + sy * 0.3, rz);
      this.dummy.rotation.set(hash2(i, 1) * 0.5, ang, hash2(i, 2) * 0.4);
      this.dummy.scale.set(s * 1.2, sy, s);
      this.dummy.updateMatrix();
      pondRocks.setMatrixAt(i, this.dummy.matrix);
    }
    pondRocks.instanceMatrix.needsUpdate = true;
    this.group.add(pondRocks);

    // 2b. Decorative tiny flank rocks on the 4 driveable mountain hills (zero collision blocking)
    const hillDecorCount = ARENA_HILLS.length * 3;
    const hillRocks = new THREE.InstancedMesh(rockGeo, rockMat, hillDecorCount);
    hillRocks.castShadow = false;
    hillRocks.receiveShadow = true;
    let hRockIdx = 0;
    for (let hi = 0; hi < ARENA_HILLS.length; hi++) {
      const hill = ARENA_HILLS[hi];
      for (let k = 0; k < 3; k++) {
        const ang = (k / 3) * Math.PI * 2 + hi * 0.8 + 0.35;
        const dist = hill.sigma * 1.15 + hash2(hi, k) * 2.5;
        const rx = hill.x + Math.cos(ang) * dist;
        const rz = hill.z + Math.sin(ang) * dist;
        const s = 0.55 + hash2(hi + 3, k + 2) * 0.48;
        this.dummy.position.set(rx, getTerrainHeight(rx, rz) + s * 0.18, rz);
        this.dummy.rotation.set(hash2(hi, k + 1) * 0.6, ang, hash2(hi, k + 4) * 0.4);
        this.dummy.scale.set(s * 1.15, s * 0.72, s);
        this.dummy.updateMatrix();
        hillRocks.setMatrixAt(hRockIdx++, this.dummy.matrix);
      }
    }
    hillRocks.instanceMatrix.needsUpdate = true;
    this.group.add(hillRocks);

    // 3. Tall, Dense, Bright Sunlit Daylight Grass Stealth Patches (single InstancedMesh, zero dark blobs!)
    const bladesPerPatch = 185;
    const totalBlades = GRASS_PATCHES.length * bladesPerPatch;

    // Tall tapered meadow reed blade with vibrant sunlit daylight vertex-color gradient
    const bladeGeo = new THREE.ConeGeometry(0.72, 3.85, 4);
    bladeGeo.translate(0, 1.9, 0); // pivot at ground base so wind sway bends naturally
    const bPos = bladeGeo.attributes.position as THREE.BufferAttribute;
    const bColors = new Float32Array(bPos.count * 3);
    const rootColor = new THREE.Color(0x3fa34d); // healthy bright meadow green
    const midColor = new THREE.Color(0x65d652);  // fresh sunlit green
    const tipColor = new THREE.Color(0x9be564);  // bright sunlit lime-green tips
    const tmpCol = new THREE.Color();
    for (let vi = 0; vi < bPos.count; vi++) {
      const hNorm = THREE.MathUtils.clamp(bPos.getY(vi) / 3.85, 0, 1);
      if (hNorm < 0.48) {
        tmpCol.copy(rootColor).lerp(midColor, hNorm / 0.48);
      } else {
        tmpCol.copy(midColor).lerp(tipColor, (hNorm - 0.48) / 0.52);
      }
      bColors[vi * 3] = tmpCol.r;
      bColors[vi * 3 + 1] = tmpCol.g;
      bColors[vi * 3 + 2] = tmpCol.b;
    }
    bladeGeo.setAttribute('color', new THREE.BufferAttribute(bColors, 3));

    const bladeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      emissive: 0x1b4d1e,
      emissiveIntensity: 0.25,
      flatShading: true,
    });
    this.grassInstanced = new THREE.InstancedMesh(bladeGeo, bladeMat, totalBlades);
    this.grassInstanced.castShadow = false;
    this.grassInstanced.receiveShadow = false;

    const shade = new THREE.Color();
    let bladeIdx = 0;

    GRASS_PATCHES.forEach((patch, patchIdx) => {
      // Soft semi-transparent bright-medium green circular turf decal flat on the ground
      const padGeo = new THREE.CircleGeometry(patch.radius, 28);
      padGeo.rotateX(-Math.PI / 2);
      const padMat = new THREE.MeshBasicMaterial({
        color: 0x3fa34d,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(patch.x, getGroundHeight(patch.x, patch.z) + 0.06, patch.z);
      this.group.add(pad);

      // Tall, dense swaying blades covering full footprint (3.2-4.2 units tall)
      for (let b = 0; b < bladesPerPatch; b++) {
        const ang = hash2(bladeIdx, 1.3) * Math.PI * 2;
        const radNorm = Math.sqrt(hash2(bladeIdx, 2.7));
        const rad = radNorm * (patch.radius - 0.35);
        const bx = patch.x + Math.cos(ang) * rad;
        const bz = patch.z + Math.sin(ang) * rad;
        const by = getGroundHeight(bx, bz) - 0.08;
        // Slightly taller toward the center (~3.3-4.2u) and natural tapering at rim
        const centerBoost = 1.08 - radNorm * 0.22;
        const scaleY = (0.86 + hash2(bladeIdx, 4.1) * 0.26) * centerBoost;
        const scaleX = 0.85 + hash2(bladeIdx, 5.9) * 0.58;
        const rotY = hash2(bladeIdx, 7.2) * Math.PI * 2;
        const tiltX = (hash2(bladeIdx, 9.1) - 0.5) * 0.22;
        const tiltZ = (hash2(bladeIdx, 9.7) - 0.5) * 0.22;
        const phase = bx * 0.22 + bz * 0.22 + hash2(bladeIdx, 8.8) * 2.4;

        this.blades.push({ patchIdx, x: bx, y: by, z: bz, rotY, tiltX, tiltZ, scaleX, scaleY, phase });

        // Soft bright daylight variation multiplying with the vertex color gradient
        const tone = hash2(bladeIdx, 6.6);
        shade.setHex(tone < 0.33 ? 0xe8ffe0 : tone < 0.66 ? 0xffffff : 0xf4ffd0);
        this.grassInstanced.setColorAt(bladeIdx, shade);

        this.dummy.position.set(bx, by, bz);
        this.dummy.rotation.set(tiltX, rotY, tiltZ);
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

    // 4. Natural Rocky Perimeter Embankments (replaces boxy artificial walls visually)
    const rimRockCount = 84;
    const rimRocks = new THREE.InstancedMesh(rockGeo, rockMat, rimRockCount);
    rimRocks.castShadow = false;
    rimRocks.receiveShadow = true;
    for (let i = 0; i < rimRockCount; i++) {
      const t = i / rimRockCount;
      const side = Math.floor(t * 4);
      const frac = (t * 4 - side) * 2 - 1; // -1..1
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
      const s = 1.6 + hash2(i, 14) * 2.2;
      const sy = 0.7 + hash2(i, 15) * 1.1;
      this.dummy.position.set(rx, getGroundHeight(rx, rz) + sy * 0.25, rz);
      this.dummy.rotation.set(hash2(i, 16) * 0.5, hash2(i, 17) * Math.PI, hash2(i, 18) * 0.4);
      this.dummy.scale.set(s * 1.25, sy, s);
      this.dummy.updateMatrix();
      rimRocks.setMatrixAt(i, this.dummy.matrix);
    }
    rimRocks.instanceMatrix.needsUpdate = true;
    this.group.add(rimRocks);

    // 5. Stylized Pine/Evergreen Tree Clusters along valley perimeter & lower foothills (2 InstancedMeshes!)
    const treeCount = 118;
    const trunkGeo = new THREE.CylinderGeometry(0.45, 0.72, 3.8, 6);
    trunkGeo.translate(0, 1.9, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.95 });
    const foliageGeo = new THREE.ConeGeometry(3.5, 9.2, 7);
    foliageGeo.translate(0, 6.4, 0);
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x267346,
      roughness: 0.9,
      flatShading: true,
    });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount);
    trunks.castShadow = false;
    foliage.castShadow = false;
    trunks.receiveShadow = false;
    foliage.receiveShadow = false;

    const treeColor = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      // Natural groves clustered around the perimeter and foothill base
      const cluster = Math.floor(i / 4) * 1.37;
      const ang = (i / treeCount) * Math.PI * 2 + Math.sin(cluster) * 0.16 + (hash2(i, 21) - 0.5) * 0.12;
      const dist = i % 3 === 0 ? 114 + hash2(i, 22) * 24 : 92 + hash2(i, 22) * 28;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const ty = getGroundHeight(tx, tz) - 0.5;
      const s = 0.85 + hash2(i, 23) * 1.1;

      this.dummy.position.set(tx, ty, tz);
      this.dummy.rotation.set(0, hash2(i, 24) * Math.PI * 2, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      trunks.setMatrixAt(i, this.dummy.matrix);
      foliage.setMatrixAt(i, this.dummy.matrix);

      const gTone = hash2(i, 25);
      treeColor.setHex(gTone < 0.33 ? 0x1f6b3f : gTone < 0.66 ? 0x2b7e49 : 0x3a9452);
      foliage.setColorAt(i, treeColor);
    }
    trunks.instanceMatrix.needsUpdate = true;
    foliage.instanceMatrix.needsUpdate = true;
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
    this.group.add(trunks, foliage);

    // 6. Layered 360-degree Procedural Alpine Mountain Ranges (2 lightweight meshes, zero shadow cost!)
    // Foreground / Mid Foothills: lower rolling earthy-green & rocky ridges hugging the valley
    this.group.add(
      buildMountainRange({
        innerRadius: 112,
        peakRadius: 158,
        outerRadius: 215,
        radialSegments: 112,
        minHeight: 16,
        maxHeight: 54,
        seed: 1.7,
        distant: false,
      })
    );
    // Tall Distant Peaks: grand rugged snow-capped alpine range fading into horizon fog
    this.group.add(
      buildMountainRange({
        innerRadius: 185,
        peakRadius: 272,
        outerRadius: 380,
        radialSegments: 120,
        minHeight: 48,
        maxHeight: 142,
        seed: 5.3,
        distant: true,
      })
    );

    // 7. Soft warm-ivory sky clouds drifting along X/Z + horizon wrapping (no harsh shadows cast)
    this.cloudMat = new THREE.MeshLambertMaterial({
      color: 0xfaf9f6,
      transparent: true,
      opacity: 0.9,
      emissive: 0xe0f2fe,
      emissiveIntensity: 0.24,
      fog: true,
    });
    const puffGeo = new THREE.DodecahedronGeometry(4.2, 1);
    this.cloudsGroup = new THREE.Group();

    // 9 high sky cloud clusters drifting smoothly across the arena
    const cloudCoords: Array<[number, number, number, number, number]> = [
      [-120, 68, -95, 1.9, 2.2],
      [68, 74, -125, 2.25, 1.7],
      [125, 64, 34, 1.85, 2.5],
      [-105, 70, 62, 2.1, 1.9],
      [14, 78, 128, 1.95, 2.1],
      [-32, 72, -38, 1.45, 2.8],
      [48, 76, 48, 1.65, 2.0],
      [-180, 66, -15, 2.0, 2.4],
      [165, 72, -70, 1.8, 1.6],
    ];
    for (const [cx, cy, cz, scale, speed] of cloudCoords) {
      const puff = new THREE.Group();
      const p1 = new THREE.Mesh(puffGeo, this.cloudMat);
      p1.scale.set(1.55, 0.68, 1.0);
      const p2 = new THREE.Mesh(puffGeo, this.cloudMat);
      p2.position.set(-4.4, 1.3, 0.5);
      p2.scale.set(1.05, 0.82, 0.9);
      const p3 = new THREE.Mesh(puffGeo, this.cloudMat);
      p3.position.set(4.6, 0.75, -0.5);
      p3.scale.set(1.15, 0.68, 0.88);
      const p4 = new THREE.Mesh(puffGeo, this.cloudMat);
      p4.position.set(0.6, 2.1, 0.2);
      p4.scale.set(0.95, 0.7, 0.8);
      puff.add(p1, p2, p3, p4);
      puff.position.set(cx, cy, cz);
      puff.scale.setScalar(scale);
      this.cloudsGroup.add(puff);
      this.skyClouds.push({ mesh: puff, speedX: speed, speedZ: speed * 0.28 });
    }
    this.group.add(this.cloudsGroup);

    // 7b. Mountain-hugging wispy cloud banks + translucent valley mist belt at mountain bases
    this.mistMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.mountainMistGroup = new THREE.Group();

    const bankCount = 9;
    for (let i = 0; i < bankCount; i++) {
      const ang = (i / bankCount) * Math.PI * 2 + hash2(i, 51) * 0.28;
      const rad = 188 + hash2(i, 53) * 52;
      const y = 32 + hash2(i, 57) * 26;
      const bank = new THREE.Group();
      const s1 = new THREE.Mesh(puffGeo, this.cloudMat);
      s1.scale.set(3.2, 0.58, 1.35);
      const s2 = new THREE.Mesh(puffGeo, this.cloudMat);
      s2.position.set(-9, 1.1, 1.0);
      s2.scale.set(2.2, 0.52, 1.1);
      const s3 = new THREE.Mesh(puffGeo, this.cloudMat);
      s3.position.set(9, -0.4, -0.8);
      s3.scale.set(2.4, 0.48, 1.0);
      bank.add(s1, s2, s3);
      bank.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      bank.rotation.y = -ang + Math.PI / 2;
      this.mountainMistGroup.add(bank);
    }

    // Soft translucent mist cylinder ringing the valley foothills
    const mistRingGeo = new THREE.CylinderGeometry(168, 148, 22, 48, 1, true);
    const mistRing = new THREE.Mesh(mistRingGeo, this.mistMat);
    mistRing.position.y = 8;
    this.mountainMistGroup.add(mistRing);
    this.group.add(this.mountainMistGroup);

    // 8. Subtle ambient floating sunlit pollen / dust motes (1 single Points draw call!)
    const moteCount = 140;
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
      color: 0xfef9c3,
      size: 0.42,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      fog: true,
    });
    this.pollenPoints = new THREE.Points(moteGeo, moteMat);
    this.group.add(this.pollenPoints);

    scene.add(this.group);
  }

  private drawWaterFrame(t: number): void {
    const size = this.waterCanvas.width;
    const ctx = this.waterCtx;
    ctx.fillStyle = '#0ea5c6';
    ctx.fillRect(0, 0, size, size);

    // Subtle animated turquoise shimmer ripples
    ctx.strokeStyle = 'rgba(224, 247, 255, 0.34)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const cx = size * (0.25 + 0.5 * hash2(i, 31));
      const cy = size * (0.25 + 0.5 * hash2(i, 42));
      const r = ((t * 28 + i * 26) % 92) + 8;
      ctx.globalAlpha = Math.max(0, 1 - r / 100) * 0.55;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    this.waterTex.needsUpdate = true;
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
    this.cloudMat.emissive.copy(this.dayCloudEmissive).lerp(this.sunsetCloudEmissive, t);
    this.mistMat.color.copy(this.dayMistCol).lerp(this.sunsetMistCol, t);
    this.mistMat.opacity = THREE.MathUtils.lerp(0.26, 0.34, t);
  }

  public setWeatherAtmosphere(opts: {
    cloudColor: number;
    cloudEmissive: number;
    mistColor: number;
    mistOpacity: number;
    wetness: number;
    pollenVisible: boolean;
  }): void {
    this.cloudMat.color.setHex(opts.cloudColor);
    this.cloudMat.emissive.setHex(opts.cloudEmissive);
    this.mistMat.color.setHex(opts.mistColor);
    this.mistMat.opacity = opts.mistOpacity;
    // Wet ground look during Rain / Monsoon
    this.terrainMat.roughness = THREE.MathUtils.lerp(0.92, 0.42, opts.wetness);
    this.terrainMat.metalness = THREE.MathUtils.lerp(0.02, 0.16, opts.wetness);
    this.pollenPoints.visible = opts.pollenVisible;
  }

  public update(dt: number): void {
    // Drift sky clouds smoothly across X/Z and wrap cleanly around the horizon
    const wrapLimit = 220;
    for (const c of this.skyClouds) {
      c.mesh.position.x += c.speedX * dt;
      c.mesh.position.z += c.speedZ * dt;
      if (c.mesh.position.x > wrapLimit) c.mesh.position.x = -wrapLimit;
      if (c.mesh.position.z > wrapLimit) c.mesh.position.z = -wrapLimit;
    }
    // Gently rotate mountain-hugging cloud banks & valley mist
    this.mountainMistGroup.rotation.y += dt * 0.0055;

    // Animated pond water shimmer (lightweight throttled redraw)
    this.waterTime += dt;
    if (this.waterTime >= 0.06) {
      this.waterTime = 0;
      this.drawWaterFrame(this.windTime);
    }

    // Decay per-patch rustle intensity smoothly
    for (let i = 0; i < this.patchRustle.length; i++) {
      if (this.patchRustle[i] > 0) {
        this.patchRustle[i] = Math.max(0, this.patchRustle[i] - dt * 2.2);
      }
    }

    // Gentle wind sway + extra parting rustle when a kart drives in or out
    this.windTime += dt;
    for (let i = 0; i < this.blades.length; i++) {
      const b = this.blades[i];
      const rustle = this.patchRustle[b.patchIdx] || 0;
      const swayAmp = 0.14 + rustle * 0.24;
      const swayFreq = 2.0 + rustle * 6.5;
      const sway = Math.sin(this.windTime * swayFreq + b.phase) * swayAmp;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(b.tiltX + sway, b.rotY, b.tiltZ + sway * 0.55);
      this.dummy.scale.set(b.scaleX, b.scaleY, b.scaleX);
      this.dummy.updateMatrix();
      this.grassInstanced.setMatrixAt(i, this.dummy.matrix);
    }
    // Gentle ambient drift on sunlit pollen/dust motes
    const mPos = this.pollenPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.pollenBaseY.length; i++) {
      mPos.setY(i, this.pollenBaseY[i] + Math.sin(this.windTime * 0.9 + i * 0.7) * 0.65);
    }
    mPos.needsUpdate = true;
    this.pollenPoints.rotation.y += dt * 0.006;

    this.grassInstanced.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.grassPBR.dispose();
    this.rockPBR.dispose();
    this.pollenPoints.geometry.dispose();
    (this.pollenPoints.material as THREE.Material).dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
          m.dispose();
        }
      }
    });
  }
}
