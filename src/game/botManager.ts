import { ARENA_HALF_SIZE, type ArenaObstacle, type KartEntity, type KartInput } from './kart';
import type { HealthBox, MysteryBox } from './pickups';

export const MAX_PLAYERS = 10;

export type BotDifficultyTier = 'easy' | 'medium' | 'hard';

export function getBotDifficultyForKills(kills: number): BotDifficultyTier {
  if (kills >= 5) return 'hard';
  if (kills >= 2) return 'medium';
  return 'easy';
}

export type LobbyRole = 'real' | 'bot';

export interface LobbyParticipant {
  id: string;
  name: string;
  role: LobbyRole;
  color: number;
  isLocal?: boolean;
}

export interface LobbySnapshot {
  maxPlayers: number;
  realCount: number;
  botCount: number;
  totalCount: number;
  backfillEnabled: boolean;
  participants: LobbyParticipant[];
}

export interface BotAgent {
  id: string;
  name: string;
  color: number;
  targetX: number;
  targetZ: number;
  waypointTimer: number;
  stuckTimer: number;
  reverseTimer: number;
  lastX: number;
  lastZ: number;
  driftTimer: number;
  aiFireDelay: number;
}

export interface BotManagerHooks {
  onBotAdded?: (bot: BotAgent) => void;
  onBotRemoved?: (botId: string) => void;
  onLobbyChanged?: (snapshot: LobbySnapshot) => void;
}

const BOT_NAMES = [
  'Rohan_OP',
  'AaravX',
  'DriftKing',
  'Karan99',
  'NitroVibe',
  'ZoyaRace',
  'BoostRex',
  'PixelRider',
  'VortexIN',
  'BlazeKart',
];

