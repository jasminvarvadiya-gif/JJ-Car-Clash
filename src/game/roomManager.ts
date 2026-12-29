import { Client, type Room } from 'colyseus.js';
import { getDefaultServerUrl } from './network';
import type { WeaponType } from './weapons';

export type MatchRules = 'deathmatch' | 'elimination' | 'grandprix' | 'team4v4' | 'crownrush';

function toServerMode(rules: MatchRules): string {
  if (rules === 'elimination') return 'ELIMINATION';
  if (rules === 'grandprix') return 'GRANDPRIX';
  if (rules === 'team4v4') return 'TEAM4V4';
  if (rules === 'crownrush') return 'CROWNRUSH';
  return 'DEATHMATCH';
}

function fromServerMode(mode?: string): MatchRules {
  if (mode === 'ELIMINATION') return 'elimination';
  if (mode === 'GRANDPRIX') return 'grandprix';
  if (mode === 'TEAM4V4') return 'team4v4';
  if (mode === 'CROWNRUSH') return 'crownrush';
  return 'deathmatch';
}

export interface RoomPlayer {
  id: string;
  name: string;
  color: number;
  isHost: boolean;
  isLocal: boolean;
  lastSeen: number;
}

export interface RoomKartSyncPayload {
  id: string;
  name: string;
  color: number;
  x: number;
  y?: number;
  z: number;
  heading: number;
  speed: number;
  hp: number;
  kills: number;
  alive: boolean;
  weaponType: WeaponType | null;
  shieldActive?: boolean;
  crownPoints?: number;
}

type RoomMessage =
  | { type: 'hello'; player: Omit<RoomPlayer, 'isLocal' | 'lastSeen'> }
  | { type: 'roster'; players: Array<Omit<RoomPlayer, 'isLocal' | 'lastSeen'>>; matchRules: MatchRules }
  | { type: 'rules'; matchRules: MatchRules }
  | { type: 'leave'; id: string }
  | { type: 'start'; matchRules: MatchRules; fillBots?: boolean }
  | { type: 'state'; state: RoomKartSyncPayload };

export interface RoomSyncSnapshot {
  mapId?: string;
  weather?: string;
  timer?: number;
  overdrive?: boolean;
  phase?: string;
  safeZoneRadius?: number;
  crownHolderId?: string;
  crownX?: number;
  crownZ?: number;
  crownDropped?: boolean;
  crownPointsById?: Record<string, number>;
}

export interface ServerCrownEvent {
  kind: 'picked' | 'dropped' | 'reset';
  holderId?: string;
  holderName?: string;
  x?: number;
  z?: number;
  reason?: string;
}

export interface ServerMatchOverPayload {
  mode: MatchRules;
  winnerId: string;
  winnerName: string;
  winnerKills: number;
  winnerPoints: number;
}

export interface RoomManagerCallbacks {
  onPlayersChange?: (players: RoomPlayer[]) => void;
  onRulesChange?: (rules: MatchRules) => void;
  onMatchStart?: (rules: MatchRules, fillBots: boolean) => void;
  onRemoteState?: (state: RoomKartSyncPayload) => void;
  onRoomSync?: (sync: RoomSyncSnapshot) => void;
  onCrownEvent?: (evt: ServerCrownEvent) => void;
  onServerMatchOver?: (payload: ServerMatchOverPayload) => void;
  onError?: (message: string) => void;
}

const ROOM_FETCH_TIMEOUT_MS = 4500;
const ROOM_JOIN_TIMEOUT_MS = 6000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function generateRoomCode(): string {
  return String(1000 + Math.floor(Math.random() * 9000));
}

/**
 * Lightweight 4-digit Private Friend Room manager backed by BroadcastChannel
 * so multiple browser tabs/windows on the same origin can join the same room
 * code with strictly ZERO AI bots. Swappable with PeerJS / Colyseus later.
 */
export class PrivateRoomManager {
  public readonly maxPlayers = 10;
  private code: string | null = null;
  private isHost = false;
  private localId = '';
  private matchRules: MatchRules = 'deathmatch';
  private players = new Map<string, RoomPlayer>();
  private channel: BroadcastChannel | null = null;
  private colyseusRoom: Room | null = null;
  private callbacks: RoomManagerCallbacks;
  private heartbeatTimer: number | null = null;
  private lastStateSentAt = 0;
  private joinInFlightCode: string | null = null;

