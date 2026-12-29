import * as THREE from 'three';
import type { ArenaObstacle } from '../game/kart';
import type { WeatherType } from '../game/weather';
import {
  createBarkPBR,
  createBrushedSteelPBR,
  createConcretePBR,
  createGravelPBR,
  createMossyRockPBR,
  createRockPBR,
  type PBRTextureSet,
} from '../game/textures';

let cachedConcretePBR: PBRTextureSet | null = null;
let cachedRockPBR: PBRTextureSet | null = null;
let cachedBarkPBR: PBRTextureSet | null = null;
let cachedSteelPBR: PBRTextureSet | null = null;
let cachedGravelPBR: PBRTextureSet | null = null;
let cachedMossyPBR: PBRTextureSet | null = null;
function getMapPBRs() {
  if (!cachedConcretePBR) cachedConcretePBR = createConcretePBR(2, 2, false);
  if (!cachedRockPBR) cachedRockPBR = createRockPBR(2, 2);
  if (!cachedBarkPBR) cachedBarkPBR = createBarkPBR(1, 2);
  if (!cachedSteelPBR) cachedSteelPBR = createBrushedSteelPBR(2, 2);
  if (!cachedGravelPBR) cachedGravelPBR = createGravelPBR(2, 2);
  if (!cachedMossyPBR) cachedMossyPBR = createMossyRockPBR(2, 2);
  return {
    concrete: cachedConcretePBR,
    rock: cachedRockPBR,
    bark: cachedBarkPBR,
    steel: cachedSteelPBR,
    gravel: cachedGravelPBR,
    mossy: cachedMossyPBR,
  };
}

export type MapId = 'ruins' | 'alpine' | 'canyon' | 'neon' | 'glacier';

export interface MapPropDef {
  kind: 'pine' | 'mesa' | 'divider' | 'ice_pillar' | 'ruin_wall' | 'jungle_vine';
  x: number;
  z: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  rotY?: number;
}

export interface BridgeDeck {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number; // top surface Y
  thickness: number;
  color: number;
  railColor: number;
  railAxis: 'x' | 'z';
}

export interface RampDef {
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  dir: 'x+' | 'x-' | 'z+' | 'z-'; // direction going UP
  yLow: number;
  yHigh: number;
  color: number;
}

export interface MapConfig {
  id: MapId;
  name: string;
  shortLabel: string;
  weather: WeatherType;
  surfaceGrip: number;
  accentColor: string;
  obstacles: ArenaObstacle[];
  decks: BridgeDeck[];
  ramps: RampDef[];
  props: MapPropDef[];
  boxCoords: Array<[number, number]>;
}

export const MAP_ORDER: MapId[] = ['ruins', 'alpine', 'canyon', 'neon', 'glacier'];

