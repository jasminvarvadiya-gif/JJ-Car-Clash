import type { WeaponType } from './weapons';

/**
 * Strongly typed multiplayer abstraction layer backed by Colyseus
 * (with automatic graceful fallback to Offline Solo vs Bots mode if
 * the server at VITE_SERVER_URL is unreachable).
 */

export type NetworkProvider = 'local' | 'colyseus';
export type ConnectionStatus = 'connecting' | 'online' | 'offline';

export interface NetworkConfig {
  provider: NetworkProvider;
  serverUrl?: string; // defaults to import.meta.env.VITE_SERVER_URL || "ws://localhost:2567"
  roomId?: string;
  isPrivate?: boolean;
  roomCode?: string;
  mode?: 'DEATHMATCH' | 'ELIMINATION';
  playerName?: string;
  playerColor?: number;
}

export interface NetworkKartState {
  id: string;
  name: string;
  x: number;
  y?: number;
  z: number;
  heading: number;
  speed: number;
  hp: number;
  kills: number;
  color: number;
  alive?: boolean;
  isBot?: boolean;
  isHiddenInGrass?: boolean;
  weaponType?: WeaponType | null;
  shieldActive?: boolean;
  isHost?: boolean;
}

export interface NetworkCallbacks {
  onPlayerJoin?: (player: { id: string; name: string; color: number; isBot?: boolean }) => void;
  onPlayerLeave?: (playerId: string) => void;
  onRemoteState?: (states: NetworkKartState[]) => void;
  onFireEvent?: (event: { ownerId: string; weapon: WeaponType; x: number; z: number; rotY: number }) => void;
  onConnectionChange?: (connected: boolean, status?: ConnectionStatus) => void;
  onStatusChange?: (status: ConnectionStatus) => void;
}

export interface NetworkAdapter {
  readonly provider: NetworkProvider;
  readonly isConnected: boolean;
  readonly status: ConnectionStatus;
  readonly serverUrl: string;
  connect(callbacks: NetworkCallbacks): Promise<void>;
  sendLocalState(state: NetworkKartState): void;
  sendFireEvent(weapon: WeaponType, x: number, z: number, heading: number): void;
  sendHitEvent?(targetId: string, damage: number, weapon: WeaponType, x: number, y: number, z: number): void;
  sendHealEvent?(amount: number): void;
  sendPickupEvent?(boxId: string): void;
  sendStartMatch?(): void;
  disconnect(): void;
}

export function getDefaultServerUrl(): string {
  const envUrl = import.meta.env.VITE_SERVER_URL as string | undefined;
  return envUrl && envUrl.trim().length > 0 ? envUrl.trim() : 'ws://localhost:2567';
}

function toHttpHealthUrl(wsUrl: string): string {
  const httpBase = wsUrl
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
  return `${httpBase}/health`;
}

/**
 * Smooth exponential client-side interpolation (lerp) helper so remote
 * karts glide cleanly at 60 FPS even over jittery internet connections.
 */
export function interpolateAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export function interpolateKartTransform(
  current: { x: number; z: number; heading: number },
  target: { x: number; z: number; heading: number },
  dt: number
): { x: number; z: number; heading: number } {
  const alpha = 1 - Math.exp(-12 * Math.min(dt, 0.05));
  return {
    x: current.x + (target.x - current.x) * alpha,
    z: current.z + (target.z - current.z) * alpha,
    heading: interpolateAngle(current.heading, target.heading, alpha),
  };
}

/**
 * Probes the Colyseus server /health endpoint quickly (1.5s timeout).
 * Returns true if the server is online and reachable.
 */
