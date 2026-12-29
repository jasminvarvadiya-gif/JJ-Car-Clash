import * as THREE from 'three';
import { createSoftParticleTexture } from './textures';

interface Particle {
  mesh: THREE.Sprite;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  gravity: number;
  minY: number;
}

interface FlashLight {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  baseIntensity: number;
  active: boolean;
}

interface DriftMark {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  active: boolean;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  age: number;
  maxAge: number;
  minY: number;
}

const MAX_PARTICLES = 156;
const MAX_DRIFT_MARKS = 160;
const MAX_SCORCH_MARKS = 24;
const MAX_DEBRIS = 30;

const EXPLOSION_COLORS = [0xff4500, 0xf97316, 0xfacc15, 0xfef08a, 0xef4444];
const POP_COLORS = [0x38bdf8, 0xfacc15, 0xffffff, 0xa855f7];
const SPLASH_COLORS = [0xffffff, 0xcffafe, 0x67e8f9];
const HEAL_COLORS = [0x34d399, 0x10b981, 0xa7f3d0, 0xffffff];
const DRIFT_SPARK_WARM = [0xfb923c, 0xf97316, 0xfacc15];
const DRIFT_SPARK_BLUE = [0x38bdf8, 0x0ea5e9, 0xe0f2fe];
const DIRT_PUFF_COLORS = [0x65a30d, 0x84cc16, 0xa8a29e, 0xd6d3d1];
const SHIELD_SPARK_COLORS = [0x22d3ee, 0x67e8f9, 0xe0f2fe, 0xffffff];
const BOOST_TRAIL_COLORS = [0x22d3ee, 0x38bdf8, 0xf0f9ff];
const HOMING_TRAIL_COLORS = [0xe879f9, 0xc026d3, 0xf5d0fe];
const DISC_TRAIL_COLORS = [0xf97316, 0xfb923c, 0xfef08a];
const EMP_SPARK_COLORS = [0x22d3ee, 0x38bdf8, 0xe0f2fe, 0x67e8f9];
const LEAF_RUSTLE_COLORS = [0x4ade80, 0x22c55e, 0xa3e635, 0x16a34a];

interface ShockwaveRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

export class EffectsManager {
  private scene: THREE.Scene;
  private particlePool: Particle[] = [];
  private particleCursor = 0;
  private driftPool: DriftMark[] = [];
  private driftCursor = 0;
  private scorchPool: ScorchDecal[] = [];
  private scorchCursor = 0;
  private scorchGeo: THREE.PlaneGeometry;
  private scorchTex: THREE.CanvasTexture;
  private debrisPool: DebrisChunk[] = [];
  private debrisCursor = 0;
  private debrisGeo: THREE.BoxGeometry;
  private debrisMat: THREE.MeshStandardMaterial;
  private shockwaves: ShockwaveRing[] = [];
  private shockwaveGeo: THREE.RingGeometry;
  private shockwaveMat: THREE.MeshBasicMaterial;
  private boltGeo: THREE.CylinderGeometry;
  private streakGeo: THREE.PlaneGeometry;

  private sphereGeo: THREE.SphereGeometry;
  private driftGeo: THREE.PlaneGeometry;
  private driftMatNormal: THREE.MeshBasicMaterial;
  private driftMatCharged: THREE.MeshBasicMaterial;
  private driftMatMud: THREE.MeshBasicMaterial;
  private materials: Map<number, THREE.SpriteMaterial> = new Map();
  private additiveMaterials: Map<number, THREE.SpriteMaterial> = new Map();
  private smokeMat: THREE.SpriteMaterial;
  private softParticleTex: THREE.CanvasTexture;
  private flashLights: FlashLight[] = [];
  private flashCursor = 0;

  // Punchy damped directional camera shake (toggleable by user setting)
  private shakeEnabled = true;
  private shakeIntensity = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;
  private shakePunch = 0;
  private shakePhase = 0;

  // Micro hit-stop timer (seconds)
  private hitStopTimer = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.sphereGeo = new THREE.SphereGeometry(0.4, 6, 5);
    this.driftGeo = new THREE.PlaneGeometry(0.44, 0.96);
    this.driftGeo.rotateX(-Math.PI / 2);

