import * as THREE from 'three';
import type { ArenaObstacle } from '../game/kart';
import type { WeatherType } from '../game/weather';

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

  const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
  const mesaMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.88, metalness: 0.05 });
  const dividerMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
  const neonStripMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.3 });
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0xa5f3fc,
    roughness: 0.15,
    metalness: 0.25,
    transparent: true,
    opacity: 0.86,
  });

  // 1. Elevated Bridge Decks + Pillars + Guardrails
  for (const d of map.decks) {
    const deckMat = new THREE.MeshStandardMaterial({
      color: d.color,
      roughness: map.id === 'glacier' ? 0.2 : 0.65,
      metalness: map.id === 'neon' ? 0.45 : 0.18,
    });
    const railMat = new THREE.MeshBasicMaterial({ color: d.railColor });

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(d.halfW * 2, d.thickness, d.halfD * 2),
      deckMat
    );
    slab.position.set(d.x, d.height - d.thickness / 2, d.z);
    slab.receiveShadow = true;
    slab.castShadow = true;
    group.add(slab);

    // Subtle guardrails along deck sides
    if (d.railAxis === 'x') {
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(d.halfW * 2, 0.32, 0.22), railMat);
        rail.position.set(d.x, d.height + 0.16, d.z + side * (d.halfD - 0.12));
        group.add(rail);
      }
      // Corner support pillars
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const p = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.55, d.height - d.thickness, 8),
            pillarMat
          );
          p.position.set(
            d.x + sx * (d.halfW - 1.0),
            (d.height - d.thickness) / 2,
            d.z + sz * (d.halfD - 0.8)
          );
          group.add(p);
        }
      }
    } else {
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, d.halfD * 2), railMat);
        rail.position.set(d.x + side * (d.halfW - 0.12), d.height + 0.16, d.z);
        group.add(rail);
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const p = new THREE.Mesh(
            new THREE.CylinderGeometry(0.45, 0.55, d.height - d.thickness, 8),
            pillarMat
          );
          p.position.set(
            d.x + sx * (d.halfW - 0.8),
            (d.height - d.thickness) / 2,
            d.z + sz * (d.halfD - 1.0)
          );
          group.add(p);
        }
      }
    }
  }

  // 2. Smooth Sloped Approach Ramps
  for (const r of map.ramps) {
    const rise = r.yHigh - r.yLow;
    const isX = r.dir === 'x+' || r.dir === 'x-';
    const run = isX ? r.halfW * 2 : r.halfD * 2;
    const length = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);
    const rampMat = new THREE.MeshStandardMaterial({
      color: r.color,
      roughness: map.id === 'glacier' ? 0.22 : 0.68,
      metalness: 0.15,
    });

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(isX ? length : r.halfW * 2, 0.45, isX ? r.halfD * 2 : length),
      rampMat
    );
    mesh.position.set(r.x, (r.yLow + r.yHigh) / 2 - 0.22, r.z);
    if (r.dir === 'x+') mesh.rotation.z = angle;
    else if (r.dir === 'x-') mesh.rotation.z = -angle;
    else if (r.dir === 'z+') mesh.rotation.x = -angle;
    else mesh.rotation.x = angle;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  }

  // 3. Thematic Low-Poly Cover Props
  for (const prop of map.props) {
    const gy = getGroundHeight(prop.x, prop.z);
    if (prop.kind === 'pine') {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 2.8, 6), pineTrunkMat);
      trunk.position.y = 1.4;
      const cone1 = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.2, 7), pineLeafMat);
      cone1.position.y = 4.0;
      const cone2 = new THREE.Mesh(new THREE.ConeGeometry(1.9, 3.4, 7), pineLeafMat);
      cone2.position.y = 6.2;
      tree.add(trunk, cone1, cone2);
      tree.position.set(prop.x, gy, prop.z);
      tree.scale.set(1, prop.scaleY ?? 1, 1);
      group.add(tree);
    } else if (prop.kind === 'mesa') {
      const rock = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.8, 8.5, 7), mesaMat);
      rock.position.set(prop.x, gy + 4.25 * (prop.scaleY ?? 1), prop.z);
      rock.scale.set(prop.scaleX ?? 1, prop.scaleY ?? 1, prop.scaleZ ?? 1);
      group.add(rock);
    } else if (prop.kind === 'divider') {
      const block = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 12.6), dividerMat);
      body.position.y = 1.0;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 12.7), neonStripMat);
      strip.position.y = 1.65;
      block.add(body, strip);
      block.position.set(prop.x, gy, prop.z);
      block.rotation.y = prop.rotY ?? 0;
      group.add(block);
    } else if (prop.kind === 'ice_pillar') {
      const pillar = new THREE.Mesh(new THREE.OctahedronGeometry(2.8, 0), iceMat);
      pillar.scale.set(0.95, 2.2 * (prop.scaleY ?? 1), 0.95);
      pillar.position.set(prop.x, gy + 3.2 * (prop.scaleY ?? 1), prop.z);
      group.add(pillar);
    } else if (prop.kind === 'ruin_wall') {
      const ruinMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9, metalness: 0.08 });
      const sandCapMat = new THREE.MeshStandardMaterial({ color: 0xc2a06b, roughness: 0.95 });
      const wall = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.8, 7.2 * (prop.scaleY ?? 1), 4.8), ruinMat);
      base.position.y = 3.6 * (prop.scaleY ?? 1);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.55, 5.1), sandCapMat);
      cap.position.y = 7.2 * (prop.scaleY ?? 1);
      wall.add(base, cap);
      wall.position.set(prop.x, gy, prop.z);
      group.add(wall);
    } else if (prop.kind === 'jungle_vine') {
      const vineMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 });
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4, 0), vineMat);
      canopy.scale.set(1.2, 0.9 * (prop.scaleY ?? 1), 1.2);
      canopy.position.set(prop.x, gy + 6.8 * (prop.scaleY ?? 1), prop.z);
      group.add(canopy);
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