export const MAPS: Record<MapId, MapConfig> = {
  ruins: {
    id: 'ruins',
    name: 'Ruined Jungle Pit',
    shortLabel: 'Ruins',
    weather: 'EVENING',
    surfaceGrip: 0.94,
    accentColor: '#d9b37a',
    obstacles: [
      { id: 'ruin-p1', x: -20, z: -20, halfW: 2.8, halfD: 2.8, height: 8 },
      { id: 'ruin-p2', x: 20, z: -20, halfW: 2.8, halfD: 2.8, height: 8 },
      { id: 'ruin-p3', x: -20, z: 20, halfW: 2.8, halfD: 2.8, height: 8 },
      { id: 'ruin-p4', x: 20, z: 20, halfW: 2.8, halfD: 2.8, height: 8 },
    ],
    decks: [
      {
        id: 'ruin-overpass-n',
        x: 0,
        z: -16,
        halfW: 11,
        halfD: 4.2,
        height: 4.6,
        thickness: 0.7,
        color: 0x57534e,
        railColor: 0xd9b37a,
        railAxis: 'x',
      },
      {
        id: 'ruin-overpass-s',
        x: 0,
        z: 16,
        halfW: 11,
        halfD: 4.2,
        height: 4.6,
        thickness: 0.7,
        color: 0x57534e,
        railColor: 0xd9b37a,
        railAxis: 'x',
      },
    ],
    ramps: [
      { id: 'ruin-r-nw', x: -17, z: -16, halfW: 6, halfD: 4.2, dir: 'x+', yLow: 0, yHigh: 4.6, color: 0x78716c },
      { id: 'ruin-r-ne', x: 17, z: -16, halfW: 6, halfD: 4.2, dir: 'x-', yLow: 0, yHigh: 4.6, color: 0x78716c },
      { id: 'ruin-r-sw', x: -17, z: 16, halfW: 6, halfD: 4.2, dir: 'x+', yLow: 0, yHigh: 4.6, color: 0x78716c },
      { id: 'ruin-r-se', x: 17, z: 16, halfW: 6, halfD: 4.2, dir: 'x-', yLow: 0, yHigh: 4.6, color: 0x78716c },
    ],
    props: [
      { kind: 'ruin_wall', x: -20, z: -20, scaleY: 1.15 },
      { kind: 'ruin_wall', x: 20, z: -20, scaleY: 1.0 },
      { kind: 'ruin_wall', x: -20, z: 20, scaleY: 1.25 },
      { kind: 'ruin_wall', x: 20, z: 20, scaleY: 0.95 },
      { kind: 'jungle_vine', x: -22, z: -22, scaleY: 1.1 },
      { kind: 'jungle_vine', x: 22, z: -22, scaleY: 1.2 },
      { kind: 'jungle_vine', x: -22, z: 22, scaleY: 1.0 },
      { kind: 'jungle_vine', x: 22, z: 22, scaleY: 1.15 },
    ],
    boxCoords: [
      [0, 0], [0, -16], [0, 16], [-28, 0], [28, 0],
    ],
  },
  alpine: {
    id: 'alpine',
    name: 'Alpine Overpass',
    shortLabel: 'Alpine',
    weather: 'MORNING',
    surfaceGrip: 1.0,
    accentColor: '#34d399',
    obstacles: [
      { id: 'alp-1', x: -26, z: -12, halfW: 2.2, halfD: 2.2, height: 5 },
      { id: 'alp-2', x: 26, z: 12, halfW: 2.2, halfD: 2.2, height: 5 },
    ],
    decks: [
      {
        id: 'alp-bridge',
        x: 0,
        z: 0,
        halfW: 11,
        halfD: 4.5,
        height: 4.4,
        thickness: 0.6,
        color: 0x475569,
        railColor: 0xe2e8f0,
        railAxis: 'x',
      },
    ],
    ramps: [
      { id: 'alp-r-w', x: -17, z: 0, halfW: 6, halfD: 4.5, dir: 'x+', yLow: 0, yHigh: 4.4, color: 0x64748b },
      { id: 'alp-r-e', x: 17, z: 0, halfW: 6, halfD: 4.5, dir: 'x-', yLow: 0, yHigh: 4.4, color: 0x64748b },
    ],
    props: [
      { kind: 'pine', x: -26, z: -12, scaleY: 1.2 },
      { kind: 'pine', x: 26, z: 12, scaleY: 1.2 },
      { kind: 'pine', x: -42, z: -26, scaleY: 1.35 },
      { kind: 'pine', x: 42, z: -28, scaleY: 1.15 },
      { kind: 'pine', x: -44, z: 28, scaleY: 1.25 },
      { kind: 'pine', x: 44, z: 26, scaleY: 1.3 },
    ],
    boxCoords: [
      [0, 0], [-12, 16], [12, -16], [-32, 0], [32, 0],
    ],
  },
  canyon: {
    id: 'canyon',
    name: 'Canyon Gorge',
    shortLabel: 'Canyon',
    weather: 'EVENING',
    surfaceGrip: 0.92,
    accentColor: '#f59e0b',
    obstacles: [
      { id: 'can-1', x: -22, z: -16, halfW: 3.4, halfD: 3.4, height: 9 },
      { id: 'can-2', x: 22, z: 16, halfW: 3.4, halfD: 3.4, height: 9 },
      { id: 'can-3', x: -34, z: 22, halfW: 4.0, halfD: 3.2, height: 11 },
      { id: 'can-4', x: 34, z: -22, halfW: 4.0, halfD: 3.2, height: 11 },
    ],
    decks: [
      {
        id: 'can-mesa',
        x: 0,
        z: 0,
        halfW: 12,
        halfD: 4.2,
        height: 5.2,
        thickness: 0.75,
        color: 0x9a3412,
        railColor: 0xfdba74,
        railAxis: 'x',
      },
    ],
    ramps: [
      { id: 'can-r-w', x: -18, z: 0, halfW: 6, halfD: 4.2, dir: 'x+', yLow: 0, yHigh: 5.2, color: 0xb45309 },
      { id: 'can-r-e', x: 18, z: 0, halfW: 6, halfD: 4.2, dir: 'x-', yLow: 0, yHigh: 5.2, color: 0xb45309 },
    ],
    props: [
      { kind: 'mesa', x: -22, z: -16, scaleX: 1.0, scaleY: 1.0, scaleZ: 1.0 },
      { kind: 'mesa', x: 22, z: 16, scaleX: 1.0, scaleY: 1.15, scaleZ: 1.0 },
      { kind: 'mesa', x: -34, z: 22, scaleX: 1.2, scaleY: 1.35, scaleZ: 0.95 },
      { kind: 'mesa', x: 34, z: -22, scaleX: 1.2, scaleY: 1.25, scaleZ: 0.95 },
    ],
    boxCoords: [
      [0, 0], [0, -24], [0, 24], [-28, -28], [28, 28],
    ],
  },
  neon: {
    id: 'neon',
    name: 'Neon Skyway',
    shortLabel: 'Neon',
    weather: 'EVENING',
    surfaceGrip: 1.02,
    accentColor: '#22d3ee',
    obstacles: [
      { id: 'neo-1', x: -16, z: 0, halfW: 1.2, halfD: 6.5, height: 2.2 },
      { id: 'neo-2', x: 16, z: 0, halfW: 1.2, halfD: 6.5, height: 2.2 },
    ],
    decks: [
      {
        id: 'neo-skyway',
        x: 0,
        z: 0,
        halfW: 4.8,
        halfD: 14,
        height: 5.0,
        thickness: 0.65,
        color: 0x0f172a,
        railColor: 0x22d3ee,
        railAxis: 'z',
      },
    ],
    ramps: [
      { id: 'neo-r-n', x: 0, z: -20, halfW: 4.8, halfD: 6, dir: 'z+', yLow: 0, yHigh: 5.0, color: 0x1e293b },
      { id: 'neo-r-s', x: 0, z: 20, halfW: 4.8, halfD: 6, dir: 'z-', yLow: 0, yHigh: 5.0, color: 0x1e293b },
    ],
    props: [
      { kind: 'divider', x: -16, z: 0, rotY: 0 },
      { kind: 'divider', x: 16, z: 0, rotY: 0 },
    ],
    boxCoords: [
      [0, 0], [-26, -14], [26, 14], [-26, 14], [26, -14],
    ],
  },
  glacier: {
    id: 'glacier',
    name: 'Glacier Shelf',
    shortLabel: 'Glacier',
    weather: 'WINTER',
    surfaceGrip: 0.82,
    accentColor: '#67e8f9',
    obstacles: [
      { id: 'gla-1', x: -24, z: -20, halfW: 2.4, halfD: 2.4, height: 8 },
      { id: 'gla-2', x: 24, z: -20, halfW: 2.4, halfD: 2.4, height: 8 },
      { id: 'gla-3', x: -24, z: 20, halfW: 2.4, halfD: 2.4, height: 8 },
      { id: 'gla-4', x: 24, z: 20, halfW: 2.4, halfD: 2.4, height: 8 },
    ],
    decks: [
      {
        id: 'gla-shelf',
        x: 0,
        z: 0,
        halfW: 11.5,
        halfD: 5.5,
        height: 4.2,
        thickness: 0.7,
        color: 0xbae6fd,
        railColor: 0x67e8f9,
        railAxis: 'x',
      },
    ],
    ramps: [
      { id: 'gla-r-w', x: -17.5, z: 0, halfW: 6, halfD: 5.5, dir: 'x+', yLow: 0, yHigh: 4.2, color: 0xe0f2fe },
      { id: 'gla-r-e', x: 17.5, z: 0, halfW: 6, halfD: 5.5, dir: 'x-', yLow: 0, yHigh: 4.2, color: 0xe0f2fe },
    ],
    props: [
      { kind: 'ice_pillar', x: -24, z: -20, scaleY: 1.0 },
      { kind: 'ice_pillar', x: 24, z: -20, scaleY: 1.18 },
      { kind: 'ice_pillar', x: -24, z: 20, scaleY: 1.12 },
      { kind: 'ice_pillar', x: 24, z: 20, scaleY: 0.95 },
    ],
    boxCoords: [
      [0, 0], [-34, 0], [34, 0], [0, -28], [0, 28],
    ],
  },
};

