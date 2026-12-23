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

const MAX_PLAYERS = 6;
const MAX_SERVER_SPEED = 24; // matches client MAX_FORWARD_SPEED (18.5) * boost/overdrive ceiling
const MATCH_DURATION_SECONDS = 180;
const OVERDRIVE_SECONDS = 30;
const ZONE_START_ELAPSED = 60;
const ZONE_MAX_RADIUS = 104;
const ZONE_MIN_RADIUS = 18;
const ZONE_SHRINK_DURATION = 90;
const MAX_SINGLE_HIT_DAMAGE = 75;

const BOT_NAMES = ['Rohan_OP', 'TurboBot', 'DriftKing', 'ApexAI', 'NitroPup', 'Zoomer', 'BoostRex'];
const BOT_COLORS = [0xef4444, 0xec4899, 0xa855f7, 0xf59e0b, 0x14b8a6, 0x84cc16, 0xf97316];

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
  private clientAnalyticsIds = new Map<string, string>();

  public onCreate(options: ArenaJoinOptions): void {
    this.setState(new GameState());

    const isPrivate = Boolean(options.isPrivate);
    this.state.isPrivate = isPrivate;
    const rawMode = options.mode;
    this.state.mode =
      rawMode === 'ELIMINATION' || rawMode === 'GRANDPRIX' || rawMode === 'TEAM4V4'
        ? rawMode
        : 'DEATHMATCH';
    if (this.state.mode === 'TEAM4V4') {
      this.maxClients = 8;
    }
    this.state.timer = MATCH_DURATION_SECONDS;
    const weatherPool = ['MORNING', 'EVENING', 'RAIN', 'MONSOON', 'WINTER', 'NIGHT'];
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
      this.state.phase = 'PLAYING';
      this.setMetadata({ isPrivate: false, mode: this.state.mode });
      this.syncBots();
    }

    // Host starts a Private Friend Room match (requires >= 2 real players!)
    this.onMessage('START_MATCH', (client) => {
      if (!this.state.isPrivate || this.state.phase !== 'LOBBY') return;
      if (client.sessionId !== this.hostSessionId) return;
      if (this.getRealPlayerCount() < 2) {
        client.send('error', { message: 'Need at least 2 players to start' });
        return;
      }
      this.state.phase = 'PLAYING';
      this.state.timer = MATCH_DURATION_SECONDS;
      this.elapsedSeconds = 0;
      void this.lock();
      this.broadcast('match_started', { mode: this.state.mode });
    });

    // Host switches mode in Private Friend Room lobby
    this.onMessage('SET_MODE', (client, payload: { mode?: ServerMatchMode }) => {
      if (!this.state.isPrivate || this.state.phase !== 'LOBBY') return;
      if (client.sessionId !== this.hostSessionId) return;
      if (
        payload?.mode === 'DEATHMATCH' ||
        payload?.mode === 'ELIMINATION' ||
        payload?.mode === 'GRANDPRIX' ||
        payload?.mode === 'TEAM4V4'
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

    // Weapon fire replication
    this.onMessage('fire', (client, payload: FireEventPayload) => {
      if (this.state.phase !== 'PLAYING' || !payload) return;
      this.broadcast('fire', { ...payload, ownerId: client.sessionId }, { except: client });
    });

    // Strict attack-only damage validation (no self-damage, respects Shield)
    this.onMessage('hit', (client, payload: HitEventPayload) => {
      if (this.state.phase !== 'PLAYING' || !payload) return;
      if (payload.targetId === client.sessionId) return; // strict: no self-damage

      const target = this.state.players.get(payload.targetId);
      const attacker = this.state.players.get(client.sessionId);
      if (!target || !target.alive || target.shieldActive) return;

      const dmg = Math.max(1, Math.min(MAX_SINGLE_HIT_DAMAGE, Math.round(payload.damage || 0)));
      target.hp = Math.max(0, target.hp - dmg);

      this.broadcast('explosion', {
        x: payload.impactX ?? target.x,
        y: payload.impactY ?? target.y,
        z: payload.impactZ ?? target.z,
        weapon: payload.weapon,
      });

      if (target.hp <= 0) {
        this.eliminatePlayer(target, attacker ?? null, payload.weapon);
      }
    });

    // Medkit heal validation
    this.onMessage('heal', (client, payload: { amount?: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.alive) return;
      const amt = Math.max(0, Math.min(50, Math.round(payload?.amount || 40)));
      player.hp = Math.min(100, player.hp + amt);
      this.broadcast('pickup', { kind: 'health', playerId: client.sessionId });
    });

    // Mystery box pickup broadcast
    this.onMessage('pickup', (client, payload: { boxId?: string }) => {
      if (!payload?.boxId) return;
      this.broadcast('pickup', {
        kind: 'weapon',
        boxId: payload.boxId,
        playerId: client.sessionId,
      });
    });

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

    this.state.players.set(client.sessionId, p);

    // Quick Play: remove 1 AI bot immediately when a real player joins
    if (!this.state.isPrivate) {
      this.syncBots();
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
    }> = [];
    for (const [id, p] of this.state.players.entries()) {
      if (p.isBot) continue;
      players.push({
        id: p.id || id,
        name: p.name,
        color: p.color,
        isHost: p.isHost,
      });
    }
    this.broadcast('roster', {
      roomCode: this.state.roomCode,
      mode: this.state.mode,
      players,
    });
  }

  public onLeave(client: Client): void {
    const aId = this.clientAnalyticsIds.get(client.sessionId);
    if (aId) {
      endAnalyticsSession(aId);
      this.clientAnalyticsIds.delete(client.sessionId);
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
    if (this.state.isPrivate) {
      // STRICT: zero AI bots in Private Friend Rooms
      for (const [id, p] of Array.from(this.state.players.entries())) {
        if (p.isBot) this.state.players.delete(id);
      }
      return;
    }

    const realCount = this.getRealPlayerCount();
    const targetBots = Math.max(0, MAX_PLAYERS - realCount);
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

    if (this.state.mode === 'DEATHMATCH') {
      // Respawn after 3s in Deathmatch
      this.clock.setTimeout(() => {
        const p = this.state.players.get(target.id);
        if (!p || this.state.phase !== 'PLAYING') return;
        p.hp = 100;
        p.alive = true;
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

  private tick(dt: number): void {
    if (this.state.phase !== 'PLAYING') return;

    this.elapsedSeconds += dt;
    this.state.timer = Math.max(0, this.state.timer - dt);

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
    } else if (this.elapsedSeconds >= ZONE_START_ELAPSED) {
      const shrinkT = Math.min(1, (this.elapsedSeconds - ZONE_START_ELAPSED) / ZONE_SHRINK_DURATION);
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
    }
  }
}
