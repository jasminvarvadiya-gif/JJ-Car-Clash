import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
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
import { preloadCustomKartGLB } from './kartModelLoader';
import { HdriSkyManager } from './hdriSky';
import { GarageShowroom, type LobbyCameraView } from './garageScene';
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
export const CROWN_RUSH_TARGET_POINTS = 60;
const CROWN_RUSH_HOLDER_SPEED_MULT = 0.85;
const CROWN_RUSH_PICKUP_RADIUS = 3.2;
const CROWN_RUSH_DROP_IMMUNITY_MS = 1600;
const CROWN_RUSH_GLOBAL_SCATTER_MS = 380;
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
  points?: number;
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
  winnerPoints?: number;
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
    zoneRadius: number;
    weather: WeatherType;
    blueScore: number;
    redScore: number;
    killCamName: string | null;
    mapId: MapId;
    crownHolderName: string | null;
    crownHolderIsPlayer: boolean;
    crownHolderPoints: number;
    playerCrownPoints: number;
    crownTargetPoints: number;
    playerKillStreak: number;
    killStreakTimeLeft: number;
    replayActive: boolean;
    replayPaused: boolean;
    replayProgress: number;
  }) => void;
  onLeaderboardChange?: (entries: LeaderboardEntry[]) => void;
  onKillFeedChange?: (items: KillFeedItem[]) => void;
  onMatchOver?: (summary: MatchOverSummary | null) => void;
  onPlayerKill?: (victimName: string, weapon: WeaponType) => void;
  onWeaponPickup?: (weapon: WeaponState) => void;
  onKillStreak?: (streak: number, label: string, rewardText: string, bonusCoins: number) => void;
  onDamageNumber?: (event: DamageNumberEvent) => void;
  onOverheadTags?: (tags: KartOverheadTag[]) => void;
  onImpactFlash?: (intensity: number) => void;
  onOverdrive?: () => void;
  onPlayerDamaged?: (amount: number) => void;
  onPlayerHealed?: (amount: number) => void;
  onLocalStateBroadcast?: (state: RoomKartSyncPayload) => void;
  onNetworkHit?: (payload: {
    targetId: string;
    damage: number;
    weapon: string;
    impactX: number;
    impactY: number;
    impactZ: number;
  }) => void;
  onMuteChange?: (muted: boolean) => void;
  onBotDifficultyChange?: (tier: BotDifficultyTier) => void;
}

