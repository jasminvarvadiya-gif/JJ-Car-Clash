import * as THREE from 'three';
import {
  INVULN_DURATION,
  MAX_HP,
  RESPAWN_DURATION,
  createKartMesh,
  disposeKartRig,
  resolveKartCollisions,
  setKartColors,
  setKartOpacity,
  setKartTopper,
  setKartWeatherVisuals,
  syncKartVisuals,
  updateKartPhysics,
  type ArenaObstacle,
  type KartEntity,
  type KartInput,
  type TeamId,
} from './kart';
import {
  BotManager,
  MAX_PLAYERS,
  getBotDifficultyForKills,
  type BotAgent,
  type BotDifficultyTier,
  type LobbySnapshot,
} from './botManager';
import { EffectsManager } from './effects';
import { PickupManager, BOOST_PAD_DURATION, HEALTH_HEAL_AMOUNT } from './pickups';
import {
  computeKartModifiers,
  getBoostTrailById,
  type PlayerUpgradeLevels,
  type VehicleId,
} from './garage';
import {
  WeaponManager,
  createStarterWeapon,
  findHomingTarget,
  rollRandomWeapon,
  type HitEvent,
  type WeaponState,
  type WeaponType,
} from './weapons';
import { SoundEngine } from './audio';
import { createNetworkAdapter, interpolateAngle, type NetworkAdapter } from './network';
import {
  WEATHER_PRESETS,
  WeatherSystem,
  type WeatherType,
} from './weather';
import {
  buildMapPropsGroup,
  disposeMapPropsGroup,
  getBridgeCeilingY,
  getMapById,
  getNextMapId,
  sampleMapSurfaceHeight,
  type MapId,
} from '../maps/maps';
import type { MatchRules, RoomKartSyncPayload, RoomPlayer } from './roomManager';
import * as sdk from './sdk';
import { getSkinById, type KartSkin, type TopperId } from './skins';
import type { MiniMapState } from '../components/MiniMap';
import {
  ARENA_HILLS,
  GRASS_PATCHES,
  POND_CONFIG,
  ValleyEnvironment,
  getStealthGrassPatch,
  getTerrainHeight,
  isInPond,
} from './environment';

export const MATCH_DURATION_SECONDS = 180; // 3-minute match
export const OVERDRIVE_THRESHOLD_SECONDS = 30;
const KILL_STREAK_TIMEOUT_SECONDS = 10;

export interface DamageNumberEvent {
  id: number;
  x: number; // screen px
  y: number; // screen px
  text: string;
  isCrit: boolean;
  isBlocked?: boolean;
}

export interface KartOverheadTag {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  isPlayer: boolean;
  team?: TeamId;
  isRevenge?: boolean;
  hasCrown?: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  kills: number;
  isPlayer: boolean;
  isBot: boolean;
  color: string;
}

export interface KillFeedItem {
  id: number;
  text: string;
  weapon: WeaponType;
  involvesPlayer: boolean;
}

export interface MatchOverSummary {
  winnerName: string;
  winnerKills: number;
  winnerIsPlayer: boolean;
  standings: LeaderboardEntry[];
  mode?: MatchRules;
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  drift: boolean;
  fire: boolean;
  steerAxis?: number;
  throttleAxis?: number;
}

export interface ArenaSceneCallbacks {
  initialPlayerName?: string;
  initialSkin?: KartSkin;
  initialTopper?: TopperId;
  initialMuted?: boolean;
  onLobbyChange?: (snapshot: LobbySnapshot) => void;
  onPlayerTelemetry?: (data: {
    speedKmh: number;
    driftCharge: number; // 0..1
    isBoosting: boolean;
    hp: number;
    maxHp: number;
    alive: boolean;
    respawnTimer: number;
    weapon: WeaponState | null;
    timeRemaining: number;
    isHidden: boolean;
    shieldTimer: number;
    isOverdrive: boolean;
    matchRules: MatchRules;
    aliveCount: number;
    totalCount: number;
    playerRank: number | null;
    spectatingName: string | null;
    zoneShrinking: boolean;
    outsideZone: boolean;
    weather: WeatherType;
    blueScore: number;
    redScore: number;
    killCamName: string | null;
    mapId: MapId;
  }) => void;
  onLeaderboardChange?: (entries: LeaderboardEntry[]) => void;
  onKillFeedChange?: (items: KillFeedItem[]) => void;
  onMatchOver?: (summary: MatchOverSummary | null) => void;
  onPlayerKill?: (victimName: string, weapon: WeaponType) => void;
  onWeaponPickup?: (weapon: WeaponState) => void;
  onKillStreak?: (streak: number, label: string) => void;
  onDamageNumber?: (event: DamageNumberEvent) => void;
  onOverheadTags?: (tags: KartOverheadTag[]) => void;
  onImpactFlash?: (intensity: number) => void;
  onOverdrive?: () => void;
  onPlayerDamaged?: (amount: number) => void;
  onPlayerHealed?: (amount: number) => void;
  onLocalStateBroadcast?: (state: RoomKartSyncPayload) => void;
  onMuteChange?: (muted: boolean) => void;
  onBotDifficultyChange?: (tier: BotDifficultyTier) => void;
}

export interface ArenaSceneController {
  botManager: BotManager;
  network: NetworkAdapter;
  startMatch: () => void;
  restartMatch: () => void;
  returnToMenu: () => void;
  setGameMode: (mode: 'solo' | 'private') => void;
  setPrivateBotBackfill: (enabled: boolean) => void;
  setMatchRules: (rules: MatchRules) => void;
  setWeather: (weather: WeatherType) => void;
  setWeatherAutoCycle: (enabled: boolean) => void;
  setMapId: (mapId: MapId) => void;
  getMapId: () => MapId;
  setPaused: (paused: boolean) => void;
  setMuted: (muted: boolean) => void;
  revivePlayer: () => void;
  spectatePrev: () => void;
  spectateNext: () => void;
  syncRoomPlayers: (players: RoomPlayer[], localRoomPlayerId: string) => void;
  applyRemoteKartState: (state: RoomKartSyncPayload) => void;
  setPlayerAppearance: (name: string, skin: KartSkin, topper: TopperId) => void;
  setPlayerLoadout: (vehicleId: VehicleId, upgrades: PlayerUpgradeLevels, trailId: string) => void;
  setMenuPreviewVisible: (visible: boolean) => void;
  setLobbyFillCount: (count: number) => void;
  setTouchInput: (input: Partial<TouchInputState>) => void;
  toggleMute: () => boolean;
  playCountdownBeep: (isGo?: boolean) => void;
  getMiniMapState: () => MiniMapState;
  dispose: () => void;
}

const GATE_OBSTACLES: ArenaObstacle[] = [
  { id: 'arch-pillar-left', x: -7.4, z: 0, halfW: 1.65, halfD: 1.75, height: 14.5 },
  { id: 'arch-pillar-right', x: 7.4, z: 0, halfW: 1.65, halfD: 1.75, height: 14.5 },
];