  constructor(callbacks: RoomManagerCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public getCode(): string | null {
    return this.code;
  }

  public getColyseusRoom(): Room | null {
    return this.colyseusRoom;
  }

  public isServerConnected(): boolean {
    return this.colyseusRoom !== null;
  }

  public sendHitEvent(payload: {
    targetId: string;
    damage: number;
    weapon: string;
    impactX?: number;
    impactY?: number;
    impactZ?: number;
  }): void {
    if (!this.colyseusRoom) return;
    this.colyseusRoom.send('hit', payload);
  }

  public getIsHost(): boolean {
    return this.isHost;
  }

  public getMatchRules(): MatchRules {
    return this.matchRules;
  }

  public setMatchRules(rules: MatchRules): void {
    if (this.code && !this.isHost) return;
    this.matchRules = rules;
    if (this.colyseusRoom && this.isHost) {
      this.colyseusRoom.send('SET_MODE', {
        mode: toServerMode(rules),
      });
    } else if (this.code && this.isHost) {
      this.broadcast({ type: 'rules', matchRules: rules });
    }
    this.callbacks.onRulesChange?.(rules);
  }

  public getPlayers(): RoomPlayer[] {
    return Array.from(this.players.values());
  }

  public createRoom(localId: string, name: string, color: number): string {
    const code = generateRoomCode();
    this.enterRoom(code, true, localId, name, color);
    void this.tryConnectColyseus(code, true, name, color);
    return code;
  }

  public joinRoom(code: string, localId: string, name: string, color: number): void {
    const clean = code.trim().toUpperCase().replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      this.callbacks.onError?.('Please enter a valid 4-digit room code.');
      return;
    }
    this.enterRoom(clean, false, localId, name, color);
    void this.tryConnectColyseus(clean, false, name, color);
  }