// Uniformly expand every playground horizontally (1.45x) to fill the larger 240x240 arena
// while keeping bridge deck/ramp heights & seams mathematically flush!
const MAP_HORIZONTAL_SCALE = 1.45;
for (const key of MAP_ORDER) {
  const m = MAPS[key];
  m.obstacles = m.obstacles.map((o) => ({
    ...o,
    x: o.x * MAP_HORIZONTAL_SCALE,
    z: o.z * MAP_HORIZONTAL_SCALE,
    halfW: o.halfW * 1.2,
    halfD: o.halfD * 1.2,
  }));
  m.decks = m.decks.map((d) => ({
    ...d,
    x: d.x * MAP_HORIZONTAL_SCALE,
    z: d.z * MAP_HORIZONTAL_SCALE,
    halfW: d.halfW * MAP_HORIZONTAL_SCALE,
    halfD: d.halfD * MAP_HORIZONTAL_SCALE,
  }));
  m.ramps = m.ramps.map((r) => ({
    ...r,
    x: r.x * MAP_HORIZONTAL_SCALE,
    z: r.z * MAP_HORIZONTAL_SCALE,
    halfW: r.halfW * MAP_HORIZONTAL_SCALE,
    halfD: r.halfD * MAP_HORIZONTAL_SCALE,
  }));
  m.props = m.props.map((p) => ({
    ...p,
    x: p.x * MAP_HORIZONTAL_SCALE,
    z: p.z * MAP_HORIZONTAL_SCALE,
  }));
  m.boxCoords = m.boxCoords.map(([bx, bz]) => [
    Math.round(bx * MAP_HORIZONTAL_SCALE),
    Math.round(bz * MAP_HORIZONTAL_SCALE),
  ]);
}