export async function checkServerHealth(serverUrl = getDefaultServerUrl()): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(toHttpHealthUrl(serverUrl), {
      method: 'GET',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export class LocalLoopbackAdapter implements NetworkAdapter {
  public readonly provider: NetworkProvider = 'local';
  public readonly serverUrl: string;
  public isConnected = false;
  public status: ConnectionStatus = 'offline';

  constructor(serverUrl = getDefaultServerUrl()) {
    this.serverUrl = serverUrl;
  }

  public async connect(callbacks: NetworkCallbacks): Promise<void> {
    this.isConnected = false;
    this.status = 'offline';
    callbacks.onStatusChange?.('offline');
    callbacks.onConnectionChange?.(false, 'offline');
  }

  public sendLocalState(_state: NetworkKartState): void {
    // No-op in local offline mode
  }

  public sendFireEvent(_weapon: WeaponType, _x: number, _z: number, _heading: number): void {
    // No-op in local offline mode
  }

  public disconnect(): void {
    this.isConnected = false;
    this.status = 'offline';
  }
}

/**
 * Colyseus WebSocket adapter with ~20Hz throttled state sending and
 * automatic graceful fallback to Offline Mode when /server is unreachable.
 */
export class ColyseusAdapter implements NetworkAdapter {
  public readonly provider: NetworkProvider = 'colyseus';
  public readonly serverUrl: string;
  public isConnected = false;
  public status: ConnectionStatus = 'connecting';

  private lastStateSentMs = 0;
  private config: NetworkConfig;
  private room: {
    send: (type: string, payload?: unknown) => void;
    leave: () => void;
  } | null = null;

  constructor(config: NetworkConfig) {
    this.config = config;
    this.serverUrl = config.serverUrl || getDefaultServerUrl();
  }

  public async connect(callbacks: NetworkCallbacks): Promise<void> {
    this.status = 'connecting';
    callbacks.onStatusChange?.('connecting');

    const healthy = await checkServerHealth(this.serverUrl);
    if (!healthy) {
      this.isConnected = false;
      this.status = 'offline';
      callbacks.onStatusChange?.('offline');
      callbacks.onConnectionChange?.(false, 'offline');
      console.info(
        `[Network] Colyseus server unreachable at ${this.serverUrl} — falling back to Offline Mode.`
      );
      return;
    }

    try {
      // Optional runtime import so frontend builds cleanly even before installing colyseus.js
      const modName = 'colyseus.js';
      const colyseusMod = (await import(/* @vite-ignore */ modName)) as {
        Client?: new (url: string) => {
          joinOrCreate: (
            roomName: string,
            options: Record<string, unknown>
          ) => Promise<{
            sessionId: string;
            send: (type: string, payload?: unknown) => void;
            leave: () => void;
            onMessage: (type: string, cb: (data: unknown) => void) => void;
          }>;
        };
      };

      if (!colyseusMod?.Client) {
        throw new Error('colyseus.js Client export not found');
      }

      const client = new colyseusMod.Client(this.serverUrl);
      const room = await client.joinOrCreate('arena', {
        name: this.config.playerName || 'Racer',
        color: this.config.playerColor ?? 0x06b6d4,
        isPrivate: Boolean(this.config.isPrivate),
        roomCode: this.config.roomCode,
        mode: this.config.mode || 'DEATHMATCH',
      });

      this.room = room;
      this.isConnected = true;
      this.status = 'online';
      callbacks.onStatusChange?.('online');
      callbacks.onConnectionChange?.(true, 'online');

      room.onMessage('fire', (evt) => {
        callbacks.onFireEvent?.(
          evt as { ownerId: string; weapon: WeaponType; x: number; z: number; rotY: number }
        );
      });
    } catch (err) {
      console.info('[Network] Colyseus join failed — falling back to Offline Mode.', err);
      this.isConnected = false;
      this.status = 'offline';
      callbacks.onStatusChange?.('offline');
      callbacks.onConnectionChange?.(false, 'offline');
    }
  }

  public sendLocalState(state: NetworkKartState): void {
    if (!this.room || !this.isConnected) return;
    const now = performance.now();
    // Throttle to ~16.7Hz (60ms) to keep bandwidth ultra-light
    if (now - this.lastStateSentMs < 60) return;
    this.lastStateSentMs = now;
    this.room.send('state', {
      x: state.x,
      y: state.y ?? 0,
      z: state.z,
      rotY: state.heading,
      speed: state.speed,
      isHiddenInGrass: Boolean(state.isHiddenInGrass),
      activeWeapon: state.weaponType ?? '',
      shieldActive: Boolean(state.shieldActive),
    });
  }

  public sendFireEvent(weapon: WeaponType, x: number, z: number, heading: number): void {
    this.room?.send('fire', { weapon, x, z, rotY: heading });
  }

  public sendHitEvent(
    targetId: string,
    damage: number,
    weapon: WeaponType,
    x: number,
    y: number,
    z: number
  ): void {
    this.room?.send('hit', {
      targetId,
      damage,
      weapon,
      impactX: x,
      impactY: y,
      impactZ: z,
    });
  }

  public sendHealEvent(amount: number): void {
    this.room?.send('heal', { amount });
  }

  public sendPickupEvent(boxId: string): void {
    this.room?.send('pickup', { boxId });
  }

  public sendStartMatch(): void {
    this.room?.send('START_MATCH');
  }

  public disconnect(): void {
    this.room?.leave();
    this.room = null;
    this.isConnected = false;
    this.status = 'offline';
  }
}

export function createNetworkAdapter(config: NetworkConfig): NetworkAdapter {
  if (config.provider === 'colyseus') {
    return new ColyseusAdapter(config);
  }
  return new LocalLoopbackAdapter(config.serverUrl);
}
