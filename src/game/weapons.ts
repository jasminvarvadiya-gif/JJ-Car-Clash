import * as THREE from 'three';
import { ARENA_HALF_SIZE, KART_RADIUS, type ArenaObstacle, type KartEntity } from './kart';
import type { EffectsManager } from './effects';
import { ARENA_HILLS } from './environment';

export type WeaponType =
  | 'missile'
  | 'fire'
  | 'water'
  | 'thunder'
  | 'ice'
  | 'mega';

export interface WeaponState {
  type: WeaponType;
  label: string;
  ammo: number; // -1 = unlimited
  maxAmmo: number;
}

export interface ProjectileEntity {
  id: string;
  type: 'missile' | 'fire' | 'water' | 'ice' | 'mega';
  ownerId: string;
  targetId?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  splashRadius: number;
  knockback: number;
  slowDuration: number;
  burnDuration: number;
  life: number;
  trailTimer: number;
  mesh: THREE.Object3D;
}

export interface HitEvent {
  targetId: string;
  attackerId: string;
  damage: number;
  weapon: WeaponType;
  knockX: number;
  knockZ: number;
  impactX: number;
  impactY: number;
  impactZ: number;
  explode: boolean;
  isCrit: boolean;
  slowDuration?: number;
  burnDuration?: number;
}

export interface DiscBounceEvent {
  x: number;
  z: number;
}

// Default starter: Standard Missile (unlimited ammo)
const MISSILE_SPEED = 56;
const MISSILE_DAMAGE = 24;
const MISSILE_COOLDOWN = 0.48;
const MISSILE_LIFETIME = 2.6;
const MISSILE_SPLASH = 3.6;
const MISSILE_KNOCK = 18;

// Fire: Inferno Blast (heavy damage + burn DoT)
const FIRE_SPEED = 52;
const FIRE_DAMAGE = 42;
const FIRE_COOLDOWN = 0.52;
const FIRE_LIFETIME = 2.4;
const FIRE_SPLASH = 5.2;
const FIRE_KNOCK = 22;
const FIRE_BURN_DURATION = 2.4;

// Water: Hydro Surge (heavy knockback + slow)
const WATER_SPEED = 58;
const WATER_DAMAGE = 28;
const WATER_COOLDOWN = 0.45;
const WATER_LIFETIME = 2.0;
const WATER_SPLASH = 5.6;
const WATER_KNOCK = 42;
const WATER_SLOW_DURATION = 2.0;

// Thunder: Storm Arc (expanding AoE electric shockwave)
export const THUNDER_RADIUS = 14.5;
const THUNDER_DAMAGE = 38;
const THUNDER_KNOCK = 28;
const THUNDER_SLOW_DURATION = 2.2;
const THUNDER_COOLDOWN = 0.55;

// Ice: Frost Shard (fast crystal projectile + brief freeze/slow)
const ICE_SPEED = 72;
const ICE_DAMAGE = 30;
const ICE_COOLDOWN = 0.42;
const ICE_LIFETIME = 2.0;
const ICE_SPLASH = 3.8;
const ICE_KNOCK = 14;
const ICE_FREEZE_DURATION = 2.5;

// Mega Missile (large warhead + wide explosion + camera shake)
const MEGA_SPEED = 48;
const MEGA_DAMAGE = 65;
const MEGA_COOLDOWN = 0.65;
const MEGA_LIFETIME = 3.2;
const MEGA_SPLASH = 9.5;
const MEGA_KNOCK = 38;

const HIT_RADIUS = KART_RADIUS + 0.95;

export function createStarterWeapon(): WeaponState {
  return { type: 'missile', label: 'Standard Missile', ammo: -1, maxAmmo: -1 };
}

