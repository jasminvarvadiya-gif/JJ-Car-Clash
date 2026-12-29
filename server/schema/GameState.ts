import { MapSchema, Schema, type } from '@colyseus/schema';

export type ServerMatchMode = 'DEATHMATCH' | 'ELIMINATION' | 'GRANDPRIX' | 'TEAM4V4' | 'CROWNRUSH';
export type ServerMatchPhase = 'LOBBY' | 'PLAYING' | 'ENDED';

export class PlayerState extends Schema {
  @type('string') id: string = '';
  @type('string') name: string = 'Player';
  @type('number') color: number = 0x06b6d4;
  @type('number') x: number = 0;
  @type('number') y: number = 0;
  @type('number') z: number = 0;
  @type('number') rotY: number = 0;
  @type('number') speed: number = 0;
  @type('number') hp: number = 100;
  @type('number') kills: number = 0;
  @type('number') deaths: number = 0;
  @type('number') crownPoints: number = 0;
  @type('boolean') alive: boolean = true;
  @type('boolean') isBot: boolean = false;
  @type('boolean') isHiddenInGrass: boolean = false;
  @type('string') activeWeapon: string = '';
  @type('boolean') shieldActive: boolean = false;
  @type('boolean') isHost: boolean = false;
  @type('string') team: string = 'blue';
  @type('string') statusEffect: string = '';
}

export class GameState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type('string') mode: ServerMatchMode = 'DEATHMATCH';
  @type('string') phase: ServerMatchPhase = 'LOBBY';
  @type('number') timer: number = 180;
  @type('string') roomCode: string = '';
  @type('boolean') isPrivate: boolean = false;
  @type('boolean') overdrive: boolean = false;
  @type('number') safeZoneRadius: number = 104;
  @type('string') weather: string = 'MORNING';
  @type('string') mapId: string = 'alpine';
  @type('string') crownHolderId: string = '';
  @type('number') crownX: number = 0;
  @type('number') crownY: number = 1.8;
  @type('number') crownZ: number = 0;
  @type('boolean') crownDropped: boolean = false;
}