export function getMapById(id: string | undefined): MapConfig {
  if (id === 'ruins' || id === 'canyon' || id === 'neon' || id === 'glacier' || id === 'alpine') {
    return MAPS[id];
  }
  return MAPS.ruins;
}

export function getNextMapId(current: MapId): MapId {
  const idx = MAP_ORDER.indexOf(current);
  return MAP_ORDER[(idx + 1) % MAP_ORDER.length];
}

/**
 * Shared multi-level surface sampler:
 * - Linearly interpolates height along ramps.
 * - Returns upper bridge deck height ONLY when currentY is near/above the deck
 *   so karts can drive cleanly underneath bridges without snapping upward!
 */
export function sampleMapSurfaceHeight(
  map: MapConfig,
  x: number,
  z: number,
  currentY: number,
  baseGroundY: number
): number {
  let highest = baseGroundY;

  for (const r of map.ramps) {
    if (Math.abs(x - r.x) <= r.halfW && Math.abs(z - r.z) <= r.halfD) {
      let t = 0;
      if (r.dir === 'x+') t = (x - (r.x - r.halfW)) / (r.halfW * 2);
      else if (r.dir === 'x-') t = ((r.x + r.halfW) - x) / (r.halfW * 2);
      else if (r.dir === 'z+') t = (z - (r.z - r.halfD)) / (r.halfD * 2);
      else t = ((r.z + r.halfD) - z) / (r.halfD * 2);
      t = Math.max(0, Math.min(1, t));
      const ry = r.yLow + (r.yHigh - r.yLow) * t;
      if (currentY >= ry - 1.5 && ry > highest) {
        highest = ry;
      }
    }
  }

  for (const d of map.decks) {
    if (Math.abs(x - d.x) <= d.halfW && Math.abs(z - d.z) <= d.halfD) {
      if (currentY >= d.height - 1.4 && d.height > highest) {
        highest = d.height;
      }
    }
  }

  return highest;
}

