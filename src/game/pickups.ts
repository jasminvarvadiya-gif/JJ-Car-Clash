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

// 5 glowing chevron boost pads spread across the 240x240 playground
const BOOST_PAD_COORDS: Array<{ x: number; z: number; heading: number }> = [
  { x: -24, z: -24, heading: Math.atan2(-20, -20) }, // leading up NW hill
  { x: 24, z: 24, heading: Math.atan2(20, 20) },    // leading up SE hill
  { x: -24, z: 24, heading: Math.atan2(-20, 20) },  // leading up SW hill
  { x: 24, z: -24, heading: Math.atan2(20, -20) },  // leading up NE hill
  { x: 0, z: -76, heading: Math.PI },               // north outer straight burst
];

// 18 symmetrical Mystery Box positions for the 240x240 valley (supports 10 players!)
const BOX_COORDS: Array<[number, number]> = [
  [-18, 0],
  [18, 0],
  [-14, -28],
  [14, 28],
  [-48, 0],
  [48, 0],
  [0, -48],
  [0, 48],
  [-48, -48], // NW hill peak high-ground reward
  [48, 48],   // SE hill peak high-ground reward
  [-78, -78],
  [78, -78],
  [-78, 78],
  [78, 78],
  [-92, 0],
  [92, 0],
  [0, -92],
  [0, 92],
];

// 8 strategic Health Box (Medkit) positions for the 240x240 arena
const HEALTH_BOX_COORDS: Array<[number, number]> = [
  [52, -68],  // near pond shoreline
  [-28, -34], // near NW hill base & stealth grass
  [30, 34],   // near SE hill base & stealth grass
  [-72, 48],  // near SW hill flank
  [82, 8],    // behind east meadow stealth grass
  [-82, -8],  // west meadow
  [0, -72],   // north arena lane
  [0, 72],    // south arena lane
];

function createQuestionTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#3a342a');
  grad.addColorStop(0.5, '#262420');
  grad.addColorStop(1, '#18181b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#d49a3a';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  // Diagonal tactical hazard stripes along top & bottom edges
  ctx.strokeStyle = 'rgba(212, 154, 58, 0.35)';
  ctx.lineWidth = 8;
  for (let i = -4; i < 10; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 36, 22);
    ctx.lineTo(i * 36 + 18, 44);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i * 36, size - 44);
    ctx.lineTo(i * 36 + 18, size - 22);
    ctx.stroke();
  }

  ctx.fillStyle = '#f5c84c';
  const corners = [
    [32, 32],
    [size - 32, 32],
    [32, size - 32],
    [size - 32, size - 32],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#f8d26a';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 10;
  ctx.font = '800 132px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('?', size / 2, size / 2 + 6);
  ctx.fillText('?', size / 2, size / 2 + 6);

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

  // Sleek tactical brushed-slate medical supply crate
  ctx.fillStyle = '#1e2629';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 16;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  ctx.strokeStyle = 'rgba(110, 231, 183, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(32, 32, size - 64, size - 64);

  ctx.fillStyle = '#34d399';
  const armLong = 112;
  const armThick = 34;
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
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.2,
    });

    this.healthCrateGeo = new THREE.BoxGeometry(1.65, 1.55, 1.65);
    this.healthCrateMat = new THREE.MeshStandardMaterial({
      map: this.healthTex,
      emissive: 0x059669,
      emissiveIntensity: 0.28,
      roughness: 0.32,
      metalness: 0.65,
      envMapIntensity: 1.2,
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