  private async tryConnectColyseus(
    code: string,
    asHost: boolean,
    name: string,
    color: number
  ): Promise<void> {
    // Single-flight guard prevents duplicate Colyseus joins on rapid taps / StrictMode remounts
    if (this.joinInFlightCode === code) return;
    this.joinInFlightCode = code;

    const wsUrl = getDefaultServerUrl();
    const httpBase = wsUrl
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://')
      .replace(/\/+$/, '');

    try {
      const client = new Client(wsUrl);
      let room: Room;
      if (asHost) {
        room = await withTimeout(
          client.create('arena', {
            isPrivate: true,
            roomCode: code,
            name,
            color,
            mode: toServerMode(this.matchRules),
          }),
          ROOM_JOIN_TIMEOUT_MS,
          'Private room create'
        );
      } else {
        const abort = new AbortController();
        const abortTimer = window.setTimeout(() => abort.abort(), ROOM_FETCH_TIMEOUT_MS);
        let res: Response;
        try {
          res = await fetch(`${httpBase}/room/${code}`, { signal: abort.signal });
        } finally {
          window.clearTimeout(abortTimer);
        }
        if (!res.ok) {
          this.leaveRoom();
          this.callbacks.onError?.('Invalid room code — room not found.');
          return;
        }
        const data = (await res.json()) as { ok?: boolean; roomId?: string };
        if (!data.ok || !data.roomId) {
          this.leaveRoom();
          this.callbacks.onError?.('Invalid room code — room not found.');
          return;
        }
        room = await withTimeout(
          client.joinById(data.roomId, { name, color }),
          ROOM_JOIN_TIMEOUT_MS,
          'Private room join'
        );
      }

      // If user already left while connecting, close cleanly
      if (this.code !== code) {
        await room.leave();
        return;
      }

      // Connected to real online Colyseus room — stop BroadcastChannel fallback
      if (this.heartbeatTimer !== null) {
        window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (this.channel) {
        this.channel.close();
        this.channel = null;
      }

      this.colyseusRoom = room;
      this.localId = room.sessionId;

      room.onMessage(
        'roster',
        (payload: {
          mode?: string;
          players?: Array<{ id: string; name: string; color: number; isHost: boolean }>;
        }) => {
          if (!payload) return;
          if (payload.mode) {
            const nextRules = fromServerMode(payload.mode);
            if (nextRules !== this.matchRules) {
              this.matchRules = nextRules;
              this.callbacks.onRulesChange?.(nextRules);
            }
          }
          if (Array.isArray(payload.players) && payload.players.length > 0) {
            const nextPlayers = new Map<string, RoomPlayer>();
            for (const p of payload.players) {
              const isLocal = p.id === room.sessionId;
              if (isLocal) this.isHost = Boolean(p.isHost);
              nextPlayers.set(p.id, {
                id: p.id,
                name: p.name || 'Racer',
                color: typeof p.color === 'number' ? p.color : 0x06b6d4,
                isHost: Boolean(p.isHost),
                isLocal,
                lastSeen: Date.now(),
              });
            }
            this.players = nextPlayers;
            this.emitPlayers();
          }
        }
      );

      room.onMessage(
        'remote_state',
        (p: {
          id: string;
          name?: string;
          color?: number;
          x: number;
          z: number;
          rotY?: number;
          speed?: number;
          hp?: number;
          kills?: number;
          alive?: boolean;
          activeWeapon?: string;
        }) => {
          if (!p || p.id === room.sessionId) return;
          this.callbacks.onRemoteState?.({
            id: p.id,
            name: p.name || 'Racer',
            color: typeof p.color === 'number' ? p.color : 0x06b6d4,
            x: p.x,
            z: p.z,
            heading: typeof p.rotY === 'number' ? p.rotY : 0,
            speed: typeof p.speed === 'number' ? p.speed : 0,
            hp: typeof p.hp === 'number' ? p.hp : 100,
            kills: typeof p.kills === 'number' ? p.kills : 0,
            alive: p.alive !== false,
            weaponType: (p.activeWeapon || null) as WeaponType | null,
          });
        }
      );

      room.onMessage('match_started', (payload: { mode?: string; fillBots?: boolean }) => {
        const rules: MatchRules = fromServerMode(payload?.mode);
        this.matchRules = rules;
        this.callbacks.onRulesChange?.(rules);
        this.callbacks.onMatchStart?.(rules, Boolean(payload?.fillBots));
      });

      room.onMessage('crown_event', (evt: ServerCrownEvent) => {
        if (!evt) return;
        this.callbacks.onCrownEvent?.({
          ...evt,
          holderId: evt.holderId === room.sessionId ? 'local-player' : evt.holderId,
        });
      });

      room.onMessage(
        'match_over',
        (payload: {
          mode?: string;
          winnerId?: string;
          winnerName?: string;
          winnerKills?: number;
          winnerPoints?: number;
        }) => {
          if (!payload) return;
          this.callbacks.onServerMatchOver?.({
            mode: fromServerMode(payload.mode),
            winnerId: payload.winnerId === room.sessionId ? 'local-player' : (payload.winnerId || ''),
            winnerName: payload.winnerName || 'Winner',
            winnerKills: Number(payload.winnerKills || 0),
            winnerPoints: Number(payload.winnerPoints || 0),
          });
        }
      );

      room.onMessage('error', (payload: { message?: string }) => {
        if (payload?.message) this.callbacks.onError?.(payload.message);
      });

      room.onStateChange((state: {
        mode?: string;
        phase?: string;
        timer?: number;
        overdrive?: boolean;
        mapId?: string;
        weather?: string;
        safeZoneRadius?: number;
        crownHolderId?: string;
        crownX?: number;
        crownZ?: number;
        crownDropped?: boolean;
        players?: {
          forEach?: (
            cb: (
              p: {
                id?: string;
                name?: string;
                color?: number;
                x?: number;
                z?: number;
                rotY?: number;
                speed?: number;
                hp?: number;
                kills?: number;
                crownPoints?: number;
                alive?: boolean;
                isBot?: boolean;
                isHost?: boolean;
                activeWeapon?: string;
              },
              key: string
            ) => void
          ) => void;
        };
      }) => {
        if (!state) return;
        const nextRules: MatchRules = fromServerMode(state.mode);
        if (nextRules !== this.matchRules) {
          this.matchRules = nextRules;
          this.callbacks.onRulesChange?.(nextRules);
        }

        const crownPointsById: Record<string, number> = {};
        if (state.players && typeof state.players.forEach === 'function') {
          state.players.forEach((p, key) => {
            if (!p) return;
            const rawId = p.id || key;
            const mappedId = rawId === room.sessionId ? 'local-player' : rawId;
            if (typeof p.crownPoints === 'number') {
              crownPointsById[mappedId] = p.crownPoints;
            }
          });
        }

        const rawHolder = typeof state.crownHolderId === 'string' ? state.crownHolderId : '';
        const mappedHolder = rawHolder === room.sessionId ? 'local-player' : rawHolder;

        // Defensively sync room map/weather/timer/overdrive/crown for late-joining mobile clients
        this.callbacks.onRoomSync?.({
          mapId: typeof state.mapId === 'string' ? state.mapId : undefined,
          weather: typeof state.weather === 'string' ? state.weather : undefined,
          timer: typeof state.timer === 'number' ? state.timer : undefined,
          overdrive: typeof state.overdrive === 'boolean' ? state.overdrive : undefined,
          phase: typeof state.phase === 'string' ? state.phase : undefined,
          safeZoneRadius: typeof state.safeZoneRadius === 'number' ? state.safeZoneRadius : undefined,
          crownHolderId: mappedHolder,
          crownX: typeof state.crownX === 'number' ? state.crownX : undefined,
          crownZ: typeof state.crownZ === 'number' ? state.crownZ : undefined,
          crownDropped: typeof state.crownDropped === 'boolean' ? state.crownDropped : undefined,
          crownPointsById,
        });

        if (!state.players || typeof state.players.forEach !== 'function') return;
        const nextPlayers = new Map<string, RoomPlayer>();
        state.players.forEach((p, key) => {
          if (!p || p.isBot) return;
          const id = p.id || key;
          const isLocal = id === room.sessionId;
          if (isLocal) {
            this.isHost = Boolean(p.isHost);
          }
          nextPlayers.set(id, {
            id,
            name: p.name || 'Racer',
            color: typeof p.color === 'number' ? p.color : 0x06b6d4,
            isHost: Boolean(p.isHost),
            isLocal,
            lastSeen: Date.now(),
          });
          if (!isLocal && typeof p.x === 'number' && typeof p.z === 'number') {
            this.callbacks.onRemoteState?.({
              id,
              name: p.name || 'Racer',
              color: typeof p.color === 'number' ? p.color : 0x06b6d4,
              x: p.x,
              z: p.z,
              heading: typeof p.rotY === 'number' ? p.rotY : 0,
              speed: typeof p.speed === 'number' ? p.speed : 0,
              hp: typeof p.hp === 'number' ? p.hp : 100,
              kills: typeof p.kills === 'number' ? p.kills : 0,
              alive: p.alive !== false,
              weaponType: (p.activeWeapon || null) as WeaponType | null,
            });
          }
        });

        if (nextPlayers.size > 0) {
          this.players = nextPlayers;
          this.emitPlayers();
        }
      });
    } catch (err) {
      if (!asHost) {
        const msg = err instanceof Error ? err.message : String(err);
        const lower = msg.toLowerCase();
        if (lower.includes('full') || lower.includes('maxclients') || lower.includes('locked')) {
          this.leaveRoom();
          this.callbacks.onError?.('Room is full or match already started.');
          return;
        }
      }
      // Server unreachable / waking up: stay on BroadcastChannel local fallback cleanly
      console.warn('[RoomManager] Colyseus unavailable or timed out; using local fallback.', err);
    } finally {
      if (this.joinInFlightCode === code) {
        this.joinInFlightCode = null;
      }
    }
  }

  private enterRoom(
    code: string,
    asHost: boolean,
    localId: string,
    name: string,
    color: number
  ): void {
    this.leaveRoom();
    this.code = code;
    this.isHost = asHost;
    this.localId = localId;

    const self: RoomPlayer = {
      id: localId,
      name,
      color,
      isHost: asHost,
      isLocal: true,
      lastSeen: Date.now(),
    };
    this.players.set(localId, self);

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`kart-arena-room-${code}`);
      this.channel.onmessage = (evt: MessageEvent<RoomMessage>) => {
        this.handleMessage(evt.data);
      };
      this.broadcast({
        type: 'hello',
        player: { id: localId, name, color, isHost: asHost },
      });
    }