const BOT_COLORS = [
  0xef4444, // red
  0xec4899, // pink
  0xa855f7, // purple
  0xf59e0b, // amber
  0x14b8a6, // teal
  0x84cc16, // lime
  0x6366f1, // indigo
  0xf97316, // orange
  0x06b6d4, // cyan
  0x10b981, // emerald
];

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class BotManager {
  public maxPlayers = MAX_PLAYERS;
  private realPlayers = new Map<string, LobbyParticipant>();
  private bots = new Map<string, BotAgent>();
  private nextBotIndex = 0;
  private backfillEnabled = true;
  private hooks: BotManagerHooks;

  constructor(hooks: BotManagerHooks = {}) {
    this.hooks = hooks;
  }

  /**
   * Enables (Quick Play / Solo) or completely disables (Private Friend Room)
   * dynamic AI bot backfill. When disabled, botCount is strictly 0.
   */
  public setBackfillEnabled(enabled: boolean): void {
    if (this.backfillEnabled === enabled) {
      this.hooks.onLobbyChanged?.(this.getLobbySnapshot());
      return;
    }
    this.backfillEnabled = enabled;
    this.syncLobbyBots();
  }

  public isBackfillEnabled(): boolean {
    return this.backfillEnabled;
  }

  public setMaxPlayers(max: number): void {
    const next = Math.max(2, Math.min(10, max));
    if (this.maxPlayers === next) return;
    this.maxPlayers = next;
    this.syncLobbyBots();
  }

  public updateRealPlayer(id: string, patch: Partial<Pick<LobbyParticipant, 'name' | 'color'>>): void {
    const p = this.realPlayers.get(id);
    if (!p) return;
    if (patch.name !== undefined) p.name = patch.name;
    if (patch.color !== undefined) p.color = patch.color;
    this.hooks.onLobbyChanged?.(this.getLobbySnapshot());
  }

  /**
   * Placeholder multiplayer hook: call when a real human player connects
   * (e.g., from PeerJS or Colyseus room.onJoin).
   */
  public onPlayerJoin(
    id: string,
    name = `Player ${this.realPlayers.size + 1}`,
    color = 0x22d3ee,
    isLocal = false
  ): void {
    if (this.realPlayers.has(id)) return;
    if (this.realPlayers.size >= this.maxPlayers) return;

    this.realPlayers.set(id, {
      id,
      name,
      role: 'real',
      color,
      isLocal,
    });

    this.syncLobbyBots();
  }

  /**
   * Placeholder multiplayer hook: call when a real human player disconnects
   * (e.g., from PeerJS or Colyseus room.onLeave).
   */
  public onPlayerLeave(id: string): void {
    if (!this.realPlayers.delete(id)) return;
    this.syncLobbyBots();
  }

  /**
   * Core backfill formula:
   *   Solo/Quick Play: targetBots = Math.max(0, MAX_PLAYERS - realPlayers.length)
   *   Private Friend Room: targetBots = 0 (strictly zero AI bots!)
   */
  public syncLobbyBots(): void {
    const targetBots = this.backfillEnabled
      ? Math.max(0, this.maxPlayers - this.realPlayers.size)
      : 0;

    while (this.bots.size < targetBots) {
      const idx = this.nextBotIndex++;
      const botId = `bot-${idx}`;
      const bot: BotAgent = {
        id: botId,
        name: BOT_NAMES[idx % BOT_NAMES.length],
        color: BOT_COLORS[idx % BOT_COLORS.length],
        ...this.pickWaypoint(),
        waypointTimer: 2.5 + Math.random() * 3.5,
        stuckTimer: 0,
        reverseTimer: 0,
        lastX: 0,
        lastZ: 0,
        driftTimer: 0,
        aiFireDelay: 0.5 + Math.random() * 0.7,
      };
      this.bots.set(botId, bot);
      this.hooks.onBotAdded?.(bot);
    }

    while (this.bots.size > targetBots) {
      const lastKey = Array.from(this.bots.keys()).pop();
      if (!lastKey) break;
      this.bots.delete(lastKey);
      this.hooks.onBotRemoved?.(lastKey);
    }

    this.hooks.onLobbyChanged?.(this.getLobbySnapshot());
  }

  public getBots(): BotAgent[] {
    return Array.from(this.bots.values());
  }

  public getBot(id: string): BotAgent | undefined {
    return this.bots.get(id);
  }

  public getLobbySnapshot(): LobbySnapshot {
    const realList = Array.from(this.realPlayers.values());
    const botList: LobbyParticipant[] = Array.from(this.bots.values()).map((b) => ({
      id: b.id,
      name: b.name,
      role: 'bot',
      color: b.color,
    }));

    return {
      maxPlayers: this.maxPlayers,
      realCount: realList.length,
      botCount: botList.length,
      totalCount: realList.length + botList.length,
      backfillEnabled: this.backfillEnabled,
      participants: [...realList, ...botList],
    };
  }

  /**
   * Computes arcade combat AI steering for a bot kart:
   * - Unarmed: steers toward nearest active Mystery Box
   * - Armed: chases/aims at nearest alive enemy kart and fires with slight inaccuracy
   * - Always avoids boundary walls and cover pillars with stuck recovery
   */
  public computeBotInput(
    botId: string,
    kart: KartEntity,
    obstacles: ArenaObstacle[],
    allKarts: KartEntity[],
    activeBoxes: MysteryBox[],
    dt: number,
    healthBoxes: HealthBox[] = [],
    playerKills = 0,
    crownRush?: { active: boolean; x: number; z: number; holderId: string | null }
  ): KartInput {
    const bot = this.bots.get(botId);
    if (!bot || !kart.alive) {
      return { throttle: 0, steer: 0, drift: false, fire: false };
    }

    const tier = getBotDifficultyForKills(playerKills);
    const fireDelayMult = tier === 'easy' ? 1.55 : tier === 'medium' ? 1.0 : 0.68;
    const steerGain = tier === 'easy' ? 0.85 : tier === 'medium' ? 1.15 : 1.42;
    const throttleBase = tier === 'easy' ? 0.62 : tier === 'medium' ? 0.78 : 0.94;
    const throttleTurn = tier === 'easy' ? 0.42 : tier === 'medium' ? 0.52 : 0.64;
    const allowDrift = tier !== 'easy';

    bot.aiFireDelay = Math.max(0, bot.aiFireDelay - dt);

    // Stuck recovery
    if (bot.reverseTimer > 0) {
      bot.reverseTimer = Math.max(0, bot.reverseTimer - dt);
      return { throttle: -0.9, steer: 0.75, drift: false, fire: false };
    }

    const movedDist = Math.hypot(kart.x - bot.lastX, kart.z - bot.lastZ);
    bot.lastX = kart.x;
    bot.lastZ = kart.z;

    if (movedDist < dt * 1.4) {
      bot.stuckTimer += dt;
      if (bot.stuckTimer > 0.85) {
        bot.stuckTimer = 0;
        bot.reverseTimer = 0.65;
        const nextWp = this.pickWaypoint();
        bot.targetX = nextWp.targetX;
        bot.targetZ = nextWp.targetZ;
        return { throttle: -0.9, steer: 0.75, drift: false, fire: false };
      }
    } else {
      bot.stuckTimer = Math.max(0, bot.stuckTimer - dt * 0.6);
    }

    // Find nearest alive non-invulnerable enemy kart (skip teammates in team mode!)
    let nearestEnemy: KartEntity | null = null;
    let nearestEnemyDist = Infinity;
    for (const other of allKarts) {
      if (other.id === kart.id || !other.alive || other.invulnTimer > 0) continue;
      if (kart.team && other.team && kart.team === other.team) continue;
      const d = Math.hypot(other.x - kart.x, other.z - kart.z);
      if (d < nearestEnemyDist) {
        nearestEnemyDist = d;
        nearestEnemy = other;
      }
    }

    let aimTargetX = bot.targetX;
    let aimTargetZ = bot.targetZ;
    let wantFire = false;

    // Smart self-preservation: if HP drops below 45, prioritize nearest active Health Box
    let seekingHealth = false;
    if (kart.hp < 45 && healthBoxes.length > 0) {
      let nearestMed: HealthBox | null = null;
      let nearestMedDist = Infinity;
      for (const hb of healthBoxes) {
        if (!hb.active) continue;
        const d = Math.hypot(hb.x - kart.x, hb.z - kart.z);
        if (d < nearestMedDist) {
          nearestMedDist = d;
          nearestMed = hb;
        }
      }
      if (nearestMed) {
        aimTargetX = nearestMed.x;
        aimTargetZ = nearestMed.z;
        seekingHealth = true;
      }
    }

    // Crown Rush objective AI:
    // - Loose crown: race straight to pick it up
    // - Bot holds crown: evade nearest enemy & keep weaving toward open space
    // - Another kart holds crown: hunt the holder & fire to make them drop it
    let crownObjective = false;
    if (crownRush?.active && !seekingHealth) {
      if (!crownRush.holderId) {
        aimTargetX = crownRush.x;
        aimTargetZ = crownRush.z;
        crownObjective = true;
        // Opportunistic shot if rival is blocking the way
        if (kart.weapon && nearestEnemy && nearestEnemyDist < 20) {
          const angleToEnemy = wrapAngle(
            Math.atan2(nearestEnemy.x - kart.x, nearestEnemy.z - kart.z) - kart.heading
          );
          if (Math.abs(angleToEnemy) < 0.25 && bot.aiFireDelay <= 0) {
            wantFire = true;
            bot.aiFireDelay = 0.9 * fireDelayMult;
          }
        }
      } else if (crownRush.holderId === kart.id) {
        crownObjective = true;
        if (nearestEnemy) {
          // Steer away from nearest hunter while staying near playable ring
          const awayX = kart.x - nearestEnemy.x;
          const awayZ = kart.z - nearestEnemy.z;
          const awayLen = Math.hypot(awayX, awayZ) || 1;
          aimTargetX = Math.max(-96, Math.min(96, kart.x + (awayX / awayLen) * 32));
          aimTargetZ = Math.max(-96, Math.min(96, kart.z + (awayZ / awayLen) * 32));
          if (kart.weapon && nearestEnemyDist < 24) {
            const angleToEnemy = wrapAngle(
              Math.atan2(nearestEnemy.x - kart.x, nearestEnemy.z - kart.z) - kart.heading
            );
            if (Math.abs(angleToEnemy) < 0.28 && bot.aiFireDelay <= 0) {
              wantFire = true;
              bot.aiFireDelay = 1.0 * fireDelayMult;
            }
          }
        } else {
          bot.waypointTimer -= dt;
          if (bot.waypointTimer <= 0 || Math.hypot(bot.targetX - kart.x, bot.targetZ - kart.z) < 8) {
            const nextWp = this.pickWaypoint();
            bot.targetX = nextWp.targetX;
            bot.targetZ = nextWp.targetZ;
            bot.waypointTimer = 2.6;
          }
          aimTargetX = bot.targetX;
          aimTargetZ = bot.targetZ;
        }
      } else {
        const holder = allKarts.find((k) => k.id === crownRush.holderId && k.alive);
        if (holder) {
          crownObjective = true;
          aimTargetX = holder.x;
          aimTargetZ = holder.z;
          const holderDist = Math.hypot(holder.x - kart.x, holder.z - kart.z);
          const angleToHolder = wrapAngle(
            Math.atan2(holder.x - kart.x, holder.z - kart.z) - kart.heading
          );
          if (kart.weapon && holderDist < 34 && Math.abs(angleToHolder) < 0.26 && bot.aiFireDelay <= 0) {
            wantFire = true;
            bot.aiFireDelay = (1.1 + Math.random() * 0.5) * fireDelayMult;
          }
        }
      }
    }

    if (crownObjective || seekingHealth) {
      // Allow opportunistic shot if an enemy is right in front while heading to heal
      if (seekingHealth && kart.weapon && nearestEnemy && nearestEnemyDist < 22) {
        const angleToEnemy = wrapAngle(
          Math.atan2(nearestEnemy.x - kart.x, nearestEnemy.z - kart.z) - kart.heading
        );
        if (Math.abs(angleToEnemy) < 0.25 && bot.aiFireDelay <= 0) {
          wantFire = true;
          bot.aiFireDelay = 0.7;
        }
      }
    } else if (!kart.weapon) {
      // Unarmed: steer toward nearest active Mystery Box
      let nearestBox: MysteryBox | null = null;
      let nearestBoxDist = Infinity;
      for (const box of activeBoxes) {
        if (!box.active) continue;
        const d = Math.hypot(box.x - kart.x, box.z - kart.z);
        if (d < nearestBoxDist) {
          nearestBoxDist = d;
          nearestBox = box;
        }
      }
      if (nearestBox) {
        aimTargetX = nearestBox.x;
        aimTargetZ = nearestBox.z;
      } else {
        bot.waypointTimer -= dt;
        const distToWp = Math.hypot(bot.targetX - kart.x, bot.targetZ - kart.z);
        if (distToWp < 7.5 || bot.waypointTimer <= 0) {
          const nextWp = this.pickWaypoint();
          bot.targetX = nextWp.targetX;
          bot.targetZ = nextWp.targetZ;
          bot.waypointTimer = 3.0 + Math.random() * 3.0;
        }
        aimTargetX = bot.targetX;
        aimTargetZ = bot.targetZ;
      }
    } else if (nearestEnemy) {
      // Armed: chase & aim toward nearest enemy
      aimTargetX = nearestEnemy.x;
      aimTargetZ = nearestEnemy.z;

      const angleToEnemy = wrapAngle(
        Math.atan2(nearestEnemy.x - kart.x, nearestEnemy.z - kart.z) - kart.heading
      );

      if (kart.weapon.type === 'missile' || kart.weapon.type === 'mega') {
        if (nearestEnemyDist < 34 && Math.abs(angleToEnemy) < 0.22 && bot.aiFireDelay <= 0) {
          wantFire = true;
          bot.aiFireDelay = (1.5 + Math.random() * 0.9) * fireDelayMult;
        }
      } else if (kart.weapon.type === 'fire' || kart.weapon.type === 'water' || kart.weapon.type === 'ice') {
        if (nearestEnemyDist < 30 && Math.abs(angleToEnemy) < 0.24 && bot.aiFireDelay <= 0) {
          wantFire = true;
          bot.aiFireDelay = (1.35 + Math.random() * 0.7) * fireDelayMult;
        }
      } else if (kart.weapon.type === 'thunder') {
        if (nearestEnemyDist < 11.5 && bot.aiFireDelay <= 0) {
          wantFire = true;
          bot.aiFireDelay = 1.4 * fireDelayMult;
        }
      }
    } else {
      bot.waypointTimer -= dt;
      if (bot.waypointTimer <= 0) {
        const nextWp = this.pickWaypoint();
        bot.targetX = nextWp.targetX;
        bot.targetZ = nextWp.targetZ;
        bot.waypointTimer = 3.0 + Math.random() * 3.0;
      }
    }

    // Desired direction vector
    let dirX = aimTargetX - kart.x;
    let dirZ = aimTargetZ - kart.z;
    const len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len;
    dirZ /= len;

    // Boundary wall avoidance push
    const wallMargin = 9.5;
    const wallLimit = ARENA_HALF_SIZE - wallMargin;
    if (kart.x > wallLimit) dirX -= ((kart.x - wallLimit) / wallMargin) * 2.4;
    if (kart.x < -wallLimit) dirX += ((-wallLimit - kart.x) / wallMargin) * 2.4;
    if (kart.z > wallLimit) dirZ -= ((kart.z - wallLimit) / wallMargin) * 2.4;
    if (kart.z < -wallLimit) dirZ += ((-wallLimit - kart.z) / wallMargin) * 2.4;

    // Cover pillar avoidance push
    for (const obs of obstacles) {
      const dx = kart.x - obs.x;
      const dz = kart.z - obs.z;
      const safeRadius = Math.max(obs.halfW, obs.halfD) + 5.8;
      const dist = Math.hypot(dx, dz);
      if (dist < safeRadius && dist > 0.01) {
        const push = ((safeRadius - dist) / safeRadius) * 3.1;
        dirX += (dx / dist) * push;
        dirZ += (dz / dist) * push;
      }
    }

    const desiredHeading = Math.atan2(dirX, dirZ);
    const angleDiff = wrapAngle(desiredHeading - kart.heading);

    // Remember kart heading convention: right turn decreases heading, left increases
    const steer = Math.max(-1, Math.min(1, -angleDiff * steerGain));

    // Occasional fun drift on sharper corners (Medium / Hard tiers)
    if (allowDrift && Math.abs(angleDiff) > 0.65 && kart.speed > 13) {
      bot.driftTimer = 0.5;
    } else {
      bot.driftTimer = Math.max(0, bot.driftTimer - dt);
    }

    const throttle = Math.abs(angleDiff) > 1.35 ? throttleTurn : throttleBase;
    return {
      throttle,
      steer,
      drift: bot.driftTimer > 0,
      fire: wantFire,
    };
  }

  private pickWaypoint(): { targetX: number; targetZ: number } {
    // Mix outer drift ring, mid pillar lanes, and center battle ring for the 240x240 arena
    const angle = Math.random() * Math.PI * 2;
    const band = Math.random();
    const radius =
      band < 0.3
        ? 18 + Math.random() * 20
        : band < 0.78
          ? 64 + Math.random() * 30
          : 38 + Math.random() * 18;

    return {
      targetX: Math.cos(angle) * radius,
      targetZ: Math.sin(angle) * radius,
    };
  }
}
