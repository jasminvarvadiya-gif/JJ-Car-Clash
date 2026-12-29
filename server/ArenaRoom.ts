import colyseus from 'colyseus';
import type { Client } from 'colyseus';
import { GameState, PlayerState, type ServerMatchMode } from './schema/GameState.js';
import {
  endAnalyticsSession,
  removeRoomSnapshot,
  startAnalyticsSession,
  updateRoomSnapshot,
} from './analytics.js';

const { Room } = colyseus;

export interface ArenaJoinOptions {
  name?: string;
  color?: number;
  isPrivate?: boolean;
  roomCode?: string;
  mode?: ServerMatchMode;
  mapId?: string;
}

interface StateInputPayload {
  x: number;
  y?: number;
  z: number;
  rotY: number;
  speed: number;
  isHiddenInGrass?: boolean;
  activeWeapon?: string;
  shieldActive?: boolean;
}

interface FireEventPayload {
  weapon: string;
  x: number;
  y?: number;
  z: number;
  rotY: number;
}

interface HitEventPayload {
  targetId: string;
  damage: number;
  weapon: string;
  impactX?: number;
  impactY?: number;
  impactZ?: number;
}

const MAX_PLAYERS = 10;
const MATCHMAKING_WAIT_SECONDS = 8;
const MAX_SERVER_SPEED = 24; // matches client MAX_FORWARD_SPEED (18.5) * boost/overdrive ceiling
const MATCH_DURATION_SECONDS = 180;
const OVERDRIVE_SECONDS = 30;
const FINAL_ZONE_SECONDS = 30;
const CROWN_RUSH_TARGET_POINTS = 60;
const CROWN_RUSH_PICKUP_RADIUS = 3.4;
const CROWN_RUSH_DROP_IMMUNITY_MS = 1600;
const CROWN_RUSH_GLOBAL_SCATTER_MS = 400;
const ZONE_START_ELAPSED = 60;
const ZONE_MAX_RADIUS = 156;
const ZONE_MIN_RADIUS = 22;
const ZONE_SHRINK_DURATION = 90;
const MAX_SINGLE_HIT_DAMAGE = 75;
const SPAWN_PROTECT_MS = 1500;
const CRATE_RESPAWN_MS = 7000;
const FIRE_COOLDOWN_MS = 320;

const WEAPON_MAX_DAMAGE: Record<string, number> = {
  missile: 28,
  fire: 48,
  water: 34,
  thunder: 44,
  ice: 36,
  mega: 72,
  ram: 18,
};

const CRATE_WEAPON_POOL: Array<{ weapon: string; ammo: number }> = [
  { weapon: 'fire', ammo: 2 },
  { weapon: 'water', ammo: 2 },
  { weapon: 'thunder', ammo: 2 },
  { weapon: 'ice', ammo: 2 },
  { weapon: 'mega', ammo: 1 },
];

function statusForWeapon(weapon: string): { status: string; durationMs: number } | null {
  if (weapon === 'fire') return { status: 'burning', durationMs: 2400 };
  if (weapon === 'water') return { status: 'soaked', durationMs: 2000 };
  if (weapon === 'thunder') return { status: 'shocked', durationMs: 2200 };
  if (weapon === 'ice') return { status: 'frozen', durationMs: 2500 };
  return null;
}

const BOT_NAMES = [
  'Rohan_OP',
  'TurboBot',
  'DriftKing',
  'ApexAI',
  'NitroPup',
  'Zoomer',
  'BoostRex',
  'PixelRider',
  'VortexIN',
  'BlazeKart',
];
const BOT_COLORS = [
  0xef4444,
  0xec4899,
  0xa855f7,
  0xf59e0b,
  0x14b8a6,
  0x84cc16,
  0xf97316,
  0x6366f1,
  0x06b6d4,
  0x10b981,
];

// Registry so Express GET /room/:code can resolve a 4-digit code to its roomId
export const privateRoomCodes = new Map<string, string>();

function generateUniqueCode(): string {
  for (let i = 0; i < 40; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!privateRoomCodes.has(code)) return code;
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}