    this.driftMatNormal = new THREE.MeshBasicMaterial({
      color: 0x161412,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.driftMatCharged = new THREE.MeshBasicMaterial({
      color: 0x3b82a6,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.driftMatMud = new THREE.MeshBasicMaterial({
      color: 0x453525,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.softParticleTex = createSoftParticleTexture();
    this.smokeMat = new THREE.SpriteMaterial({
      map: this.softParticleTex,
      color: 0xd4d8de,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.shockwaveGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    this.shockwaveGeo.rotateX(-Math.PI / 2);
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    // Pre-allocated shared geometries for thunder bolts & lens streaks (fixes GPU memory leak!)
    this.boltGeo = new THREE.CylinderGeometry(0.18, 0.48, 22, 6);
    this.streakGeo = new THREE.PlaneGeometry(22, 0.65);

    // Single reusable dynamic explosion/weapon flash light (keeps PBR shader loop fast!)
    for (let i = 0; i < 1; i++) {
      const light = new THREE.PointLight(0xffa040, 0, 26, 1.8);
      light.visible = false;
      this.scene.add(light);
      this.flashLights.push({ light, age: 0, maxAge: 0.25, baseIntensity: 0, active: false });
    }

    // Pre-allocate pooled soft radial sprite particles (volumetric smoke, fire, sparks)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mesh = new THREE.Sprite(this.smokeMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.4,
        startScale: 0.5,
        endScale: 0.01,
        gravity: 0,
        minY: 0.12,
      });
    }

    // Pre-allocate pooled tire drift skid marks
    for (let i = 0; i < MAX_DRIFT_MARKS; i++) {
      const mesh = new THREE.Mesh(this.driftGeo, this.driftMatNormal);
      mesh.visible = false;
      this.scene.add(mesh);
      this.driftPool.push({
        mesh,
        age: 0,
        maxAge: 1.4,
        active: false,
      });
    }

    // Pre-allocate pooled charred ground scorch marks (fade naturally after explosions)
    this.scorchGeo = new THREE.PlaneGeometry(1, 1);
    this.scorchGeo.rotateX(-Math.PI / 2);
    const sc = document.createElement('canvas');
    sc.width = 128;
    sc.height = 128;
    const sCtx = sc.getContext('2d')!;
    const sg = sCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
    sg.addColorStop(0, 'rgba(12, 10, 8, 0.78)');
    sg.addColorStop(0.52, 'rgba(28, 22, 16, 0.45)');
    sg.addColorStop(1, 'rgba(20, 16, 12, 0)');
    sCtx.fillStyle = sg;
    sCtx.fillRect(0, 0, 128, 128);
    this.scorchTex = new THREE.CanvasTexture(sc);
    for (let i = 0; i < MAX_SCORCH_MARKS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.scorchTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.scorchGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.scorchPool.push({ mesh, mat, active: false, age: 0, maxAge: 14 });
    }

    // Pre-allocate pooled spinning metal debris chunks
    this.debrisGeo = new THREE.BoxGeometry(0.28, 0.14, 0.36);
    this.debrisMat = new THREE.MeshStandardMaterial({
      color: 0x26292e,
      roughness: 0.52,
      metalness: 0.8,
    });
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const mesh = new THREE.Mesh(this.debrisGeo, this.debrisMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.debrisPool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        age: 0,
        maxAge: 1.4,
        minY: 0.1,
      });
    }
  }

  public setShakeEnabled(enabled: boolean): void {
    this.shakeEnabled = enabled;
    if (!enabled) {
      this.shakeIntensity = 0;
      this.shakePunch = 0;
    }
  }

  public getShakeEnabled(): boolean {
    return this.shakeEnabled;
  }

  public spawnScorchMark(x: number, y: number, z: number, radius = 3.2): void {
    const sc = this.scorchPool[this.scorchCursor];
    this.scorchCursor = (this.scorchCursor + 1) % MAX_SCORCH_MARKS;
    sc.active = true;
    sc.age = 0;
    sc.maxAge = 14;
    sc.mesh.position.set(x, y + 0.05, z);
    sc.mesh.scale.setScalar(radius);
    sc.mesh.rotation.y = Math.random() * Math.PI * 2;
    sc.mat.opacity = 0.72;
    sc.mesh.visible = true;
  }

  public spawnDebris(x: number, y: number, z: number, count = 7, scale = 1): void {
    for (let i = 0; i < count; i++) {
      const d = this.debrisPool[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;
      const ang = Math.random() * Math.PI * 2;
      const spd = (5 + Math.random() * 11) * scale;
      d.active = true;
      d.age = 0;
      d.maxAge = 0.9 + Math.random() * 0.65;
      d.vx = Math.cos(ang) * spd;
      d.vy = (6 + Math.random() * 9) * scale;
      d.vz = Math.sin(ang) * spd;
      d.rx = (Math.random() - 0.5) * 16;
      d.ry = (Math.random() - 0.5) * 16;
      d.minY = Math.max(0.08, y - 0.6);
      d.mesh.position.set(x, y + 0.3, z);
      d.mesh.scale.setScalar(0.75 + Math.random() * 0.65);
      d.mesh.visible = true;
    }
  }

  private getMaterial(color: number, additive = false): THREE.SpriteMaterial {
    const cache = additive ? this.additiveMaterials : this.materials;
    let mat = cache.get(color);
    if (!mat) {
      mat = new THREE.SpriteMaterial({
        map: this.softParticleTex,
        color,
        transparent: true,
        opacity: additive ? 0.96 : 0.9,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      cache.set(color, mat);
    }
    return mat;
  }

  /**
   * High-impact additive muzzle flash starburst + thin barrel smoke puff (zero light cost!).
   */
  public spawnMuzzleFlash(
    x: number,
    y: number,
    z: number,
    heading: number,
    color = 0xffb347
  ): void {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    // Pooled brief point-light flash illuminating kart nose & nearby ground
    this.triggerLightFlash(x, y + 0.15, z, color, 10, 0.09);
    // Bright additive core flash
    this.spawnParticle(x, y, z, fx * 2, 0.2, fz * 2, color, 1.55, 0.11, 0, 0.1, 0.1, true);
    this.spawnParticle(x, y, z, fx * 3, 0.4, fz * 3, 0xfff7d6, 0.95, 0.08, 0, 0.05, 0.1, true);
    // Subtle gunsmoke ring puff
    this.spawnParticle(x, y + 0.1, z, fx * 4, 1.4, fz * 4, null, 0.65, 0.34, -1.8, 1.45, 0.1, false);
  }

  /**
   * Crisp expanding sonic boom ring + warm pooled exhaust light flash when Boost fires.
   */
  public spawnBoostBurstRing(x: number, y: number, z: number, color = 0xf5c84c): void {
    this.triggerLightFlash(x, y + 0.45, z, 0xffaa38, 11, 0.24);
    this.spawnShockwaveRing(x, y + 0.15, z, color, 4.2);
    this.spawnParticle(x, y + 0.65, z, 0, 0.4, 0, 0xffd07a, 1.45, 0.16, 0, 0.1, 0.1, true);
  }

  /**
   * Expanding concentric ripple ring for karts entering or splashing in the pond.
   */
  public spawnWaterRipple(x: number, y: number, z: number, maxRadius = 4.2): void {
    this.spawnShockwaveRing(x, y + 0.04, z, 0xe0f2fe, maxRadius);
  }

  /**
   * Soft radial glow burst + pooled light flash for weapon/health pickups.
   */
  public spawnPickupGlow(x: number, y: number, z: number, color = 0xfacc15): void {
    this.triggerLightFlash(x, y + 0.8, z, color, 9, 0.28);
    this.spawnShockwaveRing(x, y + 0.12, z, color, 3.6);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      this.spawnParticle(
        x + Math.cos(ang) * 0.6,
        y + 0.6,
        z + Math.sin(ang) * 0.6,
        Math.cos(ang) * 2.2,
        2.8 + Math.random() * 1.4,
        Math.sin(ang) * 2.2,
        color,
        0.55,
        0.38,
        -1.5,
        0.04,
        y + 0.08,
        true
      );
    }
  }

  /**
   * Subtle radial dust puff ring when a vehicle lands from a ramp or bridge jump.
   */
  public spawnLandingRing(x: number, y: number, z: number): void {
    this.spawnShockwaveRing(x, y - 0.1, z, 0xcabca4, 3.8);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
      this.spawnParticle(
        x + Math.cos(ang) * 1.1,
        y + 0.18,
        z + Math.sin(ang) * 1.1,
        Math.cos(ang) * 4.2,
        1.1 + Math.random() * 0.9,
        Math.sin(ang) * 4.2,
        0x9a8f7a,
        0.58,
        0.38,
        -1.2,
        1.15,
        y + 0.06,
        false
      );
    }
  }

  /**
   * Heavy wrecked low-HP smoke + intermittent orange electrical/engine sparks (<35% HP).
   */
  public spawnLowHpSmoke(x: number, y: number, z: number): void {
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.45,
      y + 1.05,
      z + (Math.random() - 0.5) * 0.45,
      (Math.random() - 0.5) * 1.1,
      2.6 + Math.random() * 1.4,
      (Math.random() - 0.5) * 1.1,
      0x2e2e30,
      0.55,
      0.55,
      -2.2,
      1.35,
      0.2,
      false
    );
    if (Math.random() < 0.45) {
      this.spawnParticle(
        x + (Math.random() - 0.5) * 0.5,
        y + 1.1,
        z + (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 4.5,
        2.5 + Math.random() * 2.5,
        (Math.random() - 0.5) * 4.5,
        0xffa23a,
        0.32,
        0.18,
        14,
        0.01,
        0.2,
        true
      );
    }
  }

  public triggerLightFlash(
    x: number,
    y: number,
    z: number,
    color: number,
    intensity = 14,
    duration = 0.26
  ): void {
    const fl = this.flashLights[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashLights.length;
    fl.light.color.setHex(color);
    fl.light.position.set(x, y + 1.2, z);
    fl.light.intensity = intensity;
    fl.light.visible = true;
    fl.baseIntensity = intensity;
    fl.age = 0;
    fl.maxAge = duration;
    fl.active = true;
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: number | null,
    startScale: number,
    maxAge: number,
    gravity: number,
    endScale = 0.01,
    minY = 0.12,
    additive = false
  ): void {
    const p = this.particlePool[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

    p.active = true;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.maxAge = maxAge;
    p.startScale = startScale;
    p.endScale = endScale;
    p.gravity = gravity;
    p.minY = minY;

    p.mesh.material = color === null ? this.smokeMat : this.getMaterial(color, additive);
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(startScale);
    p.mesh.visible = true;
  }

  public spawnDriftMark(
    x: number,
    y: number,
    z: number,
    heading: number,
    charged: boolean,
    surface: 'rubber' | 'mud' = 'rubber'
  ): void {
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);
    const backX = -Math.sin(heading) * 1.1;
    const backZ = -Math.cos(heading) * 1.1;
    const mat = charged
      ? this.driftMatCharged
      : surface === 'mud'
        ? this.driftMatMud
        : this.driftMatNormal;

    for (const side of [-0.95, 0.95]) {
      const dm = this.driftPool[this.driftCursor];
      this.driftCursor = (this.driftCursor + 1) % MAX_DRIFT_MARKS;

      dm.active = true;
      dm.age = 0;
      dm.maxAge = surface === 'mud' ? 4.4 : charged ? 4.0 : 4.2;
      dm.mesh.material = mat;
      dm.mesh.position.set(x + backX + perpX * side, y + 0.055, z + backZ + perpZ * side);
      dm.mesh.rotation.y = heading;
      dm.mesh.scale.set(1, 1, 1);
      dm.mesh.visible = true;
    }
  }

  /**
   * Subtle speed-scaled rear-wheel dust kicked up during normal fast driving on dirt/gravel/mud/grass.
   */
  public spawnGroundDust(
    x: number,
    y: number,
    z: number,
    heading: number,
    surface: 'dirt' | 'mud' | 'gravel' | 'grass',
    speedRatio = 0.7
  ): void {
    const backX = -Math.sin(heading) * 1.45;
    const backZ = -Math.cos(heading) * 1.45;
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);
    const color =
      surface === 'dirt'
        ? 0xb59c78
        : surface === 'mud'
          ? 0x624d38
          : surface === 'gravel'
            ? 0xa49e94
            : 0x829166;
    const s = 0.36 + Math.min(1, speedRatio) * 0.32;
    for (const side of [-0.98, 0.98]) {
      this.spawnParticle(
        x + backX + perpX * side + (Math.random() - 0.5) * 0.25,
        y + 0.2,
        z + backZ + perpZ * side + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 1.4,
        0.95 + Math.random() * 0.85,
        (Math.random() - 0.5) * 1.4,
        color,
        s,
        0.48 + Math.random() * 0.2,
        -1.0,
        s * 2.1,
        y + 0.08,
        false
      );
    }
  }

  /**
   * Bright metallic collision/impact spark shower for wall, arch, and ram slams.
   */
  public spawnImpactSparks(
    x: number,
    y: number,
    z: number,
    count = 10,
    color = 0xffc864
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 9.5;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(ang) * spd,
        2.5 + Math.random() * 5.2,
        Math.sin(ang) * spd,
        i % 3 === 0 ? 0xfff5d6 : color,
        0.34 + Math.random() * 0.18,
        0.24 + Math.random() * 0.14,
        18,
        0.02,
        0.08,
        true
      );
    }
  }

  /**
   * Emits blue-to-orange glowing spark particles and subtle grass/dirt puffs
   * from the rear wheels while drifting.
   */
  public spawnDriftSparks(
    x: number,
    y: number,
    z: number,
    heading: number,
    charged: boolean
  ): void {
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);
    const backX = -Math.sin(heading) * 1.35;
    const backZ = -Math.cos(heading) * 1.35;

    for (const side of [-1.02, 1.02]) {
      const wx = x + backX + perpX * side;
      const wz = z + backZ + perpZ * side;

      // Bright additive sparks fanning off rear wheels
      const palette = charged ? DRIFT_SPARK_BLUE : DRIFT_SPARK_WARM;
      const sparkColor = palette[Math.floor(Math.random() * palette.length)];
      this.spawnParticle(
        wx,
        y + 0.25,
        wz,
        -Math.sin(heading) * (4 + Math.random() * 5) + perpX * side * (1.8 + Math.random() * 2.5),
        2.5 + Math.random() * 3.0,
        -Math.cos(heading) * (4 + Math.random() * 5) + perpZ * side * (1.8 + Math.random() * 2.5),
        sparkColor,
        charged ? 0.56 : 0.44,
        0.22 + Math.random() * 0.14,
        14,
        0.01,
        y + 0.08,
        true
      );

      // Subtle grass / dirt puff
      const puffColor = DIRT_PUFF_COLORS[Math.floor(Math.random() * DIRT_PUFF_COLORS.length)];
      this.spawnParticle(
        wx + (Math.random() - 0.5) * 0.25,
        y + 0.22,
        wz + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 1.8,
        1.2 + Math.random() * 1.4,
        (Math.random() - 0.5) * 1.8,
        puffColor,
        0.48 + Math.random() * 0.25,
        0.34 + Math.random() * 0.14,
        -1.5,
        0.01,
        y + 0.1
      );
    }
  }

