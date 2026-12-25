import * as THREE from 'three';

export interface MysteryBox {
  id: string;
  x: number;
  z: number;
  baseY: number;
  active: boolean;
  respawnTimer: number;
  phase: number;
  popTimer: number;
  mesh: THREE.Group;
  crate: THREE.Mesh;
  halo: THREE.Mesh;
}

export interface HealthBox {
  id: string;
  x: number;
  z: number;
  baseY: number;
  active: boolean;
  respawnTimer: number;
  phase: number;
  popTimer: number;
  mesh: THREE.Group;
  crate: THREE.Mesh;
  halo: THREE.Mesh;
}

export interface BoostPad {
  id: string;
  x: number;
  z: number;
  heading: number; // direction chevrons point
  mesh: THREE.Mesh;
}

export const HEALTH_HEAL_AMOUNT = 40;
export const BOOST_PAD_DURATION = 1.8;
const RESPAWN_DELAY = 7.0;
const HEALTH_RESPAWN_DELAY = 12.0;
const PICKUP_RADIUS = 2.65;
const BOOST_PAD_RADIUS = 4.2;

// 3 glowing chevron boost pads leading straight up toward the climbable hills for big jumps!
const BOOST_PAD_COORDS: Array<{ x: number; z: number; heading: number }> = [
  { x: -16, z: -16, heading: Math.atan2(-14, -14) }, // leading up NW hill
  { x: 16, z: 16, heading: Math.atan2(14, 14) },    // leading up SE hill
  { x: -16, z: 16, heading: Math.atan2(-14, 14) },  // leading up SW hill
];

// 14 symmetrical Mystery Box positions for the 160x160 valley
// Includes 2 high-ground reward boxes perched right on top of the NW & SE mountain hills!
const BOX_COORDS: Array<[number, number]> = [
  [-12, 0],
  [12, 0],
  [-9, -18],
  [9, 18],
  [-32, 0],
  [32, 0],
  [0, -32],
  [0, 32],
  [-30, -30], // NW hill peak high-ground reward
  [30, 30],   // SE hill peak high-ground reward
  [-52, -52],
  [52, -52],
  [-52, 52],
  [52, 52],
];

// 5 strategic Health Box (Medkit) positions:
// pond shoreline, behind tall grass patches, and near the base of driveable hills
const HEALTH_BOX_COORDS: Array<[number, number]> = [
  [31, -46],  // near pond shoreline
  [-18, -22], // near NW hill base & stealth grass
  [20, 22],   // near SE hill base & stealth grass
  [-46, 32],  // near SW hill flank
  [54, 4],    // behind east meadow stealth grass
];

function createQuestionTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#fde047');
  grad.addColorStop(0.5, '#f59e0b');
  grad.addColorStop(1, '#ea580c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 18;
  ctx.strokeRect(16, 16, size - 32, size - 32);

  ctx.fillStyle = '#fffbeb';
  const corners = [
    [36, 36],
    [size - 36, 36],
    [36, size - 36],
    [size - 36, size - 36],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 12;
  ctx.font = '900 156px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('?', size / 2, size / 2 + 8);
  ctx.fillText('?', size / 2, size / 2 + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHealthTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Crisp white medkit crate face
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);

  // Soft green outer border
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 22;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  // Subtle mint inner highlight
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 6;
  ctx.strokeRect(30, 30, size - 60, size - 60);

  // Bright green medical cross (+) symbol
  ctx.fillStyle = '#10b981';
  const armLong = 124;
  const armThick = 44;
  const half = size / 2;
  ctx.fillRect(half - armThick / 2, half - armLong / 2, armThick, armLong);
  ctx.fillRect(half - armLong / 2, half - armThick / 2, armLong, armThick);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBoostPadTexture(): THREE.CanvasTexture {
  const w = 192;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Dark sleek base rail with cyan glow border
  ctx.fillStyle = '#082f49';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // 3 bright forward chevron arrows pointing UP (-Y on canvas -> +Z on rotated plane)
  const drawChevron = (cy: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(36, cy + 48);
    ctx.lineTo(w / 2, cy - 12);
    ctx.lineTo(w - 36, cy + 48);
    ctx.stroke();
  };

  drawChevron(84, '#67e8f9');
  drawChevron(192, '#22d3ee');
  drawChevron(300, '#facc15');

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PickupManager {
  private scene: THREE.Scene;
  private boxes: MysteryBox[] = [];
  private healthBoxes: HealthBox[] = [];
  private boostPads: BoostPad[] = [];
  private questionTex: THREE.CanvasTexture;
  private healthTex: THREE.CanvasTexture;
  private boostPadTex: THREE.CanvasTexture;
  private crateGeo: THREE.BoxGeometry;
  private healthCrateGeo: THREE.BoxGeometry;
  private boostPadGeo: THREE.PlaneGeometry;
  private crateMat: THREE.MeshStandardMaterial;
  private healthCrateMat: THREE.MeshStandardMaterial;
  private boostPadMat: THREE.MeshBasicMaterial;
  private haloGeo: THREE.RingGeometry;
  private haloMat: THREE.MeshBasicMaterial;
  private healthHaloMat: THREE.MeshBasicMaterial;
  private time = 0;
  private overdrive = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.questionTex = createQuestionTexture();
    this.healthTex = createHealthTexture();
    this.boostPadTex = createBoostPadTexture();

    this.boostPadGeo = new THREE.PlaneGeometry(5.0, 9.6);
    this.boostPadGeo.rotateX(-Math.PI / 2);
    this.boostPadMat = new THREE.MeshBasicMaterial({
      map: this.boostPadTex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.crateGeo = new THREE.BoxGeometry(1.75, 1.75, 1.75);
    this.crateMat = new THREE.MeshStandardMaterial({
      map: this.questionTex,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.15,
    });

    this.healthCrateGeo = new THREE.BoxGeometry(1.65, 1.55, 1.65);
    this.healthCrateMat = new THREE.MeshStandardMaterial({
      map: this.healthTex,
      emissive: 0x10b981,
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.1,
    });

    this.haloGeo = new THREE.RingGeometry(1.15, 1.58, 22);
    this.haloGeo.rotateX(-Math.PI / 2);
    this.haloMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.healthHaloMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Build yellow "?" Weapon Mystery Boxes
    BOX_COORDS.forEach(([x, z], idx) => {
      const group = new THREE.Group();
      const crate = new THREE.Mesh(this.crateGeo, this.crateMat);
      crate.castShadow = true;
      crate.position.y = 1.65;

      const halo = new THREE.Mesh(this.haloGeo, this.haloMat);
      halo.position.y = 0.05;

      group.add(crate, halo);
      group.position.set(x, 0, z);
      scene.add(group);

      this.boxes.push({
        id: `box-${idx}`,
        x,
        z,
        baseY: 1.65,
        active: true,
        respawnTimer: 0,
        phase: idx * 0.72,
        popTimer: 0,
        mesh: group,
        crate,
        halo,
      });
    });

    // Build white/green "+" Health Restore Boxes
    HEALTH_BOX_COORDS.forEach(([x, z], idx) => {
      const group = new THREE.Group();
      const crate = new THREE.Mesh(this.healthCrateGeo, this.healthCrateMat);
      crate.castShadow = true;
      crate.position.y = 1.6;

      const halo = new THREE.Mesh(this.haloGeo, this.healthHaloMat);
      halo.position.y = 0.06;

      group.add(crate, halo);
      group.position.set(x, 0, z);
      scene.add(group);

      this.healthBoxes.push({
        id: `health-${idx}`,
        x,
        z,
        baseY: 1.6,
        active: true,
        respawnTimer: 0,
        phase: idx * 1.15 + 0.4,
        popTimer: 0,
        mesh: group,
        crate,
        halo,
      });
    });

    // Build 3 animated glowing chevron Speed Boost Pads (>>>)
    BOOST_PAD_COORDS.forEach((pad, idx) => {
      const mesh = new THREE.Mesh(this.boostPadGeo, this.boostPadMat);
      mesh.position.set(pad.x, 0.14, pad.z);
      mesh.rotation.y = pad.heading + Math.PI;
      scene.add(mesh);

      this.boostPads.push({
        id: `boost-${idx}`,
        x: pad.x,
        z: pad.z,
        heading: pad.heading,
        mesh,
      });
    });
  }

  public setOverdrive(enabled: boolean): void {
    this.overdrive = enabled;
    if (enabled) {
      // Immediately halve any active cooldowns so boxes snap back faster
      for (const b of this.boxes) {
        if (!b.active && b.respawnTimer > RESPAWN_DELAY * 0.5) {
          b.respawnTimer *= 0.5;
        }
      }
      for (const hb of this.healthBoxes) {
        if (!hb.active && hb.respawnTimer > HEALTH_RESPAWN_DELAY * 0.5) {
          hb.respawnTimer *= 0.5;
        }
      }
    }
  }

  public getBoostPads(): BoostPad[] {
    return this.boostPads;
  }

  public checkBoostPad(x: number, z: number): BoostPad | null {
    const rSq = BOOST_PAD_RADIUS * BOOST_PAD_RADIUS;
    for (const pad of this.boostPads) {
      const dx = pad.x - x;
      const dz = pad.z - z;
      if (dx * dx + dz * dz <= rSq) {
        return pad;
      }
    }
    return null;
  }

  public getBoxes(): MysteryBox[] {
    return this.boxes;
  }

  public getHealthBoxes(): HealthBox[] {
    return this.healthBoxes;
  }

  public getNearestActiveBox(x: number, z: number): MysteryBox | null {
    let best: MysteryBox | null = null;
    let bestDistSq = Infinity;
    for (const box of this.boxes) {
      if (!box.active) continue;
      const dx = box.x - x;
      const dz = box.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = box;
      }
    }
    return best;
  }

  private updateList(list: Array<MysteryBox | HealthBox>, dt: number): void {
    for (const box of list) {
      if (!box.active) {
        if (box.popTimer > 0) {
          box.popTimer = Math.max(0, box.popTimer - dt);
          const s = 1 + (1 - box.popTimer / 0.16) * 0.65;
          box.crate.scale.setScalar(s);
          box.halo.scale.setScalar(s);
          if (box.popTimer <= 0) {
            box.mesh.visible = false;
          }
        }
        box.respawnTimer -= dt;
        if (box.respawnTimer <= 0) {
          box.active = true;
          box.respawnTimer = 0;
          box.mesh.visible = true;
          box.crate.scale.setScalar(0.1);
          box.halo.scale.setScalar(0.1);
        }
        continue;
      }

      if (box.crate.scale.x < 0.99) {
        const nextScale = THREE.MathUtils.lerp(box.crate.scale.x, 1, Math.min(1, dt * 10));
        box.crate.scale.setScalar(nextScale);
        box.halo.scale.setScalar(nextScale);
      }

      box.crate.rotation.y += dt * 1.45;
      box.crate.rotation.x = Math.sin(this.time * 1.8 + box.phase) * 0.14;
      box.crate.position.y = box.baseY + Math.sin(this.time * 3.1 + box.phase) * 0.36;

      const pulse = 0.92 + Math.sin(this.time * 4.2 + box.phase) * 0.14;
      box.halo.scale.setScalar(pulse * Math.min(1, box.crate.scale.x + 0.01));
    }
  }

  public update(dt: number): void {
    this.time += dt;
    this.updateList(this.boxes, dt);
    this.updateList(this.healthBoxes, dt);
    // Scroll chevron arrows forward smoothly along boost pads
    this.boostPadTex.offset.y = (this.time * 1.35) % 1;
    const pulse = 0.86 + Math.sin(this.time * 6.5) * 0.12;
    this.boostPadMat.opacity = pulse;
  }

  public tryCollect(x: number, z: number): MysteryBox | null {
    const rSq = PICKUP_RADIUS * PICKUP_RADIUS;
    for (const box of this.boxes) {
      if (!box.active) continue;
      const dx = box.x - x;
      const dz = box.z - z;
      if (dx * dx + dz * dz <= rSq) {
        box.active = false;
        box.respawnTimer = this.overdrive ? RESPAWN_DELAY * 0.5 : RESPAWN_DELAY;
        box.popTimer = 0.16;
        return box;
      }
    }
    return null;
  }

  public tryCollectHealth(x: number, z: number): HealthBox | null {
    const rSq = PICKUP_RADIUS * PICKUP_RADIUS;
    for (const box of this.healthBoxes) {
      if (!box.active) continue;
      const dx = box.x - x;
      const dz = box.z - z;
      if (dx * dx + dz * dz <= rSq) {
        box.active = false;
        box.respawnTimer = this.overdrive ? HEALTH_RESPAWN_DELAY * 0.5 : HEALTH_RESPAWN_DELAY;
        box.popTimer = 0.16;
        return box;
      }
    }
    return null;
  }

  public reset(): void {
    this.overdrive = false;
    for (const box of [...this.boxes, ...this.healthBoxes]) {
      box.active = true;
      box.respawnTimer = 0;
      box.popTimer = 0;
      box.mesh.visible = true;
      box.crate.scale.setScalar(1);
      box.halo.scale.setScalar(1);
    }
  }

  public dispose(): void {
    for (const box of [...this.boxes, ...this.healthBoxes]) {
      this.scene.remove(box.mesh);
    }
    for (const pad of this.boostPads) {
      this.scene.remove(pad.mesh);
    }
    this.boxes = [];
    this.healthBoxes = [];
    this.boostPads = [];
    this.crateGeo.dispose();
    this.healthCrateGeo.dispose();
    this.boostPadGeo.dispose();
    this.crateMat.dispose();
    this.healthCrateMat.dispose();
    this.boostPadMat.dispose();
    this.haloGeo.dispose();
    this.haloMat.dispose();
    this.healthHaloMat.dispose();
    this.questionTex.dispose();
    this.healthTex.dispose();
    this.boostPadTex.dispose();
  }
}