export class ArenaRoom extends Room<GameState> {
  public maxClients = MAX_PLAYERS;
  private botCounter = 0;
  private hostSessionId: string | null = null;
  private elapsedSeconds = 0;
  private zoneTickAccum = 0;
  private damageLog = new Map<string, { at: number; total: number }>();
  private lastHeal = new Map<string, number>();
  private clientAnalyticsIds = new Map<string, string>();
  private voiceMicState = new Map<string, boolean>();
  private spawnProtectUntil = new Map<string, number>();
  private lastFireAt = new Map<string, number>();
  private playerAmmo = new Map<string, { weapon: string; ammo: number }>();
  private crateCooldownUntil = new Map<string, number>();
  private matchmakingSecondsLeft = MATCHMAKING_WAIT_SECONDS;
  private matchmakingAccum = 0;
  private privateFillBots = false;
  private crownPointAccum = 0;
  private crownPickupReadyAt = 0;
  private crownDropImmunity = new Map<string, number>();

  private resetCrownRush(): void {
    this.state.crownHolderId = '';
    this.state.crownX = 0;
    this.state.crownY = 1.8;
    this.state.crownZ = 0;
    this.state.crownDropped = false;
    this.crownPointAccum = 0;
    this.crownPickupReadyAt = 0;
    this.crownDropImmunity.clear();
    for (const p of this.state.players.values()) {
      p.crownPoints = 0;
    }
    if (this.state.mode === 'CROWNRUSH') {
      this.broadcast('crown_event', { kind: 'reset', x: 0, z: 0 });
    }
  }

  private dropCrownFromPlayer(targetId: string, reason: 'hit' | 'ko' | 'leave'): void {
    if (this.state.mode !== 'CROWNRUSH' || this.state.crownHolderId !== targetId) return;
    const holder = this.state.players.get(targetId);
    const angle = Math.random() * Math.PI * 2;
    const dist = reason === 'hit' ? 3.8 : 0.6;
    const baseX = holder ? holder.x : this.state.crownX;
    const baseZ = holder ? holder.z : this.state.crownZ;
    const dropX = Math.max(-102, Math.min(102, baseX + Math.cos(angle) * dist));
    const dropZ = Math.max(-102, Math.min(102, baseZ + Math.sin(angle) * dist));

    this.state.crownHolderId = '';
    this.state.crownX = dropX;
    this.state.crownY = 1.8;
    this.state.crownZ = dropZ;
    this.state.crownDropped = true;
    this.crownPointAccum = 0;
    const now = Date.now();
    this.crownPickupReadyAt = now + CROWN_RUSH_GLOBAL_SCATTER_MS;
    this.crownDropImmunity.set(targetId, now + CROWN_RUSH_DROP_IMMUNITY_MS);

    this.broadcast('crown_event', {
      kind: 'dropped',
      holderId: targetId,
      holderName: holder?.name ?? '',
      x: dropX,
      z: dropZ,
      reason,
    });
  }