  public spawnBoostTrail(
    x: number,
    y: number,
    z: number,
    heading: number,
    colors: number[] = BOOST_TRAIL_COLORS
  ): void {
    const backX = -Math.sin(heading) * 1.8;
    const backZ = -Math.cos(heading) * 1.8;
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);
    const palette = colors.length > 0 ? colors : BOOST_TRAIL_COLORS;

    for (const side of [-0.48, 0.48]) {
      const color = palette[Math.floor(Math.random() * palette.length)];
      this.spawnParticle(
        x + backX + perpX * side + (Math.random() - 0.5) * 0.18,
        y + 0.65 + (Math.random() - 0.5) * 0.2,
        z + backZ + perpZ * side + (Math.random() - 0.5) * 0.18,
        (Math.random() - 0.5) * 1.4,
        0.4 + Math.random() * 0.8,
        (Math.random() - 0.5) * 1.4,
        color,
        0.52 + Math.random() * 0.22,
        0.24 + Math.random() * 0.1,
        -0.8,
        0.01,
        y + 0.1
      );
    }
  }

  public spawnShieldDeflect(x: number, y: number, z: number): void {
    for (let i = 0; i < 12; i++) {
      const color = SHIELD_SPARK_COLORS[i % SHIELD_SPARK_COLORS.length];
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 6 + Math.random() * 7;
      this.spawnParticle(
        x,
        y + 0.9,
        z,
        Math.cos(ang) * spd,
        2.5 + Math.random() * 4.5,
        Math.sin(ang) * spd,
        color,
        0.48 + Math.random() * 0.25,
        0.28 + Math.random() * 0.14,
        12,
        0.01,
        0.15
      );
    }
  }

  public spawnHomingTrail(x: number, y: number, z: number): void {
    const color = HOMING_TRAIL_COLORS[Math.floor(Math.random() * HOMING_TRAIL_COLORS.length)];
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.15,
      y + (Math.random() - 0.5) * 0.15,
      z + (Math.random() - 0.5) * 0.15,
      (Math.random() - 0.5) * 0.8,
      (Math.random() - 0.5) * 0.8,
      (Math.random() - 0.5) * 0.8,
      color,
      0.5 + Math.random() * 0.22,
      0.28 + Math.random() * 0.1,
      0,
      0.01,
      0.15
    );
  }

  public spawnDiscTrail(x: number, y: number, z: number): void {
    const color = DISC_TRAIL_COLORS[Math.floor(Math.random() * DISC_TRAIL_COLORS.length)];
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.2,
      y,
      z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 1.4,
      0.5 + Math.random() * 0.8,
      (Math.random() - 0.5) * 1.4,
      color,
      0.42 + Math.random() * 0.18,
      0.18 + Math.random() * 0.08,
      4,
      0.01,
      0.15
    );
  }

  public spawnLeafRustle(x: number, y: number, z: number): void {
    for (let i = 0; i < 8; i++) {
      const color = LEAF_RUSTLE_COLORS[i % LEAF_RUSTLE_COLORS.length];
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 4.5;
      this.spawnParticle(
        x + Math.cos(ang) * 0.9,
        y + 0.8 + Math.random() * 1.4,
        z + Math.sin(ang) * 0.9,
        Math.cos(ang) * spd,
        2.8 + Math.random() * 3.2,
        Math.sin(ang) * spd,
        color,
        0.38 + Math.random() * 0.22,
        0.55 + Math.random() * 0.28,
        5.5,
        0.01,
        y + 0.1
      );
    }
  }

  /**
   * Weather-aware tire spray behind rear wheels:
   * - rain: misty water spray
   * - snow: pale frosty puff
   * - sunset: warm golden dust puff
   */
  public spawnTireSpray(
    x: number,
    y: number,
    z: number,
    heading: number,
    kind: 'rain' | 'snow' | 'sunset' | 'mud' | 'grass' | 'smoke'
  ): void {
    const backX = -Math.sin(heading) * 1.35;
    const backZ = -Math.cos(heading) * 1.35;
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);
    const color =
      kind === 'rain'
        ? 0xcbd5e1
        : kind === 'snow'
          ? 0xf1f5f9
          : kind === 'mud'
            ? 0x5c4632
            : kind === 'grass'
              ? 0x586b42
              : kind === 'smoke'
                ? 0xcbd0d6
                : 0xd9b382;

    for (const side of [-0.95, 0.95]) {
      this.spawnParticle(
        x + backX + perpX * side,
        y + 0.28,
        z + backZ + perpZ * side,
        (Math.random() - 0.5) * 2.4 + perpX * side * 1.2,
        1.4 + Math.random() * 1.8,
        (Math.random() - 0.5) * 2.4 + perpZ * side * 1.2,
        color,
        kind === 'rain' ? 0.36 : 0.48,
        kind === 'rain' ? 0.22 : 0.32,
        kind === 'rain' ? 9 : -1.2,
        0.01,
        y + 0.08
      );
    }
  }

  public spawnEmpSpark(x: number, y: number, z: number): void {
    const color = EMP_SPARK_COLORS[Math.floor(Math.random() * EMP_SPARK_COLORS.length)];
    this.spawnParticle(
      x + (Math.random() - 0.5) * 1.6,
      y + 0.6 + Math.random() * 1.1,
      z + (Math.random() - 0.5) * 1.6,
      (Math.random() - 0.5) * 3.8,
      1.8 + Math.random() * 2.6,
      (Math.random() - 0.5) * 3.8,
      color,
      0.34,
      0.18 + Math.random() * 0.1,
      10,
      0.01,
      0.15
    );
  }

  public spawnEmpWave(x: number, y: number, z: number, radius = 14): void {
    const mat = this.shockwaveMat.clone();
    const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
    mesh.position.set(x, y + 0.55, z);
    mesh.scale.setScalar(0.5);
    this.scene.add(mesh);
    this.shockwaves.push({
      mesh,
      age: 0,
      maxAge: 0.42,
      maxScale: radius,
    });

    // Subtle electric vertical burst ring
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const spd = 14 + Math.random() * 10;
      const color = EMP_SPARK_COLORS[i % EMP_SPARK_COLORS.length];
      this.spawnParticle(
        x + Math.cos(ang) * 1.2,
        y + 0.8,
        z + Math.sin(ang) * 1.2,
        Math.cos(ang) * spd,
        2.5 + Math.random() * 3.5,
        Math.sin(ang) * spd,
        color,
        0.52,
        0.34 + Math.random() * 0.12,
        8,
        0.01,
        0.15
      );
    }
  }

  public spawnExplosion(x: number, y: number, z: number, scale = 1): void {
    this.triggerLightFlash(x, y + 0.8, z, 0xff8c24, 16 * scale, 0.28);
    this.spawnScorchMark(x, Math.max(0, y - 0.85), z, 3.4 * scale);
    this.spawnDebris(x, y, z, Math.min(12, Math.round(6 * scale)), scale);
    this.spawnShockwaveRing(x, y - 0.4, z, 0xffa733, 4.6 * scale);
    // Blazing additive core flash sprite (instant visceral punch!)
    this.spawnParticle(x, y + 0.4, z, 0, 1.0, 0, 0xfff3c4, 2.4 * scale, 0.16, 0, 0.2, 0.2, true);
    this.spawnParticle(x, y + 0.5, z, 0, 1.4, 0, 0xff6b1a, 2.9 * scale, 0.28, 0, 0.4, 0.2, true);
    const count = Math.round(12 * scale);
    for (let i = 0; i < count; i++) {
      const isSmoke = i % 3 === 0;
      const color = isSmoke ? 0x2f2d2a : EXPLOSION_COLORS[i % EXPLOSION_COLORS.length];
      const angle = Math.random() * Math.PI * 2;
      const elev = 0.25 + Math.random() * 0.85;
      const speed = (6 + Math.random() * 14) * scale;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(angle) * speed * (1 - elev * 0.35),
        elev * speed * 0.9,
        Math.sin(angle) * speed * (1 - elev * 0.35),
        color,
        (0.75 + Math.random() * 1.15) * scale,
        0.45 + Math.random() * 0.35,
        isSmoke ? -4 : 18,
        isSmoke ? 1.55 * scale : 0.01,
        0.15,
        !isSmoke
      );
    }
  }

  public spawnSmoke(x: number, y: number, z: number): void {
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.2,
      y + (Math.random() - 0.5) * 0.2,
      z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 1.2,
      1.5 + Math.random() * 1.5,
      (Math.random() - 0.5) * 1.2,
      null,
      0.55 + Math.random() * 0.35,
      0.32 + Math.random() * 0.16,
      -2,
      0.01,
      0.15
    );
  }

  public spawnWaterSplash(x: number, y: number, z: number, heading: number): void {
    const backX = -Math.sin(heading) * 1.4;
    const backZ = -Math.cos(heading) * 1.4;
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);

    for (const side of [-0.95, 0.95]) {
      const color = SPLASH_COLORS[Math.floor(Math.random() * SPLASH_COLORS.length)];
      this.spawnParticle(
        x + backX + perpX * side,
        y + 0.35,
        z + backZ + perpZ * side,
        (Math.random() - 0.5) * 4.5 + perpX * side * 2.2,
        3.2 + Math.random() * 2.8,
        (Math.random() - 0.5) * 4.5 + perpZ * side * 2.2,
        color,
        0.45 + Math.random() * 0.32,
        0.28 + Math.random() * 0.14,
        17,
        0.02,
        y + 0.05
      );
    }
  }

  public spawnHealBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 12; i++) {
      const color = HEAL_COLORS[i % HEAL_COLORS.length];
      const ang = (i / 12) * Math.PI * 2;
      const r = 0.8 + Math.random() * 1.1;
      this.spawnParticle(
        x + Math.cos(ang) * r,
        y + 0.4 + Math.random() * 0.6,
        z + Math.sin(ang) * r,
        Math.cos(ang) * 1.6,
        6.5 + Math.random() * 4.5,
        Math.sin(ang) * 1.6,
        color,
        0.55 + Math.random() * 0.3,
        0.45 + Math.random() * 0.2,
        4,
        0.01,
        0.15
      );
    }
  }

  public spawnPickupPop(x: number, y: number, z: number): void {
    for (let i = 0; i < 8; i++) {
      const color = POP_COLORS[i % POP_COLORS.length];
      const angle = (i / 8) * Math.PI * 2;
      const speed = 5 + Math.random() * 4;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(angle) * speed,
        5 + Math.random() * 3,
        Math.sin(angle) * speed,
        color,
        0.55,
        0.32,
        16,
        0.01,
        0.15
      );
    }
  }

  public triggerShake(amount: number, dirX = 0, dirY = 0): void {
    if (!this.shakeEnabled) return;
    this.shakeIntensity = Math.min(1.35, Math.max(this.shakeIntensity, amount));
    if (dirX !== 0 || dirY !== 0) {
      const len = Math.hypot(dirX, dirY) || 1;
      this.shakeDirX = dirX / len;
      this.shakeDirY = dirY / len;
      this.shakePunch = Math.min(1.0, Math.max(this.shakePunch, amount * 0.75));
    }
  }

  /**
   * Triggers a crisp micro time-freeze (default 45ms) for punchy heavy hits.
   */
  public triggerHitStop(durationSeconds = 0.045): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, durationSeconds);
  }

  /**
   * Consumes hit-stop time. Returns true while simulation should stay frozen.
   */
  public consumeHitStop(rawDt: number): boolean {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      return true;
    }
    return false;
  }

  public update(dt: number): { shakeX: number; shakeY: number } {
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      const t = p.age / p.maxAge;
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(p.minY, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;

      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t * t);
      p.mesh.scale.set(s * 1.45, s * 1.45, 1);
    }

    for (let i = 0; i < this.flashLights.length; i++) {
      const fl = this.flashLights[i];
      if (!fl.active) continue;
      fl.age += dt;
      if (fl.age >= fl.maxAge) {
        fl.active = false;
        fl.light.visible = false;
        fl.light.intensity = 0;
        continue;
      }
      const fade = 1 - fl.age / fl.maxAge;
      fl.light.intensity = fl.baseIntensity * fade * fade;
    }

    for (let i = 0; i < this.scorchPool.length; i++) {
      const sc = this.scorchPool[i];
      if (!sc.active) continue;
      sc.age += dt;
      if (sc.age >= sc.maxAge) {
        sc.active = false;
        sc.mesh.visible = false;
        continue;
      }
      if (sc.age > sc.maxAge * 0.5) {
        const fade = 1 - (sc.age - sc.maxAge * 0.5) / (sc.maxAge * 0.5);
        sc.mat.opacity = 0.72 * Math.max(0, fade);
      }
    }

    for (let i = 0; i < this.debrisPool.length; i++) {
      const d = this.debrisPool[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.vy -= 26 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      if (d.mesh.position.y < d.minY) {
        d.mesh.position.y = d.minY;
        d.vy = Math.abs(d.vy) * 0.32;
        d.vx *= 0.65;
        d.vz *= 0.65;
      }
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      const shrink = 1 - Math.max(0, (d.age - d.maxAge * 0.7) / (d.maxAge * 0.3));
      if (shrink < 0.99) d.mesh.scale.multiplyScalar(Math.pow(0.25, dt * 3.5));
    }

    for (let i = 0; i < this.driftPool.length; i++) {
      const dm = this.driftPool[i];
      if (!dm.active) continue;
      dm.age += dt;
      if (dm.age >= dm.maxAge) {
        dm.active = false;
        dm.mesh.visible = false;
        continue;
      }
      // Hold full tire ribbon width for 60% of lifetime, then taper smoothly
      const fadeStart = dm.maxAge * 0.6;
      if (dm.age > fadeStart) {
        const s = Math.max(0.01, 1 - (dm.age - fadeStart) / (dm.maxAge - fadeStart));
        dm.mesh.scale.set(s, 1, 0.85 + s * 0.15);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        this.scene.remove(sw.mesh);
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = sw.age / sw.maxAge;
      const eased = 1 - (1 - t) * (1 - t);
      sw.mesh.scale.setScalar(THREE.MathUtils.lerp(0.6, sw.maxScale, eased));
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.92;
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.008 || this.shakePunch > 0.008) {
      this.shakePhase += dt * 44;
      const waveX = Math.sin(this.shakePhase * 1.13) * 0.72 + Math.sin(this.shakePhase * 2.41) * 0.28;
      const waveY = Math.cos(this.shakePhase * 1.37) * 0.72 + Math.sin(this.shakePhase * 2.89) * 0.28;
      shakeX = waveX * this.shakeIntensity + this.shakeDirX * this.shakePunch;
      shakeY = waveY * this.shakeIntensity + this.shakeDirY * this.shakePunch;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.1);
      this.shakePunch = Math.max(0, this.shakePunch - dt * 5.2);
    } else {
      this.shakeIntensity = 0;
      this.shakePunch = 0;
    }

    return { shakeX, shakeY };
  }

  public spawnFireTrail(x: number, y: number, z: number): void {
    const colors = [0xff5a1f, 0xf97316, 0xfacc15];
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.3,
      y + (Math.random() - 0.5) * 0.25,
      z + (Math.random() - 0.5) * 0.3,
      (Math.random() - 0.5) * 1.4,
      1.6 + Math.random() * 1.4,
      (Math.random() - 0.5) * 1.4,
      colors[Math.floor(Math.random() * colors.length)],
      0.34,
      0.36,
      -2.2,
      0.08,
      0.05,
      true
    );
  }

  public spawnFireBurst(x: number, y: number, z: number): void {
    const colors = [0xff4500, 0xf97316, 0xfacc15, 0xfef08a];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 5 + Math.random() * 9;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(ang) * spd,
        2.5 + Math.random() * 6,
        Math.sin(ang) * spd,
        colors[i % colors.length],
        0.5 + Math.random() * 0.25,
        0.52,
        -4.5,
        0.06,
        0.08,
        true
      );
    }
    this.spawnShockwaveRing(x, y - 0.5, z, 0xff5a1f, 6.2);
    this.triggerLightFlash(x, y, z, 0xff6b1a, 18, 0.3);
  }

  public spawnWaterTrail(x: number, y: number, z: number): void {
    const colors = [0x38bdf8, 0x7dd3fc, 0xe0f2fe];
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.4,
      y + (Math.random() - 0.5) * 0.25,
      z + (Math.random() - 0.5) * 0.4,
      (Math.random() - 0.5) * 2.2,
      1.2 + Math.random() * 1.6,
      (Math.random() - 0.5) * 2.2,
      colors[Math.floor(Math.random() * colors.length)],
      0.32,
      0.38,
      10,
      0.08,
      0.05
    );
  }

  public spawnWaterBurst(x: number, y: number, z: number): void {
    const colors = [0x0284c7, 0x38bdf8, 0xbae6fd, 0xffffff];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const spd = 6 + Math.random() * 8;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(ang) * spd,
        3.2 + Math.random() * 5.2,
        Math.sin(ang) * spd,
        colors[i % colors.length],
        0.48 + Math.random() * 0.22,
        0.48,
        14,
        0.08,
        0.08
      );
    }
    this.spawnShockwaveRing(x, y - 0.5, z, 0x38bdf8, 6.5);
    this.triggerLightFlash(x, y, z, 0x38bdf8, 12, 0.24);
  }

  public spawnIceTrail(x: number, y: number, z: number): void {
    const colors = [0xa5f3fc, 0xe0f2fe, 0x67e8f9];
    this.spawnParticle(
      x + (Math.random() - 0.5) * 0.22,
      y + (Math.random() - 0.5) * 0.2,
      z + (Math.random() - 0.5) * 0.22,
      (Math.random() - 0.5) * 0.9,
      0.3 + Math.random() * 0.5,
      (Math.random() - 0.5) * 0.9,
      colors[Math.floor(Math.random() * colors.length)],
      0.28,
      0.26,
      2.5,
      0.03,
      0.05,
      true
    );
  }

  public spawnIceShatter(x: number, y: number, z: number): void {
    const colors = [0x67e8f9, 0xa5f3fc, 0xffffff, 0x22d3ee];
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 5 + Math.random() * 7;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(ang) * spd,
        2.2 + Math.random() * 4.5,
        Math.sin(ang) * spd,
        colors[i % colors.length],
        0.42 + Math.random() * 0.2,
        0.38,
        12,
        0.04,
        0.08,
        true
      );
    }
    this.spawnShockwaveRing(x, y - 0.45, z, 0xa5f3fc, 4.8);
    this.triggerLightFlash(x, y, z, 0x7dd3fc, 11, 0.22);
  }

  public spawnThunderWave(x: number, y: number, z: number, radius = 14.5): void {
    this.spawnEmpWave(x, y, z, radius);
    this.triggerLightFlash(x, y + 2, z, 0xfef08a, 24, 0.28);
    // Crisp vertical sky-to-kart lightning pillar burst (reuses shared boltGeo)
    const boltMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const bolt = new THREE.Mesh(this.boltGeo, boltMat);
    bolt.position.set(x, y + 11, z);
    this.scene.add(bolt);
    this.shockwaves.push({
      mesh: bolt,
      age: 0,
      maxAge: 0.22,
      maxScale: 1.4,
    });
    const colors = [0x38bdf8, 0xfef08a, 0xe0f2fe];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      this.spawnParticle(
        x + Math.cos(ang) * 2.5,
        y + 0.9,
        z + Math.sin(ang) * 2.5,
        Math.cos(ang) * 14,
        2 + Math.random() * 4,
        Math.sin(ang) * 14,
        colors[i % colors.length],
        0.3,
        0.28,
        4.0,
        0.04,
        0.1,
        true
      );
    }
  }

  public spawnMegaExplosion(x: number, y: number, z: number, radius = 9.5): void {
    this.spawnExplosion(x, y, z, 1.55);
    this.spawnShockwaveRing(x, y - 0.5, z, 0xfacc15, radius * 1.15);
    this.triggerLightFlash(x, y + 1, z, 0xffa733, 28, 0.42);
    // Horizontal anamorphic lens-streak flash (reuses shared streakGeo — zero leak!)
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const streak = new THREE.Mesh(this.streakGeo, streakMat);
    streak.scale.set((radius * 2.4) / 22, 1, 1);
    streak.position.set(x, y + 1.2, z);
    streak.rotation.x = 0;
    this.scene.add(streak);
    this.shockwaves.push({
      mesh: streak,
      age: 0,
      maxAge: 0.24,
      maxScale: 1.55,
    });
    this.triggerShake(0.65);
  }

  private spawnShockwaveRing(
    x: number,
    y: number,
    z: number,
    color: number,
    maxScale: number
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
    mesh.position.set(x, y + 0.25, z);
    mesh.rotation.x = -Math.PI / 2;
    this.scene.add(mesh);
    this.shockwaves.push({
      mesh,
      age: 0,
      maxAge: 0.38,
      maxScale,
    });
  }

  public clear(): void {
    for (const p of this.particlePool) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const dm of this.driftPool) {
      dm.active = false;
      dm.mesh.visible = false;
    }
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      (sw.mesh.material as THREE.Material).dispose();
    }
    for (const sc of this.scorchPool) {
      sc.active = false;
      sc.mesh.visible = false;
    }
    for (const d of this.debrisPool) {
      d.active = false;
      d.mesh.visible = false;
    }
    for (const fl of this.flashLights) {
      fl.active = false;
      fl.light.visible = false;
      fl.light.intensity = 0;
    }
    this.shockwaves = [];
    this.shakeIntensity = 0;
    this.shakePunch = 0;
    this.hitStopTimer = 0;
  }

  public dispose(): void {
    this.clear();
    for (const p of this.particlePool) {
      this.scene.remove(p.mesh);
    }
    this.particlePool = [];
    for (const dm of this.driftPool) {
      this.scene.remove(dm.mesh);
    }
    this.driftPool = [];

    for (const sc of this.scorchPool) {
      this.scene.remove(sc.mesh);
      sc.mat.dispose();
    }
    this.scorchPool = [];
    this.scorchGeo.dispose();
    this.scorchTex.dispose();
    for (const d of this.debrisPool) {
      this.scene.remove(d.mesh);
    }
    this.debrisPool = [];
    this.debrisGeo.dispose();
    this.debrisMat.dispose();
    for (const fl of this.flashLights) {
      this.scene.remove(fl.light);
    }
    this.flashLights = [];
    this.softParticleTex.dispose();
    this.sphereGeo.dispose();
    this.driftGeo.dispose();
    this.driftMatNormal.dispose();
    this.driftMatCharged.dispose();
    this.driftMatMud.dispose();
    this.smokeMat.dispose();
    this.shockwaveGeo.dispose();
    this.shockwaveMat.dispose();
    this.boltGeo.dispose();
    this.streakGeo.dispose();
    for (const mat of this.materials.values()) {
      mat.dispose();
    }
    this.materials.clear();
    for (const mat of this.additiveMaterials.values()) {
      mat.dispose();
    }
    this.additiveMaterials.clear();
  }
}