/**
 * Returns the bridge underside ceiling Y if the kart is currently driving beneath a deck.
 */
export function getBridgeCeilingY(
  map: MapConfig,
  x: number,
  z: number,
  currentY: number
): number | null {
  for (const d of map.decks) {
    if (Math.abs(x - d.x) <= d.halfW + 0.6 && Math.abs(z - d.z) <= d.halfD + 0.6) {
      if (currentY < d.height - 1.4) {
        return d.height - d.thickness;
      }
    }
  }
  return null;
}

export function buildMapPropsGroup(
  map: MapConfig,
  getGroundHeight: (x: number, z: number) => number
): THREE.Group {
  const group = new THREE.Group();
  group.name = `map-props-${map.id}`;

  const { concrete, rock, bark, steel, gravel, mossy } = getMapPBRs();
  const pineTrunkMat = new THREE.MeshStandardMaterial({
    map: bark.map,
    normalMap: bark.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: bark.roughnessMap,
    roughness: 0.96,
  });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x264124, roughness: 0.9 });
  const mesaMat = new THREE.MeshStandardMaterial({
    map: rock.map,
    normalMap: rock.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: rock.roughnessMap,
    color: 0xb25c36,
    roughness: 0.88,
    metalness: 0.05,
  });
  const talusMat = new THREE.MeshStandardMaterial({
    map: gravel.map,
    normalMap: gravel.normalMap,
    color: 0x8f593c,
    roughness: 0.95,
  });
  const steelTrimMat = new THREE.MeshStandardMaterial({
    map: steel.map,
    normalMap: steel.normalMap,
    roughnessMap: steel.roughnessMap,
    color: 0x737d8a,
    roughness: 0.36,
    metalness: 0.88,
    envMapIntensity: 1.35,
  });
  const dividerMat = new THREE.MeshStandardMaterial({
    map: concrete.map,
    normalMap: concrete.normalMap,
    roughnessMap: concrete.roughnessMap,
    color: 0x28313f,
    roughness: 0.58,
    metalness: 0.45,
  });
  const neonStripMat = new THREE.MeshStandardMaterial({
    color: map.id === 'neon' ? 0x22d3ee : map.id === 'canyon' ? 0xf59e0b : map.id === 'glacier' ? 0x67e8f9 : 0xfbbf24,
    emissive: map.id === 'neon' ? 0x06b6d4 : map.id === 'canyon' ? 0xd97706 : map.id === 'glacier' ? 0x22d3ee : 0xd97706,
    emissiveIntensity: map.id === 'neon' ? 2.4 : 1.75,
    roughness: 0.16,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    map: mossy.map,
    normalMap: mossy.normalMap,
    roughnessMap: mossy.roughnessMap,
    color: 0x697078,
    roughness: 0.78,
    metalness: 0.24,
  });
  const iceMat = new THREE.MeshStandardMaterial({
    map: rock.map,
    normalMap: rock.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xa5f3fc,
    emissive: 0x0e7490,
    emissiveIntensity: 0.22,
    roughness: 0.08,
    metalness: 0.36,
    transparent: true,
    opacity: 0.86,
    envMapIntensity: 1.65,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: map.id === 'neon' ? 0x67e8f9 : map.id === 'glacier' ? 0xe0f2fe : 0xfde68a,
    emissive: map.id === 'neon' ? 0x06b6d4 : map.id === 'glacier' ? 0x38bdf8 : 0xf59e0b,
    emissiveIntensity: 2.8,
    roughness: 0.15,
  });
  const footingGeo = new THREE.BoxGeometry(1.75, 0.7, 1.75);
  const pylonGeo = new THREE.CylinderGeometry(0.14, 0.18, 2.2, 6);
  const bulbGeo = new THREE.OctahedronGeometry(0.28, 0);

  // 1. Detailed Elevated Bridge Decks (PBR slab + steel I-beam girders + flanged piers + emissive LED beacons)
  for (const d of map.decks) {
    const deckMat = new THREE.MeshStandardMaterial({
      map: map.id === 'glacier' ? rock.map : concrete.map,
      normalMap: map.id === 'glacier' ? rock.normalMap : concrete.normalMap,
      normalScale: new THREE.Vector2(map.id === 'glacier' ? 0.5 : 0.95, map.id === 'glacier' ? 0.5 : 0.95),
      roughnessMap: map.id === 'glacier' ? undefined : concrete.roughnessMap,
      color: d.color,
      roughness: map.id === 'glacier' ? 0.12 : map.id === 'neon' ? 0.42 : 0.7,
      metalness: map.id === 'neon' ? 0.55 : map.id === 'glacier' ? 0.25 : 0.16,
      envMapIntensity: map.id === 'glacier' || map.id === 'neon' ? 1.45 : 1.0,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: d.railColor,
      emissive: map.id === 'neon' ? d.railColor : d.railColor,
      emissiveIntensity: map.id === 'neon' ? 2.1 : 0.42,
      roughness: 0.28,
      metalness: 0.72,
    });

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(d.halfW * 2, d.thickness, d.halfD * 2),
      deckMat
    );
    slab.position.set(d.x, d.height - d.thickness / 2, d.z);
    slab.receiveShadow = true;
    slab.castShadow = true;
    group.add(slab);

    // Underside brushed-steel structural I-beam girders
    const girder = new THREE.Mesh(
      new THREE.BoxGeometry(
        d.railAxis === 'x' ? d.halfW * 2 : d.halfW * 0.55,
        0.52,
        d.railAxis === 'x' ? d.halfD * 0.55 : d.halfD * 2
      ),
      steelTrimMat
    );
    girder.position.set(d.x, d.height - d.thickness - 0.26, d.z);
    group.add(girder);

    const pierH = Math.max(0.6, d.height - d.thickness);
    const pierGeo = new THREE.CylinderGeometry(0.52, 0.68, pierH, 8);
    if (d.railAxis === 'x') {
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(d.halfW * 2, 0.28, 0.65), steelTrimMat);
        curb.position.set(d.x, d.height + 0.12, d.z + side * (d.halfD - 0.34));
        const rail = new THREE.Mesh(new THREE.BoxGeometry(d.halfW * 2, 0.24, 0.22), railMat);
        rail.position.set(d.x, d.height + 0.36, d.z + side * (d.halfD - 0.14));
        group.add(curb, rail);
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = d.x + sx * (d.halfW - 1.2);
          const pz = d.z + sz * (d.halfD - 0.9);
          const p = new THREE.Mesh(pierGeo, pillarMat);
          p.position.set(px, pierH / 2, pz);
          const f = new THREE.Mesh(footingGeo, steelTrimMat);
          f.position.set(px, 0.35, pz);
          const pylon = new THREE.Mesh(pylonGeo, steelTrimMat);
          pylon.position.set(px, d.height + 1.1, pz);
          const bulb = new THREE.Mesh(bulbGeo, beaconMat);
          bulb.position.set(px, d.height + 2.35, pz);
          group.add(p, f, pylon, bulb);
        }
      }
    } else {
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.28, d.halfD * 2), steelTrimMat);
        curb.position.set(d.x + side * (d.halfW - 0.34), d.height + 0.12, d.z);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, d.halfD * 2), railMat);
        rail.position.set(d.x + side * (d.halfW - 0.14), d.height + 0.36, d.z);
        group.add(curb, rail);
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = d.x + sx * (d.halfW - 0.9);
          const pz = d.z + sz * (d.halfD - 1.2);
          const p = new THREE.Mesh(pierGeo, pillarMat);
          p.position.set(px, pierH / 2, pz);
          const f = new THREE.Mesh(footingGeo, steelTrimMat);
          f.position.set(px, 0.35, pz);
          const pylon = new THREE.Mesh(pylonGeo, steelTrimMat);
          pylon.position.set(px, d.height + 1.1, pz);
          const bulb = new THREE.Mesh(bulbGeo, beaconMat);
          bulb.position.set(px, d.height + 2.35, pz);
          group.add(p, f, pylon, bulb);
        }
      }
    }
  }

  // 2. Smooth Sloped Approach Ramps with PBR + Emissive Guide Strips
  for (const r of map.ramps) {
    const rise = r.yHigh - r.yLow;
    const isX = r.dir === 'x+' || r.dir === 'x-';
    const run = isX ? r.halfW * 2 : r.halfD * 2;
    const length = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const rampMat = new THREE.MeshStandardMaterial({
      map: map.id === 'glacier' ? rock.map : concrete.map,
      normalMap: map.id === 'glacier' ? rock.normalMap : concrete.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: map.id === 'glacier' ? undefined : concrete.roughnessMap,
      color: r.color,
      roughness: map.id === 'glacier' ? 0.14 : 0.72,
      metalness: map.id === 'neon' ? 0.42 : 0.14,
    });

    const rampGroup = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? length : r.halfW * 2, 0.48, isX ? r.halfD * 2 : length),
      rampMat
    );
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    rampGroup.add(mesh);

    // Side emissive guide strips feeding selective Bloom
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(isX ? length : 0.24, 0.16, isX ? 0.24 : length),
        neonStripMat
      );
      if (isX) strip.position.set(0, 0.26, side * (r.halfD - 0.2));
      else strip.position.set(side * (r.halfW - 0.2), 0.26, 0);
      rampGroup.add(strip);
    }

    rampGroup.position.set(r.x, (r.yLow + r.yHigh) / 2 - 0.22, r.z);
    if (r.dir === 'x+') rampGroup.rotation.z = angle;
    else if (r.dir === 'x-') rampGroup.rotation.z = -angle;
    else if (r.dir === 'z+') rampGroup.rotation.x = -angle;
    else rampGroup.rotation.x = angle;
    group.add(rampGroup);
  }

  // 3. Thematic Detailed 3D Cover Props (zero flat boxes!)
  for (const prop of map.props) {
    const gy = getGroundHeight(prop.x, prop.z);
    if (prop.kind === 'pine') {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.72, 4.4, 8), pineTrunkMat);
      trunk.position.y = 2.2;
      const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 1.05, 0.75, 7), pineTrunkMat);
      rootFlare.position.y = 0.35;
      for (let t = 0; t < 5; t++) {
        const tier = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32 + (4 - t) * 0.18, 2.95 - t * 0.48, 1.95, 9),
          pineLeafMat
        );
        tier.position.y = 2.9 + t * 1.32;
        tier.rotation.y = t * 0.55;
        tree.add(tier);
      }
      tree.add(trunk, rootFlare);
      tree.position.set(prop.x, gy, prop.z);
      tree.scale.set(1, prop.scaleY ?? 1, 1);
      group.add(tree);
    } else if (prop.kind === 'mesa') {
      const rockMesh = new THREE.Group();
      const sy = prop.scaleY ?? 1;
      const talus = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.8, 1.3, 10), talusMat);
      talus.position.y = 0.65;
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.6, 4.2 * sy, 10), mesaMat);
      lower.position.y = 2.4 * sy;
      const mid = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.65, 2.6 * sy, 9), mesaMat);
      mid.position.y = 5.5 * sy;
      const ledge = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.05, 0.85, 10), talusMat);
      ledge.position.y = 6.7 * sy;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 2.65, 1.7 * sy, 10), mesaMat);
      cap.position.y = 7.7 * sy;
      rockMesh.add(talus, lower, mid, ledge, cap);
      rockMesh.position.set(prop.x, gy, prop.z);
      rockMesh.scale.set(prop.scaleX ?? 1, 1, prop.scaleZ ?? 1);
      group.add(rockMesh);
    } else if (prop.kind === 'divider') {
      const block = new THREE.Group();
      const baseFlare = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.65, 12.8), steelTrimMat);
      baseFlare.position.y = 0.32;
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.45, 12.6), dividerMat);
      body.position.y = 1.25;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.36, 12.6), steelTrimMat);
      cap.position.y = 2.12;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.24, 12.7), neonStripMat);
      strip.position.y = 1.62;
      for (const ez of [-6.35, 6.35]) {
        const capBulb = new THREE.Mesh(bulbGeo, beaconMat);
        capBulb.position.set(0, 2.45, ez);
        block.add(capBulb);
      }
      block.add(baseFlare, body, cap, strip);
      block.position.set(prop.x, gy, prop.z);
      block.rotation.y = prop.rotY ?? 0;
      group.add(block);
    } else if (prop.kind === 'ice_pillar') {
      const cluster = new THREE.Group();
      const sy = prop.scaleY ?? 1;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.8, 0.9, 8), iceMat);
      base.position.y = 0.45;
      const main = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 1), iceMat);
      main.scale.set(0.92, 2.45 * sy, 0.92);
      main.position.y = 3.5 * sy;
      cluster.add(base, main);
      for (let s = 0; s < 3; s++) {
        const ang = (s / 3) * Math.PI * 2 + 0.4;
        const shard = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.6 * sy, 6), iceMat);
        shard.position.set(Math.cos(ang) * 2.1, 1.9 * sy, Math.sin(ang) * 2.1);
        shard.rotation.set(Math.sin(ang) * 0.28, ang, -Math.cos(ang) * 0.28);
        cluster.add(shard);
      }
      cluster.position.set(prop.x, gy, prop.z);
      group.add(cluster);
    } else if (prop.kind === 'ruin_wall') {
      const ruinMat = new THREE.MeshStandardMaterial({
        map: mossy.map,
        normalMap: mossy.normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: mossy.roughnessMap,
        color: 0x6c675d,
        roughness: 0.9,
        metalness: 0.08,
      });
      const sandCapMat = new THREE.MeshStandardMaterial({
        map: rock.map,
        normalMap: rock.normalMap,
        color: 0xb89e72,
        roughness: 0.94,
      });
      const wall = new THREE.Group();
      const hScale = prop.scaleY ?? 1;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.95, 5.8), ruinMat);
      plinth.position.y = 0.48;
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.8 * hScale, 4.6), ruinMat);
      base.position.y = 3.6 * hScale;
      const collar = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.48, 5.1), steelTrimMat);
      collar.position.y = 4.6 * hScale;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.62, 5.3), sandCapMat);
      cap.position.y = 7.2 * hScale;
      // Glowing ancient ember brazier on ruin cap (feeds selective Bloom!)
      const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.62, 0.55, 8), steelTrimMat);
      brazier.position.y = 7.72 * hScale;
      const ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), beaconMat);
      ember.position.y = 8.22 * hScale;
      wall.add(plinth, base, collar, cap, brazier, ember);
      wall.position.set(prop.x, gy, prop.z);
      group.add(wall);
    } else if (prop.kind === 'jungle_vine') {
      const vineMat = new THREE.MeshStandardMaterial({ color: 0x244222, roughness: 0.9 });
      const vineCluster = new THREE.Group();
      const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(2.0, 1), vineMat);
      const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), vineMat);
      c2.position.set(1.25, -0.45, 0.85);
      const c3 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 1), vineMat);
      c3.position.set(-1.15, 0.35, -0.75);
      // Hanging trailing vines
      for (let v = 0; v < 3; v++) {
        const hang = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.04, 3.2 + v * 0.6, 5), vineMat);
        hang.position.set((v - 1) * 0.95, -2.0, (v % 2 === 0 ? 1 : -1) * 0.65);
        vineCluster.add(hang);
      }
      vineCluster.add(c1, c2, c3);
      vineCluster.position.set(prop.x, gy + 6.8 * (prop.scaleY ?? 1), prop.z);
      group.add(vineCluster);
    }
  }

  return group;
}

export function disposeMapPropsGroup(group: THREE.Group | null): void {
  if (!group) return;
  const disposedMats = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    }
  });
}
