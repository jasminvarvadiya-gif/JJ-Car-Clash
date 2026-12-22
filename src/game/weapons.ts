import * as THREE from 'three';
import { ARENA_HALF_SIZE, KART_RADIUS, type ArenaObstacle, type KartEntity } from './kart';
import type { EffectsManager } from './effects';
import { ARENA_HILLS } from './environment';

export type WeaponType =
  | 'rocket'
  | 'mg'
  | 'mine'
  | 'shield'
  | 'homing'
  | 'emp'
  | 'disc'
  | 'spread';

export interface WeaponState {
  type: WeaponType;
  label: string;
  ammo: number;
  maxAmmo: number;
}

export interface ProjectileEntity {
  id: string;
  type: 'rocket' | 'bullet' | 'homing' | 'disc' | 'pellet';
  ownerId: string;
  targetId?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  life: number;
  smokeTimer: number;
  bouncesLeft?: number;
  hitCooldown?: Map<string, number>;
  mesh: THREE.Object3D;
}

export interface MineEntity {
  id: string;
  ownerId: string;
  x: number;
  z: number;
  damage: number;
  life: number;
  blinkPhase: number;
  mesh: THREE.Group;
  beacon: THREE.Mesh;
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
}

export interface DiscBounceEvent {
  x: number;
  z: number;
}

const ROCKET_SPEED = 56;
const ROCKET_DAMAGE = 60;
const ROCKET_LIFETIME = 3.2;
const ROCKET_HIT_RADIUS = KART_RADIUS + 0.85;
const ROCKET_SPLASH_RADIUS = 5.5;
const ROCKET_KNOCKBACK = 26;

const MG_SPEED = 88;
const MG_DAMAGE = 12;
const MG_COOLDOWN = 0.11;
const MG_LIFETIME = 1.4;
const MG_HIT_RADIUS = KART_RADIUS + 0.45;
const MG_AMMO = 15;

const MINE_DAMAGE = 70;
const MINE_LIFETIME = 15.0;
const MINE_TRIGGER_RADIUS = KART_RADIUS + 1.05;
const MINE_KNOCKBACK = 30;

export const SHIELD_DURATION = 5.0;

// Homing Missile constants
const HOMING_SPEED = 48;
const HOMING_DAMAGE = 50;
const HOMING_LIFETIME = 4.2;
const HOMING_TURN_RATE = 4.4;
const HOMING_LOCK_RANGE = 68;
const HOMING_HIT_RADIUS = KART_RADIUS + 0.9;
const HOMING_KNOCKBACK = 22;

// EMP Shockwave constants
export const EMP_RADIUS = 14.0;
const EMP_DAMAGE = 35;
const EMP_KNOCKBACK = 32;
const EMP_SLOW_DURATION = 2.0;

// Bouncing Energy Disc constants
const DISC_SPEED = 46;
const DISC_DAMAGE = 45;
const DISC_MAX_BOUNCES = 3;
const DISC_LIFETIME = 6.0;
const DISC_HIT_RADIUS = KART_RADIUS + 1.05;

// Triple-Spread Shot (Shotgun Burst) constants
const SPREAD_PELLETS = 5;
const SPREAD_SPEED = 74;
const SPREAD_DAMAGE = 20;
const SPREAD_AMMO = 2;
const SPREAD_COOLDOWN = 0.42;
const SPREAD_LIFETIME = 0.9;
const SPREAD_HIT_RADIUS = KART_RADIUS + 0.5;
const SPREAD_ARC_RAD = 0.34;