export function createArenaScene(
  container: HTMLElement,
  callbacks: ArenaSceneCallbacks = {}
): ArenaSceneController {
  const scene = new THREE.Scene();
  // Horizon-matched bright daylight sky so distant blue mountains melt smoothly into the fog
  const DAY_SKY = new THREE.Color(0x9bd6ff);
  const DAY_FOG = new THREE.Color(0xc8e7ff);
  const DAY_SUN = new THREE.Color(0xfff5db);
  const DAY_HEMI_SKY = new THREE.Color(0xdbeafe);
  const DAY_HEMI_GROUND = new THREE.Color(0x2f855a);

  // Dramatic warm golden-hour sunset palette for final 30s OVERDRIVE climax
  const SUNSET_SKY = new THREE.Color(0xf97316);
  const SUNSET_FOG = new THREE.Color(0xfdba74);
  const SUNSET_SUN = new THREE.Color(0xffedd5);
  const SUNSET_HEMI_SKY = new THREE.Color(0xfed7aa);
  const SUNSET_HEMI_GROUND = new THREE.Color(0x7c2d12);
  const DAY_RIM = new THREE.Color(0xbae6fd);
  const SUNSET_RIM = new THREE.Color(0xfdba74);

  scene.background = DAY_SKY.clone();
  const fog = new THREE.Fog(DAY_FOG.getHex(), 125, 395);
  scene.fog = fog;

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const camera = new THREE.PerspectiveCamera(60, width / height, 0.5, 520);
  camera.position.set(0, 8.5, -14);

  const isMobileDevice =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.('(pointer: coarse)').matches ||
    width < 768;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isMobileDevice,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice ? 1.5 : 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isMobileDevice;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  // Cinematic 3-point daylight lighting (Sky Hemisphere + Warm Key Sun + Cool Rim Fill)
  const hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x4d7c4f, 0.92);
  hemiLight.position.set(0, 95, 0);
  scene.add(hemiLight);

  const shadowMapSize = isMobileDevice ? 512 : 2048;
  const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.85);
  sunLight.position.set(66, 98, 52);
  sunLight.castShadow = !isMobileDevice;
  sunLight.shadow.mapSize.width = shadowMapSize;
  sunLight.shadow.mapSize.height = shadowMapSize;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 260;
  const d = 88;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00045;
  scene.add(sunLight);

  // Subtle opposite-angle rim/fill light so karts, rocks, and mountains never turn pitch black
  const rimLight = new THREE.DirectionalLight(DAY_RIM.getHex(), 0.62);
  rimLight.position.set(-72, 46, -64);
  rimLight.castShadow = false;
  scene.add(rimLight);

  // Living Open-World Valley Environment (includes 4 driveable mountain hills & central arch ramp!)
  const valley = new ValleyEnvironment(scene);

  // Auto Weather Cycle (CLEAR_DAY -> SUNSET -> RAIN_MIST) — NIGHT removed
  const AUTO_WEATHER_SEQUENCE: WeatherType[] = ['MORNING', 'EVENING', 'RAIN'];
  const AUTO_WEATHER_INTERVAL_SEC = 48;
  const weatherSys = new WeatherSystem(scene, isMobileDevice);
  let activeWeather: WeatherType = 'MORNING';
  let weatherAutoCycle = true;
  let weatherCycleElapsed = 0;
  let weatherCycleIdx = 0;

  // Reusable THREE.Color scratch objects for zero-allocation smooth weather transitions
  const targetSkyColor = new THREE.Color(WEATHER_PRESETS.MORNING.sky);
  const targetFogColor = new THREE.Color(WEATHER_PRESETS.MORNING.fog);
  const targetSunColor = new THREE.Color(WEATHER_PRESETS.MORNING.sunColor);
  const targetHemiSkyColor = new THREE.Color(WEATHER_PRESETS.MORNING.hemiSky);
  const targetHemiGroundColor = new THREE.Color(WEATHER_PRESETS.MORNING.hemiGround);
  const targetRimColor = new THREE.Color(WEATHER_PRESETS.MORNING.rimColor);

  const applyWeather = (type: WeatherType, instant = true) => {
    activeWeather = type;
    weatherSys.setWeather(type);
    const p = WEATHER_PRESETS[type];

    targetSkyColor.setHex(p.sky);
    targetFogColor.setHex(p.fog);
    targetSunColor.setHex(p.sunColor);
    targetHemiSkyColor.setHex(p.hemiSky);
    targetHemiGroundColor.setHex(p.hemiGround);
    targetRimColor.setHex(p.rimColor);

    if (instant) {
      (scene.background as THREE.Color).copy(targetSkyColor);
      fog.color.copy(targetFogColor);
      fog.near = p.fogNear;
      fog.far = p.fogFar;
      sunLight.color.copy(targetSunColor);
      sunLight.intensity = p.sunIntensity;
      hemiLight.color.copy(targetHemiSkyColor);
      hemiLight.groundColor.copy(targetHemiGroundColor);
      hemiLight.intensity = p.hemiIntensity;
      rimLight.color.copy(targetRimColor);
      rimLight.intensity = p.rimIntensity;
    }

    valley.setWeatherAtmosphere({
      cloudColor: p.cloudColor,
      cloudEmissive: p.cloudEmissive,
      mistColor: p.mistColor,
      mistOpacity: p.mistOpacity,
      wetness: p.wetness,
      pollenVisible: p.pollenVisible,
    });

    for (const k of karts.values()) {
      setKartWeatherVisuals(k.rig, p.headlightsOn, p.wetness);
    }

    audio.setRainAmbience(inMenu ? 0 : p.rainLevel);
  };

  const setWeather = (weather: WeatherType) => {
    weatherAutoCycle = false;
    applyWeather(weather, false);
  };

  const setWeatherAutoCycle = (enabled: boolean) => {
    weatherAutoCycle = enabled;
    if (enabled) {
      weatherCycleElapsed = 0;
    }
  };

  // 5 Distinct Multi-Level 3D Maps (Ruined Jungle Pit, Alpine Overpass, Canyon Gorge, Neon Skyway, Glacier Shelf)
  let activeMapId: MapId = 'ruins';
  let activeMapGroup: THREE.Group | null = null;
  let activeMapObstacles: ArenaObstacle[] = [...GATE_OBSTACLES];

  const applyMap = (mapId: MapId, applyTheme = true) => {
    const cfg = getMapById(mapId);
    activeMapId = cfg.id;

    if (activeMapGroup) {
      scene.remove(activeMapGroup);
      disposeMapPropsGroup(activeMapGroup);
      activeMapGroup = null;
    }

    activeMapGroup = buildMapPropsGroup(cfg, getTerrainHeight);
    scene.add(activeMapGroup);
    activeMapObstacles = [...GATE_OBSTACLES, ...cfg.obstacles];

    if (applyTheme && !inMenu) {
      applyWeather(cfg.weather, true);
    }
  };

  const setMapId = (mapId: MapId) => {
    applyMap(mapId, !inMenu);
  };
  const getMapId = (): MapId => activeMapId;

  // Phase 2 & 3 systems
  const effects = new EffectsManager(scene);
  const pickups = new PickupManager(scene);
  const weapons = new WeaponManager(scene, effects);
  const audio = new SoundEngine();
  if (callbacks.initialMuted) {
    audio.setMuted(true);
  }
  const network = createNetworkAdapter({ provider: 'local' });
  const deferredNetTimer = window.setTimeout(() => {
    if (!disposed) void network.connect({});
  }, 0);

  // Seat mystery boxes, health boxes & boost pads cleanly on rolling terrain height
  for (const box of pickups.getBoxes()) {
    box.mesh.position.y = getTerrainHeight(box.x, box.z);
  }
  for (const hb of pickups.getHealthBoxes()) {
    hb.mesh.position.y = getTerrainHeight(hb.x, hb.z);
  }
  for (const pad of pickups.getBoostPads()) {
    const py = getTerrainHeight(pad.x, pad.z) + 0.14;
    pad.mesh.position.y = py;
    // Tilt boost pad along the slope leading toward the hill
    const fwdX = Math.sin(pad.heading);
    const fwdZ = Math.cos(pad.heading);
    const hAhead = getTerrainHeight(pad.x + fwdX * 3.5, pad.z + fwdZ * 3.5);
    const hBehind = getTerrainHeight(pad.x - fwdX * 3.5, pad.z - fwdZ * 3.5);
    const slope = Math.atan2(hAhead - hBehind, 7.0);
    pad.mesh.rotation.order = 'YXZ';
    pad.mesh.rotation.set(slope, pad.heading + Math.PI, 0);
  }

  // Match & Kill Feed state
  let inMenu = true;
  let isPaused = false;
  let matchRules: MatchRules = 'deathmatch';
  let matchTimeRemaining = MATCH_DURATION_SECONDS;
  let matchElapsed = 0;
  let matchEnded = false;
  let isOverdrive = false;
  let sunsetBlend = 0; // 0 = daylight, 1 = golden-hour sunset
  let playerRank: number | null = null;
  let spectateTargetId: string | null = null;

  // Elimination Mode: subtle glowing shrinking Safe Zone / Danger Ring (starts shrinking at 60s)
  const ZONE_START_TIME = 60;
  const ZONE_MAX_RADIUS = 104;
  const ZONE_MIN_RADIUS = 18;
  const ZONE_SHRINK_DURATION = 90;
  let zoneRadius = ZONE_MAX_RADIUS;
  let zoneDamageTimer = 0;
  let lastBotTier: BotDifficultyTier = 'easy';

  const zoneGeo = new THREE.CylinderGeometry(1, 1, 22, 48, 1, true);
  const zoneMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const zoneMesh = new THREE.Mesh(zoneGeo, zoneMat);
  zoneMesh.position.set(0, 10.5, 0);
  zoneMesh.visible = false;
  scene.add(zoneMesh);

  const cycleSpectate = (dir: 1 | -1) => {
    const aliveOthers = Array.from(karts.values()).filter((k) => k.alive && !k.isPlayer);
    if (aliveOthers.length === 0) {
      spectateTargetId = null;
      return;
    }
    const idx = aliveOthers.findIndex((k) => k.id === spectateTargetId);
    const nextIdx = idx < 0 ? 0 : (idx + dir + aliveOthers.length) % aliveOthers.length;
    spectateTargetId = aliveOthers[nextIdx].id;
  };

  let blueScore = 0;
  let redScore = 0;

  const assignTeams = () => {
    if (matchRules !== 'team4v4') {
      for (const k of karts.values()) {
        k.team = undefined;
      }
      return;
    }
    const humans: KartEntity[] = [];
    const bots: KartEntity[] = [];
    for (const k of karts.values()) {
      if (k.isBot) bots.push(k);
      else humans.push(k);
    }
    let blueCount = 0;
    for (const h of humans) {
      if (blueCount < 4) {
        h.team = 'blue';
        blueCount++;
      } else {
        h.team = 'red';
      }
    }
    for (const b of bots) {
      if (blueCount < 4) {
        b.team = 'blue';
        blueCount++;
      } else {
        b.team = 'red';
      }
    }
  };

  // 3 Rotating Arena Themes (auto-rotates between matches; Lobby stays CLEAR_DAY)
  const ARENA_THEMES: WeatherType[] = ['MORNING', 'EVENING', 'NIGHT'];
  let arenaThemeIdx = 0;

  const getWeatherForMode = (_rules: MatchRules): WeatherType => {
    const theme = ARENA_THEMES[arenaThemeIdx % ARENA_THEMES.length];
    return theme;
  };

  const setMatchRules = (rules: MatchRules) => {
    matchRules = rules;
    if (rules === 'team4v4') {
      botManager.setMaxPlayers(8);
      botManager.setBackfillEnabled(true);
    } else {
      botManager.setMaxPlayers(MAX_PLAYERS);
      botManager.setBackfillEnabled(gameMode === 'solo');
    }
    assignTeams();
    applyWeather(getWeatherForMode(rules));
  };

  const spectatePrev = () => cycleSpectate(-1);
  const spectateNext = () => cycleSpectate(1);
  let killFeed: KillFeedItem[] = [];
  let nextKillId = 0;
  let nextDmgNumId = 0;
  let playerKillStreak = 0;
  let killStreakTimer = 0;
  let driftMarkTimer = 0;
  let splashTimer = 0;
  let boostTrailTimer = 0;
  let empSparkTimer = 0;
  let collisionThudTimer = 0;
  let prevPlayerBoostTimer = 0;
  let lockedTarget: KartEntity | null = null;
  let lockFrameCounter = 0;
  let fovKick = 0;
  let killCamTimer = 0;
  let killCamTargetId: string | null = null;
  let killCamKillerName: string | null = null;

  // Revenge target tracking (15s after respawn)
  let revengeTargetId: string | null = null;
  let revengeTimer = 0;

  // Mid-match Golden Crown Mini-Event (reusable single low-poly mesh)
  const crownGeo = new THREE.OctahedronGeometry(0.62, 0);
  const crownMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const crownMesh = new THREE.Mesh(crownGeo, crownMat);
  crownMesh.visible = false;
  scene.add(crownMesh);
  let crownActive = false;
  let crownTimer = 0;
  let crownSpawnedThisMatch = false;
  let crownHolderId: string | null = null;
  let crownX = 0;
  let crownY = 5.6;
  let crownZ = 0;
  let ramCooldownTimer = 0;
  let playerLoadout = {
    speedMult: 1,
    boostDurationMult: 1,
    maxHp: MAX_HP,
    trailColors: getBoostTrailById('default').colors,
  };
  const kartGrassPatch = new Map<string, string | null>();
  const projVec = new THREE.Vector3();

  const emitDamageNumber = (
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    isCrit: boolean,
    isBlocked = false
  ) => {
    if (!callbacks.onDamageNumber || inMenu) return;
    projVec.set(worldX, worldY, worldZ).project(camera);
    // Skip if behind the camera
    if (projVec.z < -1 || projVec.z > 1) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const sx = (projVec.x * 0.5 + 0.5) * w + (Math.random() - 0.5) * 18;
    const sy = (-projVec.y * 0.5 + 0.5) * h;
    callbacks.onDamageNumber({
      id: nextDmgNumId++,
      x: sx,
      y: sy,
      text,
      isCrit,
      isBlocked,
    });
  };

  const toHexString = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

  const getWeaponVerb = (weapon: WeaponType): string => {
    if (weapon === 'missile') return 'blasted';
    if (weapon === 'fire') return 'scorched';
    if (weapon === 'water') return 'soaked';
    if (weapon === 'thunder') return 'shocked';
    if (weapon === 'ice') return 'shattered';
    if (weapon === 'mega') return 'obliterated';
    return 'eliminated';
  };

  // Track all karts in the scene (scaled spawns for 160x160 valley)
  const karts = new Map<string, KartEntity>();
  const spawnPositions: Array<{ x: number; z: number; heading: number }> = [
    { x: 0, z: -56, heading: 0 },
    { x: -18, z: -58, heading: 0.22 },
    { x: 18, z: -58, heading: -0.22 },
    { x: 0, z: 56, heading: Math.PI },
    { x: -18, z: 56, heading: Math.PI - 0.22 },
    { x: 18, z: 56, heading: Math.PI + 0.22 },
    { x: -56, z: 0, heading: Math.PI / 2 },
    { x: 56, z: 0, heading: -Math.PI / 2 },
  ];

  const getSpawnForIndex = (index: number) => spawnPositions[index % spawnPositions.length];

  const getSafeRandomSpawn = (excludeId: string) => {
    let best = spawnPositions[Math.floor(Math.random() * spawnPositions.length)];
    let bestMinDist = -1;
    for (let i = 0; i < spawnPositions.length; i++) {
      const candidate = spawnPositions[i];
      let minDist = Infinity;
      for (const other of karts.values()) {
        if (other.id === excludeId || !other.alive) continue;
        const dist = Math.hypot(other.x - candidate.x, other.z - candidate.z);
        if (dist < minDist) minDist = dist;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        best = candidate;
      }
    }
    return best;
  };

  const emitLeaderboard = () => {
    const entries: LeaderboardEntry[] = Array.from(karts.values())
      .map((k) => ({
        id: k.id,
        name: k.name,
        kills: k.kills,
        isPlayer: k.isPlayer,
        isBot: k.isBot,
        color: toHexString(k.color),
      }))
      .sort((a, b) => {
        if (b.kills !== a.kills) return b.kills - a.kills;
        if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    callbacks.onLeaderboardChange?.(entries.slice(0, 5));
    return entries;
  };

  const pushKillFeed = (attacker: KartEntity | undefined, victim: KartEntity, weapon: WeaponType) => {
    const attackerName = attacker ? attacker.name : 'Arena';
    const item: KillFeedItem = {
      id: nextKillId++,
      text: `${attackerName} ${getWeaponVerb(weapon)} ${victim.name}`,
      weapon,
      involvesPlayer: victim.isPlayer || Boolean(attacker?.isPlayer),
    };
    killFeed = [item, ...killFeed].slice(0, 3);
    callbacks.onKillFeedChange?.(killFeed);
  };

  const spawnBotKart = (bot: BotAgent) => {
    if (karts.has(bot.id)) return;
    const spawn = getSpawnForIndex(karts.size);
    const rig = createKartMesh({
      color: bot.color,
      accentColor: 0xffffff,
      helmetColor: 0xf1f5f9,
      isPlayer: false,
    });
    scene.add(rig.root);

    const entity: KartEntity = {
      id: bot.id,
      name: bot.name,
      isPlayer: false,
      isBot: true,
      color: bot.color,
      x: spawn.x,
      z: spawn.z,
      heading: spawn.heading,
      speed: 0,
      steerAngle: 0,
      driftDir: 0,
      driftCharge: 0,
      isDrifting: false,
      boostTimer: 0,
      boostPadTimer: 0,
      shieldTimer: 0,
      slowTimer: 0,
      visualSlipAngle: 0,
      wheelSpin: 0,
      hp: MAX_HP,
      maxHp: MAX_HP,
      kills: 0,
      alive: true,
      respawnTimer: 0,
      invulnTimer: 0,
      weapon: null,
      fireCooldown: 0,
      knockVx: 0,
      knockVz: 0,
      isHidden: false,
      revealTimer: 0,
      inWater: false,
      groundY: getTerrainHeight(spawn.x, spawn.z),
      vy: 0,
      airborne: false,
      rig,
    };
    bot.lastX = entity.x;
    bot.lastZ = entity.z;
    syncKartVisuals(entity, 0.016);
    karts.set(bot.id, entity);
  };

  const removeBotKart = (botId: string) => {
    const kart = karts.get(botId);
    if (!kart) return;
    scene.remove(kart.rig.root);
    disposeKartRig(kart.rig);
    karts.delete(botId);
    emitLeaderboard();
  };

  let gameMode: 'solo' | 'private' = 'solo';
  let localBroadcastTimer = 0;

  const setGameMode = (mode: 'solo' | 'private') => {
    gameMode = mode;
    if (mode === 'solo') {
      // Remove any leftover remote human karts and re-enable 8-slot AI bot backfill
      for (const [id, k] of Array.from(karts.entries())) {
        if (!k.isPlayer && !k.isBot) {
          scene.remove(k.rig.root);
          disposeKartRig(k.rig);
          karts.delete(id);
          botManager.onPlayerLeave(id);
        }
      }
      botManager.setBackfillEnabled(true);
    } else {
      // Private Friend Room: default zero AI bots unless host enables Fill with Bots
      botManager.setBackfillEnabled(false);
    }
    emitLeaderboard();
  };

  const setPrivateBotBackfill = (enabled: boolean) => {
    if (gameMode !== 'private') return;
    botManager.setBackfillEnabled(enabled);
  };

  const syncRoomPlayers = (players: RoomPlayer[], localRoomPlayerId: string) => {
    if (gameMode !== 'private') return;
    const validRemoteIds = new Set<string>();

    for (const p of players) {
      if (p.id === localRoomPlayerId || p.isLocal) continue;
      validRemoteIds.add(p.id);
      const existing = karts.get(p.id);
      if (existing) {
        existing.name = p.name;
        if (existing.color !== p.color) {
          existing.color = p.color;
          setKartColors(existing.rig, p.color, 0xffffff, 0xf1f5f9);
        }
        botManager.updateRealPlayer(p.id, { name: p.name, color: p.color });
      } else {
        const spawn = getSpawnForIndex(karts.size);
        const rig = createKartMesh({
          color: p.color,
          accentColor: 0xffffff,
          helmetColor: 0xf1f5f9,
          isPlayer: false,
        });
        scene.add(rig.root);
        const remoteKart: KartEntity = {
          id: p.id,
          name: p.name,
          isPlayer: false,
          isBot: false,
          color: p.color,
          x: spawn.x,
          z: spawn.z,
          heading: spawn.heading,
          speed: 0,
          steerAngle: 0,
          driftDir: 0,
          driftCharge: 0,
          isDrifting: false,
          boostTimer: 0,
          boostPadTimer: 0,
          shieldTimer: 0,
          slowTimer: 0,
          visualSlipAngle: 0,
          wheelSpin: 0,
          hp: MAX_HP,
          maxHp: MAX_HP,
          kills: 0,
          alive: true,
          respawnTimer: 0,
          invulnTimer: 0,
          weapon: null,
          fireCooldown: 0,
          knockVx: 0,
          knockVz: 0,
          isHidden: false,
          revealTimer: 0,
          inWater: false,
          groundY: getTerrainHeight(spawn.x, spawn.z),
          vy: 0,
          airborne: false,
          rig,
        };
        syncKartVisuals(remoteKart, 0.016);
        karts.set(p.id, remoteKart);
        botManager.onPlayerJoin(p.id, p.name, p.color, false);
      }
    }

    // Remove remote players who left the room
    for (const [id, k] of Array.from(karts.entries())) {
      if (!k.isPlayer && !k.isBot && !validRemoteIds.has(id)) {
        scene.remove(k.rig.root);
        disposeKartRig(k.rig);
        karts.delete(id);
        botManager.onPlayerLeave(id);
      }
    }
    emitLeaderboard();
  };

  const applyRemoteKartState = (state: RoomKartSyncPayload) => {
    const kart = karts.get(state.id);
    if (!kart || kart.isPlayer || kart.isBot) return;
    kart.x = THREE.MathUtils.lerp(kart.x, state.x, 0.35);
    kart.z = THREE.MathUtils.lerp(kart.z, state.z, 0.35);
    kart.heading = interpolateAngle(kart.heading, state.heading, 0.35);
    kart.speed = THREE.MathUtils.lerp(kart.speed, state.speed, 0.4);
    kart.hp = state.hp;
    const killsChanged = kart.kills !== state.kills;
    kart.kills = state.kills;
    kart.alive = state.alive;
    kart.groundY = getTerrainHeight(kart.x, kart.z);
    kart.rig.root.visible = state.alive;
    syncKartVisuals(kart, 0.016);
    if (killsChanged) emitLeaderboard();
  };

  // Initialize 8-slot Lobby + Dynamic Bot Backfill Manager
  const botManager = new BotManager({
    onBotAdded: spawnBotKart,
    onBotRemoved: removeBotKart,
    onLobbyChanged: (snapshot) => callbacks.onLobbyChange?.(snapshot),
  });

  // Spawn local real player ("Me")
  const playerId = 'local-player';
  const initialSkin = callbacks.initialSkin ?? getSkinById('cyber-cyan');
  const initialTopper = callbacks.initialTopper ?? 'visor';
  const initialName = callbacks.initialPlayerName ?? 'You';
  const playerSpawn = getSpawnForIndex(0);
  const playerRig = createKartMesh({
    color: initialSkin.bodyColor,
    accentColor: initialSkin.accentColor,
    helmetColor: initialSkin.helmetColor,
    topper: initialTopper,
    isPlayer: true,
  });
  scene.add(playerRig.root);
  playerRig.root.visible = false;

  const playerKart: KartEntity = {
    id: playerId,
    name: initialName,
    isPlayer: true,
    isBot: false,
    color: initialSkin.bodyColor,
    x: playerSpawn.x,
    z: playerSpawn.z,
    heading: playerSpawn.heading,
    speed: 0,
    steerAngle: 0,
    driftDir: 0,
    driftCharge: 0,
    isDrifting: false,
    boostTimer: 0,
    boostPadTimer: 0,
    shieldTimer: 0,
    slowTimer: 0,
    visualSlipAngle: 0,
    wheelSpin: 0,
    hp: MAX_HP,
    maxHp: MAX_HP,
    kills: 0,
    alive: true,
    respawnTimer: 0,
    invulnTimer: 0,
    weapon: null,
    fireCooldown: 0,
    knockVx: 0,
    knockVz: 0,
    isHidden: false,
    revealTimer: 0,
    inWater: false,
    groundY: getTerrainHeight(playerSpawn.x, playerSpawn.z),
    vy: 0,
    airborne: false,
    rig: playerRig,
  };
  syncKartVisuals(playerKart, 0.016);
  karts.set(playerId, playerKart);

  // Register local real player; BotManager automatically backfills AI bots (MAX_PLAYERS = 6)
  botManager.onPlayerJoin(playerId, initialName, initialSkin.bodyColor, true);
  // Keep Lobby bright & crisp on CLEAR_DAY with Ruined Jungle Pit
  applyWeather('MORNING', true);
  applyMap('ruins', false);
  emitLeaderboard();
  callbacks.onKillFeedChange?.([]);
  callbacks.onMatchOver?.(null);

  // Input state (keyboard + mouse + optional touch controls)
  const keys = new Set<string>();
  let mouseFireDown = false;
  const touchState: TouchInputState = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    drift: false,
    fire: false,
  };
  const unlockAudioOnce = () => {
    audio.unlock();
  };
  const handleKeyDown = (e: KeyboardEvent) => {
    unlockAudioOnce();
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    if (!inMenu && !matchEnded && matchRules === 'elimination' && !playerKart.alive) {
      if (code === 'ArrowLeft' || code === 'KeyA') cycleSpectate(-1);
      if (code === 'ArrowRight' || code === 'KeyD') cycleSpectate(1);
    }
    keys.add(code);
  };
  const handleKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };
  const handleMouseDown = (e: MouseEvent) => {
    unlockAudioOnce();
    if (e.button === 2 && !inMenu && !matchEnded) {
      e.preventDefault();
      mouseFireDown = true;
    }
  };
  const handleMouseUp = (e: MouseEvent) => {
    if (e.button === 2) mouseFireDown = false;
  };
  const handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };
  const handleBlur = () => {
    keys.clear();
    mouseFireDown = false;
  };

  window.addEventListener('keydown', handleKeyDown, { passive: false });
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('mouseup', handleMouseUp);
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('touchstart', unlockAudioOnce, { passive: true });
  renderer.domElement.addEventListener('mousedown', handleMouseDown);
  renderer.domElement.addEventListener('contextmenu', handleContextMenu);
  window.addEventListener('blur', handleBlur);

  const getPlayerInput = (): KartInput => {
    const keyForward = keys.has('KeyW') || keys.has('ArrowUp');
    const keyBack = keys.has('KeyS') || keys.has('ArrowDown');
    const keyLeft = keys.has('KeyA') || keys.has('ArrowLeft');
    const keyRight = keys.has('KeyD') || keys.has('ArrowRight');

    const forward = keyForward || touchState.gas;
    const back = keyBack || touchState.brake;
    const left = keyLeft || touchState.left;
    const right = keyRight || touchState.right;
    const drift =
      keys.has('Space') ||
      keys.has('ShiftLeft') ||
      keys.has('ShiftRight') ||
      touchState.drift;
    const fire =
      keys.has('KeyF') ||
      keys.has('KeyE') ||
      mouseFireDown ||
      touchState.fire;

    const digitalSteer = (right ? 1 : 0) - (left ? 1 : 0);
    const analogSteer = touchState.steerAxis ?? 0;
    const steer =
      digitalSteer !== 0
        ? digitalSteer
        : Math.abs(analogSteer) > 0.01
          ? THREE.MathUtils.clamp(analogSteer, -1, 1)
          : 0;

    const digitalThrottle = (forward ? 1 : 0) - (back ? 1 : 0);
    const analogThrottle = touchState.throttleAxis ?? 0;
    const throttle =
      keyForward || keyBack || touchState.brake
        ? digitalThrottle
        : Math.abs(analogThrottle) > 0.01
          ? THREE.MathUtils.clamp(analogThrottle, -1, 1)
          : digitalThrottle;

    return {
      throttle,
      steer,
      drift,
      fire,
    };
  };

  const resetArenaEntities = () => {
    matchTimeRemaining = MATCH_DURATION_SECONDS;
    matchElapsed = 0;
    matchEnded = false;
    isOverdrive = false;
    sunsetBlend = 0;
    playerRank = null;
    spectateTargetId = null;
    zoneRadius = ZONE_MAX_RADIUS;
    zoneDamageTimer = 0;
    zoneMesh.visible = false;
    blueScore = 0;
    redScore = 0;
    playerKillStreak = 0;
    killStreakTimer = 0;
    lastBotTier = 'easy';
    killFeed = [];
    weapons.clear();
    effects.clear();
    pickups.reset();
    assignTeams();

    // Auto-rotate to next distinct 3D Map between matches
    applyMap(getNextMapId(activeMapId), true);
    killCamTimer = 0;
    killCamTargetId = null;
    killCamKillerName = null;
    revengeTargetId = null;
    revengeTimer = 0;
    crownActive = false;
    crownTimer = 0;
    crownSpawnedThisMatch = false;
    crownHolderId = null;
    crownMesh.visible = false;

    let idx = 0;
    for (const kart of karts.values()) {
      const spawn = getSpawnForIndex(idx++);
      kart.x = spawn.x;
      kart.z = spawn.z;
      kart.heading = spawn.heading;
      kart.speed = 0;
      kart.steerAngle = 0;
      kart.driftDir = 0;
      kart.driftCharge = 0;
      kart.isDrifting = false;
      kart.boostTimer = 0;
      kart.boostPadTimer = 0;
      kart.shieldTimer = 0;
      kart.slowTimer = 0;
      kart.visualSlipAngle = 0;
      kart.maxHp = kart.isPlayer ? playerLoadout.maxHp : MAX_HP;
      kart.hp = kart.maxHp;
      kart.kills = 0;
      kart.alive = true;
      kart.respawnTimer = 0;
      kart.invulnTimer = INVULN_DURATION * 0.5;
      kart.weapon = createStarterWeapon();
      kart.fireCooldown = 0;
      kart.knockVx = 0;
      kart.knockVz = 0;
      kart.isHidden = false;
      kart.revealTimer = 0;
      kart.inWater = false;
      kart.groundY = getTerrainHeight(spawn.x, spawn.z);
      kart.vy = 0;
      kart.airborne = false;
      kart.rig.root.visible = true;
      setKartOpacity(kart.rig, 1);
      syncKartVisuals(kart, 0.016);
    }

    emitLeaderboard();
    callbacks.onKillFeedChange?.([]);
    callbacks.onMatchOver?.(null);
  };

  const startMatch = () => {
    audio.unlock();
    inMenu = false;
    playerKart.rig.root.visible = true;
    resetArenaEntities();
    audio.setMusicOverdrive(false);
    audio.startMusic();
    sdk.gameplayStart();
  };

  const restartMatch = () => {
    audio.unlock();
    inMenu = false;
    playerKart.rig.root.visible = true;
    resetArenaEntities();
    audio.setMusicOverdrive(false);
    audio.startMusic();
    sdk.gameplayStart();
  };

  let lobbyFillCount = 1;
  let lobbyOrbitAngle = 0.22;
  let lobbyDragging = false;
  let lobbyLastX = 0;

  const handleOrbitDown = (e: PointerEvent) => {
    if (!inMenu) return;
    lobbyDragging = true;
    lobbyLastX = e.clientX;
  };
  const handleOrbitMove = (e: PointerEvent) => {
    if (!inMenu || !lobbyDragging) return;
    const dx = e.clientX - lobbyLastX;
    lobbyLastX = e.clientX;
    lobbyOrbitAngle -= dx * 0.008;
  };
  const handleOrbitUp = () => {
    lobbyDragging = false;
  };
  renderer.domElement.addEventListener('pointerdown', handleOrbitDown);
  window.addEventListener('pointermove', handleOrbitMove);
  window.addEventListener('pointerup', handleOrbitUp);
  window.addEventListener('pointercancel', handleOrbitUp);

  const returnToMenu = () => {
    inMenu = true;
    lobbyFillCount = 1;
    matchEnded = false;
    playerKart.rig.root.visible = true;
    audio.updateEngine(0, false);
    audio.setRainAmbience(0);
    audio.stopMusic();
    sdk.gameplayStop();
  };

  const setLobbyFillCount = (count: number) => {
    lobbyFillCount = Math.max(1, count);
  };

  const setMenuPreviewVisible = (visible: boolean) => {
    if (inMenu) {
      playerKart.rig.root.visible = visible;
    }
  };

  const setPlayerAppearance = (name: string, skin: KartSkin, topper: TopperId) => {
    const cleanName = name.trim().slice(0, 16) || 'You';
    playerKart.name = cleanName;
    playerKart.color = skin.bodyColor;
    setKartColors(playerKart.rig, skin.bodyColor, skin.accentColor, skin.helmetColor);
    setKartTopper(playerKart.rig, topper);
    botManager.updateRealPlayer(playerId, { name: cleanName, color: skin.bodyColor });
    emitLeaderboard();
  };

  const setPlayerLoadout = (vehicleId: VehicleId, upgrades: PlayerUpgradeLevels, trailId: string) => {
    const mods = computeKartModifiers(vehicleId, upgrades);
    const trail = getBoostTrailById(trailId);
    playerLoadout = {
      speedMult: mods.speedMult,
      boostDurationMult: mods.boostDurationMult,
      maxHp: mods.maxHp,
      trailColors: trail.colors,
    };
    playerKart.maxHp = mods.maxHp;
    if (inMenu) {
      playerKart.hp = mods.maxHp;
    }
  };

  const setTouchInput = (partial: Partial<TouchInputState>) => {
    audio.unlock();
    Object.assign(touchState, partial);
  };

  const toggleMute = () => {
    audio.unlock();
    const muted = audio.toggleMute();
    audio.setRainAmbience(inMenu ? 0 : WEATHER_PRESETS[activeWeather].rainLevel);
    callbacks.onMuteChange?.(muted);
    return muted;
  };

  const playCountdownBeep = (isGo = false) => {
    audio.unlock();
    audio.playCountdownBeep(isGo);
  };

  const setMuted = (muted: boolean) => {
    audio.setMuted(muted);
    audio.setRainAmbience(muted || inMenu ? 0 : WEATHER_PRESETS[activeWeather].rainLevel);
  };

  const setPaused = (paused: boolean) => {
    isPaused = paused;
    if (paused) {
      audio.updateEngine(0, false);
    } else {
      lastTime = performance.now();
    }
  };

  const revivePlayer = () => {
    if (matchEnded || playerKart.alive) return;
    const safe = getSafeRandomSpawn(playerKart.id);
    playerKart.x = safe.x;
    playerKart.z = safe.z;
    playerKart.heading = safe.heading;
    playerKart.speed = 0;
    playerKart.knockVx = 0;
    playerKart.knockVz = 0;
    playerKart.hp = MAX_HP;
    playerKart.alive = true;
    playerKart.respawnTimer = 0;
    playerKart.invulnTimer = INVULN_DURATION * 1.5;
    playerKart.weapon = null;
    playerKart.shieldTimer = 0;
    playerKart.slowTimer = 0;
    playerKart.boostPadTimer = 0;
    playerKart.isHidden = false;
    playerKart.groundY = getTerrainHeight(safe.x, safe.z);
    playerKart.vy = 0;
    playerKart.airborne = false;
    playerKart.rig.root.visible = true;
    playerRank = null;
    spectateTargetId = null;
    syncKartVisuals(playerKart, 0.016);
    emitLeaderboard();
  };

  const getMiniMapState = (): MiniMapState => ({
    hills: ARENA_HILLS,
    pond: POND_CONFIG,
    grassPatches: GRASS_PATCHES,
    boostPads: pickups.getBoostPads().map((p) => ({ x: p.x, z: p.z, heading: p.heading })),
    boxes: pickups.getBoxes().map((b) => ({ x: b.x, z: b.z, active: b.active })),
    healthBoxes: pickups.getHealthBoxes().map((hb) => ({ x: hb.x, z: hb.z, active: hb.active })),
    karts: Array.from(karts.values()).map((k) => ({
      x: k.x,
      z: k.z,
      heading: k.heading,
      isPlayer: k.isPlayer,
      alive: k.alive,
      isHidden: k.isHidden,
    })),
  });

  // Smooth 3rd-person chase camera vectors
  const desiredCamPos = new THREE.Vector3();
  const currentLookAt = new THREE.Vector3(playerKart.x, 1.3, playerKart.z + 4);
  const desiredLookAt = new THREE.Vector3();

  // Resize handling
  const handleResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(container);
  window.addEventListener('resize', handleResize);

  // Main animation loop
  let rafId = 0;
  let lastTime = performance.now();
  let telemetryTimer = 0;
  let disposed = false;

  // WebGL context loss / restore recovery for mobile browsers
  let contextLost = false;
  const handleContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    console.warn('[WebGL] Context lost — pausing render loop until restored.');
  };
  const handleContextRestored = () => {
    contextLost = false;
    lastTime = performance.now();
    console.info('[WebGL] Context restored — resuming render loop.');
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

  const animate = (now: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (contextLost) return;

    const rawDt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    // Cleanly freeze simulation during CrazyGames ads while keeping canvas rendered
    if (isPaused) {
      renderer.render(scene, camera);
      return;
    }

    // Brief 45ms micro hit-stop freeze on heavy hits while still rendering camera shake
    const isHitStopped = !inMenu && !matchEnded && effects.consumeHitStop(rawDt);
    const dt = isHitStopped ? 0.002 : rawDt;

    // Automatic Weather Cycle (cycles every ~48s during active match, smooth color/fog/light lerp)
    if (!inMenu && !matchEnded && weatherAutoCycle) {
      weatherCycleElapsed += rawDt;
      if (weatherCycleElapsed >= AUTO_WEATHER_INTERVAL_SEC) {
        weatherCycleElapsed = 0;
        weatherCycleIdx = (weatherCycleIdx + 1) % AUTO_WEATHER_SEQUENCE.length;
        applyWeather(AUTO_WEATHER_SEQUENCE[weatherCycleIdx], false);
      }
    }

    const wPreset = WEATHER_PRESETS[activeWeather];
    const wLerp = Math.min(1, rawDt * 0.45);
    (scene.background as THREE.Color).lerp(targetSkyColor, wLerp);
    fog.color.lerp(targetFogColor, wLerp);
    fog.near = THREE.MathUtils.lerp(fog.near, wPreset.fogNear, wLerp);
    fog.far = THREE.MathUtils.lerp(fog.far, wPreset.fogFar, wLerp);
    sunLight.color.lerp(targetSunColor, wLerp);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, wPreset.sunIntensity, wLerp);
    hemiLight.color.lerp(targetHemiSkyColor, wLerp);
    hemiLight.groundColor.lerp(targetHemiGroundColor, wLerp);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, wPreset.hemiIntensity, wLerp);
    rimLight.color.lerp(targetRimColor, wLerp);
    rimLight.intensity = THREE.MathUtils.lerp(rimLight.intensity, wPreset.rimIntensity, wLerp);

    // Smooth golden-hour sunset transition during Final 30s OVERDRIVE (when not already Night/Rain/Monsoon)
    const targetSunset = isOverdrive && !wPreset.nightMode && wPreset.rainLevel === 0 ? 1 : 0;
    if (Math.abs(sunsetBlend - targetSunset) > 0.002 && targetSunset === 1) {
      sunsetBlend = THREE.MathUtils.lerp(sunsetBlend, targetSunset, Math.min(1, rawDt * 0.9));
      (scene.background as THREE.Color).copy(DAY_SKY).lerp(SUNSET_SKY, sunsetBlend);
      fog.color.copy(DAY_FOG).lerp(SUNSET_FOG, sunsetBlend);
      sunLight.color.copy(DAY_SUN).lerp(SUNSET_SUN, sunsetBlend);
      sunLight.intensity = THREE.MathUtils.lerp(1.85, 2.15, sunsetBlend);
      hemiLight.color.copy(DAY_HEMI_SKY).lerp(SUNSET_HEMI_SKY, sunsetBlend);
      hemiLight.groundColor.copy(DAY_HEMI_GROUND).lerp(SUNSET_HEMI_GROUND, sunsetBlend);
      rimLight.color.copy(DAY_RIM).lerp(SUNSET_RIM, sunsetBlend);
      valley.setSunsetBlend(sunsetBlend);
    }

    // Update dynamic weather streaks, ground/pond splashes, snowflakes, stars & Monsoon lightning
    const weatherUpdate = weatherSys.update(dt, camera.position.x, camera.position.z, getTerrainHeight);
    if (weatherUpdate.thunderTriggered && !inMenu) {
      audio.playThunder();
    }
    if (wPreset.type === 'MONSOON') {
      const flash = weatherUpdate.lightningFlash;
      sunLight.intensity = wPreset.sunIntensity + flash * 2.2;
      (scene.background as THREE.Color).setHex(wPreset.sky).lerp(new THREE.Color(0xe2e8f0), flash * 0.55);
    }

    // Update living valley (swaying tall grass, animated pond ripples, clouds)
    valley.update(dt);

    // Mystery boxes, health boxes & boost pad chevrons
    pickups.update(dt);

    const allKarts = Array.from(karts.values());

    if (!matchEnded) {
      if (!inMenu) {
        matchElapsed += rawDt;
        matchTimeRemaining = Math.max(0, matchTimeRemaining - rawDt);

        // Dynamic Shrinking Safe Zone (Elimination after 60s OR final 45s of any mode)
        const shouldShrinkZone =
          (matchRules === 'elimination' && matchElapsed >= ZONE_START_TIME) ||
          (matchRules !== 'elimination' && matchTimeRemaining <= 45);
        if (shouldShrinkZone) {
          const shrinkT =
            matchRules === 'elimination'
              ? Math.min(1, (matchElapsed - ZONE_START_TIME) / ZONE_SHRINK_DURATION)
              : Math.min(1, (45 - matchTimeRemaining) / 45);
          zoneRadius = THREE.MathUtils.lerp(ZONE_MAX_RADIUS, ZONE_MIN_RADIUS, shrinkT);
          zoneMesh.visible = true;
          zoneMesh.scale.set(zoneRadius, 1, zoneRadius);
          zoneMat.opacity = 0.18 + Math.sin(now * 0.005) * 0.06;

          zoneDamageTimer += rawDt;
          if (zoneDamageTimer >= 0.5) {
            zoneDamageTimer = 0;
            for (const kart of allKarts) {
              if (!kart.alive) continue;
              const distFromCenter = Math.hypot(kart.x, kart.z);
              if (distFromCenter > zoneRadius) {
                kart.hp = Math.max(0, kart.hp - 4);
                if (kart.isPlayer) {
                  callbacks.onPlayerDamaged?.(4);
                }
                if (kart.hp <= 0) {
                  kart.alive = false;
                  kart.respawnTimer = matchRules === 'elimination' ? 9999 : RESPAWN_DURATION;
                  kart.weapon = createStarterWeapon();
                  kart.shieldTimer = 0;
                  kart.rig.root.visible = false;
                  effects.spawnExplosion(kart.x, kart.groundY + 1.25, kart.z, 1.5);
                  const remaining = allKarts.filter((k) => k.alive).length;
                  if (kart.isPlayer) {
                    playerRank = remaining + 1;
                    cycleSpectate(1);
                  }
                  killFeed = [
                    {
                      id: nextKillId++,
                      text: `${kart.name} ELIMINATED! (Zone)`,
                      weapon: 'thunder' as WeaponType,
                      involvesPlayer: kart.isPlayer,
                    },
                    ...killFeed,
                  ].slice(0, 3);
                  callbacks.onKillFeedChange?.(killFeed);
                }
              }
            }
          }
        } else {
          zoneMesh.visible = false;
        }

        // Revenge target countdown (15s window)
        if (revengeTimer > 0) {
          revengeTimer = Math.max(0, revengeTimer - rawDt);
          if (revengeTimer <= 0) revengeTargetId = null;
        }

        // Mid-match Golden Crown mini-event (~60s in, lasts 40s)
        if (!crownSpawnedThisMatch && matchElapsed >= 60 && matchRules !== 'elimination') {
          crownSpawnedThisMatch = true;
          crownActive = true;
          crownTimer = 40;
          crownHolderId = null;
          crownX = 0;
          crownZ = 0;
          crownY =
            sampleMapSurfaceHeight(getMapById(activeMapId), 0, 0, 10, getTerrainHeight(0, 0)) + 1.4;
          crownMesh.visible = true;
        }
        if (crownActive) {
          crownTimer = Math.max(0, crownTimer - rawDt);
          if (crownTimer <= 0) {
            crownActive = false;
            crownHolderId = null;
            crownMesh.visible = false;
          } else if (crownHolderId) {
            const holder = karts.get(crownHolderId);
            if (holder && holder.alive) {
              crownMesh.position.set(holder.x, holder.groundY + 3.6 + Math.sin(now * 0.006) * 0.2, holder.z);
              crownMesh.rotation.y += rawDt * 3.5;
              if (boostTrailTimer <= 0.015 && (holder.boostTimer > 0 || holder.boostPadTimer > 0)) {
                effects.spawnBoostTrail(holder.x, holder.groundY, holder.z, holder.heading, [0xfacc15, 0xfef08a, 0xf59e0b]);
              }
            } else {
              crownHolderId = null;
            }
          } else {
            crownMesh.position.set(crownX, crownY + Math.sin(now * 0.005) * 0.35, crownZ);
            crownMesh.rotation.y += rawDt * 2.5;
            for (const k of allKarts) {
              if (!k.alive) continue;
              if (Math.hypot(k.x - crownX, k.z - crownZ) < 3.0) {
                crownHolderId = k.id;
                audio.playPickupChime();
                if (k.isPlayer) {
                  emitDamageNumber(k.x, k.groundY + 3.6, k.z, 'CROWN 2X KO', true);
                }
                break;
              }
            }
          }
        }

        // Trigger Final 30s OVERDRIVE climax (Deathmatch only timer trigger)
        if (
          matchRules === 'deathmatch' &&
          !isOverdrive &&
          matchTimeRemaining <= OVERDRIVE_THRESHOLD_SECONDS &&
          matchTimeRemaining > 0
        ) {
          isOverdrive = true;
          pickups.setOverdrive(true);
          audio.setMusicOverdrive(true);
          audio.playOverdriveAlert();
          effects.triggerShake(0.65);
          callbacks.onImpactFlash?.(0.55);
          callbacks.onOverdrive?.();
        }

        // Decay kill streak timer
        if (playerKillStreak > 0) {
          killStreakTimer -= rawDt;
          if (killStreakTimer <= 0) {
            playerKillStreak = 0;
            killStreakTimer = 0;
          }
        }

        // Elimination Mode: instant victory the moment only 1 kart remains alive!
        if (matchRules === 'elimination') {
          const aliveList = allKarts.filter((k) => k.alive);
          if (aliveList.length <= 1 && allKarts.length >= 2) {
            matchEnded = true;
            const winner = aliveList[0];
            const didWin = winner ? winner.isPlayer : false;
            if (didWin) playerRank = 1;
            const standings = emitLeaderboard();
            audio.updateEngine(0, false);
            audio.stopMusic();
            audio.playMatchOverJingle(didWin);
            sdk.gameplayStop();
            if (didWin) sdk.happytime();
            callbacks.onMatchOver?.({
              winnerName: winner ? winner.name : 'Draw',
              winnerKills: winner ? winner.kills : 0,
              winnerIsPlayer: didWin,
              standings,
              mode: 'elimination',
            });
          }
        } else if (matchTimeRemaining <= 0) {
          matchEnded = true;
          const standings = emitLeaderboard();
          if (matchRules === 'team4v4') {
            const blueWon = blueScore >= redScore;
            const playerOnBlue = playerKart.team !== 'red';
            const didWin = playerOnBlue ? blueWon : !blueWon;
            audio.updateEngine(0, false);
            audio.stopMusic();
            audio.playMatchOverJingle(didWin);
            sdk.gameplayStop();
            if (didWin) sdk.happytime();
            callbacks.onMatchOver?.({
              winnerName: blueWon ? 'Blue Team' : 'Red Team',
              winnerKills: blueWon ? blueScore : redScore,
              winnerIsPlayer: didWin,
              standings,
              mode: 'team4v4',
            });
          } else {
            const winner = standings[0];
            const didWin = winner ? winner.isPlayer : true;
            audio.updateEngine(0, false);
            audio.stopMusic();
            audio.playMatchOverJingle(didWin);
            sdk.gameplayStop();
            if (didWin) sdk.happytime();
            callbacks.onMatchOver?.({
              winnerName: winner ? winner.name : playerKart.name,
              winnerKills: winner ? winner.kills : 0,
              winnerIsPlayer: didWin,
              standings,
              mode: matchRules,
            });
          }
        }
      }

      const boxes = pickups.getBoxes();
      const healthBoxes = pickups.getHealthBoxes();
      const overdriveSpeedMult = isOverdrive ? 1.2 : 1.0;

      driftMarkTimer = Math.max(0, driftMarkTimer - dt);
      const spawnMarkThisFrame = driftMarkTimer <= 0;
      if (spawnMarkThisFrame) driftMarkTimer = 0.055;

      splashTimer = Math.max(0, splashTimer - dt);
      const spawnSplashThisFrame = splashTimer <= 0;
      if (spawnSplashThisFrame) splashTimer = 0.075;

      boostTrailTimer = Math.max(0, boostTrailTimer - dt);
      const spawnBoostTrailThisFrame = boostTrailTimer <= 0;
      if (spawnBoostTrailThisFrame) boostTrailTimer = 0.04;

      empSparkTimer = Math.max(0, empSparkTimer - dt);
      collisionThudTimer = Math.max(0, collisionThudTimer - dt);
      const spawnEmpSparkThisFrame = empSparkTimer <= 0;
      if (spawnEmpSparkThisFrame) empSparkTimer = 0.09;

      // Immediate hits emitted by instant weapons (e.g. Storm Arc)
      const immediateHits: HitEvent[] = [];

      // Throttled forward-cone target lock (recomputed every 3 frames for 60 FPS mobile)
      if (!inMenu && playerKart.alive) {
        if (lockFrameCounter++ % 3 === 0) {
          lockedTarget = findHomingTarget(
            playerKart,
            allKarts,
            55,
            matchRules === 'team4v4'
          );
        } else if (
          lockedTarget &&
          (!lockedTarget.alive || lockedTarget.isHidden || lockedTarget.invulnTimer > 0)
        ) {
          lockedTarget = null;
        }
        weapons.updateLockReticle(lockedTarget, now * 0.001);
      } else {
        lockedTarget = null;
        weapons.updateLockReticle(null, 0);
      }

      // Update all karts
      for (const kart of allKarts) {
        if (inMenu && kart.isPlayer) {
          syncKartVisuals(kart, dt);
          continue;
        }
        // Remote real friend karts are driven by incoming room state, never by AI
        if (!kart.isPlayer && !kart.isBot) {
          syncKartVisuals(kart, dt);
          continue;
        }

        if (!kart.alive) {
          // One-life Elimination mode: NO respawns!
          if (matchRules === 'elimination') {
            continue;
          }
          kart.respawnTimer -= dt;
          if (kart.respawnTimer <= 0) {
            const safe = getSafeRandomSpawn(kart.id);
            kart.x = safe.x;
            kart.z = safe.z;
            kart.heading = safe.heading;
            kart.speed = 0;
            kart.knockVx = 0;
            kart.knockVz = 0;
            kart.maxHp = kart.isPlayer ? playerLoadout.maxHp : MAX_HP;
      kart.hp = kart.maxHp;
            kart.alive = true;
            kart.invulnTimer = INVULN_DURATION;
            kart.weapon = createStarterWeapon();
            kart.boostPadTimer = 0;
            kart.shieldTimer = 0;
            kart.slowTimer = 0;
            kart.burnTimer = 0;
            kart.statusEffect = '';
            kart.isHidden = false;
            kart.revealTimer = 0;
            kart.inWater = false;
            kart.groundY = getTerrainHeight(safe.x, safe.z);
            kart.vy = 0;
            kart.airborne = false;
            kart.rig.root.visible = true;
            syncKartVisuals(kart, dt);
          }
          continue;
        }

        // Check pond water drag BEFORE physics update (zero HP loss!)
        kart.inWater = isInPond(kart.x, kart.z);

        const input = kart.isPlayer
          ? getPlayerInput()
          : botManager.computeBotInput(
              kart.id,
              kart,
              activeMapObstacles,
              allKarts,
              boxes,
              dt,
              healthBoxes,
              playerKart.kills
            );
        const wasAirborne = kart.airborne;
        const prevGround = kart.groundY;
        const hitWallOrGate = updateKartPhysics(
          kart,
          input,
          activeMapObstacles,
          dt,
          (hx, hz) =>
            sampleMapSurfaceHeight(
              getMapById(activeMapId),
              hx,
              hz,
              kart.groundY,
              getTerrainHeight(hx, hz)
            ),
          kart.isPlayer ? overdriveSpeedMult * playerLoadout.speedMult : overdriveSpeedMult,
          kart.isPlayer ? playerLoadout.boostDurationMult : 1
        );
        // Landing impact + Bridge Ground Slam shockwave!
        if (wasAirborne && !kart.airborne && prevGround - kart.groundY > 0.2) {
          effects.spawnSmoke(kart.x, kart.groundY + 0.15, kart.z);
          if (kart.isPlayer && !inMenu) {
            effects.triggerShake(0.28);
            audio.playCollisionThud(0.45);
          }
          if (prevGround - kart.groundY > 1.0 && !inMenu) {
            effects.spawnThunderWave(kart.x, kart.groundY, kart.z, 7.0);
            for (const other of allKarts) {
              if (!other.alive || other.id === kart.id || other.invulnTimer > 0) continue;
              if (matchRules === 'team4v4' && kart.team && other.team && kart.team === other.team) continue;
              const dx = other.x - kart.x;
              const dz = other.z - kart.z;
              const d = Math.hypot(dx, dz);
              if (d < 7.0 && d > 0.01) {
                immediateHits.push({
                  targetId: other.id,
                  attackerId: kart.id,
                  damage: 10,
                  weapon: 'water',
                  knockX: (dx / d) * 28,
                  knockZ: (dz / d) * 28,
                  impactX: other.x,
                  impactY: other.groundY + 0.9,
                  impactZ: other.z,
                  explode: false,
                  isCrit: false,
                });
              }
            }
          }
        }
        if (hitWallOrGate && kart.isPlayer && !inMenu && collisionThudTimer <= 0) {
          collisionThudTimer = 0.25;
          audio.playCollisionThud(0.75);
          effects.triggerShake(0.24);
          effects.spawnDriftSparks(kart.x, kart.groundY + 0.55, kart.z, kart.heading, true);
        }

        // Speed Boost Pad trigger (controlled ~1.28x burst for 1.8s + whoosh SFX + cyan trail!)
        const hitPad = pickups.checkBoostPad(kart.x, kart.z);
        if (hitPad && kart.boostPadTimer < BOOST_PAD_DURATION - 0.35) {
          kart.boostPadTimer =
            BOOST_PAD_DURATION * (kart.isPlayer ? playerLoadout.boostDurationMult : 1);
          kart.speed = Math.max(
            kart.speed,
            22.5 * overdriveSpeedMult * (kart.isPlayer ? playerLoadout.speedMult : 1)
          );
          if (kart.isPlayer && !inMenu) {
            audio.playBoostWhoosh();
            effects.triggerShake(0.2);
          }
        }

        // Glowing trail while on a Speed Boost Pad or Drift Boost burst
        if (spawnBoostTrailThisFrame && (kart.boostPadTimer > 0 || kart.boostTimer > 0)) {
          effects.spawnBoostTrail(
            kart.x,
            kart.groundY,
            kart.z,
            kart.heading,
            kart.isPlayer ? playerLoadout.trailColors : undefined
          );
        }

        // Tiny electric spark particles while EMP-slowed
        if (spawnEmpSparkThisFrame && kart.slowTimer > 0) {
          effects.spawnEmpSpark(kart.x, kart.groundY, kart.z);
        }

        // White water splash particles behind wheels when driving through pond
        if (spawnSplashThisFrame && kart.inWater && Math.abs(kart.speed) > 4.5) {
          effects.spawnWaterSplash(kart.x, kart.groundY, kart.z, kart.heading);
        }

        // Tire drift trail marks + sparks + weather-aware tire sprays (rain mist / snow puff / sunset dust)
        if (spawnMarkThisFrame && kart.isDrifting && Math.abs(kart.speed) > 9 && !kart.inWater) {
          const charged = kart.driftCharge >= 0.42;
          effects.spawnDriftMark(kart.x, kart.groundY, kart.z, kart.heading, charged);
          effects.spawnDriftSparks(kart.x, kart.groundY, kart.z, kart.heading, charged);
          if (wPreset.rainLevel > 0) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'rain');
          } else if (wPreset.snowActive) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'snow');
          } else if (wPreset.type === 'EVENING' || isOverdrive) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'sunset');
          }
          if (kart.isPlayer && !inMenu) {
            audio.playDriftScreech();
          }
        } else if (spawnSplashThisFrame && wPreset.rainLevel > 0 && Math.abs(kart.speed) > 10 && !kart.inWater) {
          effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'rain');
        }

        // Boost whoosh SFX when player triggers a drift boost
        if (kart.isPlayer && !inMenu) {
          if (kart.boostTimer > 0.05 && prevPlayerBoostTimer <= 0.05) {
            audio.playBoostWhoosh();
          }
          prevPlayerBoostTimer = kart.boostTimer;
        }

        // Health Box (Medkit) pickup: only consume if kart HP < MAX_HP
        if (kart.hp < kart.maxHp) {
          const med = pickups.tryCollectHealth(kart.x, kart.z);
          if (med) {
            const before = kart.hp;
            kart.hp = Math.min(kart.maxHp, kart.hp + HEALTH_HEAL_AMOUNT);
            const healed = Math.round(kart.hp - before);
            effects.spawnHealBurst(kart.x, kart.groundY + 0.8, kart.z);
            if (kart.isPlayer && !inMenu) {
              audio.playHealChime();
              callbacks.onPlayerHealed?.(healed);
            }
          }
        }

        // Weapon Crate pickup (upgrade whenever holding starter Standard Missile or empty)
        if (!kart.weapon || kart.weapon.type === 'missile') {
          const picked = pickups.tryCollect(kart.x, kart.z);
          if (picked) {
            kart.weapon = rollRandomWeapon();
            effects.spawnPickupPop(picked.x, getTerrainHeight(picked.x, picked.z) + 1.5, picked.z);
            if (kart.isPlayer && !inMenu) {
              audio.playPickupChime();
              callbacks.onWeaponPickup?.({ ...kart.weapon });
            }
          }
        }

        // Fire / activate held item (firing immediately reveals hidden kart for 1.5s!)
        if (input.fire && kart.weapon && !inMenu) {
          const firedType = kart.weapon.type;
          const spread = kart.isBot ? (Math.random() - 0.5) * 0.16 : 0;
          const didFire = weapons.tryFire(
            kart,
            spread,
            allKarts,
            (thunderHits) => {
              immediateHits.push(...thunderHits);
            },
            kart.isPlayer ? lockedTarget?.id : undefined
          );
          if (didFire) {
            kart.revealTimer = 1.5;
            // Subtle muzzle flash puff & chassis recoil bounce
            const muzzleX = kart.x + Math.sin(kart.heading) * 2.1;
            const muzzleZ = kart.z + Math.cos(kart.heading) * 2.1;
            effects.spawnFireTrail(muzzleX, kart.groundY + 1.12, muzzleZ);
            kart.rig.bodyGroup.rotation.x -= firedType === 'mega' ? 0.14 : 0.08;
            if (kart.isPlayer) {
              if (firedType === 'mega') fovKick = Math.max(fovKick, 5.5);
              else if (firedType === 'fire' || firedType === 'thunder') {
                fovKick = Math.max(fovKick, 3.5);
              }
            }
            const distToP = Math.hypot(kart.x - playerKart.x, kart.z - playerKart.z);
            if (kart.isPlayer || distToP < 32) {
              if (firedType === 'missile') audio.playRocketLaunch();
              else if (firedType === 'fire') audio.playFireRoar();
              else if (firedType === 'water') audio.playWaterSplash();
              else if (firedType === 'ice') audio.playIceShatter();
              else if (firedType === 'thunder') {
                audio.playThunderCrack();
                if (kart.isPlayer || distToP < 18) effects.triggerShake(0.55);
              } else if (firedType === 'mega') {
                audio.playRocketLaunch();
                if (kart.isPlayer || distToP < 24) effects.triggerShake(0.45);
              }
            }
            if (kart.isPlayer) {
              network.sendFireEvent(firedType, kart.x, kart.z, kart.heading);
            }
          }
        }

        // Low-HP damage state (<35% HP): trailing engine smoke + intermittent orange sparks
        if (kart.alive && !inMenu && kart.hp < kart.maxHp * 0.35 && Math.random() < dt * 8) {
          effects.spawnSmoke(kart.x, kart.groundY + 1.1, kart.z);
          if (Math.random() < 0.35) {
            effects.spawnFireTrail(kart.x, kart.groundY + 1.15, kart.z);
          }
        }

        // Fire DoT burn ticks on karts hit by Inferno Blast
        if (kart.burnTimer && kart.burnTimer > 0 && kart.alive) {
          kart.burnTimer = Math.max(0, kart.burnTimer - dt);
          kart.burnTickAccum = (kart.burnTickAccum ?? 0) + dt;
          if (kart.burnTickAccum >= 0.8) {
            kart.burnTickAccum = 0;
            effects.spawnFireTrail(kart.x, kart.groundY + 1.1, kart.z);
            immediateHits.push({
              targetId: kart.id,
              attackerId: kart.burnOwnerId || kart.id,
              damage: 4,
              weapon: 'fire',
              knockX: 0,
              knockZ: 0,
              impactX: kart.x,
              impactY: kart.groundY + 1.1,
              impactZ: kart.z,
              explode: false,
              isCrit: false,
            });
          }
        }

        // Tall grass stealth mechanic: detect enter/exit for rustle sway & floating leaf particles
        const currentPatch = getStealthGrassPatch(kart.x, kart.z);
        const currentPatchId = currentPatch?.id ?? null;
        const prevPatchId = kartGrassPatch.get(kart.id) ?? null;
        if (currentPatchId !== prevPatchId) {
          kartGrassPatch.set(kart.id, currentPatchId);
          const rustlePatchId = currentPatchId ?? prevPatchId;
          if (rustlePatchId) {
            valley.triggerGrassRustle(rustlePatchId, 1.0);
            effects.spawnLeafRustle(kart.x, kart.groundY, kart.z);
          }
        }
        kart.isHidden = currentPatchId !== null && kart.revealTimer <= 0;
      }

      // Compute player's current bush patch so enemies inside the SAME bush can still see each other
      const playerPatchId = playerKart.alive ? kartGrassPatch.get(playerKart.id) ?? null : null;

      // Apply stealth visibility rules across all alive karts
      for (const kart of allKarts) {
        if (!kart.alive) continue;
        if (inMenu && kart.isPlayer) continue;

        const samePatchAsPlayer =
          playerPatchId !== null && kartGrassPatch.get(kart.id) === playerPatchId;

        if (!kart.isPlayer && kart.isHidden && !samePatchAsPlayer) {
          // Completely invisible to enemies outside the bush!
          kart.rig.root.visible = false;
        } else {
          kart.rig.root.visible = true;
          if (kart.invulnTimer > 0) {
            const blink = Math.floor(now * 0.015) % 2 === 0 ? 0.4 : 0.95;
            setKartOpacity(kart.rig, blink);
          } else if (kart.isHidden) {
            // Player (or enemy sharing the same bush): soft semi-transparent self-view
            setKartOpacity(kart.rig, kart.isPlayer ? 0.56 : 0.72);
          } else {
            setKartOpacity(kart.rig, 1);
          }

          // Subtle glowing emerald stealth ring around player when safely hidden
          if (kart.isPlayer && kart.rig.playerRing) {
            const ringMat = kart.rig.playerRing.material as THREE.MeshBasicMaterial;
            if (kart.isHidden) {
              ringMat.color.setHex(0x4ade80);
              ringMat.opacity = 0.78 + Math.sin(now * 0.008) * 0.16;
            } else {
              ringMat.color.setHex(0xfef08a);
              ringMat.opacity = 0.72;
            }
          }
        }
      }

      // Kart-vs-kart elastic bump collisions (0 damage!)
      // Resolve kart-to-kart collisions + Close-Range Spiked-Plow Ram Slam
      resolveKartCollisions(allKarts);
      ramCooldownTimer = Math.max(0, ramCooldownTimer - dt);
      if (!inMenu && ramCooldownTimer <= 0) {
        for (let i = 0; i < allKarts.length; i++) {
          const a = allKarts[i];
          if (!a.alive) continue;
          for (let j = i + 1; j < allKarts.length; j++) {
            const b = allKarts[j];
            if (!b.alive) continue;
            if (matchRules === 'team4v4' && a.team && b.team && a.team === b.team) continue;
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 3.55 && (Math.abs(a.speed) > 9.5 || Math.abs(b.speed) > 9.5)) {
              ramCooldownTimer = 0.65;
              const attacker = Math.abs(a.speed) >= Math.abs(b.speed) ? a : b;
              const victim = attacker === a ? b : a;
              const midX = (a.x + b.x) * 0.5;
              const midY = (a.groundY + b.groundY) * 0.5 + 0.9;
              const midZ = (a.z + b.z) * 0.5;
              effects.spawnDriftSparks(midX, midY, midZ, attacker.heading, true);
              if (victim.invulnTimer <= 0) {
                victim.hp = Math.max(0, victim.hp - 16);
                victim.hitFlashTimer = 0.14;
                emitDamageNumber(victim.x, victim.groundY + 3.2, victim.z, '-16 RAM', true);
                if (attacker.isPlayer || victim.isPlayer) {
                  audio.playCollisionThud(0.95);
                  effects.triggerShake(0.45);
                  navigator.vibrate?.(25);
                }
              }
              break;
            }
          }
          if (ramCooldownTimer > 0) break;
        }
      }

      // STRICT DAMAGE RULE: HP only decreases here from weapon attacks
      const projectileHits = weapons.update(dt, allKarts, activeMapObstacles, (bounce) => {
        const dist = Math.hypot(bounce.x - playerKart.x, bounce.z - playerKart.z);
        if (dist < 48 && !inMenu) {
          audio.playDiscBounce(Math.max(0.18, 1 - dist / 48));
        }
      });
      const hits = immediateHits.length > 0 ? [...immediateHits, ...projectileHits] : projectileHits;
      let leaderboardDirty = false;

      for (const hit of hits) {
        const target = karts.get(hit.targetId);
        if (!target || !target.alive || target.invulnTimer > 0) continue;

        const attacker = karts.get(hit.attackerId);
        // Zero friendly fire between teammates in 4v4 Team Battle
        if (
          matchRules === 'team4v4' &&
          attacker?.team &&
          target.team &&
          attacker.team === target.team
        ) {
          continue;
        }
        const distToPlayer = Math.hypot(hit.impactX - playerKart.x, hit.impactZ - playerKart.z);

        // Shield energy bubble completely blocks incoming rockets, bullets & mines!
        if (target.shieldTimer > 0) {
          effects.spawnShieldDeflect(target.x, target.groundY + 0.6, target.z);
          if (target.isPlayer || distToPlayer < 32) {
            audio.playShieldDeflect();
          }
          emitDamageNumber(
            target.x,
            target.groundY + 3.2,
            target.z,
            'BLOCKED!',
            false,
            true
          );
          if (hit.explode && distToPlayer < 40) {
            const vol = Math.max(0.2, 1 - distToPlayer / 40);
            effects.triggerShake(vol * 0.35);
          }
          continue;
        }

        // Elemental Combo Reactions (SHOCK CHAIN / STEAM BLAST / FLAME BOOST)
        const prevStatus = target.statusEffect;
        if (prevStatus === 'soaked' && hit.weapon === 'thunder') {
          emitDamageNumber(target.x, target.groundY + 4.1, target.z, 'SHOCK CHAIN', true);
          for (const nearby of allKarts) {
            if (!nearby.alive || nearby.id === target.id || nearby.id === hit.attackerId) continue;
            if (matchRules === 'team4v4' && attacker?.team && nearby.team && attacker.team === nearby.team) continue;
            if (Math.hypot(nearby.x - target.x, nearby.z - target.z) < 12) {
              nearby.hp = Math.max(0, nearby.hp - 14);
              nearby.hitFlashTimer = 0.14;
              effects.spawnThunderWave(nearby.x, nearby.groundY, nearby.z, 5.5);
            }
          }
        } else if (prevStatus === 'frozen' && hit.weapon === 'fire') {
          emitDamageNumber(target.x, target.groundY + 4.1, target.z, 'STEAM BLAST', true);
          effects.spawnSmoke(target.x, target.groundY + 1.2, target.z);
          target.hp = Math.max(0, target.hp - 10);
          target.knockVx += hit.knockX * 0.6;
          target.knockVz += hit.knockZ * 0.6;
        } else if (
          hit.weapon === 'fire' &&
          attacker &&
          (attacker.boostTimer > 0 || attacker.boostPadTimer > 0)
        ) {
          attacker.boostTimer = Math.max(attacker.boostTimer, 0.6);
          if (attacker.isPlayer) {
            emitDamageNumber(attacker.x, attacker.groundY + 3.8, attacker.z, 'FLAME BOOST', true);
          }
        }

        // Mid-Air Trick bonus when landing a hit while airborne
        if (attacker?.isPlayer && attacker.airborne && !target.isPlayer) {
          attacker.boostTimer = Math.max(attacker.boostTimer, 0.5);
          emitDamageNumber(attacker.x, attacker.groundY + 4.2, attacker.z, 'AIR STRIKE', true);
        }

        target.hp = Math.max(0, target.hp - hit.damage);
        target.hitFlashTimer = 0.14;
        target.knockVx += hit.knockX;
        target.knockVz += hit.knockZ;
        if (hit.slowDuration) {
          target.slowTimer = Math.max(target.slowTimer, hit.slowDuration);
          if (hit.weapon === 'water') target.statusEffect = 'soaked';
          else if (hit.weapon === 'thunder') target.statusEffect = 'shocked';
          else if (hit.weapon === 'ice') target.statusEffect = 'frozen';
        }
        if (hit.burnDuration) {
          target.burnTimer = Math.max(target.burnTimer ?? 0, hit.burnDuration);
          target.burnOwnerId = hit.attackerId;
          target.statusEffect = 'burning';
        }

        // Floating 3D-to-2D Damage + Status Tags
        const statusLabel =
          hit.weapon === 'fire'
            ? ' BURN'
            : hit.weapon === 'water'
              ? ' SOAK'
              : hit.weapon === 'thunder'
                ? ' SHOCK'
                : hit.weapon === 'ice'
                  ? ' FROST'
                  : hit.weapon === 'mega'
                    ? ' MEGA'
                    : '';
        if (hit.isCrit) {
          emitDamageNumber(
            target.x,
            target.groundY + 3.4,
            target.z,
            `-${hit.damage}${statusLabel}`,
            true
          );
        } else {
          emitDamageNumber(
            target.x,
            target.groundY + 3.0,
            target.z,
            `-${hit.damage}${statusLabel}`,
            false
          );
        }

        if (attacker?.isPlayer && !target.isPlayer && !inMenu) {
          audio.playHitMarker();
          navigator.vibrate?.(25);
        }
        if (target.isPlayer && !inMenu) {
          callbacks.onPlayerDamaged?.(hit.damage);
          navigator.vibrate?.(25);
        }

        // Punchy directional shake + 45ms hit-stop + radial flash on heavy hits/explosions
        if (hit.explode && distToPlayer < 42) {
          const vol = Math.max(0.22, 1 - distToPlayer / 42);
          const dirX = target.isPlayer ? -hit.knockX : hit.impactX - playerKart.x;
          const dirY = target.isPlayer ? 0.45 : 0.25;
          effects.triggerShake(vol * 0.92, dirX, dirY);
          if (distToPlayer < 24 || target.isPlayer || attacker?.isPlayer) {
            effects.triggerHitStop(0.045);
            callbacks.onImpactFlash?.(target.isPlayer ? 0.85 : vol * 0.65);
          }
          if (!inMenu) audio.playExplosion(vol);
        } else if (target.isPlayer) {
          effects.triggerShake(0.32, -hit.knockX, 0.2);
        }

          if (target.hp <= 0) {
          if (attacker?.isPlayer && !target.isPlayer) {
            fovKick = Math.max(fovKick, 5.0);
          }
          target.alive = false;
          target.respawnTimer = matchRules === 'elimination' ? 9999 : RESPAWN_DURATION;
          target.weapon = null;
          target.shieldTimer = 0;
          target.boostPadTimer = 0;
          target.isHidden = false;
          target.rig.root.visible = false;
          effects.spawnMegaExplosion(target.x, target.groundY + 1.0, target.z, 7.5);

          // Reset player kill streak on death, set 15s Revenge Target, trigger 2s Kill-Cam
          if (target.isPlayer) {
            playerKillStreak = 0;
            killStreakTimer = 0;
            if (attacker && !attacker.isPlayer && attacker.alive) {
              killCamTimer = 2.0;
              killCamTargetId = attacker.id;
              killCamKillerName = attacker.name;
              revengeTargetId = attacker.id;
              revengeTimer = 15.0;
            }
            if (matchRules === 'elimination') {
              const aliveLeft = allKarts.filter((k) => k.alive).length;
              playerRank = aliveLeft + 1;
              cycleSpectate(1);
            }
          } else if (matchRules === 'elimination' && spectateTargetId === target.id) {
            cycleSpectate(1);
          }

          const distDeath = Math.hypot(target.x - playerKart.x, target.z - playerKart.z);
          if (distDeath < 45 || target.isPlayer) {
            const vol = target.isPlayer ? 1 : Math.max(0.25, 1 - distDeath / 45);
            effects.triggerShake(target.isPlayer ? 1.05 : 0.72);
            effects.triggerHitStop(0.045);
            callbacks.onImpactFlash?.(target.isPlayer ? 0.95 : vol * 0.6);
            if (!inMenu) audio.playExplosion(vol);
          }

          // Drop Golden Crown if holder is KO'd
          if (crownHolderId === target.id && crownActive) {
            crownHolderId = null;
            crownX = target.x;
            crownY = target.groundY + 1.4;
            crownZ = target.z;
          }

          if (attacker && attacker.id !== target.id) {
            attacker.kills += crownHolderId === attacker.id && crownActive ? 2 : 1;
            if (attacker.isPlayer && revengeTargetId === target.id && revengeTimer > 0) {
              revengeTargetId = null;
              revengeTimer = 0;
              emitDamageNumber(target.x, target.groundY + 4.4, target.z, 'PAYBACK +50', true);
              callbacks.onPlayerKill?.(`${target.name} (PAYBACK +50)`, hit.weapon);
            }
            if (matchRules === 'team4v4') {
              if (attacker.team === 'blue') blueScore += 1;
              else if (attacker.team === 'red') redScore += 1;
            }
            leaderboardDirty = true;
            if (attacker.isPlayer && !inMenu) {
              playerKillStreak += 1;
              killStreakTimer = KILL_STREAK_TIMEOUT_SECONDS;
              audio.playKillFanfare();
              sdk.happytime();
              callbacks.onPlayerKill?.(target.name, hit.weapon);

              if (playerKillStreak >= 2) {
                const label =
                  playerKillStreak === 2
                    ? 'DOUBLE KO'
                    : playerKillStreak === 3
                      ? 'TRIPLE KO'
                      : 'RAMPAGE';
                // Short momentum boost pulse on streak eliminations
                playerKart.boostTimer = Math.max(playerKart.boostTimer, 0.9);
                if (playerKillStreak >= 3) {
                  sdk.happytime();
                }
                audio.playStreakFanfare(playerKillStreak);
                callbacks.onKillStreak?.(playerKillStreak, label);
              }
            }
          }
          if (matchRules === 'elimination') {
            killFeed = [
              {
                id: nextKillId++,
                text: `${target.name} ELIMINATED!`,
                weapon: hit.weapon,
                involvesPlayer: target.isPlayer || Boolean(attacker?.isPlayer),
              },
              ...killFeed,
            ].slice(0, 3);
            callbacks.onKillFeedChange?.(killFeed);
          } else {
            pushKillFeed(attacker, target, hit.weapon);
          }
        }
      }

      if (leaderboardDirty) {
        emitLeaderboard();
        if (gameMode === 'solo') {
          const nextTier = getBotDifficultyForKills(playerKart.kills);
          if (nextTier !== lastBotTier) {
            lastBotTier = nextTier;
            if (nextTier === 'medium' || nextTier === 'hard') {
              callbacks.onBotDifficultyChange?.(nextTier);
            }
          }
        }
      }
    }

    // Update engine hum audio
    audio.updateEngine(Math.abs(playerKart.speed) / 18.5, !inMenu && !matchEnded && playerKart.alive);

    // Update particles & camera shake
    const { shakeX, shakeY } = effects.update(dt);

    // Camera & 3D Starting Grid Lobby in Main Menu / Matchmaking
    if (inMenu) {
      const lobbyKarts: KartEntity[] = [];
      let botShown = 0;
      const maxBotsToShow = Math.max(0, lobbyFillCount - 1);
      for (const k of karts.values()) {
        let shouldShow = false;
        if (gameMode === 'private') {
          shouldShow = !k.isBot;
        } else if (k.isPlayer) {
          shouldShow = true;
        } else if (k.isBot && botShown < maxBotsToShow) {
          shouldShow = true;
          botShown++;
        }
        k.rig.root.visible = shouldShow;
        if (shouldShow) lobbyKarts.push(k);
      }

      // Line up real players on P1..Pn starting grid; in Solo only P1 (your kart) is shown
      const gridSpacing = 3.8;
      const startX = -((lobbyKarts.length - 1) * gridSpacing) * 0.5;
      for (let i = 0; i < lobbyKarts.length; i++) {
        const lk = lobbyKarts[i];
        lk.x = startX + i * gridSpacing;
        lk.z = -26;
        lk.heading = 0.22;
        lk.groundY = getTerrainHeight(lk.x, lk.z);
        lk.speed = 0;
        syncKartVisuals(lk, dt);
      }

      const count = Math.max(1, lobbyKarts.length);
      const dist = 7.4 + (count - 1) * 1.25;
      const camX = Math.sin(lobbyOrbitAngle) * (count === 1 ? dist : 1.2) + (count - 1) * 0.45;
      const camY = playerKart.groundY + 2.8 + (count - 1) * 0.35;
      const camZ = -26 + Math.cos(lobbyOrbitAngle) * dist;
      camera.position.lerp(desiredCamPos.set(camX, camY, camZ), 1 - Math.exp(-6 * rawDt));

      desiredLookAt.set(0, playerKart.groundY + 1.0, -26);
      currentLookAt.lerp(desiredLookAt, 1 - Math.exp(-8 * rawDt));
      camera.lookAt(currentLookAt);
    } else {
      // Camera follows local player, 2s Kill-Cam on elimination, or spectator in Elimination
      let focusKart = playerKart;
      if (killCamTimer > 0) {
        killCamTimer = Math.max(0, killCamTimer - rawDt);
        const killer = killCamTargetId ? karts.get(killCamTargetId) : undefined;
        if (killer && killer.alive) {
          focusKart = killer;
        }
        if (killCamTimer <= 0) {
          killCamTargetId = null;
          killCamKillerName = null;
        }
      } else if (matchRules === 'elimination' && !playerKart.alive) {
        const candidate = spectateTargetId ? karts.get(spectateTargetId) : undefined;
        if (candidate && candidate.alive) {
          focusKart = candidate;
        } else {
          cycleSpectate(1);
          const next = spectateTargetId ? karts.get(spectateTargetId) : undefined;
          if (next && next.alive) focusKart = next;
        }
      }

      const isPortraitView = camera.aspect < 1.0;
      const baseChaseDist =
        focusKart.boostPadTimer > 0 ? 12.6 : focusKart.boostTimer > 0 ? 12.0 : 11.0;
      const chaseDist = isPortraitView ? baseChaseDist + 1.8 : baseChaseDist;
      const chaseHeight = focusKart.alive ? (isPortraitView ? 6.6 : 6.0) : 11.5;
      const fwdX = Math.sin(focusKart.heading);
      const fwdZ = Math.cos(focusKart.heading);

      const ceilingY = getBridgeCeilingY(
        getMapById(activeMapId),
        focusKart.x,
        focusKart.z,
        focusKart.groundY
      );
      const rawCamY = focusKart.groundY + chaseHeight;
      const safeCamY = ceilingY !== null ? Math.min(rawCamY, ceilingY - 0.65) : rawCamY;

      desiredCamPos.set(
        focusKart.x - fwdX * chaseDist,
        safeCamY,
        focusKart.z - fwdZ * chaseDist
      );
      const camLerp = killCamTimer > 0
        ? 1 - Math.exp(-16.5 * rawDt) // fast whip-pan onto eliminator
        : 1 - Math.exp(-10.5 * rawDt);
      camera.position.lerp(desiredCamPos, camLerp);
      camera.position.x += shakeX;
      camera.position.y += shakeY;

      desiredLookAt.set(
        focusKart.x + fwdX * 4.4,
        focusKart.groundY + 1.35,
        focusKart.z + fwdZ * 4.4
      );
      const lookLerp = 1 - Math.exp(-14.0 * rawDt);
      currentLookAt.lerp(desiredLookAt, lookLerp);
      camera.lookAt(currentLookAt);

      fovKick = Math.max(0, fovKick - rawDt * 6.5);
      const baseFov = isPortraitView ? 74 : 60;
      const targetFov =
        (focusKart.boostPadTimer > 0
          ? baseFov + 8
          : focusKart.boostTimer > 0
            ? baseFov + 5
            : baseFov) +
        (killCamTimer > 0 ? -8 : 0) + // crash-zoom punch during Kill-Cam
        (focusKart.airborne ? 4 : 0) +
        (isOverdrive ? 3 : 0) +
        fovKick;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, rawDt * 8));
        camera.updateProjectionMatrix();
      }
    }

    // Light throttled local player sync for Private Friend Rooms (~16.7 Hz)
    if (gameMode === 'private' && !inMenu && !matchEnded && callbacks.onLocalStateBroadcast) {
      localBroadcastTimer += rawDt;
      if (localBroadcastTimer >= 0.06) {
        localBroadcastTimer = 0;
        callbacks.onLocalStateBroadcast({
          id: playerId,
          name: playerKart.name,
          color: playerKart.color,
          x: playerKart.x,
          z: playerKart.z,
          heading: playerKart.heading,
          speed: playerKart.speed,
          hp: playerKart.hp,
          kills: playerKart.kills,
          alive: playerKart.alive,
          weaponType: playerKart.weapon?.type ?? null,
        });
      }
    }

    // Light throttled telemetry update + projected overhead HP tags for HUD
    telemetryTimer += rawDt;
    if (telemetryTimer >= 0.06) {
      telemetryTimer = 0;

      if (callbacks.onOverheadTags) {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        const tags: KartOverheadTag[] = [];
        for (const k of allKarts) {
          if (!k.rig.root.visible) continue;
          if (!inMenu && !k.alive) continue;
          const distSq =
            (k.x - camera.position.x) * (k.x - camera.position.x) +
            (k.z - camera.position.z) * (k.z - camera.position.z);
          if (!k.isPlayer && distSq > 75 * 75) continue;
          projVec.set(k.x, k.groundY + (k.isPlayer ? 3.2 : 3.05), k.z).project(camera);
          if (projVec.z < -1 || projVec.z > 1) continue;
          const sx = (projVec.x * 0.5 + 0.5) * w;
          const sy = (-projVec.y * 0.5 + 0.5) * h;
          if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;
          tags.push({
            id: k.id,
            name: k.name,
            x: sx,
            y: sy,
            hp: Math.round(k.hp),
            maxHp: k.maxHp,
            isPlayer: k.isPlayer,
            team: k.team,
            isRevenge: !k.isPlayer && k.id === revengeTargetId && revengeTimer > 0,
            hasCrown: crownActive && crownHolderId === k.id,
          });
        }
        callbacks.onOverheadTags(tags);
      }

      if (callbacks.onPlayerTelemetry) {
      const aliveCount = allKarts.filter((k) => k.alive).length;
      const spectatingKart = spectateTargetId ? karts.get(spectateTargetId) : undefined;
      callbacks.onPlayerTelemetry({
        speedKmh: Math.round(Math.abs(playerKart.speed) * 3.1),
        driftCharge: Math.min(1, playerKart.driftCharge / 1.35),
        isBoosting: playerKart.boostTimer > 0 || playerKart.boostPadTimer > 0,
        hp: playerKart.hp,
        maxHp: playerKart.maxHp,
        alive: playerKart.alive,
        respawnTimer: Math.max(0, playerKart.respawnTimer),
        weapon: playerKart.weapon ? { ...playerKart.weapon } : null,
        timeRemaining: matchTimeRemaining,
        isHidden: playerKart.isHidden,
        shieldTimer: Math.max(0, playerKart.shieldTimer),
        isOverdrive,
        matchRules,
        aliveCount,
        totalCount: allKarts.length,
        playerRank,
        spectatingName: spectatingKart && spectatingKart.alive ? spectatingKart.name : null,
        zoneShrinking: matchRules === 'elimination' && matchElapsed >= ZONE_START_TIME,
        outsideZone:
          matchRules === 'elimination' &&
          playerKart.alive &&
          Math.hypot(playerKart.x, playerKart.z) > zoneRadius,
        weather: activeWeather,
        blueScore,
        redScore,
        killCamName: killCamTimer > 0 ? killCamKillerName : null,
        mapId: activeMapId,
      });
      }
    }

    renderer.render(scene, camera);
  };

  rafId = requestAnimationFrame(animate);

  const dispose = () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    window.clearTimeout(deferredNetTimer);
    resizeObserver.disconnect();
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('mouseup', handleMouseUp);
    window.removeEventListener('pointerdown', unlockAudioOnce);
    window.removeEventListener('touchstart', unlockAudioOnce);
    renderer.domElement.removeEventListener('mousedown', handleMouseDown);
    renderer.domElement.removeEventListener('contextmenu', handleContextMenu);
    renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
    window.removeEventListener('blur', handleBlur);
    renderer.domElement.removeEventListener('pointerdown', handleOrbitDown);
    window.removeEventListener('pointermove', handleOrbitMove);
    window.removeEventListener('pointerup', handleOrbitUp);
    window.removeEventListener('pointercancel', handleOrbitUp);
    if (activeMapGroup) {
      scene.remove(activeMapGroup);
      disposeMapPropsGroup(activeMapGroup);
      activeMapGroup = null;
    }
    scene.remove(crownMesh);
    crownGeo.dispose();
    crownMat.dispose();

    weapons.dispose();
    pickups.dispose();
    effects.dispose();
    weatherSys.dispose();
    valley.dispose();
    audio.dispose();
    network.disconnect();
    scene.remove(zoneMesh);
    zoneGeo.dispose();
    zoneMat.dispose();

    for (const kart of karts.values()) {
      scene.remove(kart.rig.root);
      disposeKartRig(kart.rig);
    }
    karts.clear();

    renderer.dispose();
    if (renderer.domElement.parentElement === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    botManager,
    network,
    startMatch,
    restartMatch,
    returnToMenu,
    setGameMode,
    setPrivateBotBackfill,
    setMatchRules,
    setWeather,
    setWeatherAutoCycle,
    setMapId,
    getMapId,
    setPaused,
    setMuted,
    revivePlayer,
    spectatePrev,
    spectateNext,
    syncRoomPlayers,
    applyRemoteKartState,
    setPlayerAppearance,
    setPlayerLoadout,
    setMenuPreviewVisible,
    setLobbyFillCount,
    setTouchInput,
    toggleMute,
    playCountdownBeep,
    getMiniMapState,
    dispose,
  };
}