  public onCreate(options: ArenaJoinOptions): void {
    this.setState(new GameState());

    const isPrivate = Boolean(options.isPrivate);
    this.state.isPrivate = isPrivate;
    const rawMode = options.mode;
    this.state.mode =
      rawMode === 'ELIMINATION' ||
      rawMode === 'GRANDPRIX' ||
      rawMode === 'TEAM4V4' ||
      rawMode === 'CROWNRUSH'
        ? rawMode
        : 'DEATHMATCH';
    if (this.state.mode === 'TEAM4V4') {
      this.maxClients = 8;
    }
    this.state.timer = MATCH_DURATION_SECONDS;
    const mapPool = ['ruins', 'alpine', 'canyon', 'neon', 'glacier'];
    const rawMap = options.mapId;
    this.state.mapId = rawMap && mapPool.includes(rawMap)
      ? rawMap
      : mapPool[Math.floor(Math.random() * mapPool.length)];
    const weatherPool = ['MORNING', 'EVENING', 'RAIN', 'MONSOON', 'WINTER'];
    this.state.weather = weatherPool[Math.floor(Math.random() * weatherPool.length)];

    if (isPrivate) {
      const code = options.roomCode && /^\d{4}$/.test(options.roomCode)
        ? options.roomCode
        : generateUniqueCode();
      this.state.roomCode = code;
      this.state.phase = 'LOBBY';
      privateRoomCodes.set(code, this.roomId);
      this.setMetadata({ isPrivate: true, roomCode: code, mode: this.state.mode });
    } else {
      // Quick Match: wait up to 8s for real players, then backfill remaining slots with AI bots
      this.state.phase = 'LOBBY';
      this.matchmakingSecondsLeft = MATCHMAKING_WAIT_SECONDS;
      this.matchmakingAccum = 0;
      this.setMetadata({ isPrivate: false, mode: this.state.mode });
    }

    // Host starts a Private Friend Room match (with optional AI bot backfill)
    this.onMessage('START_MATCH', (client, payload?: { fillBots?: boolean }) => {
      if (!this.state.isPrivate || this.state.phase !== 'LOBBY') return;
      if (client.sessionId !== this.hostSessionId) return;
      const fillBots = Boolean(payload?.fillBots);
      if (!fillBots && this.getRealPlayerCount() < 2) {
        client.send('error', { message: 'Need at least 2 players to start (or enable Fill with Bots)' });
        return;
      }
      this.privateFillBots = fillBots;
      this.syncBots();
      this.state.phase = 'PLAYING';
      this.state.timer = MATCH_DURATION_SECONDS;
      this.elapsedSeconds = 0;
      this.resetCrownRush();
      void this.lock();
      this.broadcast('match_started', { mode: this.state.mode, fillBots });
    });

    // Host selects map in Private Friend Room lobby
    this.onMessage('SET_MAP', (client, payload: { mapId?: string }) => {
      if (!this.state.isPrivate || this.state.phase !== 'LOBBY') return;
      if (client.sessionId !== this.hostSessionId) return;
      const valid = new Set(['ruins', 'alpine', 'canyon', 'neon', 'glacier']);
      if (payload?.mapId && valid.has(payload.mapId)) {
        this.state.mapId = payload.mapId;
        this.setMetadata({ ...this.metadata, mapId: payload.mapId });
        this.broadcastRoster();
      }
    });

    // Host switches mode in Private Friend Room lobby
    this.onMessage('SET_MODE', (client, payload: { mode?: ServerMatchMode }) => {
      if (!this.state.isPrivate || this.state.phase !== 'LOBBY') return;
      if (client.sessionId !== this.hostSessionId) return;
      if (
        payload?.mode === 'DEATHMATCH' ||
        payload?.mode === 'ELIMINATION' ||
        payload?.mode === 'GRANDPRIX' ||
        payload?.mode === 'TEAM4V4' ||
        payload?.mode === 'CROWNRUSH'
      ) {
        this.state.mode = payload.mode;
        this.maxClients = payload.mode === 'TEAM4V4' ? 8 : MAX_PLAYERS;
        this.setMetadata({ ...this.metadata, mode: payload.mode });
        this.broadcastRoster();
      }
    });

    // Throttled ~20Hz kart transform/state snapshot
    this.onMessage('state', (client, payload: StateInputPayload) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !payload) return;
      if (typeof payload.x === 'number') player.x = payload.x;
      if (typeof payload.y === 'number') player.y = payload.y;
      if (typeof payload.z === 'number') player.z = payload.z;
      if (typeof payload.rotY === 'number') player.rotY = payload.rotY;
      if (typeof payload.speed === 'number') {
        player.speed = Math.max(-8, Math.min(MAX_SERVER_SPEED, payload.speed));
      }
      if (typeof payload.isHiddenInGrass === 'boolean') {
        player.isHiddenInGrass = payload.isHiddenInGrass;
      }
      if (typeof payload.activeWeapon === 'string') {
        player.activeWeapon = payload.activeWeapon;
      }
      if (typeof payload.shieldActive === 'boolean') {
        player.shieldActive = payload.shieldActive;
      }
      if (this.state.isPrivate && this.state.phase === 'PLAYING') {
        this.broadcast(
          'remote_state',
          {
            id: client.sessionId,
            name: player.name,
            color: player.color,
            x: player.x,
            z: player.z,
            rotY: player.rotY,
            speed: player.speed,
            hp: player.hp,
            kills: player.kills,
            alive: player.alive,
            activeWeapon: player.activeWeapon,
          },
          { except: client }
        );
      }
    });

    // Weapon fire replication with server-authoritative cooldown & ammo validation
    this.onMessage('fire', (client, payload: FireEventPayload) => {
      if (this.state.phase !== 'PLAYING' || !payload) return;
      const shooter = this.state.players.get(client.sessionId);
      if (!shooter || !shooter.alive) return;

      const now = Date.now();
      if (now - (this.lastFireAt.get(client.sessionId) ?? 0) < FIRE_COOLDOWN_MS) return;
      this.lastFireAt.set(client.sessionId, now);

      const tracked = this.playerAmmo.get(client.sessionId);
      let weapon = String(payload.weapon || 'missile');
      if (weapon !== 'missile') {
        if (!tracked || tracked.weapon !== weapon || tracked.ammo <= 0) {
          weapon = 'missile';
        } else {
          tracked.ammo -= 1;
          if (tracked.ammo <= 0) {
            this.playerAmmo.set(client.sessionId, { weapon: 'missile', ammo: -1 });
            shooter.activeWeapon = 'missile';
          }
        }
      }

      this.broadcast(
        'fire',
        { ...payload, weapon, ownerId: client.sessionId },
        { except: client }
      );
    });

    // Strict attack-only damage validation (no self-damage, no 4v4 friendly fire, respects spawn protection & Shield)
    this.onMessage('hit', (client, payload: HitEventPayload) => {
      if (this.state.phase !== 'PLAYING' || !payload) return;
      if (payload.targetId === client.sessionId) return; // strict: no self-damage

      const target = this.state.players.get(payload.targetId);
      const attacker = this.state.players.get(client.sessionId);
      if (!attacker || !attacker.alive || !target || !target.alive || target.shieldActive) return;

      // 4v4 Team friendly-fire protection
      if (this.state.mode === 'TEAM4V4' && attacker.team && attacker.team === target.team) {
        return;
      }

      const now = Date.now();
      // Spawn protection (~1.5s after respawn)
      if (now < (this.spawnProtectUntil.get(target.id) ?? 0)) return;

      const weaponKey = String(payload.weapon || 'missile');
      const maxForWeapon = WEAPON_MAX_DAMAGE[weaponKey] ?? MAX_SINGLE_HIT_DAMAGE;
      const dmg = Math.max(1, Math.min(maxForWeapon, Math.round(payload.damage || 0)));

      // Anti-cheat: har attacker 1 second mein max 150 damage
      let log = this.damageLog.get(client.sessionId);
      if (!log || now - log.at >= 1000) log = { at: now, total: 0 };
      if (log.total + dmg > 150) return;
      log.total += dmg;
      this.damageLog.set(client.sessionId, log);
      target.hp = Math.max(0, target.hp - dmg);

      // Crown Rush: ANY confirmed hit on the crown holder makes them drop it!
      if (this.state.mode === 'CROWNRUSH' && this.state.crownHolderId === target.id) {
        this.dropCrownFromPlayer(target.id, 'hit');
      }

      const status = statusForWeapon(weaponKey);
      if (status) {
        target.statusEffect = status.status;
        this.broadcast('status', {
          targetId: target.id,
          status: status.status,
          durationMs: status.durationMs,
        });
        this.clock.setTimeout(() => {
          const p = this.state.players.get(target.id);
          if (p && p.statusEffect === status.status) {
            p.statusEffect = '';
          }
        }, status.durationMs);
      }

      this.broadcast('explosion', {
        x: payload.impactX ?? target.x,
        y: payload.impactY ?? target.y,
        z: payload.impactZ ?? target.z,
        weapon: weaponKey,
      });

      if (target.hp <= 0) {
        this.eliminatePlayer(target, attacker ?? null, weaponKey);
      }
    });

    // Medkit heal validation
    this.onMessage('heal', (client, payload: { amount?: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.alive) return;
      // Anti-cheat: 5 second mein ek hi heal
      const now = Date.now();
      if (now - (this.lastHeal.get(client.sessionId) ?? 0) < 5000) return;
      this.lastHeal.set(client.sessionId, now);
      const amt = Math.max(0, Math.min(40, Math.round(payload?.amount || 40)));
      player.hp = Math.min(100, player.hp + amt);
      this.broadcast('pickup', { kind: 'health', playerId: client.sessionId });
    });

    // Server-authoritative Weapon Crate pickup validation + respawn lock
    this.onMessage('pickup', (client, payload: { boxId?: string }) => {
      if (!payload?.boxId) return;
      const boxId = String(payload.boxId).slice(0, 48);
      const now = Date.now();
      if (now < (this.crateCooldownUntil.get(boxId) ?? 0)) return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.alive) return;

      this.crateCooldownUntil.set(boxId, now + CRATE_RESPAWN_MS);
      const rolled = CRATE_WEAPON_POOL[Math.floor(Math.random() * CRATE_WEAPON_POOL.length)];
      this.playerAmmo.set(client.sessionId, { weapon: rolled.weapon, ammo: rolled.ammo });
      player.activeWeapon = rolled.weapon;

      this.broadcast('pickup', {
        kind: 'weapon',
        boxId,
        playerId: client.sessionId,
        weapon: rolled.weapon,
        ammo: rolled.ammo,
      });
    });

    // WebRTC Voice Chat signaling (private + public rooms, all modes; 4v4 = team-only)
    this.onMessage(
      'voice_signal',
      (client, payload: { to?: string; signal?: unknown }) => {
        if (!payload?.to || !payload.signal) return;
        const sender = this.state.players.get(client.sessionId);
        const target = this.state.players.get(payload.to);
        if (!sender || !target || target.isBot) return;
        if (this.state.mode === 'TEAM4V4' && sender.team !== target.team) return;

        const targetClient = this.clients.find((c) => c.sessionId === payload.to);
        if (!targetClient) return;
        targetClient.send('voice_signal', {
          from: client.sessionId,
          fromName: sender.name,
          team: sender.team,
          signal: payload.signal,
        });
      }
    );

    this.onMessage('voice_state', (client, payload: { micOn?: boolean }) => {
      const sender = this.state.players.get(client.sessionId);
      if (!sender) return;
      const micOn = Boolean(payload?.micOn);
      this.voiceMicState.set(client.sessionId, micOn);
      this.broadcastRoster();
    });

    this.onMessage(
      'voice_report',
      (client, payload: { targetId?: string; reason?: string }) => {
        if (!payload?.targetId || payload.targetId === client.sessionId) return;
        const target = this.state.players.get(payload.targetId);
        const reporter = this.state.players.get(client.sessionId);
        console.warn('[VoiceReport]', {
          roomId: this.roomId,
          mode: this.state.mode,
          reporterId: client.sessionId,
          reporterName: reporter?.name ?? 'Unknown',
          targetId: payload.targetId,
          targetName: target?.name ?? 'Unknown',
          reason: (payload.reason || 'abuse').slice(0, 120),
          at: new Date().toISOString(),
        });
        client.send('voice_report_ack', { ok: true, targetId: payload.targetId });
      }
    );

    // Server authoritative tick loop (10Hz timer / zone / victory check)
    this.setSimulationInterval((dtMs) => this.tick(dtMs / 1000), 100);
  }

  public onJoin(client: Client, options: ArenaJoinOptions): void {
    const p = new PlayerState();
    p.id = client.sessionId;
    p.name = (options.name || 'Racer').trim().slice(0, 16) || 'Racer';
    p.color = typeof options.color === 'number' ? options.color : 0x06b6d4;
    p.hp = 100;
    p.alive = true;
    p.isBot = false;

    if (!this.hostSessionId) {
      this.hostSessionId = client.sessionId;
      p.isHost = true;
    }

    // Team assignment for 4v4 Team mode (private friends stack on Blue up to 4; public balances)
    let blueCount = 0;
    let redCount = 0;
    for (const existing of this.state.players.values()) {
      if (existing.isBot) continue;
      if (existing.team === 'red') redCount += 1;
      else blueCount += 1;
    }
    if (this.state.isPrivate) {
      p.team = blueCount < 4 ? 'blue' : 'red';
    } else {
      p.team = blueCount <= redCount ? 'blue' : 'red';
    }
    this.voiceMicState.set(client.sessionId, false);

    this.state.players.set(client.sessionId, p);

    // Quick Play: update matchmaking status and auto-start immediately if room is full
    if (!this.state.isPrivate) {
      if (this.state.phase === 'LOBBY') {
        this.broadcastMatchmakingStatus();
        if (this.getRealPlayerCount() >= this.maxClients) {
          this.startQuickMatch();
        }
      } else {
        this.syncBots();
      }
    }

    // Track real player analytics & live room snapshot
    const opts = options as ArenaJoinOptions & { device?: string; referrer?: string };
    void startAnalyticsSession({
      sessionId: `col-${client.sessionId}`,
      playerName: p.name,
      device: opts.device,
      referrer: opts.referrer,
      mode: this.state.isPrivate ? 'private' : 'quick',
      roomCode: this.state.roomCode || null,
      weather: this.state.weather,
    }).then((rec) => {
      this.clientAnalyticsIds.set(client.sessionId, rec.session_id);
    });
    updateRoomSnapshot({
      roomId: this.roomId,
      isPrivate: this.state.isPrivate,
      roomCode: this.state.roomCode,
      mode: this.state.mode,
      realPlayers: this.getRealPlayerCount(),
    });
    this.broadcastRoster();
  }

  private broadcastRoster(): void {
    const players: Array<{
      id: string;
      name: string;
      color: number;
      isHost: boolean;
      team: string;
      micOn: boolean;
    }> = [];
    for (const [id, p] of this.state.players.entries()) {
      if (p.isBot) continue;
      const pid = p.id || id;
      players.push({
        id: pid,
        name: p.name,
        color: p.color,
        isHost: p.isHost,
        team: p.team || 'blue',
        micOn: Boolean(this.voiceMicState.get(pid)),
      });
    }
    this.broadcast('roster', {
      roomCode: this.state.roomCode,
      mode: this.state.mode,
      mapId: this.state.mapId,
      players,
    });
  }

  public onLeave(client: Client): void {
    const aId = this.clientAnalyticsIds.get(client.sessionId);
    if (aId) {
      endAnalyticsSession(aId);
      this.clientAnalyticsIds.delete(client.sessionId);
    }
    this.voiceMicState.delete(client.sessionId);
    if (this.state.mode === 'CROWNRUSH' && this.state.crownHolderId === client.sessionId) {
      this.dropCrownFromPlayer(client.sessionId, 'leave');
    }
    this.state.players.delete(client.sessionId);

    // Promote next real player to Host if host left
    if (this.hostSessionId === client.sessionId) {
      this.hostSessionId = null;
      for (const [id, p] of this.state.players.entries()) {
        if (!p.isBot) {
          this.hostSessionId = id;
          p.isHost = true;
          break;
        }
      }
    }
    this.broadcastRoster();

    if (!this.state.isPrivate) {
      this.syncBots();
    }
    updateRoomSnapshot({
      roomId: this.roomId,
      isPrivate: this.state.isPrivate,
      roomCode: this.state.roomCode,
      mode: this.state.mode,
      realPlayers: this.getRealPlayerCount(),
    });
  }

  public onDispose(): void {
    removeRoomSnapshot(this.roomId);
    if (this.state.roomCode) {
      privateRoomCodes.delete(this.state.roomCode);
    }
  }

  private getRealPlayerCount(): number {
    let count = 0;
    for (const p of this.state.players.values()) {
      if (!p.isBot) count++;
    }
    return count;
  }

  private syncBots(): void {
    if (this.state.isPrivate && !this.privateFillBots) {
      // Zero AI bots when Fill with Bots is disabled in Private Friend Rooms
      for (const [id, p] of Array.from(this.state.players.entries())) {
        if (p.isBot) this.state.players.delete(id);
      }
      return;
    }

    const realCount = this.getRealPlayerCount();
    const targetBots = Math.max(0, this.maxClients - realCount);
    const botIds: string[] = [];
    for (const [id, p] of this.state.players.entries()) {
      if (p.isBot) botIds.push(id);
    }

    while (botIds.length < targetBots) {
      const idx = this.botCounter++;
      const botId = `bot-${idx}`;
      const bot = new PlayerState();
      bot.id = botId;
      bot.name = BOT_NAMES[idx % BOT_NAMES.length];
      bot.color = BOT_COLORS[idx % BOT_COLORS.length];
      bot.isBot = true;
      bot.hp = 100;
      bot.alive = true;
      this.state.players.set(botId, bot);
      botIds.push(botId);
    }

    while (botIds.length > targetBots) {
      const id = botIds.pop();
      if (id) this.state.players.delete(id);
    }
  }

  private eliminatePlayer(
    target: PlayerState,
    attacker: PlayerState | null,
    weapon: string
  ): void {
    target.alive = false;
    target.deaths += 1;
    target.activeWeapon = '';
    target.shieldActive = false;

    if (this.state.mode === 'CROWNRUSH' && this.state.crownHolderId === target.id) {
      this.dropCrownFromPlayer(target.id, 'ko');
    }

    if (attacker && attacker.id !== target.id) {
      attacker.kills += 1;
    }

    this.broadcast('kill_feed', {
      attackerId: attacker?.id ?? '',
      attackerName: attacker?.name ?? 'Arena',
      victimId: target.id,
      victimName: target.name,
      weapon,
      eliminated: this.state.mode === 'ELIMINATION',
    });

    if (this.state.mode !== 'ELIMINATION') {
      // Respawn after 3s with brief 1.5s spawn protection + default Standard Missile
      this.clock.setTimeout(() => {
        const p = this.state.players.get(target.id);
        if (!p || this.state.phase !== 'PLAYING') return;
        p.hp = 100;
        p.alive = true;
        p.statusEffect = '';
        p.activeWeapon = 'missile';
        this.playerAmmo.set(target.id, { weapon: 'missile', ammo: -1 });
        this.spawnProtectUntil.set(target.id, Date.now() + SPAWN_PROTECT_MS);
      }, 3000);
    } else {
      // Elimination: instant Last Kart Standing victory check
      this.checkEliminationWinner();
    }
  }

  private checkEliminationWinner(): void {
    const alive: PlayerState[] = [];
    for (const p of this.state.players.values()) {
      if (p.alive) alive.push(p);
    }
    if (alive.length <= 1 && this.state.players.size >= 2 && this.state.phase === 'PLAYING') {
      this.state.phase = 'ENDED';
      const winner = alive[0];
      this.broadcast('match_over', {
        mode: 'ELIMINATION',
        winnerId: winner?.id ?? '',
        winnerName: winner?.name ?? 'Draw',
        winnerKills: winner?.kills ?? 0,
      });
    }
  }

  private broadcastMatchmakingStatus(): void {
    this.broadcast('matchmaking_status', {
      secondsLeft: Math.max(0, this.matchmakingSecondsLeft),
      realPlayers: this.getRealPlayerCount(),
      maxPlayers: this.maxClients,
      mode: this.state.mode,
    });
  }

  private startQuickMatch(): void {
    if (this.state.phase !== 'LOBBY') return;
    this.syncBots();
    this.state.phase = 'PLAYING';
    this.state.timer = MATCH_DURATION_SECONDS;
    this.elapsedSeconds = 0;
    this.resetCrownRush();
    void this.lock();
    this.broadcast('match_started', { mode: this.state.mode, fillBots: true, mapId: this.state.mapId });
  }

  private tick(dt: number): void {
    if (!this.state.isPrivate && this.state.phase === 'LOBBY') {
      if (this.getRealPlayerCount() > 0) {
        this.matchmakingAccum += dt;
        if (this.matchmakingAccum >= 1) {
          this.matchmakingAccum -= 1;
          this.matchmakingSecondsLeft = Math.max(0, this.matchmakingSecondsLeft - 1);
          this.broadcastMatchmakingStatus();
          if (this.matchmakingSecondsLeft <= 0) {
            this.startQuickMatch();
          }
        }
      }
      return;
    }
    if (this.state.phase !== 'PLAYING') return;

    this.elapsedSeconds += dt;
    this.state.timer = Math.max(0, this.state.timer - dt);

    // Shrinking danger zone: Elimination starts at 60s; all other modes shrink during the final 30s
    const isFinalZone =
      this.state.mode !== 'ELIMINATION' && this.state.timer <= FINAL_ZONE_SECONDS;
    const isElimZone =
      this.state.mode === 'ELIMINATION' && this.elapsedSeconds >= ZONE_START_ELAPSED;
    if (isFinalZone || isElimZone) {
      const shrinkT = isElimZone
        ? Math.min(1, (this.elapsedSeconds - ZONE_START_ELAPSED) / ZONE_SHRINK_DURATION)
        : Math.min(1, (FINAL_ZONE_SECONDS - this.state.timer) / FINAL_ZONE_SECONDS);
      this.state.safeZoneRadius = ZONE_MAX_RADIUS + (ZONE_MIN_RADIUS - ZONE_MAX_RADIUS) * shrinkT;

      this.zoneTickAccum += dt;
      if (this.zoneTickAccum >= 0.5) {
        this.zoneTickAccum = 0;
        for (const p of this.state.players.values()) {
          if (!p.alive) continue;
          const dist = Math.hypot(p.x, p.z);
          if (dist > this.state.safeZoneRadius) {
            p.hp = Math.max(0, p.hp - 4);
            if (p.hp <= 0) {
              this.eliminatePlayer(p, null, 'emp');
            }
          }
        }
      }
    } else {
      this.state.safeZoneRadius = ZONE_MAX_RADIUS;
    }

    if (this.state.mode === 'CROWNRUSH') {
      const now = Date.now();
      if (this.state.crownHolderId) {
        const holder = this.state.players.get(this.state.crownHolderId);
        if (!holder || !holder.alive) {
          this.dropCrownFromPlayer(this.state.crownHolderId, 'ko');
        } else {
          this.state.crownX = holder.x;
          this.state.crownY = holder.y + 3.2;
          this.state.crownZ = holder.z;
          this.crownPointAccum += dt;
          if (this.crownPointAccum >= 1.0) {
            this.crownPointAccum -= 1.0;
            holder.crownPoints += 1;
            if (holder.crownPoints >= CROWN_RUSH_TARGET_POINTS) {
              this.state.phase = 'ENDED';
              this.broadcast('match_over', {
                mode: 'CROWNRUSH',
                winnerId: holder.id,
                winnerName: holder.name,
                winnerKills: holder.kills,
                winnerPoints: holder.crownPoints,
              });
              return;
            }
          }
        }
      } else if (now >= this.crownPickupReadyAt) {
        let closest: PlayerState | null = null;
        let closestDist = CROWN_RUSH_PICKUP_RADIUS;
        for (const p of this.state.players.values()) {
          if (!p.alive || p.isBot) continue;
          if (now < (this.crownDropImmunity.get(p.id) ?? 0)) continue;
          const d = Math.hypot(p.x - this.state.crownX, p.z - this.state.crownZ);
          if (d <= closestDist) {
            closestDist = d;
            closest = p;
          }
        }
        if (closest) {
          this.state.crownHolderId = closest.id;
          this.state.crownDropped = false;
          this.state.crownX = closest.x;
          this.state.crownY = closest.y + 3.2;
          this.state.crownZ = closest.z;
          this.crownPointAccum = 0;
          this.broadcast('crown_event', {
            kind: 'picked',
            holderId: closest.id,
            holderName: closest.name,
            x: closest.x,
            z: closest.z,
          });
        }
      }

      if (this.state.timer <= 0) {
        this.state.phase = 'ENDED';
        const sorted = Array.from(this.state.players.values()).sort((a, b) => {
          if (b.crownPoints !== a.crownPoints) return b.crownPoints - a.crownPoints;
          return b.kills - a.kills;
        });
        const winner = sorted[0];
        this.broadcast('match_over', {
          mode: 'CROWNRUSH',
          winnerId: winner?.id ?? '',
          winnerName: winner?.name ?? 'Draw',
          winnerKills: winner?.kills ?? 0,
          winnerPoints: winner?.crownPoints ?? 0,
        });
      }
      return;
    }

    if (this.state.mode === 'DEATHMATCH') {
      if (!this.state.overdrive && this.state.timer <= OVERDRIVE_SECONDS && this.state.timer > 0) {
        this.state.overdrive = true;
        this.broadcast('overdrive', {});
      }
      if (this.state.timer <= 0) {
        this.state.phase = 'ENDED';
        const sorted = Array.from(this.state.players.values()).sort((a, b) => b.kills - a.kills);
        const winner = sorted[0];
        this.broadcast('match_over', {
          mode: 'DEATHMATCH',
          winnerId: winner?.id ?? '',
          winnerName: winner?.name ?? 'Draw',
          winnerKills: winner?.kills ?? 0,
        });
      }
    }
  }
}