    this.heartbeatTimer = window.setInterval(() => {
      if (!this.code) return;
      const now = Date.now();
      let changed = false;
      for (const [id, p] of this.players.entries()) {
        if (!p.isLocal && now - p.lastSeen > 4500) {
          this.players.delete(id);
          changed = true;
        }
      }
      if (changed) this.emitPlayers();

      const me = this.players.get(this.localId);
      if (me) {
        this.broadcast({
          type: 'hello',
          player: { id: me.id, name: me.name, color: me.color, isHost: me.isHost },
        });
      }
    }, 1500);

    this.emitPlayers();
  }

  public updateLocalProfile(name: string, color: number): void {
    const me = this.players.get(this.localId);
    if (!me) return;
    me.name = name;
    me.color = color;
    this.emitPlayers();
    this.broadcast({
      type: 'hello',
      player: { id: me.id, name, color, isHost: me.isHost },
    });
  }

  public startMatch(fillBots = false): boolean {
    if (!this.isHost) return false;
    if (!fillBots && this.players.size < 2) return false;
    if (this.colyseusRoom) {
      this.colyseusRoom.send('START_MATCH', { fillBots });
      return true;
    }
    this.broadcast({ type: 'start', matchRules: this.matchRules, fillBots });
    this.callbacks.onMatchStart?.(this.matchRules, fillBots);
    return true;
  }

  public sendKartState(state: RoomKartSyncPayload): void {
    if (this.colyseusRoom) {
      const now = performance.now();
      if (now - this.lastStateSentAt < 50) return;
      this.lastStateSentAt = now;
      this.colyseusRoom.send('state', {
        x: state.x,
        y: state.y ?? 0,
        z: state.z,
        rotY: state.heading,
        speed: state.speed,
        activeWeapon: state.weaponType || '',
        shieldActive: Boolean(state.shieldActive),
      });
      return;
    }
    if (!this.channel) return;
    this.broadcast({ type: 'state', state });
  }

  public leaveRoom(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.colyseusRoom) {
      void this.colyseusRoom.leave();
      this.colyseusRoom = null;
    }
    if (this.channel) {
      this.broadcast({ type: 'leave', id: this.localId });
      this.channel.close();
      this.channel = null;
    }
    this.code = null;
    this.isHost = false;
    this.players.clear();
    this.emitPlayers();
  }

  private broadcast(msg: RoomMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // Ignore closed channel
    }
  }

  private handleMessage(msg: RoomMessage): void {
    if (!msg) return;
    if (msg.type === 'hello') {
      const existing = this.players.get(msg.player.id);
      if (!existing && this.players.size >= this.maxPlayers) return;
      const isNew = !existing;
      this.players.set(msg.player.id, {
        ...msg.player,
        isLocal: msg.player.id === this.localId,
        lastSeen: Date.now(),
      });
      if (isNew) {
        // Host shares the full roster & current match rules with newly joined friends
        if (this.isHost) {
          this.broadcast({
            type: 'roster',
            matchRules: this.matchRules,
            players: Array.from(this.players.values()).map((p) => ({
              id: p.id,
              name: p.name,
              color: p.color,
              isHost: p.isHost,
            })),
          });
        }
        this.emitPlayers();
      }
    } else if (msg.type === 'roster') {
      let changed = false;
      if (msg.matchRules && msg.matchRules !== this.matchRules) {
        this.matchRules = msg.matchRules;
        this.callbacks.onRulesChange?.(msg.matchRules);
      }
      for (const p of msg.players) {
        if (this.players.size >= this.maxPlayers && !this.players.has(p.id)) continue;
        if (!this.players.has(p.id)) changed = true;
        this.players.set(p.id, {
          ...p,
          isLocal: p.id === this.localId,
          lastSeen: Date.now(),
        });
      }
      if (changed) this.emitPlayers();
    } else if (msg.type === 'rules') {
      this.matchRules = msg.matchRules;
      this.callbacks.onRulesChange?.(msg.matchRules);
    } else if (msg.type === 'leave') {
      if (this.players.delete(msg.id)) {
        this.emitPlayers();
      }
    } else if (msg.type === 'start') {
      const rules = msg.matchRules ?? this.matchRules;
      this.matchRules = rules;
      this.callbacks.onRulesChange?.(rules);
      this.callbacks.onMatchStart?.(rules, Boolean(msg.fillBots));
    } else if (msg.type === 'state') {
      if (msg.state.id !== this.localId) {
        this.callbacks.onRemoteState?.(msg.state);
      }
    }
  }

  private emitPlayers(): void {
    this.callbacks.onPlayersChange?.(this.getPlayers());
  }

  public dispose(): void {
    this.leaveRoom();
  }
}