export type QualityLevel = 'low' | 'medium' | 'high';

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
  setCameraShakeEnabled: (enabled: boolean) => void;
  getCameraShakeEnabled: () => boolean;
  setMusicVolume: (vol: number) => void;
  getMusicVolume: () => number;
  setSfxVolume: (vol: number) => void;
  getSfxVolume: () => number;
  setQuality: (level: QualityLevel) => void;
  getQuality: () => QualityLevel;
  setLobbyView: (view: LobbyCameraView) => void;
  playCountdownBeep: (isGo?: boolean) => void;
  setServerCrownAuthoritative: (enabled: boolean) => void;
  applyServerZoneRadius: (radius: number) => void;
  toggleReplayPause: () => boolean;
  restartReplay: () => void;
  setReplaySpeed: (speed: number) => void;
  scrubReplay: (progress: number) => void;
  applyServerCrownSync: (sync: {
    crownHolderId: string | null;
    crownX: number;
    crownZ: number;
    crownDropped: boolean;
    crownPointsById?: Record<string, number>;
  }) => void;
  handleServerCrownEvent: (evt: {
    kind: 'picked' | 'dropped' | 'reset';
    holderId?: string;
    holderName?: string;
    x?: number;
    z?: number;
  }) => void;
  applyServerMatchOver: (summary: {
    mode: MatchRules;
    winnerId: string;
    winnerName: string;
    winnerKills: number;
    winnerPoints: number;
  }) => void;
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
  // Non-blocking check for optional drop-in CC0 GLB kart model (public/models/kart.glb)
  void preloadCustomKartGLB();

  // Muted natural outdoor daylight palette
  const DAY_SKY = new THREE.Color(WEATHER_PRESETS.MORNING.sky);
  const DAY_FOG = new THREE.Color(WEATHER_PRESETS.MORNING.fog);
  const DAY_SUN = new THREE.Color(WEATHER_PRESETS.MORNING.sunColor);
  const DAY_HEMI_SKY = new THREE.Color(WEATHER_PRESETS.MORNING.hemiSky);
  const DAY_HEMI_GROUND = new THREE.Color(WEATHER_PRESETS.MORNING.hemiGround);

  // Muted golden-hour sunset palette for final 30s OVERDRIVE climax
  const SUNSET_SKY = new THREE.Color(WEATHER_PRESETS.EVENING.sky);
  const SUNSET_FOG = new THREE.Color(WEATHER_PRESETS.EVENING.fog);
  const SUNSET_SUN = new THREE.Color(WEATHER_PRESETS.EVENING.sunColor);
  const SUNSET_HEMI_SKY = new THREE.Color(WEATHER_PRESETS.EVENING.hemiSky);
  const SUNSET_HEMI_GROUND = new THREE.Color(WEATHER_PRESETS.EVENING.hemiGround);
  const DAY_RIM = new THREE.Color(WEATHER_PRESETS.MORNING.rimColor);
  const SUNSET_RIM = new THREE.Color(WEATHER_PRESETS.EVENING.rimColor);

  scene.background = DAY_SKY.clone();
  const fog = new THREE.Fog(DAY_FOG.getHex(), WEATHER_PRESETS.MORNING.fogNear, WEATHER_PRESETS.MORNING.fogFar);
  scene.fog = fog;

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const camera = new THREE.PerspectiveCamera(60, width / height, 0.5, 820);
  camera.position.set(2.8, 142.6, 6.9);

  const isMobileDevice =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.('(pointer: coarse)').matches ||
    width < 768;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isMobileDevice,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileDevice ? 1.25 : 1.5));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isMobileDevice;
  // PCFShadowMap respects shadow.radius for true soft penumbra edges (PCFSoft ignores radius)
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  scene.environmentIntensity = 0.88;
  container.appendChild(renderer.domElement);

  // Procedural HDRI Sky Environment Map via PMREM (fallback if public/hdri/*.hdr fails to load)
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const hdriSky = new HdriSkyManager(scene, pmremGenerator, isMobileDevice);
  let currentEnvRT: THREE.WebGLRenderTarget | null = null;
  let lastEnvKey = '';
  const activeSunOffset = new THREE.Vector3(...WEATHER_PRESETS.MORNING.sunOffset);
  const targetSunOffset = activeSunOffset.clone();
  const activeSunDir = activeSunOffset.clone().normalize();
  let targetSunIntensity = WEATHER_PRESETS.MORNING.sunIntensity;
  let targetExposure = 1.08;
  let weatherApplySeq = 0;

  const bakeEnvironmentMap = (
    zenithHex: number,
    horizonHex: number,
    groundHex: number,
    sunHex: number,
    sunDirVec: THREE.Vector3,
    sunPower: number,
    cloudHex: number
  ) => {
    const key = `${zenithHex}-${horizonHex}-${groundHex}-${sunHex}-${Math.round(sunDirVec.y * 20)}-${Math.round(sunPower * 10)}`;
    if (key === lastEnvKey) return;
    lastEnvKey = key;

    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(20, 24, 16);
    const envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color(zenithHex) },
        uHorizon: { value: new THREE.Color(horizonHex) },
        uGround: { value: new THREE.Color(groundHex) },
        uSun: { value: new THREE.Color(sunHex) },
        uCloud: { value: new THREE.Color(cloudHex) },
        uSunDir: { value: sunDirVec.clone().normalize() },
        uSunPower: { value: sunPower },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround;
        uniform vec3 uSun; uniform vec3 uCloud; uniform vec3 uSunDir; uniform float uSunPower;
        varying vec3 vDir;
        float h21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float vn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0,0.0)), f.x), mix(h21(i + vec2(0.0,1.0)), h21(i + vec2(1.0,1.0)), f.x), f.y);
        }
        void main() {
          vec3 d = normalize(vDir);
          vec3 s = normalize(uSunDir);
          vec3 col = d.y >= 0.0
            ? mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.52))
            : mix(uHorizon * 0.72, uGround, pow(clamp(-d.y, 0.0, 1.0), 0.4));
          // Subtle distant alpine ridge bounce band along the horizon for grounded reflections
          float ridge = 0.045 + 0.035 * sin(atan(d.z, d.x) * 7.0) * sin(atan(d.z, d.x) * 3.0);
          float ridgeMask = smoothstep(ridge + 0.02, ridge - 0.015, d.y) * smoothstep(-0.08, 0.0, d.y);
          col = mix(col, mix(uGround, uHorizon, 0.55), ridgeMask * 0.6);
          // Atmospheric cloud luminance patches for realistic metal/clearcoat reflection breakup
          if (d.y > 0.04) {
            float c = vn(d.xz / (d.y + 0.25) * 2.2) * 0.65 + vn(d.xz / (d.y + 0.25) * 4.7) * 0.35;
            col = mix(col, uCloud * (0.95 + 0.35 * uSunPower), smoothstep(0.45, 0.85, c) * smoothstep(0.04, 0.2, d.y) * 0.42);
          }
          float sun = max(dot(d, s), 0.0);
          // True HDR radiance (> 6.0 linear) so specular highlights on paint, chrome & pond pop authentically
          col += uSun * pow(sun, 8.0) * 0.35 * uSunPower;
          col += uSun * pow(sun, 64.0) * 1.9 * uSunPower;
          col += uSun * pow(sun, 320.0) * 6.5 * uSunPower;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(envGeo, envMat));
    const nextRT = pmremGenerator.fromScene(envScene, 0.015);
    if (currentEnvRT) currentEnvRT.dispose();
    currentEnvRT = nextRT;
    scene.environment = nextRT.texture;
    envGeo.dispose();
    envMat.dispose();
  };
  bakeEnvironmentMap(
    WEATHER_PRESETS.MORNING.skyZenith,
    WEATHER_PRESETS.MORNING.skyHorizon,
    WEATHER_PRESETS.MORNING.hemiGround,
    WEATHER_PRESETS.MORNING.sunColor,
    activeSunDir,
    WEATHER_PRESETS.MORNING.sunPower,
    WEATHER_PRESETS.MORNING.cloudColor
  );

  // Muted natural outdoor 3-point lighting (soft sky bounce + warm raking sun)
  const hemiLight = new THREE.HemisphereLight(
    WEATHER_PRESETS.MORNING.hemiSky,
    WEATHER_PRESETS.MORNING.hemiGround,
    WEATHER_PRESETS.MORNING.hemiIntensity
  );
  hemiLight.position.set(0, 95, 0);
  scene.add(hemiLight);

  const shadowMapSize = isMobileDevice ? 512 : 1024;
  const sunLight = new THREE.DirectionalLight(
    WEATHER_PRESETS.MORNING.sunColor,
    WEATHER_PRESETS.MORNING.sunIntensity
  );
  sunLight.position.copy(activeSunOffset);
  sunLight.castShadow = !isMobileDevice;
  sunLight.shadow.mapSize.width = shadowMapSize;
  sunLight.shadow.mapSize.height = shadowMapSize;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 280;
  const d = 42; // tight frustum snapped to texels for fast, shimmer-free soft shadows
  scene.add(sunLight.target);
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.045;
  sunLight.shadow.radius = 2.4;
  sunLight.shadow.intensity = 0.78;
  scene.add(sunLight);

  // Opposite-angle cool sky fill light lifting shadow faces gently without flattening depth
  const rimLight = new THREE.DirectionalLight(DAY_RIM.getHex(), WEATHER_PRESETS.MORNING.rimIntensity);
  rimLight.position.set(-72, 46, -64);
  rimLight.castShadow = false;
  scene.add(rimLight);

  // Living Open-World Valley Environment (includes 4 driveable mountain hills & central arch ramp!)
  const valley = new ValleyEnvironment(scene);
  // Dedicated 3D Garage Showroom (isolated at y = 140 — zero arena occlusion!)
  const garageShowroom = new GarageShowroom(scene, isMobileDevice);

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
    targetSunOffset.set(p.sunOffset[0], p.sunOffset[1], p.sunOffset[2]);
    targetSunIntensity = p.sunIntensity;
    targetExposure = 1.08;

    const applySeq = ++weatherApplySeq;
    const applyFallbackSky = () => {
      valley.setSkyDomeVisible(true);
      if (!(scene.background instanceof THREE.Color)) {
        scene.background = targetSkyColor.clone();
      }
      const fallbackSunDir = targetSunOffset.clone().normalize();
      valley.setWeatherAtmosphere({
        cloudColor: p.cloudColor,
        cloudEmissive: p.cloudEmissive,
        mistColor: p.mistColor,
        mistOpacity: p.mistOpacity,
        wetness: p.wetness,
        pollenVisible: p.pollenVisible,
        skyZenith: p.skyZenith,
        skyHorizon: p.skyHorizon,
        groundColor: p.hemiGround,
        sunColor: p.sunColor,
        sunPower: p.sunPower,
        sunDir: fallbackSunDir,
      });
      bakeEnvironmentMap(
        p.skyZenith,
        p.skyHorizon,
        p.hemiGround,
        p.sunColor,
        fallbackSunDir,
        p.sunPower,
        p.cloudColor
      );
    };

    if (instant) {
      activeSunOffset.copy(targetSunOffset);
      activeSunDir.copy(activeSunOffset).normalize();
      sunLight.position.copy(activeSunOffset);
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(targetSkyColor);
      }
      fog.color.copy(targetFogColor);
      fog.near = p.fogNear;
      fog.far = p.fogFar;
      sunLight.color.copy(targetSunColor);
      sunLight.intensity = targetSunIntensity;
      hemiLight.color.copy(targetHemiSkyColor);
      hemiLight.groundColor.copy(targetHemiGroundColor);
      hemiLight.intensity = p.hemiIntensity;
      rimLight.color.copy(targetRimColor);
      rimLight.intensity = p.rimIntensity;
      renderer.toneMappingExposure = targetExposure;
    }

    // Attempt Poly Haven local HDRI sky (falls back seamlessly to procedural sky if missing/failed)
    void hdriSky.transitionToWeather(type).then((meta) => {
      if (applySeq !== weatherApplySeq) return;
      if (!meta) {
        applyFallbackSky();
        return;
      }

      // Hide fallback sky dome & free unused procedural PMREM texture so HDRI shines cleanly
      valley.setSkyDomeVisible(false);
      if (currentEnvRT) {
        currentEnvRT.dispose();
        currentEnvRT = null;
        lastEnvKey = '';
      }

      targetSunOffset.copy(meta.sunDir).multiplyScalar(118);
      targetSunColor.copy(meta.sunColor);
      targetSunIntensity = meta.sunIntensity;
      targetFogColor.copy(meta.horizonColor);
      targetExposure = meta.exposure;

      valley.setWeatherAtmosphere({
        cloudColor: p.cloudColor,
        cloudEmissive: p.cloudEmissive,
        mistColor: meta.horizonColor.getHex(),
        mistOpacity: p.mistOpacity,
        wetness: p.wetness,
        pollenVisible: p.pollenVisible,
        sunColor: meta.sunColor.getHex(),
        sunPower: p.sunPower,
        sunDir: meta.sunDir,
      });

      if (instant) {
        activeSunOffset.copy(targetSunOffset);
        activeSunDir.copy(meta.sunDir);
        sunLight.position.copy(activeSunOffset);
        sunLight.color.copy(targetSunColor);
        sunLight.intensity = targetSunIntensity;
        fog.color.copy(targetFogColor);
        renderer.toneMappingExposure = targetExposure;
      }
    });

    if (!hdriSky.isActive()) {
      applyFallbackSky();
    }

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
    activeMapGroup.visible = !inMenu;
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
  const FINAL_ZONE_SECONDS = 30;
  const ZONE_MAX_RADIUS = 156;
  const ZONE_MIN_RADIUS = 22;
  const ZONE_SHRINK_DURATION = 90;
  let zoneRadius = ZONE_MAX_RADIUS;
  let zoneActiveThisFrame = false;
  let serverZoneAuthoritative = false;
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

  // Crisp bright crimson ground rim ring so the danger boundary reads cleanly in daylight
  const zoneRimGeo = new THREE.RingGeometry(0.985, 1.015, 64);
  zoneRimGeo.rotateX(-Math.PI / 2);
  const zoneRimMat = new THREE.MeshBasicMaterial({
    color: 0xfb7185,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const zoneRimMesh = new THREE.Mesh(zoneRimGeo, zoneRimMat);
  zoneRimMesh.position.set(0, 0.32, 0);
  zoneRimMesh.visible = false;
  scene.add(zoneRimMesh);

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

  // 3 Rotating Arena Themes (auto-rotates between matches; Lobby stays CLEAR_DAY, NIGHT removed)
  const ARENA_THEMES: WeatherType[] = ['MORNING', 'EVENING', 'RAIN'];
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

  // Golden Crown (reused by both Crown Rush mode & Deathmatch mid-match mini-event)
  const crownGroup = new THREE.Group();
  const crownBandGeo = new THREE.CylinderGeometry(0.62, 0.5, 0.34, 8, 1, true);
  const crownSpikeGeo = new THREE.ConeGeometry(0.16, 0.42, 4);
  const crownGemGeo = new THREE.OctahedronGeometry(0.14, 0);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.9,
    metalness: 0.88,
    roughness: 0.2,
    side: THREE.DoubleSide,
  });
  const crownGemMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const crownBand = new THREE.Mesh(crownBandGeo, crownMat);
  crownGroup.add(crownBand);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(crownSpikeGeo, crownMat);
    spike.position.set(Math.sin(a) * 0.52, 0.34, Math.cos(a) * 0.52);
    crownGroup.add(spike);
    const gem = new THREE.Mesh(crownGemGeo, crownGemMat);
    gem.position.set(Math.sin(a) * 0.58, 0.04, Math.cos(a) * 0.58);
    crownGroup.add(gem);
  }
  crownGroup.visible = false;
  scene.add(crownGroup);

  // Sky-high translucent beacon beam when the crown is loose on the ground
  const crownBeamGeo = new THREE.CylinderGeometry(0.45, 0.85, 28, 10, 1, true);
  const crownBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const crownBeam = new THREE.Mesh(crownBeamGeo, crownBeamMat);
  crownBeam.visible = false;
  scene.add(crownBeam);

  // Pulsing golden aura ring beneath the crown holder + warm glow PointLight
  const crownAuraGeo = new THREE.RingGeometry(1.75, 2.35, 28);
  crownAuraGeo.rotateX(-Math.PI / 2);
  const crownAuraMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const crownAuraRing = new THREE.Mesh(crownAuraGeo, crownAuraMat);
  crownAuraRing.visible = false;
  scene.add(crownAuraRing);

  const crownGlowLight = new THREE.PointLight(0xfbbf24, 0, 16, 1.8);
  scene.add(crownGlowLight);

  let crownActive = false;
  let crownTimer = 0;
  let crownSpawnedThisMatch = false;
  let crownHolderId: string | null = null;
  let crownX = 0;
  let crownY = 5.6;
  let crownZ = 0;
  let serverCrownAuthoritative = false;
  let crownPickupReadyAt = 0;
  let crownSparkTimer = 0;
  let crownMatchPointFired = false;
  const crownPoints = new Map<string, number>();
  const crownPointAccum = new Map<string, number>();
  const crownDropImmunity = new Map<string, number>();

  // Lightweight ring-buffer 3D slow-motion replay of the winning moment (last ~3.2s @ 20 Hz)
  interface ReplayKartSnap {
    id: string;
    x: number;
    y: number;
    z: number;
    heading: number;
    speed: number;
    alive: boolean;
    hasCrown: boolean;
    isBoosting: boolean;
  }
  interface ReplayFrameSnap {
    karts: ReplayKartSnap[];
    crownActive: boolean;
    crownX: number;
    crownY: number;
    crownZ: number;
    crownHolderId: string | null;
  }
  const REPLAY_MAX_FRAMES = 64;
  const REPLAY_SAMPLE_INTERVAL = 0.05;
  let replaySpeed = 0.35;
  let replayRing: ReplayFrameSnap[] = [];
  let replayFrames: ReplayFrameSnap[] = [];
  let replaySampleAccum = 0;
  let replayActive = false;
  let replayPaused = false;
  let replayPlayhead = 0;
  let replayHoldTimer = 0;
  let replayWinnerId: string | null = null;
  let replayOrbitAngle = 0;
  let replayClimaxPopped = false;

  const captureReplayFrame = () => {
    const snapKarts: ReplayKartSnap[] = [];
    for (const k of karts.values()) {
      snapKarts.push({
        id: k.id,
        x: k.x,
        y: k.groundY,
        z: k.z,
        heading: k.heading,
        speed: k.speed,
        alive: k.alive,
        hasCrown: crownActive && crownHolderId === k.id,
        isBoosting: k.boostTimer > 0 || k.boostPadTimer > 0,
      });
    }
    const frame: ReplayFrameSnap = {
      karts: snapKarts,
      crownActive,
      crownX,
      crownY,
      crownZ,
      crownHolderId,
    };
    if (replayRing.length >= REPLAY_MAX_FRAMES) {
      replayRing.shift();
    }
    replayRing.push(frame);
  };

  const startWinningReplay = (winnerId?: string | null) => {
    captureReplayFrame();
    if (replayRing.length < 2) {
      replayActive = false;
      replayFrames = [];
      return;
    }
    replayFrames = replayRing.slice();
    replayWinnerId = winnerId || playerId;
    replayActive = true;
    replayPaused = false;
    replayPlayhead = 0;
    replayHoldTimer = 0;
    replayOrbitAngle = 0.55;
    replayClimaxPopped = false;
  };

  const toggleReplayPause = () => {
    if (!replayActive) return false;
    replayPaused = !replayPaused;
    return replayPaused;
  };

  const restartReplay = () => {
    if (!replayActive) return;
    replayPlayhead = 0;
    replayHoldTimer = 0;
    replayClimaxPopped = false;
    replayPaused = false;
  };

  const setReplaySpeed = (speed: number) => {
    replaySpeed = Math.max(0.2, Math.min(1.0, speed));
  };

  const scrubReplay = (progress: number) => {
    if (!replayActive || replayFrames.length < 2) return;
    const clamped = Math.max(0, Math.min(1, progress));
    replayPlayhead = clamped * (replayFrames.length - 1);
    replayHoldTimer = 0;
    replayClimaxPopped = clamped < 0.94 ? false : replayClimaxPopped;
  };

  const applyServerZoneRadius = (radius: number) => {
    serverZoneAuthoritative = true;
    zoneRadius = Math.max(ZONE_MIN_RADIUS, Math.min(ZONE_MAX_RADIUS, radius));
  };

  const dropCrownLocal = (target: KartEntity, reason: 'hit' | 'ko') => {
    if (!crownActive || crownHolderId !== target.id) return;
    const angle = Math.random() * Math.PI * 2;
    const dist = reason === 'hit' ? 3.8 : 0.8;
    crownHolderId = null;
    crownX = Math.max(-102, Math.min(102, target.x + Math.cos(angle) * dist));
    crownZ = Math.max(-102, Math.min(102, target.z + Math.sin(angle) * dist));
    crownY =
      sampleMapSurfaceHeight(
        getMapById(activeMapId),
        crownX,
        crownZ,
        target.groundY + 1.0,
        getTerrainHeight(crownX, crownZ)
      ) + 1.45;
    const now = performance.now();
    crownPickupReadyAt = now + CROWN_RUSH_GLOBAL_SCATTER_MS;
    crownDropImmunity.set(target.id, now + CROWN_RUSH_DROP_IMMUNITY_MS);
    effects.spawnPickupGlow(target.x, target.groundY + 1.0, target.z, 0xfacc15);
    if (!inMenu) {
      audio.playMetalImpact(0.9);
      if (target.isPlayer || Math.hypot(target.x - playerKart.x, target.z - playerKart.z) < 34) {
        emitDamageNumber(target.x, target.groundY + 3.8, target.z, 'CROWN DROPPED!', true);
      }
    }
  };

  const finishCrownRush = (winnerId?: string, winnerNameOverride?: string, winnerKillsOverride?: number, winnerPtsOverride?: number) => {
    if (matchEnded) return;
    matchEnded = true;
    const standings = emitLeaderboard();
    const winner = (winnerId ? standings.find((s) => s.id === winnerId) : standings[0]) ?? standings[0];
    const didWin = winner ? winner.isPlayer : false;
    const winPts = winnerPtsOverride ?? winner?.points ?? 0;
    const winKills = winnerKillsOverride ?? winner?.kills ?? 0;
    const winName = winnerNameOverride ?? winner?.name ?? playerKart.name;
    crownGlowLight.intensity = 0;
    crownAuraRing.visible = false;
    crownBeam.visible = false;
    startWinningReplay(winner?.id ?? winnerId ?? playerId);
    audio.updateEngine(0, false);
    audio.stopMusic();
    audio.playMatchOverJingle(didWin);
    sdk.gameplayStop();
    if (didWin) sdk.happytime();
    callbacks.onMatchOver?.({
      winnerName: winName,
      winnerKills: winKills,
      winnerPoints: winPts,
      winnerIsPlayer: didWin,
      standings,
      mode: 'crownrush',
    });
  };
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

  // Track all karts in the scene (10 balanced spawns spread across the 240x240 valley)
  const karts = new Map<string, KartEntity>();
  const spawnPositions: Array<{ x: number; z: number; heading: number }> = [
    { x: 0, z: -84, heading: 0 },
    { x: -30, z: -82, heading: 0.28 },
    { x: 30, z: -82, heading: -0.28 },
    { x: -64, z: -58, heading: 0.72 },
    { x: 64, z: -58, heading: -0.72 },
    { x: 0, z: 84, heading: Math.PI },
    { x: -30, z: 82, heading: Math.PI - 0.28 },
    { x: 30, z: 82, heading: Math.PI + 0.28 },
    { x: -84, z: 0, heading: Math.PI / 2 },
    { x: 84, z: 0, heading: -Math.PI / 2 },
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
        points: crownPoints.get(k.id) ?? 0,
        isPlayer: k.isPlayer,
        isBot: k.isBot,
        color: toHexString(k.color),
      }))
      .sort((a, b) => {
        if (matchRules === 'crownrush' && (b.points ?? 0) !== (a.points ?? 0)) {
          return (b.points ?? 0) - (a.points ?? 0);
        }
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
    const dist = Math.hypot(state.x - kart.x, state.z - kart.z);
    // First sync or large respawn teleport snaps cleanly; normal movement uses dead-reckoning + smooth correction
    if (!kart.remoteHasTarget || dist > 22) {
      kart.x = state.x;
      kart.z = state.z;
      kart.prevX = state.x;
      kart.prevZ = state.z;
      kart.heading = state.heading;
      kart.prevHeading = state.heading;
      kart.speed = state.speed;
      kart.groundY = getTerrainHeight(state.x, state.z);
      kart.prevGroundY = kart.groundY;
      kart.remoteHasTarget = true;
    }
    kart.remoteTargetX = state.x;
    kart.remoteTargetZ = state.z;
    kart.remoteTargetHeading = state.heading;
    kart.remoteTargetSpeed = state.speed;
    kart.hp = state.hp;
    const killsChanged = kart.kills !== state.kills;
    kart.kills = state.kills;
    kart.alive = state.alive;
    kart.rig.root.visible = state.alive;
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
    if (inMenu) {
      audio.setMusicMood('lobby');
    }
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
    zoneActiveThisFrame = false;
    serverZoneAuthoritative = false;
    zoneMesh.visible = false;
    zoneRimMesh.visible = false;
    crownSparkTimer = 0;
    crownMatchPointFired = false;
    replayRing = [];
    replayFrames = [];
    replaySampleAccum = 0;
    replayActive = false;
    replayPaused = false;
    replayPlayhead = 0;
    replayHoldTimer = 0;
    replayWinnerId = null;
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
    crownPoints.clear();
    crownPointAccum.clear();
    crownDropImmunity.clear();
    crownPickupReadyAt = 0;
    crownHolderId = null;
    if (matchRules === 'crownrush') {
      crownActive = true;
      crownTimer = 9999;
      crownSpawnedThisMatch = true;
      crownX = 0;
      crownZ = 0;
      crownY =
        sampleMapSurfaceHeight(getMapById(activeMapId), 0, 0, 10, getTerrainHeight(0, 0)) + 1.45;
      crownGroup.visible = true;
      crownBeam.visible = true;
      crownAuraRing.visible = false;
      crownGlowLight.intensity = 1.6;
    } else {
      crownActive = false;
      crownTimer = 0;
      crownSpawnedThisMatch = false;
      crownGroup.visible = false;
      crownBeam.visible = false;
      crownAuraRing.visible = false;
      crownGlowLight.intensity = 0;
    }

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
    garageShowroom.setVisible(false);
    valley.group.visible = true;
    if (activeMapGroup) activeMapGroup.visible = true;
    sunLight.visible = true;
    hemiLight.visible = true;
    rimLight.visible = true;
    playerKart.rig.root.visible = true;
    resetArenaEntities();
    audio.setMusicOverdrive(false);
    audio.startMusic();
    sdk.gameplayStart();
  };

  const restartMatch = () => {
    audio.unlock();
    inMenu = false;
    garageShowroom.setVisible(false);
    valley.group.visible = true;
    if (activeMapGroup) activeMapGroup.visible = true;
    sunLight.visible = true;
    hemiLight.visible = true;
    rimLight.visible = true;
    playerKart.rig.root.visible = true;
    resetArenaEntities();
    audio.setMusicOverdrive(false);
    audio.startMusic();
    sdk.gameplayStart();
  };

  let lobbyFillCount = 1;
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
    garageShowroom.addOrbitDrag(dx);
  };
  const handleOrbitUp = () => {
    lobbyDragging = false;
  };
  renderer.domElement.addEventListener('pointerdown', handleOrbitDown);
  window.addEventListener('pointermove', handleOrbitMove);
  window.addEventListener('pointerup', handleOrbitUp);
  window.addEventListener('pointercancel', handleOrbitUp);

  let soloSlowMoTimer = 0;

  const returnToMenu = () => {
    inMenu = true;
    lobbyFillCount = 1;
    matchEnded = false;
    replayActive = false;
    replayFrames = [];
    replayRing = [];
    replayWinnerId = null;
    soloSlowMoTimer = 0;
    playerKart.rig.root.visible = true;
    audio.updateEngine(0, false);
    audio.setRainAmbience(0);
    audio.setMusicMood('lobby');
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

  const setServerCrownAuthoritative = (enabled: boolean) => {
    serverCrownAuthoritative = enabled;
  };

  const applyServerCrownSync = (sync: {
    crownHolderId: string | null;
    crownX: number;
    crownZ: number;
    crownDropped: boolean;
    crownPointsById?: Record<string, number>;
  }) => {
    if (matchRules !== 'crownrush') return;
    crownActive = true;
    crownHolderId = sync.crownHolderId || null;
    if (!crownHolderId) {
      crownX = sync.crownX;
      crownZ = sync.crownZ;
      crownY =
        sampleMapSurfaceHeight(
          getMapById(activeMapId),
          crownX,
          crownZ,
          10,
          getTerrainHeight(crownX, crownZ)
        ) + 1.45;
    }
    if (sync.crownPointsById) {
      let dirty = false;
      for (const [id, pts] of Object.entries(sync.crownPointsById)) {
        if ((crownPoints.get(id) ?? 0) !== pts) {
          crownPoints.set(id, pts);
          dirty = true;
        }
      }
      if (dirty) emitLeaderboard();
    }
  };

  const handleServerCrownEvent = (evt: {
    kind: 'picked' | 'dropped' | 'reset';
    holderId?: string;
    holderName?: string;
    x?: number;
    z?: number;
  }) => {
    if (matchRules !== 'crownrush') return;
    if (evt.kind === 'picked') {
      crownHolderId = evt.holderId || null;
      const h = crownHolderId ? karts.get(crownHolderId) : undefined;
      if (h) {
        audio.playPickupChime();
        effects.spawnPickupGlow(h.x, h.groundY + 0.8, h.z, 0xfacc15);
        emitDamageNumber(
          h.x,
          h.groundY + 3.8,
          h.z,
          h.isPlayer ? 'YOU HAVE CROWN!' : 'CROWN TAKEN',
          true
        );
      }
    } else if (evt.kind === 'dropped') {
      const prev = evt.holderId ? karts.get(evt.holderId) : undefined;
      crownHolderId = null;
      if (typeof evt.x === 'number') crownX = evt.x;
      if (typeof evt.z === 'number') crownZ = evt.z;
      crownY =
        sampleMapSurfaceHeight(
          getMapById(activeMapId),
          crownX,
          crownZ,
          prev ? prev.groundY + 1 : 10,
          getTerrainHeight(crownX, crownZ)
        ) + 1.45;
      audio.playMetalImpact(0.9);
      if (prev) {
        effects.spawnPickupGlow(prev.x, prev.groundY + 0.9, prev.z, 0xfacc15);
        emitDamageNumber(prev.x, prev.groundY + 3.8, prev.z, 'CROWN DROPPED!', true);
      }
    } else if (evt.kind === 'reset') {
      crownHolderId = null;
      crownX = evt.x ?? 0;
      crownZ = evt.z ?? 0;
      crownPoints.clear();
    }
  };

  const applyServerMatchOver = (summary: {
    mode: MatchRules;
    winnerId: string;
    winnerName: string;
    winnerKills: number;
    winnerPoints: number;
  }) => {
    if (summary.mode === 'crownrush') {
      finishCrownRush(summary.winnerId, summary.winnerName, summary.winnerKills, summary.winnerPoints);
      return;
    }
    if (matchEnded) return;
    matchEnded = true;
    const standings = emitLeaderboard();
    const didWin = summary.winnerId === playerId;
    startWinningReplay(summary.winnerId || standings[0]?.id || playerId);
    audio.updateEngine(0, false);
    audio.stopMusic();
    audio.playMatchOverJingle(didWin);
    sdk.gameplayStop();
    if (didWin) sdk.happytime();
    callbacks.onMatchOver?.({
      winnerName: summary.winnerName,
      winnerKills: summary.winnerKills,
      winnerPoints: summary.winnerPoints,
      winnerIsPlayer: didWin,
      standings,
      mode: summary.mode,
    });
  };

  const getMiniMapState = (): MiniMapState => {
    const crownHolder = crownActive && crownHolderId ? karts.get(crownHolderId) : undefined;
    return {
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
        isHidden: k.isHidden && !(crownActive && crownHolderId === k.id),
      })),
      crown: crownActive
        ? {
            x: crownHolder ? crownHolder.x : crownX,
            z: crownHolder ? crownHolder.z : crownZ,
            holderId: crownHolderId,
            isPlayerHolding: crownHolderId === playerId,
          }
        : undefined,
      safeZone: {
        radius: zoneRadius,
        active: zoneActiveThisFrame,
      },
    };
  };

  // Smooth 3rd-person chase camera vectors
  const desiredCamPos = new THREE.Vector3();
  const camBasePos = new THREE.Vector3(playerKart.x, 8.5, playerKart.z - 14);
  const camVel = new THREE.Vector3();
  const currentLookAt = new THREE.Vector3(playerKart.x, 1.3, playerKart.z + 4);
  const lookVel = new THREE.Vector3();
  const desiredLookAt = new THREE.Vector3();

  // Critically damped spring step (zero overshoot, zero jitter across 60/120 Hz!)
  const springVec = (
    current: THREE.Vector3,
    target: THREE.Vector3,
    vel: THREE.Vector3,
    stiffness: number,
    dt: number
  ) => {
    const damping = 2 * Math.sqrt(stiffness);
    const fx = (target.x - current.x) * stiffness - vel.x * damping;
    const fy = (target.y - current.y) * stiffness - vel.y * damping;
    const fz = (target.z - current.z) * stiffness - vel.z * damping;
    vel.x += fx * dt;
    vel.y += fy * dt;
    vel.z += fz * dt;
    current.x += vel.x * dt;
    current.y += vel.y * dt;
    current.z += vel.z * dt;
  };

  // Pre-compile all shaders right after scene creation to prevent first-shot/explosion hitch!
  try {
    renderer.compile(scene, camera);
  } catch {
    // Ignore on drivers that defer compilation
  }

  // Read persisted graphics quality tier (defaults: 'medium' mobile, 'high' desktop)
  let qualityLevel: QualityLevel = (() => {
    try {
      const saved = window.localStorage.getItem('ka_quality');
      if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
    } catch {
      // Ignore storage access errors
    }
    return isMobileDevice ? 'medium' : 'high';
  })();

  const QUALITY_CONFIG = {
    low: { maxDpr: 0.9, minDrs: 0.62, shadows: false, bloom: false, fogScale: 0.68, bumpShake: false },
    medium: {
      maxDpr: isMobileDevice ? 1.1 : 1.25,
      minDrs: 0.72,
      shadows: !isMobileDevice,
      bloom: false,
      fogScale: 0.85,
      bumpShake: true,
    },
    high: {
      maxDpr: isMobileDevice ? 1.25 : 1.5,
      minDrs: 0.78,
      shadows: !isMobileDevice,
      bloom: !isMobileDevice,
      fogScale: 1.0,
      bumpShake: true,
    },
  } as const;

  let drsScale = 1.0;
  let lastAppliedDpr = 0;
  const applyEffectivePixelRatio = () => {
    const qCfg = QUALITY_CONFIG[qualityLevel];
    const baseDpr = Math.min(window.devicePixelRatio || 1, qCfg.maxDpr);
    const eff = Math.max(0.55, Math.round(baseDpr * drsScale * 20) / 20);
    if (Math.abs(eff - lastAppliedDpr) >= 0.04) {
      lastAppliedDpr = eff;
      renderer.setPixelRatio(eff);
      if (composer) composer.setPixelRatio(eff);
    }
  };

  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (!isMobileDevice) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    // Half-resolution subtle HDR bloom strictly for sun disc, muzzle flashes & explosions on High desktop
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
      0.2,
      0.32,
      0.96
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }
  applyEffectivePixelRatio();
  // Lightweight read-only frame pacing telemetry for live smoothness testing
  const perfStats = {
    frames: 0,
    totalMs: 0,
    worstMs: 0,
    drops33: 0,
    drops50: 0,
    avgFps: 0,
    jitterMs: 0,
    drawCalls: 0,
    triangles: 0,
    quality: qualityLevel,
    drsScale: 1.0,
    pixelRatio: 1.0,
    m2: 0,
    meanMs: 0,
    reset() {
      this.frames = 0;
      this.totalMs = 0;
      this.worstMs = 0;
      this.drops33 = 0;
      this.drops50 = 0;
      this.avgFps = 0;
      this.jitterMs = 0;
      this.m2 = 0;
      this.meanMs = 0;
    },
  };
  (window as unknown as Record<string, unknown>).__KART_PERF__ = perfStats;

  let drsWindowMs = 0;
  let drsWindowFrames = 0;
  let drsGoodStreak = 0;

  const setQuality = (level: QualityLevel) => {
    qualityLevel = level;
    try {
      window.localStorage.setItem('ka_quality', level);
    } catch {
      // Ignore storage errors
    }
    const qCfg = QUALITY_CONFIG[level];
    drsScale = 1.0;
    lastAppliedDpr = 0;
    applyEffectivePixelRatio();
    renderer.shadowMap.enabled = qCfg.shadows;
    sunLight.castShadow = qCfg.shadows;
    valley.setQualityTier(level);
    perfStats.quality = level;
    perfStats.drsScale = drsScale;
    perfStats.pixelRatio = renderer.getPixelRatio();
  };
  // Apply initial quality tier immediately
  valley.setQualityTier(qualityLevel);
  renderer.shadowMap.enabled = QUALITY_CONFIG[qualityLevel].shadows;
  sunLight.castShadow = QUALITY_CONFIG[qualityLevel].shadows;

  // Fixed 60 Hz simulation timestep with render interpolation
  const FIXED_DT = 1 / 60;
  const MAX_ACCUM = 0.25;
  let accumulator = 0;
  let simClock = 0;

  // Resize handling
  const handleResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) {
      composer.setSize(w, h);
    }
    if (bloomPass) {
      bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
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
    accumulator = 0;
    console.info('[WebGL] Context restored — resuming render loop.');
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

  const LIGHTNING_FLASH_COLOR = new THREE.Color(0xe2e8f0);
  const allKartsBuf: KartEntity[] = [];
  const stepSimulation = (dt: number) => {
    simClock += dt;
    allKartsBuf.length = 0;
    for (const k of karts.values()) allKartsBuf.push(k);
    const allKarts = allKartsBuf;

    // Snapshot previous physics transforms for smooth sub-frame render interpolation
    for (const k of allKarts) {
      k.prevX = k.x;
      k.prevZ = k.z;
      k.prevHeading = k.heading;
      k.prevGroundY = k.groundY;
    }

    const wPreset = WEATHER_PRESETS[activeWeather];
    const nowMs = simClock * 1000;

    if (!matchEnded) {
      if (!inMenu) {
        matchElapsed += dt;
        matchTimeRemaining = Math.max(0, matchTimeRemaining - dt);

        // Dynamic Shrinking Danger Zone:
        // - Elimination starts shrinking at 60s
        // - All other modes shrink sharply during the final 30 seconds!
        const shouldShrinkZone =
          (matchRules === 'elimination' && matchElapsed >= ZONE_START_TIME) ||
          (matchRules !== 'elimination' && matchTimeRemaining <= FINAL_ZONE_SECONDS);
        zoneActiveThisFrame = shouldShrinkZone;
        if (shouldShrinkZone) {
          if (!serverZoneAuthoritative) {
            const shrinkT =
              matchRules === 'elimination'
                ? Math.min(1, (matchElapsed - ZONE_START_TIME) / ZONE_SHRINK_DURATION)
                : Math.min(1, (FINAL_ZONE_SECONDS - matchTimeRemaining) / FINAL_ZONE_SECONDS);
            zoneRadius = THREE.MathUtils.lerp(ZONE_MAX_RADIUS, ZONE_MIN_RADIUS, shrinkT);
          }
          zoneMesh.visible = true;
          zoneMesh.scale.set(zoneRadius, 1, zoneRadius);
          zoneMat.opacity = 0.2 + Math.sin(nowMs * 0.008) * 0.08;
          zoneRimMesh.visible = true;
          zoneRimMesh.scale.set(zoneRadius, zoneRadius, 1);
          zoneRimMat.opacity = 0.72 + Math.sin(nowMs * 0.01) * 0.2;

          zoneDamageTimer += dt;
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
                  if (matchRules === 'crownrush' && crownHolderId === kart.id && !serverCrownAuthoritative) {
                    dropCrownLocal(kart, 'ko');
                  }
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
          zoneRimMesh.visible = false;
        }

        // Revenge target countdown (15s window)
        if (revengeTimer > 0) {
          revengeTimer = Math.max(0, revengeTimer - dt);
          if (revengeTimer <= 0) revengeTargetId = null;
        }

        // Mid-match Golden Crown mini-event (~60s in, lasts 40s) — disabled in Elimination & Crown Rush
        if (!crownSpawnedThisMatch && matchElapsed >= 60 && matchRules !== 'elimination' && matchRules !== 'crownrush') {
          crownSpawnedThisMatch = true;
          crownActive = true;
          crownTimer = 40;
          crownHolderId = null;
          crownX = 0;
          crownZ = 0;
          crownY =
            sampleMapSurfaceHeight(getMapById(activeMapId), 0, 0, 10, getTerrainHeight(0, 0)) + 1.45;
          crownGroup.visible = true;
          crownBeam.visible = true;
        }
        if (crownActive) {
          crownSparkTimer -= dt;
          if (crownSparkTimer <= 0) {
            crownSparkTimer = 0.22;
            const sparkX = crownGroup.position.x;
            const sparkY = crownGroup.position.y + 0.15;
            const sparkZ = crownGroup.position.z;
            effects.spawnImpactSparks(sparkX, sparkY, sparkZ, 3, 0xfacc15);
          }
          if (matchRules !== 'crownrush') {
            crownTimer = Math.max(0, crownTimer - dt);
          }
          if (matchRules !== 'crownrush' && crownTimer <= 0) {
            crownActive = false;
            crownHolderId = null;
            crownGroup.visible = false;
            crownBeam.visible = false;
            crownAuraRing.visible = false;
            crownGlowLight.intensity = 0;
          } else if (crownHolderId) {
            const holder = karts.get(crownHolderId);
            if (holder && holder.alive) {
              const bob = Math.sin(nowMs * 0.006) * 0.22;
              crownGroup.visible = true;
              crownGroup.position.set(holder.x, holder.groundY + 3.55 + bob, holder.z);
              crownGroup.rotation.y += dt * 3.5;
              crownBeam.visible = false;
              crownAuraRing.visible = true;
              crownAuraRing.position.set(holder.x, holder.groundY + 0.14, holder.z);
              const pulse = 1 + Math.sin(nowMs * 0.008) * 0.12;
              crownAuraRing.scale.set(pulse, 1, pulse);
              crownAuraMat.opacity = 0.58 + Math.sin(nowMs * 0.008) * 0.22;
              crownGlowLight.position.set(holder.x, holder.groundY + 2.6, holder.z);
              crownGlowLight.intensity = qualityLevel === 'low' ? 0 : 2.8 + Math.sin(nowMs * 0.008) * 0.8;
              if (boostTrailTimer <= 0.015) {
                effects.spawnBoostTrail(holder.x, holder.groundY, holder.z, holder.heading, [0xfacc15, 0xfef08a, 0xf59e0b]);
              }
              // Local solo Crown Rush scoring (+1 pt/sec held -> first to 60 wins)
              if (matchRules === 'crownrush' && !serverCrownAuthoritative) {
                const acc = (crownPointAccum.get(holder.id) ?? 0) + dt;
                if (acc >= 1.0) {
                  crownPointAccum.set(holder.id, acc - 1.0);
                  const nextPts = (crownPoints.get(holder.id) ?? 0) + 1;
                  crownPoints.set(holder.id, nextPts);
                  emitLeaderboard();
                  if (nextPts >= 50 && !crownMatchPointFired) {
                    crownMatchPointFired = true;
                    audio.playOverdriveAlert();
                    emitDamageNumber(holder.x, holder.groundY + 4.4, holder.z, 'MATCH POINT!', true);
                  } else if (holder.isPlayer && (nextPts === 30 || nextPts === 55)) {
                    audio.playPickupChime();
                    emitDamageNumber(holder.x, holder.groundY + 4.1, holder.z, `${nextPts}/${CROWN_RUSH_TARGET_POINTS} PTS`, true);
                  }
                  if (nextPts >= CROWN_RUSH_TARGET_POINTS) {
                    finishCrownRush(holder.id, holder.name, holder.kills, nextPts);
                  }
                } else {
                  crownPointAccum.set(holder.id, acc);
                }
              }
            } else if (!serverCrownAuthoritative) {
              if (matchRules === 'crownrush' && holder) {
                dropCrownLocal(holder, 'ko');
              } else {
                crownHolderId = null;
              }
            }
          } else {
            crownGroup.visible = true;
            crownGroup.position.set(crownX, crownY + Math.sin(nowMs * 0.005) * 0.35, crownZ);
            crownGroup.rotation.y += dt * 2.5;
            crownBeam.visible = true;
            crownBeam.position.set(crownX, crownY + 13.0, crownZ);
            crownBeamMat.opacity = 0.16 + Math.sin(nowMs * 0.006) * 0.08;
            crownAuraRing.visible = true;
            crownAuraRing.position.set(crownX, crownY - 1.32, crownZ);
            const idlePulse = 0.92 + Math.sin(nowMs * 0.006) * 0.15;
            crownAuraRing.scale.set(idlePulse, 1, idlePulse);
            crownAuraMat.opacity = 0.45 + Math.sin(nowMs * 0.006) * 0.2;
            crownGlowLight.position.set(crownX, crownY + 0.8, crownZ);
            crownGlowLight.intensity = qualityLevel === 'low' ? 0 : 1.6;
            // Local pickup check ONLY when server is NOT authoritative for Crown Rush
            if (!(matchRules === 'crownrush' && serverCrownAuthoritative) && nowMs >= crownPickupReadyAt) {
              for (const k of allKarts) {
                if (!k.alive) continue;
                if (nowMs < (crownDropImmunity.get(k.id) ?? 0)) continue;
                if (Math.hypot(k.x - crownX, k.z - crownZ) < CROWN_RUSH_PICKUP_RADIUS) {
                  crownHolderId = k.id;
                  audio.playPickupChime();
                  effects.spawnPickupGlow(k.x, k.groundY + 0.8, k.z, 0xfacc15);
                  if (k.isPlayer) {
                    emitDamageNumber(
                      k.x,
                      k.groundY + 3.8,
                      k.z,
                      matchRules === 'crownrush' ? 'YOU HAVE CROWN!' : 'CROWN 2X KO',
                      true
                    );
                  }
                  break;
                }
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
          killStreakTimer -= dt;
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
            startWinningReplay(winner?.id ?? playerId);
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
          if (matchRules === 'crownrush') {
            if (!serverCrownAuthoritative) {
              finishCrownRush();
            }
          } else {
            matchEnded = true;
            const standings = emitLeaderboard();
            if (matchRules === 'team4v4') {
              const blueWon = blueScore >= redScore;
              const playerOnBlue = playerKart.team !== 'red';
              const didWin = playerOnBlue ? blueWon : !blueWon;
              const winTeam = blueWon ? 'blue' : 'red';
              const mvp = standings.find((s) => karts.get(s.id)?.team === winTeam) ?? standings[0];
              startWinningReplay(mvp?.id ?? playerId);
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
              startWinningReplay(winner?.id ?? playerId);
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
        weapons.updateLockReticle(lockedTarget, nowMs * 0.001);
      } else {
        lockedTarget = null;
        weapons.updateLockReticle(null, 0);
      }

      // Update all karts on fixed 60 Hz step
      for (const kart of allKarts) {
        if (inMenu && kart.isPlayer) {
          continue;
        }
        // Remote real friend karts: velocity dead-reckoning + gradual error correction (zero teleporting!)
        if (!kart.isPlayer && !kart.isBot) {
          if (kart.alive && kart.remoteHasTarget) {
            const tx = kart.remoteTargetX ?? kart.x;
            const tz = kart.remoteTargetZ ?? kart.z;
            const th = kart.remoteTargetHeading ?? kart.heading;
            const ts = kart.remoteTargetSpeed ?? kart.speed;
            // Advance dead-reckoned target slightly along velocity
            kart.remoteTargetX = tx + Math.sin(th) * ts * dt;
            kart.remoteTargetZ = tz + Math.cos(th) * ts * dt;
            const corr = 1 - Math.exp(-10 * dt);
            kart.x = THREE.MathUtils.lerp(kart.x, kart.remoteTargetX, corr);
            kart.z = THREE.MathUtils.lerp(kart.z, kart.remoteTargetZ, corr);
            kart.heading = interpolateAngle(kart.heading, th, corr);
            kart.speed = THREE.MathUtils.lerp(kart.speed, ts, corr);
            kart.wheelSpin += (kart.speed / 0.44) * dt;
            kart.simTime = (kart.simTime ?? 0) + dt;
            const targetY = sampleMapSurfaceHeight(
              getMapById(activeMapId),
              kart.x,
              kart.z,
              kart.groundY,
              getTerrainHeight(kart.x, kart.z)
            );
            kart.groundY = THREE.MathUtils.lerp(kart.groundY, targetY, 1 - Math.exp(-18 * dt));
          }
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
            playerKart.kills,
            matchRules === 'crownrush' && crownActive
              ? {
                  active: true,
                  x: crownX,
                  z: crownZ,
                  holderId: crownHolderId,
                }
              : undefined
          );
        const wasAirborne = kart.airborne;
        const wasInWater = kart.inWater;
        const prevGround = kart.groundY;
        const crownHolderSlow =
          matchRules === 'crownrush' && crownActive && crownHolderId === kart.id
            ? CROWN_RUSH_HOLDER_SPEED_MULT
            : 1.0;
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
          (kart.isPlayer ? overdriveSpeedMult * playerLoadout.speedMult : overdriveSpeedMult) *
            crownHolderSlow,
          kart.isPlayer ? playerLoadout.boostDurationMult : 1
        );
        // Falling into water entry splash + expanding ripples + splash sound!
        if (!wasInWater && kart.inWater && !inMenu) {
          effects.spawnWaterSplash(kart.x, kart.groundY, kart.z, kart.heading);
          effects.spawnWaterRipple(kart.x, -0.04, kart.z, 4.4);
          effects.spawnWaterRipple(kart.x, -0.04, kart.z, 2.6);
          if (kart.isPlayer || Math.hypot(kart.x - playerKart.x, kart.z - playerKart.z) < 28) {
            audio.playWaterEntrySplash();
          }
        }
        // Landing impact + dust ring puff + visible suspension bounce + heavy thud!
        if (wasAirborne && !kart.airborne && prevGround - kart.groundY > 0.2) {
          effects.spawnLandingRing(kart.x, kart.groundY + 0.08, kart.z);
          const dropAmt = prevGround - kart.groundY;
          kart.suspVel = Math.max(kart.suspVel ?? 0, Math.min(6.2, dropAmt * 3.8 + 2.2));
          if (kart.isPlayer && !inMenu) {
            effects.triggerShake(Math.min(0.45, 0.24 + dropAmt * 0.08));
            audio.playCollisionThud(Math.min(1.0, 0.45 + dropAmt * 0.25));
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
          audio.playCollisionThud(0.78);
          effects.triggerShake(0.32, -Math.sin(kart.heading), 0.35);
          effects.spawnImpactSparks(
            kart.x + Math.sin(kart.heading) * 1.4,
            kart.groundY + 0.6,
            kart.z + Math.cos(kart.heading) * 1.4,
            12
          );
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
            effects.spawnBoostBurstRing(kart.x, kart.groundY, kart.z, 0xf5c84c);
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

        // Tire drift/braking marks + sparks + surface-reactive driving dust (dirt/mud/gravel/grass)
        const rLoopDist = Math.abs(Math.hypot(kart.x, kart.z) - 44);
        const onDirtTrack =
          rLoopDist < 5.6 ||
          (Math.abs(kart.x) < 4.5 && Math.abs(kart.z) < 48) ||
          (Math.abs(kart.z) < 4.5 && Math.abs(kart.x) < 48);
        const onPondMud = Math.hypot(kart.x - POND_CONFIG.x, kart.z - POND_CONFIG.z) < POND_CONFIG.radius + 5.8;
        const surfaceKind: 'dirt' | 'mud' | 'gravel' | 'grass' = onPondMud
          ? 'mud'
          : onDirtTrack
            ? 'dirt'
            : kart.groundY > 1.25
              ? 'gravel'
              : 'grass';

        if (spawnMarkThisFrame && kart.isDrifting && Math.abs(kart.speed) > 8.5 && !kart.inWater && !kart.airborne) {
          const charged = kart.driftCharge >= 0.42;
          effects.spawnDriftMark(kart.x, kart.groundY, kart.z, kart.heading, charged, surfaceKind === 'mud' ? 'mud' : 'rubber');
          effects.spawnDriftSparks(kart.x, kart.groundY, kart.z, kart.heading, charged);
          if (wPreset.rainLevel > 0) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'rain');
          } else if (wPreset.snowActive) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'snow');
          } else if (surfaceKind === 'mud' || kart.groundY > 1.2) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'mud');
          } else if (wPreset.type === 'EVENING' || isOverdrive) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'sunset');
          } else {
            effects.spawnGroundDust(kart.x, kart.groundY, kart.z, kart.heading, surfaceKind, Math.abs(kart.speed) / 18.5);
          }
          if (kart.isPlayer && !inMenu) {
            audio.playDriftScreech();
          }
        } else if (spawnMarkThisFrame && kart.isBraking && Math.abs(kart.speed) > 8.5 && !kart.inWater && !kart.airborne) {
          effects.spawnDriftMark(kart.x, kart.groundY, kart.z, kart.heading, false, surfaceKind === 'mud' || surfaceKind === 'dirt' ? 'mud' : 'rubber');
          effects.spawnGroundDust(kart.x, kart.groundY, kart.z, kart.heading, surfaceKind, Math.abs(kart.speed) / 18.5);
        } else if (spawnSplashThisFrame && !kart.inWater && !kart.airborne && Math.abs(kart.speed) > 7.5) {
          if (wPreset.rainLevel > 0) {
            effects.spawnTireSpray(kart.x, kart.groundY, kart.z, kart.heading, 'rain');
          } else if (surfaceKind !== 'grass' || Math.abs(kart.speed) > 13.5) {
            effects.spawnGroundDust(kart.x, kart.groundY, kart.z, kart.heading, surfaceKind, Math.abs(kart.speed) / 18.5);
          }
        }

        // Boost whoosh SFX + sonic ring when player triggers a drift boost
        if (kart.isPlayer && !inMenu) {
          if (kart.boostTimer > 0.05 && prevPlayerBoostTimer <= 0.05) {
            audio.playBoostWhoosh();
            effects.spawnBoostBurstRing(kart.x, kart.groundY, kart.z, 0xf5c84c);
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
            effects.spawnPickupGlow(kart.x, kart.groundY, kart.z, 0x34d399);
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
            const pickY = getTerrainHeight(picked.x, picked.z);
            effects.spawnPickupPop(picked.x, pickY + 1.5, picked.z);
            effects.spawnPickupGlow(picked.x, pickY, picked.z, 0xfacc15);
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
            // Crisp additive muzzle flash burst + barrel smoke + recoil bounce
            const muzzleX = kart.x + Math.sin(kart.heading) * 2.1;
            const muzzleZ = kart.z + Math.cos(kart.heading) * 2.1;
            const flashCol =
              firedType === 'water'
                ? 0x38bdf8
                : firedType === 'ice'
                  ? 0xa5f3fc
                  : firedType === 'thunder'
                    ? 0xfef08a
                    : firedType === 'mega'
                      ? 0xff5a1f
                      : 0xffb347;
            effects.spawnMuzzleFlash(muzzleX, kart.groundY + 1.12, muzzleZ, kart.heading, flashCol);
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

        // Low-HP damage state (<35% HP): dark engine smoke + intermittent orange sparks
        if (kart.alive && !inMenu && kart.hp < kart.maxHp * 0.35 && Math.random() < dt * 7.5) {
          effects.spawnLowHpSmoke(kart.x, kart.groundY, kart.z);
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
            const blink = Math.floor(nowMs * 0.015) % 2 === 0 ? 0.4 : 0.95;
            if (kart.lastOpacity !== blink) {
              kart.lastOpacity = blink;
              setKartOpacity(kart.rig, blink);
            }
          } else if (kart.isHidden) {
            const targetOp = kart.isPlayer ? 0.56 : 0.72;
            if (kart.lastOpacity !== targetOp) {
              kart.lastOpacity = targetOp;
              setKartOpacity(kart.rig, targetOp);
            }
          } else if (kart.lastOpacity !== 1) {
            kart.lastOpacity = 1;
            setKartOpacity(kart.rig, 1);
          }

          // Subtle glowing emerald stealth ring around player when safely hidden
          if (kart.isPlayer && kart.rig.playerRing) {
            const ringMat = kart.rig.playerRing.material as THREE.MeshBasicMaterial;
            if (kart.isHidden) {
              ringMat.color.setHex(0x4ade80);
              ringMat.opacity = 0.78 + Math.sin(nowMs * 0.008) * 0.16;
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
              effects.spawnImpactSparks(midX, midY, midZ, 14);
              if (victim.invulnTimer <= 0) {
                victim.hp = Math.max(0, victim.hp - 16);
                victim.hitFlashTimer = 0.14;
                emitDamageNumber(victim.x, victim.groundY + 3.2, victim.z, '-16 RAM', true);
                if (matchRules === 'crownrush' && crownActive) {
                  if (serverCrownAuthoritative && attacker.isPlayer && !victim.isBot) {
                    callbacks.onNetworkHit?.({
                      targetId: victim.id,
                      damage: 16,
                      weapon: 'ram',
                      impactX: midX,
                      impactY: midY,
                      impactZ: midZ,
                    });
                  } else if (!serverCrownAuthoritative && crownHolderId === victim.id) {
                    dropCrownLocal(victim, 'hit');
                  }
                }
                if (attacker.isPlayer || victim.isPlayer) {
                  audio.playCollisionThud(0.95);
                  effects.triggerShake(0.52, dx, dz);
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

        // Crown Rush: ANY confirmed hit on the crown holder makes them drop it!
        if (matchRules === 'crownrush' && crownActive) {
          if (serverCrownAuthoritative && attacker?.isPlayer && !target.isBot && !target.isPlayer) {
            callbacks.onNetworkHit?.({
              targetId: target.id,
              damage: hit.damage,
              weapon: hit.weapon,
              impactX: hit.impactX,
              impactY: hit.impactY,
              impactZ: hit.impactZ,
            });
          } else if (!serverCrownAuthoritative && crownHolderId === target.id) {
            dropCrownLocal(target, 'hit');
          }
        }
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
          audio.playMetalImpact(0.75);
          navigator.vibrate?.(25);
        }
        if (target.isPlayer && !inMenu) {
          audio.playMetalImpact(0.95);
          callbacks.onPlayerDamaged?.(hit.damage);
          callbacks.onImpactFlash?.(Math.min(0.9, 0.45 + hit.damage * 0.012));
          navigator.vibrate?.(25);
        }
        effects.spawnImpactSparks(hit.impactX, hit.impactY, hit.impactZ, 10);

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
            effects.spawnFireBurst(target.x, target.groundY + 1.1, target.z);
            callbacks.onImpactFlash?.(target.isPlayer ? 0.95 : vol * 0.6);
            if (!inMenu) audio.playExplosion(vol);
            // Short dramatic slow-motion strictly in SOLO play (never in multiplayer rooms!)
            if (gameMode === 'solo' && !inMenu && (target.isPlayer || attacker?.isPlayer)) {
              soloSlowMoTimer = 0.55;
            }
          }

          // Drop Golden Crown if holder is KO'd
          if (crownHolderId === target.id && crownActive) {
            if (matchRules === 'crownrush' && !serverCrownAuthoritative) {
              dropCrownLocal(target, 'ko');
            } else if (matchRules !== 'crownrush') {
              crownHolderId = null;
              crownX = target.x;
              crownY = target.groundY + 1.4;
              crownZ = target.z;
            }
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
                let label = 'DOUBLE KO';
                let rewardText = 'BOOST +15 HP';
                let bonusCoins = 25;
                if (playerKillStreak === 2) {
                  playerKart.boostTimer = Math.max(playerKart.boostTimer, 1.5);
                  playerKart.hp = Math.min(playerKart.maxHp, playerKart.hp + 15);
                } else if (playerKillStreak === 3) {
                  label = 'TRIPLE KO';
                  rewardText = 'SHIELD + BOOST +25 HP';
                  bonusCoins = 50;
                  playerKart.shieldTimer = Math.max(playerKart.shieldTimer, 3.5);
                  playerKart.boostTimer = Math.max(playerKart.boostTimer, 1.8);
                  playerKart.hp = Math.min(playerKart.maxHp, playerKart.hp + 25);
                  effects.spawnPickupGlow(playerKart.x, playerKart.groundY + 0.8, playerKart.z, 0x38bdf8);
                } else if (playerKillStreak === 4) {
                  label = 'UNSTOPPABLE';
                  rewardText = 'MEGA MISSILE +30 HP';
                  bonusCoins = 80;
                  playerKart.weapon = { type: 'mega', label: 'Mega Missile', ammo: 1, maxAmmo: 1 };
                  playerKart.boostTimer = Math.max(playerKart.boostTimer, 2.0);
                  playerKart.hp = Math.min(playerKart.maxHp, playerKart.hp + 30);
                  effects.spawnPickupGlow(playerKart.x, playerKart.groundY + 0.8, playerKart.z, 0xf97316);
                } else {
                  label = 'RAMPAGE';
                  rewardText = 'MEGA x2 + SHIELD + FULL HP';
                  bonusCoins = 120;
                  playerKart.weapon = { type: 'mega', label: 'Mega Missile', ammo: 2, maxAmmo: 2 };
                  playerKart.shieldTimer = Math.max(playerKart.shieldTimer, 4.5);
                  playerKart.boostTimer = Math.max(playerKart.boostTimer, 2.2);
                  playerKart.hp = playerKart.maxHp;
                  effects.spawnPickupGlow(playerKart.x, playerKart.groundY + 0.8, playerKart.z, 0xfacc15);
                }
                if (playerKillStreak >= 3) {
                  sdk.happytime();
                }
                audio.playStreakFanfare(playerKillStreak);
                callbacks.onKillStreak?.(playerKillStreak, label, rewardText, bonusCoins);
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
  };

  const animate = (now: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    if (contextLost) return;

    const frameMs = Math.max(0.1, now - lastTime);
    const rawDt = Math.min(frameMs / 1000, 0.1);
    lastTime = now;

    // Collect live smoothness metrics (Welford running std-dev for jitter)
    perfStats.frames += 1;
    perfStats.totalMs += frameMs;
    if (frameMs > perfStats.worstMs) perfStats.worstMs = frameMs;
    if (frameMs > 33.4) perfStats.drops33 += 1;
    if (frameMs > 50.0) perfStats.drops50 += 1;
    const deltaMean = frameMs - perfStats.meanMs;
    perfStats.meanMs += deltaMean / perfStats.frames;
    perfStats.m2 += deltaMean * (frameMs - perfStats.meanMs);
    perfStats.avgFps = perfStats.totalMs > 0 ? Math.round((perfStats.frames * 1000) / perfStats.totalMs) : 0;
    perfStats.jitterMs = perfStats.frames > 1 ? Math.round(Math.sqrt(perfStats.m2 / (perfStats.frames - 1)) * 100) / 100 : 0;

    if (isPaused) {
      renderer.render(scene, camera);
      return;
    }

    const isHitStopped = !inMenu && !matchEnded && effects.consumeHitStop(rawDt);
    let simScale = 1.0;
    if (isHitStopped) {
      simScale = 0.05;
    } else if (gameMode === 'solo' && soloSlowMoTimer > 0 && !inMenu && !matchEnded) {
      soloSlowMoTimer = Math.max(0, soloSlowMoTimer - rawDt);
      simScale = 0.36;
    }

    // Dynamic music mood crossfade: calm lobby -> energetic battle -> intense last 30s or low HP
    if (!matchEnded) {
      if (inMenu) {
        audio.setMusicMood('lobby');
      } else if (
        isOverdrive ||
        matchTimeRemaining <= OVERDRIVE_THRESHOLD_SECONDS ||
        (playerKart.alive && playerKart.hp <= playerKart.maxHp * 0.35)
      ) {
        audio.setMusicMood('intense');
      } else {
        audio.setMusicMood('battle');
      }
    }

    // Fixed 60 Hz physics accumulator (identical physics on 60 Hz & 120 Hz!)
    accumulator = Math.min(MAX_ACCUM, accumulator + rawDt * simScale);
    while (accumulator >= FIXED_DT) {
      stepSimulation(FIXED_DT);
      accumulator -= FIXED_DT;
    }
    const alpha = accumulator / FIXED_DT;
    const dt = rawDt * simScale;
    allKartsBuf.length = 0;
    for (const k of karts.values()) allKartsBuf.push(k);
    const allKarts = allKartsBuf;

    // Automatic Weather Cycle (cycles every ~48s during active match, smooth lerp)
    if (!inMenu && !matchEnded && weatherAutoCycle) {
      weatherCycleElapsed += rawDt;
      if (weatherCycleElapsed >= AUTO_WEATHER_INTERVAL_SEC) {
        weatherCycleElapsed = 0;
        weatherCycleIdx = (weatherCycleIdx + 1) % AUTO_WEATHER_SEQUENCE.length;
        applyWeather(AUTO_WEATHER_SEQUENCE[weatherCycleIdx], false);
      }
    }

    hdriSky.update(rawDt);

    const wPreset = WEATHER_PRESETS[activeWeather];
    const wLerp = 1 - Math.exp(-1.1 * rawDt);
    const fogScale = QUALITY_CONFIG[qualityLevel].fogScale;
    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(targetSkyColor, wLerp);
    }
    fog.color.lerp(targetFogColor, wLerp);
    fog.near = THREE.MathUtils.lerp(fog.near, wPreset.fogNear * fogScale, wLerp);
    fog.far = THREE.MathUtils.lerp(fog.far, wPreset.fogFar * fogScale, wLerp);
    sunLight.color.lerp(targetSunColor, wLerp);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, targetSunIntensity, wLerp);
    hemiLight.color.lerp(targetHemiSkyColor, wLerp);
    hemiLight.groundColor.lerp(targetHemiGroundColor, wLerp);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, wPreset.hemiIntensity, wLerp);
    rimLight.color.lerp(targetRimColor, wLerp);
    rimLight.intensity = THREE.MathUtils.lerp(rimLight.intensity, wPreset.rimIntensity, wLerp);
    activeSunOffset.lerp(targetSunOffset, wLerp);
    activeSunDir.copy(activeSunOffset).normalize();
    renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, targetExposure, wLerp);

    const targetSunset = isOverdrive && !wPreset.nightMode && wPreset.rainLevel === 0 ? 1 : 0;
    if (Math.abs(sunsetBlend - targetSunset) > 0.002 && targetSunset === 1 && !hdriSky.isActive()) {
      sunsetBlend = THREE.MathUtils.lerp(sunsetBlend, targetSunset, 1 - Math.exp(-0.9 * rawDt));
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(DAY_SKY).lerp(SUNSET_SKY, sunsetBlend);
      }
      fog.color.copy(DAY_FOG).lerp(SUNSET_FOG, sunsetBlend);
      sunLight.color.copy(DAY_SUN).lerp(SUNSET_SUN, sunsetBlend);
      sunLight.intensity = THREE.MathUtils.lerp(
        WEATHER_PRESETS.MORNING.sunIntensity,
        WEATHER_PRESETS.EVENING.sunIntensity,
        sunsetBlend
      );
      hemiLight.color.copy(DAY_HEMI_SKY).lerp(SUNSET_HEMI_SKY, sunsetBlend);
      hemiLight.groundColor.copy(DAY_HEMI_GROUND).lerp(SUNSET_HEMI_GROUND, sunsetBlend);
      rimLight.color.copy(DAY_RIM).lerp(SUNSET_RIM, sunsetBlend);
      valley.setSunsetBlend(sunsetBlend);
    }

    const weatherUpdate = weatherSys.update(dt, camera.position.x, camera.position.z, getTerrainHeight);
    if (weatherUpdate.thunderTriggered && !inMenu) {
      audio.playThunder();
    }
    if (wPreset.type === 'MONSOON') {
      const flash = weatherUpdate.lightningFlash;
      sunLight.intensity = targetSunIntensity + flash * 2.2;
      if (scene.background instanceof THREE.Color) {
        scene.background.setHex(wPreset.sky).lerp(LIGHTNING_FLASH_COLOR, flash * 0.55);
      }
    }

    valley.update(dt);
    pickups.update(dt);

    // Record lightweight 20 Hz snapshots for winning-moment slow-mo replay
    if (!inMenu && !matchEnded) {
      replaySampleAccum += dt;
      if (replaySampleAccum >= REPLAY_SAMPLE_INTERVAL) {
        replaySampleAccum -= REPLAY_SAMPLE_INTERVAL;
        captureReplayFrame();
      }
    }

    // Render all karts interpolated cleanly between fixed physics snapshots (or replay frames!)
    if (!inMenu && replayActive && replayFrames.length >= 2) {
      const lastIdx = replayFrames.length - 1;
      if (!replayPaused) {
        if (replayPlayhead < lastIdx) {
          replayPlayhead = Math.min(lastIdx, replayPlayhead + rawDt * replaySpeed * (1 / REPLAY_SAMPLE_INTERVAL));
        } else {
          if (!replayClimaxPopped) {
            replayClimaxPopped = true;
            const winSnap = replayFrames[lastIdx].karts.find((s) => s.id === replayWinnerId);
            if (winSnap) {
              effects.spawnPickupGlow(winSnap.x, winSnap.y + 1.1, winSnap.z, 0xfacc15);
              effects.spawnBoostBurstRing(winSnap.x, winSnap.y + 0.12, winSnap.z, 0xfacc15);
              effects.spawnImpactSparks(winSnap.x, winSnap.y + 1.6, winSnap.z, 18, 0xfef08a);
            }
          }
          replayHoldTimer += rawDt;
          if (replayHoldTimer >= 0.85) {
            replayHoldTimer = 0;
            replayPlayhead = 0;
            replayClimaxPopped = false;
          }
        }
        replayOrbitAngle += rawDt * 0.42;
      }

      const idx0 = Math.floor(replayPlayhead);
      const idx1 = Math.min(lastIdx, idx0 + 1);
      const t = replayPlayhead - idx0;
      const f0 = replayFrames[idx0];
      const f1 = replayFrames[idx1];
      const curMap = getMapById(activeMapId);

      let focusX = 0;
      let focusY = 1.2;
      let focusZ = 0;
      for (const s0 of f0.karts) {
        const kart = karts.get(s0.id);
        if (!kart) continue;
        const s1 = f1.karts.find((item) => item.id === s0.id) ?? s0;
        const rx = THREE.MathUtils.lerp(s0.x, s1.x, t);
        const ry = THREE.MathUtils.lerp(s0.y, s1.y, t);
        const rz = THREE.MathUtils.lerp(s0.z, s1.z, t);
        const rh = interpolateAngle(s0.heading, s1.heading, t);
        const show = s0.alive || s1.alive || s0.id === replayWinnerId;
        kart.rig.root.visible = show;
        if (show) {
          kart.speed = THREE.MathUtils.lerp(s0.speed, s1.speed, t);
          kart.wheelSpin += (kart.speed / 0.44) * rawDt * replaySpeed;
          const surfY = sampleMapSurfaceHeight(curMap, rx, rz, ry, getTerrainHeight(rx, rz));
          syncKartVisuals(kart, rawDt * replaySpeed, rx, rz, rh, ry, surfY, activeSunDir.x, activeSunDir.z);
          if (s0.isBoosting && boostTrailTimer <= 0.015) {
            effects.spawnBoostTrail(
              rx,
              ry,
              rz,
              rh,
              s0.hasCrown ? [0xfacc15, 0xfef08a, 0xf59e0b] : [0x38bdf8, 0xf59e0b, 0xfef08a]
            );
          }
        }
        if (s0.id === replayWinnerId) {
          focusX = rx;
          focusY = ry;
          focusZ = rz;
        }
      }

      // Replay crown position cleanly
      if (f0.crownActive) {
        crownGroup.visible = true;
        const holder = f0.crownHolderId ? f0.karts.find((s) => s.id === f0.crownHolderId) : undefined;
        const holder1 = f0.crownHolderId ? f1.karts.find((s) => s.id === f0.crownHolderId) : undefined;
        if (holder) {
          const cx = THREE.MathUtils.lerp(holder.x, holder1?.x ?? holder.x, t);
          const cy = THREE.MathUtils.lerp(holder.y, holder1?.y ?? holder.y, t);
          const cz = THREE.MathUtils.lerp(holder.z, holder1?.z ?? holder.z, t);
          crownGroup.position.set(cx, cy + 3.55, cz);
          crownBeam.visible = false;
          crownAuraRing.visible = true;
          crownAuraRing.position.set(cx, cy + 0.14, cz);
        } else {
          crownGroup.position.set(
            THREE.MathUtils.lerp(f0.crownX, f1.crownX, t),
            THREE.MathUtils.lerp(f0.crownY, f1.crownY, t),
            THREE.MathUtils.lerp(f0.crownZ, f1.crownZ, t)
          );
          crownBeam.visible = true;
          crownBeam.position.set(crownGroup.position.x, crownGroup.position.y + 13, crownGroup.position.z);
          crownAuraRing.visible = false;
        }
      } else {
        crownGroup.visible = false;
        crownBeam.visible = false;
        crownAuraRing.visible = false;
      }

      // Cinematic low-angle slow-mo orbit around the winning kart
      const orbitDist = 9.4;
      const ox = focusX + Math.sin(replayOrbitAngle) * orbitDist;
      const oz = focusZ + Math.cos(replayOrbitAngle) * orbitDist;
      const oy = Math.max(getTerrainHeight(ox, oz) + 2.0, focusY + 3.5);
      camera.position.lerp(desiredCamPos.set(ox, oy, oz), 1 - Math.exp(-5 * rawDt));
      camera.lookAt(desiredLookAt.set(focusX, focusY + 1.25, focusZ));
      const climaxPunch = lastIdx > 0 && replayPlayhead / lastIdx > 0.85 ? -5 : 0;
      const replayFov = 54 + climaxPunch;
      if (Math.abs(camera.fov - replayFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, replayFov, 1 - Math.exp(-4 * rawDt));
        camera.updateProjectionMatrix();
      }
    } else if (!inMenu) {
      const curMap = getMapById(activeMapId);
      for (const k of allKarts) {
        if (!k.rig.root.visible) continue;
        const ix = THREE.MathUtils.lerp(k.prevX ?? k.x, k.x, alpha);
        const iz = THREE.MathUtils.lerp(k.prevZ ?? k.z, k.z, alpha);
        const ih = interpolateAngle(k.prevHeading ?? k.heading, k.heading, alpha);
        const iy = THREE.MathUtils.lerp(k.prevGroundY ?? k.groundY, k.groundY, alpha);
        const surfY = sampleMapSurfaceHeight(curMap, ix, iz, iy, getTerrainHeight(ix, iz));
        const dxC = ix - camera.position.x;
        const dyC = iy - camera.position.y;
        const dzC = iz - camera.position.z;
        const camDistSq = dxC * dxC + dyC * dyC + dzC * dzC;
        syncKartVisuals(k, rawDt, ix, iz, ih, iy, surfY, activeSunDir.x, activeSunDir.z, camDistSq);
      }
    }

    // Update speed-reactive multi-layer engine sound (with gear shifts & boost surge)
    audio.updateEngine(
      Math.abs(playerKart.speed) / 18.5,
      !inMenu && !matchEnded && playerKart.alive,
      playerKart.boostTimer > 0 || playerKart.boostPadTimer > 0
    );

    // Update particles & camera shake (+ subtle off-road bump shake on Medium/High!)
    const { shakeX, shakeY } = effects.update(dt);
    let bumpY = 0;
    if (
      !inMenu &&
      !matchEnded &&
      QUALITY_CONFIG[qualityLevel].bumpShake &&
      effects.getShakeEnabled() &&
      playerKart.alive &&
      !playerKart.airborne &&
      Math.abs(playerKart.speed) > 9.5
    ) {
      const pLoop = Math.abs(Math.hypot(playerKart.x, playerKart.z) - 68);
      const offRoad = pLoop < 5.6 || playerKart.groundY > 1.0;
      const amp = offRoad ? 0.042 : 0.016;
      bumpY = Math.sin(simClock * 34) * amp * Math.min(1, Math.abs(playerKart.speed) / 18.5);
    }

    // Camera & Isolated 3D Garage Showroom in Main Menu / Matchmaking
    if (inMenu) {
      garageShowroom.setVisible(true);
      valley.group.visible = false;
      if (activeMapGroup) activeMapGroup.visible = false;
      sunLight.visible = false;
      hemiLight.visible = false;
      rimLight.visible = false;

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

      // Place hero on slowly rotating turntable & friends on glowing showroom bay pads
      for (let i = 0; i < lobbyKarts.length; i++) {
        const lk = lobbyKarts[i];
        const slot = garageShowroom.getKartPlacement(i, lobbyKarts.length);
        lk.x = slot.x;
        lk.z = slot.z;
        lk.heading = slot.heading;
        lk.groundY = slot.y;
        lk.speed = 0;
        syncKartVisuals(lk, dt, lk.x, lk.z, lk.heading, lk.groundY, lk.groundY, 0.5, 0.5);
      }

      garageShowroom.update(dt, lobbyKarts.length, camera, rawDt);
    } else if (!replayActive) {
      if (garageShowroom.group.visible) {
        garageShowroom.setVisible(false);
        valley.group.visible = true;
        if (activeMapGroup) activeMapGroup.visible = true;
        sunLight.visible = true;
        hemiLight.visible = true;
        rimLight.visible = true;
      }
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
      const rightX = Math.cos(focusKart.heading);
      const rightZ = -Math.sin(focusKart.heading);
      const speedNorm = THREE.MathUtils.clamp(Math.abs(focusKart.speed) / 18.5, 0, 1);

      const renderFX = THREE.MathUtils.lerp(focusKart.prevX ?? focusKart.x, focusKart.x, alpha);
      const renderFZ = THREE.MathUtils.lerp(focusKart.prevZ ?? focusKart.z, focusKart.z, alpha);
      const renderFY = THREE.MathUtils.lerp(focusKart.prevGroundY ?? focusKart.groundY, focusKart.groundY, alpha);

      const ceilingY = getBridgeCeilingY(
        getMapById(activeMapId),
        renderFX,
        renderFZ,
        renderFY
      );
      const rawCamY = renderFY + chaseHeight;
      const safeCamY = ceilingY !== null ? Math.min(rawCamY, ceilingY - 0.65) : rawCamY;

      desiredCamPos.set(
        renderFX - fwdX * chaseDist,
        safeCamY,
        renderFZ - fwdZ * chaseDist
      );

      // Lightweight camera anti-clipping against terrain elevation and map cover obstacles
      let camClipFrac = 1.0;
      for (const obs of activeMapObstacles) {
        for (const s of [0.35, 0.55, 0.75, 0.95]) {
          const sx = THREE.MathUtils.lerp(renderFX, desiredCamPos.x, s);
          const sz = THREE.MathUtils.lerp(renderFZ, desiredCamPos.z, s);
          if (
            Math.abs(sx - obs.x) < obs.halfW + 0.85 &&
            Math.abs(sz - obs.z) < obs.halfD + 0.85 &&
            desiredCamPos.y < obs.height + 0.8
          ) {
            camClipFrac = Math.min(camClipFrac, Math.max(0.32, s - 0.14));
            break;
          }
        }
      }
      if (camClipFrac < 1.0) {
        desiredCamPos.x = THREE.MathUtils.lerp(renderFX, desiredCamPos.x, camClipFrac);
        desiredCamPos.z = THREE.MathUtils.lerp(renderFZ, desiredCamPos.z, camClipFrac);
      }
      const camGroundY = getTerrainHeight(desiredCamPos.x, desiredCamPos.z);
      if (desiredCamPos.y < camGroundY + 1.45) {
        desiredCamPos.y = camGroundY + 1.45;
      }

      // Snap shadow camera target to world shadow texels to prevent crawling/shimmering shadows
      const worldTexel = (d * 2) / shadowMapSize;
      const sx = Math.round(renderFX / worldTexel) * worldTexel;
      const sz = Math.round(renderFZ / worldTexel) * worldTexel;
      sunLight.position.set(sx + activeSunOffset.x, activeSunOffset.y, sz + activeSunOffset.z);
      sunLight.target.position.set(sx, 0, sz);

      // Critically damped spring camera follow (shake applied after spring so it never causes jitter!)
      const stiffness = killCamTimer > 0 ? 185 : 95;
      springVec(camBasePos, desiredCamPos, camVel, stiffness, rawDt);
      camera.position.set(camBasePos.x + shakeX, camBasePos.y + shakeY + bumpY, camBasePos.z);

      // Natural turn look-ahead into corners
      const turnLead = -focusKart.steerAngle * speedNorm * 2.6;
      desiredLookAt.set(
        renderFX + fwdX * 5.0 + rightX * turnLead,
        renderFY + 1.32,
        renderFZ + fwdZ * 5.0 + rightZ * turnLead
      );
      springVec(currentLookAt, desiredLookAt, lookVel, 140, rawDt);
      camera.lookAt(currentLookAt);
      // Subtle horizon bank into hard drifts for cinematic speed feel
      if (killCamTimer <= 0) {
        const bankAngle = focusKart.isDrifting
          ? -focusKart.steerAngle * 0.036 * THREE.MathUtils.clamp(Math.abs(focusKart.speed) / 18, 0, 1)
          : 0;
        camera.rotation.z += bankAngle;
      }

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
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8 * rawDt));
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
          y: playerKart.groundY,
          z: playerKart.z,
          heading: playerKart.heading,
          speed: playerKart.speed,
          hp: playerKart.hp,
          kills: playerKart.kills,
          alive: playerKart.alive,
          weaponType: playerKart.weapon?.type ?? null,
          shieldActive: playerKart.shieldTimer > 0,
        });
      }
    }

    // Throttled telemetry (~10 Hz) & overhead HP tags (~12 Hz) to eliminate React reconciliation stutter
    telemetryTimer += rawDt;
    if (telemetryTimer >= 0.09) {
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
        const cHolder = crownActive && crownHolderId ? karts.get(crownHolderId) : undefined;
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
          zoneShrinking: zoneActiveThisFrame,
          outsideZone:
            zoneActiveThisFrame &&
            playerKart.alive &&
            Math.hypot(playerKart.x, playerKart.z) > zoneRadius,
          zoneRadius,
          weather: activeWeather,
          blueScore,
          redScore,
          killCamName: killCamTimer > 0 ? killCamKillerName : null,
          mapId: activeMapId,
          crownHolderName: cHolder ? cHolder.name : null,
          crownHolderIsPlayer: Boolean(cHolder?.isPlayer),
          crownHolderPoints: cHolder ? (crownPoints.get(cHolder.id) ?? 0) : 0,
          playerCrownPoints: crownPoints.get(playerKart.id) ?? 0,
          crownTargetPoints: CROWN_RUSH_TARGET_POINTS,
          playerKillStreak,
          killStreakTimeLeft: Math.max(0, killStreakTimer),
          replayActive,
          replayPaused,
          replayProgress: replayFrames.length > 1 ? Math.min(1, replayPlayhead / (replayFrames.length - 1)) : 0,
        });
      }
    }

    // Automatic Resolution Scaling (DRS) to hold stable 60 FPS across phones & laptops
    if (!isPaused) {
      drsWindowMs += frameMs;
      drsWindowFrames += 1;
      if (drsWindowMs >= 600 && drsWindowFrames >= 8) {
        const avgMs = drsWindowMs / drsWindowFrames;
        const minDrs = QUALITY_CONFIG[qualityLevel].minDrs;
        drsWindowMs = 0;
        drsWindowFrames = 0;
        if (avgMs > 20.8 && drsScale > minDrs) {
          drsScale = Math.max(minDrs, drsScale - 0.08);
          drsGoodStreak = 0;
          applyEffectivePixelRatio();
        } else if (avgMs < 17.5 && drsScale < 1.0) {
          drsGoodStreak += 1;
          if (drsGoodStreak >= 3) {
            drsScale = Math.min(1.0, drsScale + 0.04);
            drsGoodStreak = 0;
            applyEffectivePixelRatio();
          }
        } else {
          drsGoodStreak = 0;
        }
        perfStats.drsScale = Math.round(drsScale * 100) / 100;
        perfStats.pixelRatio = renderer.getPixelRatio();
        perfStats.drawCalls = renderer.info.render.calls;
        perfStats.triangles = renderer.info.render.triangles;
      }
    }

    if (QUALITY_CONFIG[qualityLevel].bloom && composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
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
    scene.remove(crownGroup);
    scene.remove(crownBeam);
    scene.remove(crownAuraRing);
    scene.remove(crownGlowLight);
    crownBandGeo.dispose();
    crownSpikeGeo.dispose();
    crownGemGeo.dispose();
    crownMat.dispose();
    crownGemMat.dispose();
    crownBeamGeo.dispose();
    crownBeamMat.dispose();
    crownAuraGeo.dispose();
    crownAuraMat.dispose();

    weapons.dispose();
    pickups.dispose();
    effects.dispose();
    weatherSys.dispose();
    valley.dispose();
    audio.dispose();
    network.disconnect();
    scene.remove(zoneMesh);
    scene.remove(zoneRimMesh);
    zoneGeo.dispose();
    zoneMat.dispose();
    zoneRimGeo.dispose();
    zoneRimMat.dispose();

    for (const kart of karts.values()) {
      scene.remove(kart.rig.root);
      disposeKartRig(kart.rig);
    }
    karts.clear();

    garageShowroom.dispose();
    composer?.dispose();
    hdriSky.dispose();
    if (currentEnvRT) {
      currentEnvRT.dispose();
      currentEnvRT = null;
    }
    pmremGenerator.dispose();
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
    setCameraShakeEnabled: (enabled: boolean) => effects.setShakeEnabled(enabled),
    getCameraShakeEnabled: () => effects.getShakeEnabled(),
    setMusicVolume: (vol: number) => audio.setMusicVolume(vol),
    getMusicVolume: () => audio.getMusicVolume(),
    setSfxVolume: (vol: number) => audio.setSfxVolume(vol),
    getSfxVolume: () => audio.getSfxVolume(),
    setQuality,
    getQuality: () => qualityLevel,
    setLobbyView: (view: LobbyCameraView) => garageShowroom.setView(view),
    playCountdownBeep,
    setServerCrownAuthoritative,
    applyServerZoneRadius,
    toggleReplayPause,
    restartReplay,
    setReplaySpeed,
    scrubReplay,
    applyServerCrownSync,
    handleServerCrownEvent,
    applyServerMatchOver,
    getMiniMapState,
    dispose,
  };
}