export function rollRandomWeapon(): WeaponState {
  const pool: WeaponState[] = [
    { type: 'fire', label: 'Inferno Blast', ammo: 2, maxAmmo: 2 },
    { type: 'water', label: 'Hydro Surge', ammo: 2, maxAmmo: 2 },
    { type: 'thunder', label: 'Storm Arc', ammo: 2, maxAmmo: 2 },
    { type: 'ice', label: 'Frost Shard', ammo: 2, maxAmmo: 2 },
    { type: 'mega', label: 'Mega Missile', ammo: 1, maxAmmo: 1 },
  ];
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Smart forward-cone proximity target lock.
 * Skips teammates (in 4v4), dead, hidden, and spawn-protected karts.
 */
export function findHomingTarget(
  shooter: KartEntity,
  karts: KartEntity[],
  maxRange = 55,
  isTeamMode = false
): KartEntity | null {
  const fwdX = Math.sin(shooter.heading);
  const fwdZ = Math.cos(shooter.heading);
  const maxRangeSq = maxRange * maxRange;

  let best: KartEntity | null = null;
  let bestScore = Infinity;

  for (const other of karts) {
    if (!other.alive || other.id === shooter.id || other.isHidden || other.invulnTimer > 0) {
      continue;
    }
    if (isTeamMode && shooter.team && other.team && shooter.team === other.team) {
      continue;
    }
    const dx = other.x - shooter.x;
    const dz = other.z - shooter.z;
    const dSq = dx * dx + dz * dz;
    if (dSq > maxRangeSq || dSq < 0.01) continue;

    const d = Math.sqrt(dSq);
    const cosAngle = (dx * fwdX + dz * fwdZ) / d;
    // Generous wide forward cone (~±87 degrees) for effortless 1-tap mobile combat
    if (cosAngle < 0.05) continue;

    const score = d * (1.2 - cosAngle * 0.45);
    if (score < bestScore) {
      bestScore = score;
      best = other;
    }
  }
  return best;
}

export class WeaponManager {
  private scene: THREE.Scene;
  private effects: EffectsManager;
  private projectiles: ProjectileEntity[] = [];
  private nextId = 0;

  // Shared reusable geometries & materials (zero per-shot allocation)
  private missileBodyGeo: THREE.CylinderGeometry;
  private missileTipGeo: THREE.ConeGeometry;
  private fireOrbGeo: THREE.DodecahedronGeometry;
  private waterOrbGeo: THREE.SphereGeometry;
  private iceShardGeo: THREE.OctahedronGeometry;
  private megaBodyGeo: THREE.CylinderGeometry;
  private megaTipGeo: THREE.ConeGeometry;

  private missileBodyMat: THREE.MeshStandardMaterial;
  private missileTipMat: THREE.MeshStandardMaterial;
  private fireMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.MeshStandardMaterial;
  private iceMat: THREE.MeshStandardMaterial;
  private megaBodyMat: THREE.MeshStandardMaterial;
  private megaTipMat: THREE.MeshStandardMaterial;
  private lockReticle: THREE.Mesh;
  // Reusable projectile mesh pools (zero runtime allocation during firefights!)
  private meshPools: Record<'missile' | 'fire' | 'water' | 'ice' | 'mega', THREE.Object3D[]> = {
    missile: [],
    fire: [],
    water: [],
    ice: [],
    mega: [],
  };

  constructor(scene: THREE.Scene, effects: EffectsManager) {
    this.scene = scene;
    this.effects = effects;

    this.missileBodyGeo = new THREE.CylinderGeometry(0.18, 0.2, 1.25, 14);
    this.missileBodyGeo.rotateX(Math.PI / 2);
    this.missileTipGeo = new THREE.ConeGeometry(0.22, 0.5, 14);
    this.missileTipGeo.rotateX(Math.PI / 2);

    this.fireOrbGeo = new THREE.DodecahedronGeometry(0.55, 1);
    this.waterOrbGeo = new THREE.SphereGeometry(0.52, 8, 8);
    this.iceShardGeo = new THREE.OctahedronGeometry(0.45, 0);

    this.megaBodyGeo = new THREE.CylinderGeometry(0.36, 0.4, 2.0, 10);
    this.megaBodyGeo.rotateX(Math.PI / 2);
    this.megaTipGeo = new THREE.ConeGeometry(0.42, 0.8, 10);
    this.megaTipGeo.rotateX(Math.PI / 2);

    this.missileBodyMat = new THREE.MeshStandardMaterial({
      color: 0xd9e1ea,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.35,
    });
    this.missileTipMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.4,
    });
    this.fireMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: 0xea580c,
      emissiveIntensity: 1.4,
      roughness: 0.22,
    });
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.85,
      roughness: 0.08,
      metalness: 0.28,
    });
    this.iceMat = new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: 0x0891b2,
      emissiveIntensity: 0.3,
      roughness: 0.1,
      metalness: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    this.megaBodyMat = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      roughness: 0.24,
      metalness: 0.92,
      envMapIntensity: 1.4,
    });
    this.megaTipMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.75,
      roughness: 0.24,
      metalness: 0.4,
    });

    // Single reusable lightweight 3D lock-on diamond bracket
    const lockGeo = new THREE.RingGeometry(1.9, 2.35, 4);
    lockGeo.rotateX(-Math.PI / 2);
    const lockMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.lockReticle = new THREE.Mesh(lockGeo, lockMat);
    this.lockReticle.visible = false;
    this.scene.add(this.lockReticle);

    // Pre-allocate pooled bullet/missile meshes so firing causes ZERO GC/shader hitch
    const counts: Array<['missile' | 'fire' | 'water' | 'ice' | 'mega', number]> = [
      ['missile', 16],
      ['fire', 8],
      ['water', 8],
      ['ice', 8],
      ['mega', 4],
    ];
    for (const [kind, count] of counts) {
      for (let i = 0; i < count; i++) {
        const obj = this.buildProjectileMesh(kind);
        obj.visible = false;
        this.scene.add(obj);
        this.meshPools[kind].push(obj);
      }
    }
  }

  private buildProjectileMesh(kind: 'missile' | 'fire' | 'water' | 'ice' | 'mega'): THREE.Object3D {
    if (kind === 'missile') {
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.missileBodyGeo, this.missileBodyMat);
      const tip = new THREE.Mesh(this.missileTipGeo, this.missileTipMat);
      tip.position.z = 0.85;
      // Glowing additive thruster tail flame (zero PointLight cost!)
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.19, 0.85, 8).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0xffb347,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      flame.position.z = -1.02;
      group.add(body, tip, flame);
      return group;
    }
    if (kind === 'fire') {
      return new THREE.Mesh(this.fireOrbGeo, this.fireMat);
    }
    if (kind === 'water') {
      const mesh = new THREE.Mesh(this.waterOrbGeo, this.waterMat);
      mesh.scale.set(1.3, 0.85, 1.5);
      return mesh;
    }
    if (kind === 'ice') {
      const mesh = new THREE.Mesh(this.iceShardGeo, this.iceMat);
      mesh.scale.set(0.6, 0.6, 1.8);
      return mesh;
    }
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.megaBodyGeo, this.megaBodyMat);
    const tip = new THREE.Mesh(this.megaTipGeo, this.megaTipMat);
    tip.position.z = 1.35;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 1.55, 8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xff8c24,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flame.position.z = -1.72;
    group.add(body, tip, flame);
    return group;
  }

  private acquireMesh(kind: 'missile' | 'fire' | 'water' | 'ice' | 'mega'): THREE.Object3D {
    const pool = this.meshPools[kind];
    if (pool.length > 0) {
      const obj = pool.pop()!;
      obj.visible = true;
      return obj;
    }
    const obj = this.buildProjectileMesh(kind);
    this.scene.add(obj);
    return obj;
  }

  private releaseMesh(kind: 'missile' | 'fire' | 'water' | 'ice' | 'mega', obj: THREE.Object3D): void {
    obj.visible = false;
    this.meshPools[kind].push(obj);
  }

  public updateLockReticle(target: KartEntity | null, timeSec: number): void {
    if (!target || !target.alive) {
      this.lockReticle.visible = false;
      return;
    }
    this.lockReticle.visible = true;
    this.lockReticle.position.set(target.x, target.groundY + 0.38, target.z);
    const pulse = 1 + Math.sin(timeSec * 12) * 0.12;
    this.lockReticle.scale.setScalar(pulse);
    this.lockReticle.rotation.z = timeSec * 2.5;
  }

  public tryFire(
    kart: KartEntity,
    spreadRad: number,
    allKarts: KartEntity[],
    onImmediateHits?: (hits: HitEvent[]) => void,
    lockedTargetId?: string
  ): boolean {
    if (!kart.alive || !kart.weapon || kart.fireCooldown > 0) return false;

    const weapon = kart.weapon;
    const fireHeading = kart.heading + spreadRad;
    const fwdX = Math.sin(fireHeading);
    const fwdZ = Math.cos(fireHeading);
    const spawnX = kart.x + Math.sin(kart.heading) * 2.3;
    const spawnZ = kart.z + Math.cos(kart.heading) * 2.3;
    const spawnY = kart.groundY + 1.15;

    if (weapon.type === 'thunder') {
      this.effects.spawnThunderWave(kart.x, kart.groundY, kart.z, THUNDER_RADIUS);
      const hits: HitEvent[] = [];
      const rSq = THUNDER_RADIUS * THUNDER_RADIUS;
      for (const other of allKarts) {
        if (!other.alive || other.id === kart.id) continue;
        const dx = other.x - kart.x;
        const dz = other.z - kart.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= rSq) {
          const d = Math.sqrt(dSq) || 0.01;
          hits.push({
            targetId: other.id,
            attackerId: kart.id,
            damage: THUNDER_DAMAGE,
            weapon: 'thunder',
            knockX: (dx / d) * THUNDER_KNOCK,
            knockZ: (dz / d) * THUNDER_KNOCK,
            impactX: other.x,
            impactY: other.groundY + 1.0,
            impactZ: other.z,
            explode: false,
            isCrit: true,
            slowDuration: THUNDER_SLOW_DURATION,
          });
        }
      }
      if (hits.length > 0) onImmediateHits?.(hits);
      kart.fireCooldown = THUNDER_COOLDOWN;
      weapon.ammo -= 1;
    } else if (weapon.type === 'missile') {
      const group = this.acquireMesh('missile');
      group.position.set(spawnX, spawnY, spawnZ);
      group.rotation.y = fireHeading;

      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'missile',
        ownerId: kart.id,
        targetId: lockedTargetId,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * MISSILE_SPEED,
        vz: fwdZ * MISSILE_SPEED,
        damage: MISSILE_DAMAGE,
        splashRadius: MISSILE_SPLASH,
        knockback: MISSILE_KNOCK,
        slowDuration: 0,
        burnDuration: 0,
        life: MISSILE_LIFETIME,
        trailTimer: 0,
        mesh: group,
      });
      kart.fireCooldown = MISSILE_COOLDOWN;
      return true; // unlimited ammo
    } else if (weapon.type === 'fire') {
      const mesh = this.acquireMesh('fire');
      mesh.position.set(spawnX, spawnY, spawnZ);
      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'fire',
        ownerId: kart.id,
        targetId: lockedTargetId,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * FIRE_SPEED,
        vz: fwdZ * FIRE_SPEED,
        damage: FIRE_DAMAGE,
        splashRadius: FIRE_SPLASH,
        knockback: FIRE_KNOCK,
        slowDuration: 0,
        burnDuration: FIRE_BURN_DURATION,
        life: FIRE_LIFETIME,
        trailTimer: 0,
        mesh,
      });
      kart.fireCooldown = FIRE_COOLDOWN;
      weapon.ammo -= 1;
    } else if (weapon.type === 'water') {
      const mesh = this.acquireMesh('water');
      mesh.position.set(spawnX, spawnY, spawnZ);
      mesh.rotation.y = fireHeading;
      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'water',
        ownerId: kart.id,
        targetId: lockedTargetId,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * WATER_SPEED,
        vz: fwdZ * WATER_SPEED,
        damage: WATER_DAMAGE,
        splashRadius: WATER_SPLASH,
        knockback: WATER_KNOCK,
        slowDuration: WATER_SLOW_DURATION,
        burnDuration: 0,
        life: WATER_LIFETIME,
        trailTimer: 0,
        mesh,
      });
      kart.fireCooldown = WATER_COOLDOWN;
      weapon.ammo -= 1;
    } else if (weapon.type === 'ice') {
      const mesh = this.acquireMesh('ice');
      mesh.position.set(spawnX, spawnY, spawnZ);
      mesh.rotation.y = fireHeading;
      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'ice',
        ownerId: kart.id,
        targetId: lockedTargetId,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * ICE_SPEED,
        vz: fwdZ * ICE_SPEED,
        damage: ICE_DAMAGE,
        splashRadius: ICE_SPLASH,
        knockback: ICE_KNOCK,
        slowDuration: ICE_FREEZE_DURATION,
        burnDuration: 0,
        life: ICE_LIFETIME,
        trailTimer: 0,
        mesh,
      });
      kart.fireCooldown = ICE_COOLDOWN;
      weapon.ammo -= 1;
    } else if (weapon.type === 'mega') {
      const group = this.acquireMesh('mega');
      group.position.set(spawnX, spawnY + 0.15, spawnZ);
      group.rotation.y = fireHeading;
      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'mega',
        ownerId: kart.id,
        targetId: lockedTargetId,
        x: spawnX,
        y: spawnY + 0.15,
        z: spawnZ,
        vx: fwdX * MEGA_SPEED,
        vz: fwdZ * MEGA_SPEED,
        damage: MEGA_DAMAGE,
        splashRadius: MEGA_SPLASH,
        knockback: MEGA_KNOCK,
        slowDuration: 0,
        burnDuration: 0,
        life: MEGA_LIFETIME,
        trailTimer: 0,
        mesh: group,
      });
      kart.fireCooldown = MEGA_COOLDOWN;
      weapon.ammo -= 1;
    }

    if (weapon.ammo <= 0) {
      kart.weapon = createStarterWeapon();
    }
    return true;
  }

  public update(
    dt: number,
    karts: KartEntity[],
    obstacles: ArenaObstacle[],
    _onDiscBounce?: (evt: DiscBounceEvent) => void
  ): HitEvent[] {
    const hits: HitEvent[] = [];

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;

      // Gentle lead-guided steering toward locked target (dodgeable turn rate)
      if (p.targetId) {
        const target = karts.find(
          (k) => k.id === p.targetId && k.alive && !k.isHidden && k.invulnTimer <= 0 && k.id !== p.ownerId
        );
        if (target) {
          const speed = Math.hypot(p.vx, p.vz) || 50;
          const dist = Math.hypot(target.x - p.x, target.z - p.z);
          const leadT = Math.min(0.45, dist / speed);
          const tx = target.x + Math.sin(target.heading) * target.speed * leadT;
          const tz = target.z + Math.cos(target.heading) * target.speed * leadT;
          const desired = Math.atan2(tx - p.x, tz - p.z);
          const cur = Math.atan2(p.vx, p.vz);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = (p.type === 'mega' ? 3.2 : p.type === 'missile' ? 3.8 : 4.2) * dt;
          const nextAngle = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
          p.vx = Math.sin(nextAngle) * speed;
          p.vz = Math.cos(nextAngle) * speed;
          p.mesh.rotation.y = nextAngle;
          // Smooth cross-elevation vertical tracking (high-to-low & low-to-high bridges)
          const targetY = target.groundY + 1.15;
          p.y = THREE.MathUtils.lerp(p.y, targetY, 1 - Math.exp(-6.5 * dt));
        }
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      if (p.type === 'fire') {
        p.mesh.rotation.x += dt * 8;
        p.mesh.rotation.y += dt * 6;
      }

      // Pooled trail VFX
      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        if (p.type === 'missile' || p.type === 'mega') {
          this.effects.spawnSmoke(p.x, p.y, p.z);
          this.effects.spawnFireTrail(p.x, p.y, p.z);
          p.trailTimer = p.type === 'mega' ? 0.035 : 0.055;
        } else if (p.type === 'fire') {
          this.effects.spawnFireTrail(p.x, p.y, p.z);
          p.trailTimer = 0.045;
        } else if (p.type === 'water') {
          this.effects.spawnWaterTrail(p.x, p.y, p.z);
          p.trailTimer = 0.045;
        } else if (p.type === 'ice') {
          this.effects.spawnIceTrail(p.x, p.y, p.z);
          p.trailTimer = 0.05;
        }
      }

      let detonate = false;
      let directTargetId: string | null = null;

      // Arena walls
      if (Math.abs(p.x) > ARENA_HALF_SIZE - 1 || Math.abs(p.z) > ARENA_HALF_SIZE - 1 || p.life <= 0) {
        detonate = true;
      }

      // Obstacles
      if (!detonate) {
        for (const obs of obstacles) {
          if (Math.abs(p.x - obs.x) < obs.halfW + 0.5 && Math.abs(p.z - obs.z) < obs.halfD + 0.5) {
            detonate = true;
            break;
          }
        }
      }

      // Hills (prevent clipping under peaks)
      if (!detonate) {
        for (const hill of ARENA_HILLS) {
          const d = Math.hypot(p.x - hill.x, p.z - hill.z);
          if (d < hill.sigma * 0.85 && p.y < hill.height * 0.4) {
            detonate = true;
            break;
          }
        }
      }

      // Direct kart hit
      if (!detonate) {
        for (const k of karts) {
          if (!k.alive || k.id === p.ownerId) continue;
          const dist = Math.hypot(p.x - k.x, p.z - k.z);
          if (dist < HIT_RADIUS) {
            detonate = true;
            directTargetId = k.id;
            break;
          }
        }
      }

      if (detonate) {
        if (p.type === 'fire') {
          this.effects.spawnFireBurst(p.x, p.y, p.z);
        } else if (p.type === 'water') {
          this.effects.spawnWaterBurst(p.x, p.y, p.z);
        } else if (p.type === 'ice') {
          this.effects.spawnIceShatter(p.x, p.y, p.z);
        } else if (p.type === 'mega') {
          this.effects.spawnMegaExplosion(p.x, p.y, p.z, p.splashRadius);
        } else {
          this.effects.spawnExplosion(p.x, p.y, p.z, 0.85);
        }

        const rSq = p.splashRadius * p.splashRadius;
        for (const k of karts) {
          if (!k.alive || k.id === p.ownerId) continue;
          const dx = k.x - p.x;
          const dz = k.z - p.z;
          const dSq = dx * dx + dz * dz;
          if (k.id === directTargetId || dSq <= rSq) {
            const d = Math.sqrt(dSq) || 0.01;
            const falloff = k.id === directTargetId ? 1 : Math.max(0.45, 1 - d / (p.splashRadius * 1.25));
            hits.push({
              targetId: k.id,
              attackerId: p.ownerId,
              damage: Math.round(p.damage * falloff),
              weapon: p.type,
              knockX: (dx / d) * p.knockback * falloff,
              knockZ: (dz / d) * p.knockback * falloff,
              impactX: k.x,
              impactY: k.groundY + 1.0,
              impactZ: k.z,
              explode: p.type === 'mega' || p.type === 'fire',
              isCrit: p.type === 'mega' || p.type === 'fire',
              slowDuration: p.slowDuration > 0 ? p.slowDuration : undefined,
              burnDuration: p.burnDuration > 0 ? p.burnDuration : undefined,
            });
          }
        }

        this.releaseMesh(p.type, p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    return hits;
  }

  public clear(): void {
    for (const p of this.projectiles) {
      this.releaseMesh(p.type, p.mesh);
    }
    this.projectiles = [];
  }

  public dispose(): void {
    this.clear();
    for (const pool of Object.values(this.meshPools)) {
      for (const obj of pool) {
        this.scene.remove(obj);
      }
      pool.length = 0;
    }
    this.missileBodyGeo.dispose();
    this.missileTipGeo.dispose();
    this.fireOrbGeo.dispose();
    this.waterOrbGeo.dispose();
    this.iceShardGeo.dispose();
    this.megaBodyGeo.dispose();
    this.megaTipGeo.dispose();
    this.missileBodyMat.dispose();
    this.missileTipMat.dispose();
    this.fireMat.dispose();
    this.waterMat.dispose();
    this.iceMat.dispose();
    this.megaBodyMat.dispose();
    this.megaTipMat.dispose();
    this.scene.remove(this.lockReticle);
    this.lockReticle.geometry.dispose();
    (this.lockReticle.material as THREE.Material).dispose();
  }
}
