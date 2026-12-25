import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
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

interface DriftMark {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  active: boolean;
}

const MAX_PARTICLES = 180;
const MAX_DRIFT_MARKS = 110;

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
  private shockwaves: ShockwaveRing[] = [];
  private shockwaveGeo: THREE.RingGeometry;
  private shockwaveMat: THREE.MeshBasicMaterial;

  private sphereGeo: THREE.SphereGeometry;
  private driftGeo: THREE.PlaneGeometry;
  private driftMatNormal: THREE.MeshBasicMaterial;
  private driftMatCharged: THREE.MeshBasicMaterial;
  private materials: Map<number, THREE.MeshBasicMaterial> = new Map();
  private smokeMat: THREE.MeshBasicMaterial;

  // Punchy directional camera shake
  private shakeIntensity = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;
  private shakePunch = 0;

  // Micro hit-stop timer (seconds)
  private hitStopTimer = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.sphereGeo = new THREE.SphereGeometry(0.4, 6, 5);
    this.driftGeo = new THREE.PlaneGeometry(0.44, 0.96);
    this.driftGeo.rotateX(-Math.PI / 2);

    this.driftMatNormal = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.driftMatCharged = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.72,
    });
    this.shockwaveGeo = new THREE.RingGeometry(0.75, 1.0, 32);
    this.shockwaveGeo.rotateX(-Math.PI / 2);
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Pre-allocate pooled particles for locked 60 FPS
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mesh = new THREE.Mesh(this.sphereGeo, this.smokeMat);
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
  }

  private getMaterial(color: number): THREE.MeshBasicMaterial {
    let mat = this.materials.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      });
      this.materials.set(color, mat);
    }
    return mat;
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
    minY = 0.12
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

    p.mesh.material = color === null ? this.smokeMat : this.getMaterial(color);
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(startScale);
    p.mesh.visible = true;
  }

  public spawnDriftMark(
    x: number,
    y: number,
    z: number,
    heading: number,
    charged: boolean
  ): void {
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);
    const backX = -Math.sin(heading) * 1.1;
    const backZ = -Math.cos(heading) * 1.1;
    const mat = charged ? this.driftMatCharged : this.driftMatNormal;

    for (const side of [-0.95, 0.95]) {
      const dm = this.driftPool[this.driftCursor];
      this.driftCursor = (this.driftCursor + 1) % MAX_DRIFT_MARKS;

      dm.active = true;
      dm.age = 0;
      dm.maxAge = charged ? 1.5 : 1.35;
      dm.mesh.material = mat;
      dm.mesh.position.set(x + backX + perpX * side, y + 0.06, z + backZ + perpZ * side);
      dm.mesh.rotation.y = heading;
      dm.mesh.scale.set(1, 1, 1);
      dm.mesh.visible = true;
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

      // Glowing sparks (blue when drift-charged, orange/gold while charging)
      const palette = charged ? DRIFT_SPARK_BLUE : DRIFT_SPARK_WARM;
      const sparkColor = palette[Math.floor(Math.random() * palette.length)];
      this.spawnParticle(
        wx,
        y + 0.25,
        wz,
        -Math.sin(heading) * (3 + Math.random() * 4) + perpX * side * (1.2 + Math.random() * 2),
        2.2 + Math.random() * 2.8,
        -Math.cos(heading) * (3 + Math.random() * 4) + perpZ * side * (1.2 + Math.random() * 2),
        sparkColor,
        charged ? 0.42 : 0.34,
        0.22 + Math.random() * 0.14,
        14,
        0.01,
        y + 0.08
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
    kind: 'rain' | 'snow' | 'sunset'
  ): void {
    const backX = -Math.sin(heading) * 1.35;
    const backZ = -Math.cos(heading) * 1.35;
    const perpX = Math.cos(heading);
    const perpZ = -Math.sin(heading);
    const color =
      kind === 'rain' ? 0xe0f2fe : kind === 'snow' ? 0xf8fafc : 0xfdba74;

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
    const count = Math.round(14 * scale);
    for (let i = 0; i < count; i++) {
      const color = EXPLOSION_COLORS[i % EXPLOSION_COLORS.length];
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
        (0.7 + Math.random() * 1.15) * scale,
        0.38 + Math.random() * 0.32,
        20,
        0.01,
        0.15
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
      p.mesh.scale.setScalar(s);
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
      const s = Math.max(0.01, 1 - dm.age / dm.maxAge);
      dm.mesh.scale.set(s, 1, s);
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
    if (this.shakeIntensity > 0.01 || this.shakePunch > 0.01) {
      shakeX =
        (Math.random() - 0.5) * 2 * this.shakeIntensity +
        this.shakeDirX * this.shakePunch;
      shakeY =
        (Math.random() - 0.5) * 2 * this.shakeIntensity +
        this.shakeDirY * this.shakePunch;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.4);
      this.shakePunch = Math.max(0, this.shakePunch - dt * 5.8);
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
      0.5,
      0.08,
      -0.8,
      0.05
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
        0.65,
        0.05,
        -6,
        0.08
      );
    }
    this.spawnShockwaveRing(x, y - 0.5, z, 0xff5a1f, 6.2);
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
      0.42,
      0.08,
      -9,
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
        0.52,
        0.08,
        -12,
        0.08
      );
    }
    this.spawnShockwaveRing(x, y - 0.5, z, 0x38bdf8, 6.5);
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
      0.03,
      -2,
      0.05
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
        0.04,
        -10,
        0.08
      );
    }
    this.spawnShockwaveRing(x, y - 0.45, z, 0xa5f3fc, 4.8);
  }

  public spawnThunderWave(x: number, y: number, z: number, radius = 14.5): void {
    this.spawnEmpWave(x, y, z, radius);
    // Crisp vertical sky-to-kart lightning pillar burst (uses shockwave pool cleanup)
    const boltGeo = new THREE.CylinderGeometry(0.18, 0.48, 22, 6);
    const boltMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const bolt = new THREE.Mesh(boltGeo, boltMat);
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
        0.34,
        0.04,
        -4,
        0.1
      );
    }
  }

  public spawnMegaExplosion(x: number, y: number, z: number, radius = 9.5): void {
    this.spawnExplosion(x, y, z, 1.55);
    this.spawnShockwaveRing(x, y - 0.5, z, 0xfacc15, radius * 1.15);
    // Horizontal anamorphic lens-streak flash (mobile-safe, zero post-processing)
    const streakGeo = new THREE.PlaneGeometry(radius * 2.4, 0.65);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const streak = new THREE.Mesh(streakGeo, streakMat);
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

    this.sphereGeo.dispose();
    this.driftGeo.dispose();
    this.driftMatNormal.dispose();
    this.driftMatCharged.dispose();
    this.smokeMat.dispose();
    this.shockwaveGeo.dispose();
    this.shockwaveMat.dispose();
    for (const mat of this.materials.values()) {
      mat.dispose();
    }
    this.materials.clear();
  }
}