export function rollRandomWeapon(): WeaponState {
  const pool: WeaponState[] = [
    { type: 'rocket', label: 'Rocket', ammo: 1, maxAmmo: 1 },
    { type: 'mg', label: 'Machine Gun', ammo: MG_AMMO, maxAmmo: MG_AMMO },
    { type: 'mine', label: 'Land Mine', ammo: 1, maxAmmo: 1 },
    { type: 'shield', label: 'Shield', ammo: 1, maxAmmo: 1 },
    { type: 'homing', label: 'Homing Missile', ammo: 1, maxAmmo: 1 },
    { type: 'emp', label: 'EMP Wave', ammo: 1, maxAmmo: 1 },
    { type: 'disc', label: 'Energy Disc', ammo: 1, maxAmmo: 1 },
    { type: 'spread', label: 'Spread Shot', ammo: SPREAD_AMMO, maxAmmo: SPREAD_AMMO },
  ];
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Finds nearest visible (non-hidden) enemy kart within lock-on range.
 */
export function findHomingTarget(
  shooter: KartEntity,
  karts: KartEntity[],
  maxRange = HOMING_LOCK_RANGE
): KartEntity | null {
  let best: KartEntity | null = null;
  let bestDistSq = maxRange * maxRange;
  for (const other of karts) {
    if (!other.alive || other.id === shooter.id || other.isHidden || other.invulnTimer > 0) {
      continue;
    }
    const dx = other.x - shooter.x;
    const dz = other.z - shooter.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = other;
    }
  }
  return best;
}

export class WeaponManager {
  private scene: THREE.Scene;
  private effects: EffectsManager;
  private projectiles: ProjectileEntity[] = [];
  private mines: MineEntity[] = [];
  private nextId = 0;

  // Shared lightweight geometries & materials
  private rocketBodyGeo: THREE.CylinderGeometry;
  private rocketTipGeo: THREE.ConeGeometry;
  private rocketBodyMat: THREE.MeshStandardMaterial;
  private rocketTipMat: THREE.MeshBasicMaterial;
  private homingBodyMat: THREE.MeshStandardMaterial;
  private homingTipMat: THREE.MeshBasicMaterial;
  private bulletGeo: THREE.BoxGeometry;
  private bulletMat: THREE.MeshBasicMaterial;
  private pelletGeo: THREE.SphereGeometry;
  private pelletMat: THREE.MeshBasicMaterial;
  private discGeo: THREE.CylinderGeometry;
  private discMat: THREE.MeshStandardMaterial;
  private discRimGeo: THREE.TorusGeometry;
  private discRimMat: THREE.MeshBasicMaterial;
  private mineBaseGeo: THREE.CylinderGeometry;
  private mineBaseMat: THREE.MeshStandardMaterial;
  private mineBeaconGeo: THREE.SphereGeometry;
  private mineBeaconOnMat: THREE.MeshBasicMaterial;
  private mineBeaconOffMat: THREE.MeshBasicMaterial;

  // 3D Lock-on Reticle ring shown around targeted enemy when player holds Homing Missile
  private lockReticle: THREE.Mesh;

  constructor(scene: THREE.Scene, effects: EffectsManager) {
    this.scene = scene;
    this.effects = effects;

    this.rocketBodyGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.35, 8);
    this.rocketBodyGeo.rotateX(Math.PI / 2);
    this.rocketTipGeo = new THREE.ConeGeometry(0.26, 0.55, 8);
    this.rocketTipGeo.rotateX(Math.PI / 2);
    this.rocketBodyMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xef4444,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    this.rocketTipMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

    // Magenta/purple glowing Homing Missile materials
    this.homingBodyMat = new THREE.MeshStandardMaterial({
      color: 0xf5d0fe,
      emissive: 0xc026d3,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    this.homingTipMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });

    this.bulletGeo = new THREE.BoxGeometry(0.22, 0.22, 1.15);
    this.bulletMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });

    this.pelletGeo = new THREE.SphereGeometry(0.26, 7, 6);
    this.pelletMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

    // Neon-orange spinning Energy Disc / Sawblade
    this.discGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.2, 16);
    this.discMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.65,
    });
    this.discRimGeo = new THREE.TorusGeometry(1.16, 0.12, 6, 16);
    this.discRimGeo.rotateX(Math.PI / 2);
    this.discRimMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

    this.mineBaseGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.34, 12);
    this.mineBaseMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.35,
    });
    this.mineBeaconGeo = new THREE.SphereGeometry(0.32, 8, 8);
    this.mineBeaconOnMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.mineBeaconOffMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });

    const reticleGeo = new THREE.RingGeometry(2.35, 2.85, 24);
    reticleGeo.rotateX(-Math.PI / 2);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.lockReticle = new THREE.Mesh(reticleGeo, reticleMat);
    this.lockReticle.visible = false;
    this.scene.add(this.lockReticle);
  }

  public updateLockReticle(target: KartEntity | null, time: number): void {
    if (!target || !target.alive) {
      this.lockReticle.visible = false;
      return;
    }
    this.lockReticle.visible = true;
    this.lockReticle.position.set(target.x, target.groundY + 0.28, target.z);
    const pulse = 0.94 + Math.sin(time * 10) * 0.12;
    this.lockReticle.scale.setScalar(pulse);
    this.lockReticle.rotation.z = time * 2.5;
  }

  public tryFire(
    kart: KartEntity,
    spreadAngle = 0,
    allKarts: KartEntity[] = [],
    onImmediateHits?: (hits: HitEvent[]) => void
  ): boolean {
    if (!kart.alive || !kart.weapon || kart.fireCooldown > 0) return false;

    const weapon = kart.weapon;
    const fireHeading = kart.heading + spreadAngle;
    const fwdX = Math.sin(fireHeading);
    const fwdZ = Math.cos(fireHeading);

    if (weapon.type === 'rocket') {
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.rocketBodyGeo, this.rocketBodyMat);
      const tip = new THREE.Mesh(this.rocketTipGeo, this.rocketTipMat);
      tip.position.z = 0.92;
      group.add(body, tip);
      const spawnX = kart.x + Math.sin(kart.heading) * 2.3;
      const spawnZ = kart.z + Math.cos(kart.heading) * 2.3;
      const spawnY = kart.groundY + 1.15;
      group.position.set(spawnX, spawnY, spawnZ);
      group.rotation.y = fireHeading;
      this.scene.add(group);

      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'rocket',
        ownerId: kart.id,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * ROCKET_SPEED,
        vz: fwdZ * ROCKET_SPEED,
        damage: ROCKET_DAMAGE,
        life: ROCKET_LIFETIME,
        smokeTimer: 0,
        mesh: group,
      });

      kart.fireCooldown = 0.4;
      weapon.ammo -= 1;
    } else if (weapon.type === 'homing') {
      const target = findHomingTarget(kart, allKarts);
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.rocketBodyGeo, this.homingBodyMat);
      const tip = new THREE.Mesh(this.rocketTipGeo, this.homingTipMat);
      tip.position.z = 0.92;
      group.add(body, tip);
      const spawnX = kart.x + Math.sin(kart.heading) * 2.4;
      const spawnZ = kart.z + Math.cos(kart.heading) * 2.4;
      const spawnY = kart.groundY + 1.25;
      group.position.set(spawnX, spawnY, spawnZ);
      group.rotation.y = fireHeading;
      this.scene.add(group);

      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'homing',
        ownerId: kart.id,
        targetId: target?.id,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * HOMING_SPEED,
        vz: fwdZ * HOMING_SPEED,
        damage: HOMING_DAMAGE,
        life: HOMING_LIFETIME,
        smokeTimer: 0,
        mesh: group,
      });

      kart.fireCooldown = 0.42;
      weapon.ammo -= 1;
    } else if (weapon.type === 'emp') {
      // Expanding cyan/electric shockwave radiating outward from kart
      this.effects.spawnEmpWave(kart.x, kart.groundY, kart.z, EMP_RADIUS);
      const empHits: HitEvent[] = [];
      const rSq = EMP_RADIUS * EMP_RADIUS;
      for (const other of allKarts) {
        if (!other.alive || other.id === kart.id) continue;
        const dx = other.x - kart.x;
        const dz = other.z - kart.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= rSq) {
          const d = Math.sqrt(dSq) || 0.01;
          empHits.push({
            targetId: other.id,
            attackerId: kart.id,
            damage: EMP_DAMAGE,
            weapon: 'emp',
            knockX: (dx / d) * EMP_KNOCKBACK,
            knockZ: (dz / d) * EMP_KNOCKBACK,
            impactX: other.x,
            impactY: other.groundY + 1.0,
            impactZ: other.z,
            explode: false,
            isCrit: false,
            slowDuration: EMP_SLOW_DURATION,
          });
        }
      }
      if (empHits.length > 0) {
        onImmediateHits?.(empHits);
      }
      kart.fireCooldown = 0.4;
      weapon.ammo -= 1;
    } else if (weapon.type === 'disc') {
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.discGeo, this.discMat);
      const rim = new THREE.Mesh(this.discRimGeo, this.discRimMat);
      group.add(body, rim);
      const spawnX = kart.x + Math.sin(kart.heading) * 2.5;
      const spawnZ = kart.z + Math.cos(kart.heading) * 2.5;
      const spawnY = kart.groundY + 1.0;
      group.position.set(spawnX, spawnY, spawnZ);
      this.scene.add(group);

      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'disc',
        ownerId: kart.id,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * DISC_SPEED,
        vz: fwdZ * DISC_SPEED,
        damage: DISC_DAMAGE,
        life: DISC_LIFETIME,
        smokeTimer: 0,
        bouncesLeft: DISC_MAX_BOUNCES,
        hitCooldown: new Map(),
        mesh: group,
      });

      kart.fireCooldown = 0.38;
      weapon.ammo -= 1;
    } else if (weapon.type === 'spread') {
      // Fire 5 fast glowing pellets in a forward cone/fan pattern
      for (let i = 0; i < SPREAD_PELLETS; i++) {
        const offset = (i / (SPREAD_PELLETS - 1) - 0.5) * 2; // -1..1
        const angle = fireHeading + offset * SPREAD_ARC_RAD;
        const pvx = Math.sin(angle) * SPREAD_SPEED;
        const pvz = Math.cos(angle) * SPREAD_SPEED;
        const mesh = new THREE.Mesh(this.pelletGeo, this.pelletMat);
        const spawnX = kart.x + Math.sin(kart.heading) * 2.2;
        const spawnZ = kart.z + Math.cos(kart.heading) * 2.2;
        const spawnY = kart.groundY + 1.1;
        mesh.position.set(spawnX, spawnY, spawnZ);
        this.scene.add(mesh);

        this.projectiles.push({
          id: `proj-${this.nextId++}`,
          type: 'pellet',
          ownerId: kart.id,
          x: spawnX,
          y: spawnY,
          z: spawnZ,
          vx: pvx,
          vz: pvz,
          damage: SPREAD_DAMAGE,
          life: SPREAD_LIFETIME,
          smokeTimer: 99,
          mesh,
        });
      }
      kart.fireCooldown = SPREAD_COOLDOWN;
      weapon.ammo -= 1;
    } else if (weapon.type === 'mg') {
      const mesh = new THREE.Mesh(this.bulletGeo, this.bulletMat);
      const spawnX = kart.x + Math.sin(kart.heading) * 2.1;
      const spawnZ = kart.z + Math.cos(kart.heading) * 2.1;
      const spawnY = kart.groundY + 1.12;
      mesh.position.set(spawnX, spawnY, spawnZ);
      mesh.rotation.y = fireHeading;
      this.scene.add(mesh);

      this.projectiles.push({
        id: `proj-${this.nextId++}`,
        type: 'bullet',
        ownerId: kart.id,
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        vx: fwdX * MG_SPEED,
        vz: fwdZ * MG_SPEED,
        damage: MG_DAMAGE,
        life: MG_LIFETIME,
        smokeTimer: 99,
        mesh,
      });

      kart.fireCooldown = MG_COOLDOWN;
      weapon.ammo -= 1;
    } else if (weapon.type === 'mine') {
      const group = new THREE.Group();
      const base = new THREE.Mesh(this.mineBaseGeo, this.mineBaseMat);
      base.position.y = 0.17;
      base.castShadow = true;
      const beacon = new THREE.Mesh(this.mineBeaconGeo, this.mineBeaconOnMat);
      beacon.position.y = 0.44;
      group.add(base, beacon);

      const spawnX = kart.x - Math.sin(kart.heading) * 2.5;
      const spawnZ = kart.z - Math.cos(kart.heading) * 2.5;
      group.position.set(spawnX, kart.groundY, spawnZ);
      this.scene.add(group);

      this.mines.push({
        id: `mine-${this.nextId++}`,
        ownerId: kart.id,
        x: spawnX,
        z: spawnZ,
        damage: MINE_DAMAGE,
        life: MINE_LIFETIME,
        blinkPhase: 0,
        mesh: group,
        beacon,
      });

      kart.fireCooldown = 0.35;
      weapon.ammo -= 1;
    } else if (weapon.type === 'shield') {
      kart.shieldTimer = Math.max(kart.shieldTimer, SHIELD_DURATION);
      kart.fireCooldown = 0.25;
      weapon.ammo -= 1;
    }

    if (weapon.ammo <= 0) {
      kart.weapon = null;
    }
    return true;
  }

  public update(
    dt: number,
    karts: KartEntity[],
    obstacles: ArenaObstacle[],
    onDiscBounce?: (evt: DiscBounceEvent) => void
  ): HitEvent[] {
    const hits: HitEvent[] = [];

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;

      // Homing Missile steering curve toward visible locked target
      if (p.type === 'homing' && p.targetId) {
        const target = karts.find(
          (k) => k.id === p.targetId && k.alive && !k.isHidden && k.id !== p.ownerId
        );
        if (target) {
          const desiredAngle = Math.atan2(target.x - p.x, target.z - p.z);
          const curAngle = Math.atan2(p.vx, p.vz);
          let diff = desiredAngle - curAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAngle =
            curAngle + Math.max(-HOMING_TURN_RATE * dt, Math.min(HOMING_TURN_RATE * dt, diff));
          p.vx = Math.sin(nextAngle) * HOMING_SPEED;
          p.vz = Math.cos(nextAngle) * HOMING_SPEED;
          p.mesh.rotation.y = nextAngle;
          // Gently track vertical height
          p.y = THREE.MathUtils.lerp(p.y, target.groundY + 1.2, Math.min(1, dt * 6));
        }
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      // Trails & spinning animation
      if (p.type === 'rocket') {
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          p.smokeTimer = 0.032;
          this.effects.spawnSmoke(p.x, p.y, p.z);
        }
      } else if (p.type === 'homing') {
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          p.smokeTimer = 0.025;
          this.effects.spawnHomingTrail(p.x, p.y, p.z);
        }
      } else if (p.type === 'disc') {
        p.mesh.rotation.y += dt * 22;
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          p.smokeTimer = 0.028;
          this.effects.spawnDiscTrail(p.x, p.y, p.z);
        }
        // Decrement per-kart slice cooldown so a disc can't multi-hit on the exact same frame
        if (p.hitCooldown) {
          for (const [kid, cd] of p.hitCooldown.entries()) {
            const nextCd = cd - dt;
            if (nextCd <= 0) p.hitCooldown.delete(kid);
            else p.hitCooldown.set(kid, nextCd);
          }
        }
      }

      let remove = p.life <= 0;
      let exploded = false;
      let directRocketHitId: string | null = null;

      // Wall collision (Energy Disc bounces up to 3 times!)
      if (!remove) {
        const limit = ARENA_HALF_SIZE - 0.35;
        if (p.type === 'disc') {
          let bounced = false;
          if (p.x >= limit && p.vx > 0) {
            p.x = limit;
            p.vx = -p.vx;
            bounced = true;
          } else if (p.x <= -limit && p.vx < 0) {
            p.x = -limit;
            p.vx = -p.vx;
            bounced = true;
          }
          if (p.z >= limit && p.vz > 0) {
            p.z = limit;
            p.vz = -p.vz;
            bounced = true;
          } else if (p.z <= -limit && p.vz < 0) {
            p.z = -limit;
            p.vz = -p.vz;
            bounced = true;
          }

          // Also bounce off the 4 arena hills like giant natural bumpers!
          if (!bounced) {
            for (const hill of ARENA_HILLS) {
              const dx = p.x - hill.x;
              const dz = p.z - hill.z;
              const bounceR = hill.sigma * 0.92;
              const dSq = dx * dx + dz * dz;
              if (dSq < bounceR * bounceR && dSq > 0.01) {
                const d = Math.sqrt(dSq);
                const nx = dx / d;
                const nz = dz / d;
                const dot = p.vx * nx + p.vz * nz;
                if (dot < 0) {
                  p.vx -= 2 * dot * nx;
                  p.vz -= 2 * dot * nz;
                  p.x = hill.x + nx * (bounceR + 0.25);
                  p.z = hill.z + nz * (bounceR + 0.25);
                  bounced = true;
                  break;
                }
              }
            }
          }

          if (bounced) {
            p.bouncesLeft = (p.bouncesLeft ?? 0) - 1;
            onDiscBounce?.({ x: p.x, z: p.z });
            if (p.bouncesLeft < 0) {
              remove = true;
            }
          }
        } else if (Math.abs(p.x) >= limit || Math.abs(p.z) >= limit) {
          remove = true;
          exploded = p.type === 'rocket' || p.type === 'homing';
        }
      }

      // Cover obstacle collision
      if (!remove) {
        for (const obs of obstacles) {
          if (
            p.x >= obs.x - obs.halfW &&
            p.x <= obs.x + obs.halfW &&
            p.z >= obs.z - obs.halfD &&
            p.z <= obs.z + obs.halfD
          ) {
            remove = true;
            exploded = p.type === 'rocket' || p.type === 'homing';
            break;
          }
        }
      }

      // Kart hit collision (STRICT: never damages shooter!)
      if (!remove) {
        const hitR =
          p.type === 'rocket'
            ? ROCKET_HIT_RADIUS
            : p.type === 'homing'
              ? HOMING_HIT_RADIUS
              : p.type === 'disc'
                ? DISC_HIT_RADIUS
                : p.type === 'pellet'
                  ? SPREAD_HIT_RADIUS
                  : MG_HIT_RADIUS;
        const hitRSq = hitR * hitR;

        for (const kart of karts) {
          if (!kart.alive || kart.id === p.ownerId) continue;
          if (p.type === 'disc' && p.hitCooldown?.has(kart.id)) continue;

          const dx = kart.x - p.x;
          const dz = kart.z - p.z;
          if (dx * dx + dz * dz <= hitRSq) {
            if (p.type === 'rocket') {
              remove = true;
              exploded = true;
              directRocketHitId = kart.id;
            } else if (p.type === 'homing') {
              remove = true;
              exploded = true;
              const d = Math.sqrt(dx * dx + dz * dz) || 0.01;
              hits.push({
                targetId: kart.id,
                attackerId: p.ownerId,
                damage: p.damage,
                weapon: 'homing',
                knockX: (dx / d) * HOMING_KNOCKBACK,
                knockZ: (dz / d) * HOMING_KNOCKBACK,
                impactX: p.x,
                impactY: p.y,
                impactZ: p.z,
                explode: true,
                isCrit: false,
              });
            } else if (p.type === 'disc') {
              // Disc slices right through and keeps spinning!
              p.hitCooldown?.set(kart.id, 0.55);
              hits.push({
                targetId: kart.id,
                attackerId: p.ownerId,
                damage: p.damage,
                weapon: 'disc',
                knockX: 0,
                knockZ: 0,
                impactX: p.x,
                impactY: p.y,
                impactZ: p.z,
                explode: false,
                isCrit: false,
              });
            } else {
              remove = true;
              hits.push({
                targetId: kart.id,
                attackerId: p.ownerId,
                damage: p.damage,
                weapon: p.type === 'pellet' ? 'spread' : 'mg',
                knockX: 0,
                knockZ: 0,
                impactX: p.x,
                impactY: p.y,
                impactZ: p.z,
                explode: false,
                isCrit: false,
              });
            }
            if (p.type !== 'disc') break;
          }
        }
      }

      if (exploded) {
        this.effects.spawnExplosion(p.x, Math.max(1.1, p.y), p.z, p.type === 'homing' ? 1.05 : 1.15);
        if (p.type === 'rocket') {
          const splashSq = ROCKET_SPLASH_RADIUS * ROCKET_SPLASH_RADIUS;
          for (const kart of karts) {
            if (!kart.alive || kart.id === p.ownerId) continue;
            const dx = kart.x - p.x;
            const dz = kart.z - p.z;
            const dSq = dx * dx + dz * dz;
            if (dSq <= splashSq) {
              const d = Math.sqrt(dSq) || 0.01;
              const falloff = d < 2.6 ? 1 : 1 - ((d - 2.6) / (ROCKET_SPLASH_RADIUS - 2.6)) * 0.45;
              const isCrit = directRocketHitId === kart.id;
              hits.push({
                targetId: kart.id,
                attackerId: p.ownerId,
                damage: isCrit ? ROCKET_DAMAGE : Math.round(ROCKET_DAMAGE * falloff),
                weapon: 'rocket',
                knockX: (dx / d) * ROCKET_KNOCKBACK * (isCrit ? 1.15 : falloff),
                knockZ: (dz / d) * ROCKET_KNOCKBACK * (isCrit ? 1.15 : falloff),
                impactX: p.x,
                impactY: p.y,
                impactZ: p.z,
                explode: true,
                isCrit,
              });
            }
          }
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update land mines
    const trigSq = MINE_TRIGGER_RADIUS * MINE_TRIGGER_RADIUS;
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.scene.remove(m.mesh);
        this.mines.splice(i, 1);
        continue;
      }

      const blinkRate = m.life < 3.5 ? 16 : 6;
      m.blinkPhase += dt * blinkRate;
      const on = Math.sin(m.blinkPhase) > 0;
      m.beacon.material = on ? this.mineBeaconOnMat : this.mineBeaconOffMat;

      let triggered = false;
      for (const kart of karts) {
        if (!kart.alive || kart.id === m.ownerId) continue;
        const dx = kart.x - m.x;
        const dz = kart.z - m.z;
        if (dx * dx + dz * dz <= trigSq) {
          triggered = true;
          const d = Math.sqrt(dx * dx + dz * dz) || 0.01;
          hits.push({
            targetId: kart.id,
            attackerId: m.ownerId,
            damage: m.damage,
            weapon: 'mine',
            knockX: (dx / d) * MINE_KNOCKBACK,
            knockZ: (dz / d) * MINE_KNOCKBACK,
            impactX: m.x,
            impactY: kart.groundY + 0.8,
            impactZ: m.z,
            explode: true,
            isCrit: false,
          });
          break;
        }
      }

      if (triggered) {
        this.effects.spawnExplosion(m.x, 0.9, m.z, 1.3);
        this.scene.remove(m.mesh);
        this.mines.splice(i, 1);
      }
    }

    return hits;
  }

  public clear(): void {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
    for (const m of this.mines) {
      this.scene.remove(m.mesh);
    }
    this.mines = [];
    this.lockReticle.visible = false;
  }

  public dispose(): void {
    this.clear();
    this.scene.remove(this.lockReticle);
    this.lockReticle.geometry.dispose();
    (this.lockReticle.material as THREE.Material).dispose();
    this.rocketBodyGeo.dispose();
    this.rocketTipGeo.dispose();
    this.rocketBodyMat.dispose();
    this.rocketTipMat.dispose();
    this.homingBodyMat.dispose();
    this.homingTipMat.dispose();
    this.bulletGeo.dispose();
    this.bulletMat.dispose();
    this.pelletGeo.dispose();
    this.pelletMat.dispose();
    this.discGeo.dispose();
    this.discMat.dispose();
    this.discRimGeo.dispose();
    this.discRimMat.dispose();
    this.mineBaseGeo.dispose();
    this.mineBaseMat.dispose();
    this.mineBeaconGeo.dispose();
    this.mineBeaconOnMat.dispose();
    this.mineBeaconOffMat.dispose();
  }
}
