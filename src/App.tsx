import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MATCH_DURATION_SECONDS,
  createArenaScene,
  type ArenaSceneController,
  type DamageNumberEvent,
  type KartOverheadTag,
  type KillFeedItem,
  type LeaderboardEntry,
  type MatchOverSummary,
  type QualityLevel,
} from './game/scene';
import { MAX_PLAYERS, type LobbySnapshot } from './game/botManager';
import type { WeaponState } from './game/weapons';
import {
  getSkinById,
  loadPlayerProfile,
  savePlayerProfile,
  type KartSkin,
  type PlayerProfile,
  type TopperId,
} from './game/skins';
import {
  UPGRADE_TRACKS,
  VEHICLES,
  computeKartModifiers,
  getUpgradeCost,
  getVehicleById,
  isVehicleMilestoneMet,
  type BoostTrailSpec,
  type UpgradeKey,
  type VehicleSpec,
} from './game/garage';
import { MiniMap, type MiniMapState } from './components/MiniMap';
import { MatchmakingOverlay } from './components/MatchmakingOverlay';
import { WeaponIcon, getWeaponDisplayName } from './components/WeaponIcon';
import {
  BlastIcon,
  BoltIcon,
  CoinIcon,
  CrateIcon,
  FilmIcon,
  FlameIcon,
  GaugeIcon,
  GemIcon,
  KartMiniIcon,
  LeafIcon,
  PlusIcon,
  SettingsIcon,
  ShieldIcon,
  StoreIcon,
  TrophyIcon,
  VolumeOffIcon,
  VolumeOnIcon,
  WarningIcon,
  WeatherIcon,
  WifiIcon,
} from './components/Icons';
import type { WeatherType } from './game/weather';
import { PrivateRoomModal } from './components/PrivateRoomModal';
import { DailyRewardModal } from './components/DailyRewardModal';
import { GarageModal, type GarageTab } from './components/GarageModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { FunPanel } from './components/FunPanel';
import { recordMatch } from './game/missions';
import { LoadingScreen } from './components/LoadingScreen';
import { ProfileAvatar } from './components/ProfileAvatar';
import { VirtualJoystick } from './components/VirtualJoystick';
import { VoiceChatControl } from './components/VoiceChatControl';
import { VoiceChatManager, type VoiceChatSnapshot } from './game/voiceChat';
import { shareVictoryCard } from './game/shareCard';
import { getMapById, getNextMapId, type MapId } from './maps/maps';
import {
  calculateMatchScore,
  creditRemoteProfileReward,
  fetchGlobalLeaderboard,
  purchaseRemoteProfileItem,
  submitMatchScore,
  syncRemoteProfilePrefs,
} from './game/leaderboardClient';
import {
  claimDailyReward,
  getDailyRewardStatus,
  type DailyRewardStatus,
} from './game/dailyRewards';
import { trackAnalyticsJoin, trackAnalyticsMatchEnd } from './game/analyticsClient';
import { PrivateRoomManager, type MatchRules, type RoomPlayer } from './game/roomManager';
import {
  checkServerHealth,
  getDefaultServerUrl,
  type ConnectionStatus,
} from './game/network';
import {
  initCrazyGames,
  notifyLoadingStart,
  notifyLoadingStop,
  setAdLifecycleHooks,
  showMidgameAd,
  showRewardedAd,
} from './game/crazygames';

const INITIAL_LOBBY: LobbySnapshot = {
  maxPlayers: MAX_PLAYERS,
  realCount: 1,
  botCount: MAX_PLAYERS - 1,
  totalCount: MAX_PLAYERS,
  backfillEnabled: true,
  participants: [],
};

const COINS_PER_KILL = 25;
const COINS_WIN_BONUS = 100;

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getWeaponBadgeStyle(type: WeaponState['type']): {
  card: string;
  box: string;
  label: string;
  pill: string;
} {
  switch (type) {
    case 'missile':
      return {
        card: 'border-slate-300/80 bg-slate-900/75 shadow-[0_0_18px_rgba(148,163,184,0.4)]',
        box: 'bg-slate-600/35 ring-slate-300/80',
        label: 'text-slate-100',
        pill: 'border-slate-200/85 bg-gradient-to-r from-slate-200 to-orange-300 text-slate-950',
      };
    case 'fire':
      return {
        card: 'border-orange-300/85 bg-orange-950/75 shadow-[0_0_22px_rgba(249,115,22,0.5)]',
        box: 'bg-orange-500/30 ring-orange-300/90',
        label: 'text-orange-200',
        pill: 'border-orange-200/90 bg-gradient-to-r from-orange-500 to-amber-300 text-slate-950',
      };
    case 'water':
      return {
        card: 'border-sky-300/85 bg-sky-950/75 shadow-[0_0_22px_rgba(14,165,233,0.5)]',
        box: 'bg-sky-500/30 ring-sky-200/90',
        label: 'text-sky-100',
        pill: 'border-sky-200/90 bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950',
      };
    case 'thunder':
      return {
        card: 'border-yellow-300/85 bg-amber-950/75 shadow-[0_0_22px_rgba(250,204,21,0.5)]',
        box: 'bg-amber-400/30 ring-yellow-200/90',
        label: 'text-yellow-200',
        pill: 'border-yellow-200/90 bg-gradient-to-r from-yellow-400 to-sky-300 text-slate-950',
      };
    case 'ice':
      return {
        card: 'border-cyan-200/85 bg-cyan-950/75 shadow-[0_0_22px_rgba(103,232,249,0.5)]',
        box: 'bg-cyan-400/30 ring-cyan-100/90',
        label: 'text-cyan-100',
        pill: 'border-cyan-100/90 bg-gradient-to-r from-cyan-300 to-white text-slate-950',
      };
    case 'mega':
      return {
        card: 'border-rose-300/85 bg-rose-950/75 shadow-[0_0_24px_rgba(239,68,68,0.55)]',
        box: 'bg-rose-500/30 ring-rose-200/90',
        label: 'text-rose-200',
        pill: 'border-rose-200/90 bg-gradient-to-r from-rose-500 to-amber-300 text-slate-950',
      };
  }
}

function getFullscreenElement(): Element | null {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

async function toggleFullscreenMode(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (getFullscreenElement()) {
      if (document.exitFullscreen) {
        await document.exitFullscreen().catch(() => {});
      } else if (doc.webkitExitFullscreen) {
        await Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      }
      return;
    }

    if (docEl.requestFullscreen) {
      await docEl.requestFullscreen().catch(() => {});
    } else if (docEl.webkitRequestFullscreen) {
      await Promise.resolve(docEl.webkitRequestFullscreen()).catch(() => {});
    }

    const isTouch =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia?.('(pointer: coarse)').matches;
    if (isTouch) {
      const orient = screen.orientation as unknown as {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orient?.lock) {
        await orient.lock('landscape').catch(() => {});
      }
    }
  } catch {
    // Fullscreen not supported (e.g., iOS Safari non-video elements)
  }
}

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ArenaSceneController | null>(null);
  const profileRef = useRef<PlayerProfile>(loadPlayerProfile());

  const [screen, setScreen] = useState<'menu' | 'matchmaking' | 'playing'>('menu');
  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState(12);
  const [loadStatus, setLoadStatus] = useState('Preparing arena...');
  const [gameMode, setGameMode] = useState<'solo' | 'private'>('solo');
  const [matchRules, setMatchRules] = useState<MatchRules>('deathmatch');
  const [aliveCount, setAliveCount] = useState(MAX_PLAYERS);
  const [totalCount, setTotalCount] = useState(MAX_PLAYERS);
  const [playerRank, setPlayerRank] = useState<number | null>(null);
  const [spectatingName, setSpectatingName] = useState<string | null>(null);
  const [zoneShrinking, setZoneShrinking] = useState(false);
  const [outsideZone, setOutsideZone] = useState(false);
  const [zoneRadiusMeters, setZoneRadiusMeters] = useState(156);
  const [liveKillStreak, setLiveKillStreak] = useState(0);
  const [streakTimeLeft, setStreakTimeLeft] = useState(0);
  const [replayActive, setReplayActive] = useState(false);
  const [replayPaused, setReplayPaused] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<0.25 | 0.35 | 0.5>(0.35);
  const [replayProgress, setReplayProgress] = useState(0);
  const [activeWeather, setActiveWeather] = useState<WeatherType>('MORNING');
  const [weatherAuto, setWeatherAuto] = useState(true);
  const [activeMapId, setActiveMapId] = useState<MapId>('ruins');
  const [killCamName, setKillCamName] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [unlockedVehicleBanner, setUnlockedVehicleBanner] = useState<VehicleSpec | null>(null);
  const [blueScore, setBlueScore] = useState(0);
  const [redScore, setRedScore] = useState(0);
  const [crownHolderName, setCrownHolderName] = useState<string | null>(null);
  const [crownHolderIsPlayer, setCrownHolderIsPlayer] = useState(false);
  const [crownHolderPoints, setCrownHolderPoints] = useState(0);
  const [playerCrownPoints, setPlayerCrownPoints] = useState(0);
  const [crownTargetPoints, setCrownTargetPoints] = useState(60);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [showDailyModal, setShowDailyModal] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [garageTab, setGarageTab] = useState<GarageTab | null>(null);
  const [showCtrlHint, setShowCtrlHint] = useState(false);
  const [lastMatchStats, setLastMatchStats] = useState<{
    kills: number;
    deaths: number;
    score: number;
    isNewBest: boolean;
  } | null>(null);
  const [dailyStatus, setDailyStatus] = useState<DailyRewardStatus>(() => getDailyRewardStatus());
  const dailyAutoOpenedRef = useRef(false);
  const [inviteJoinCode, setInviteJoinCode] = useState('');
  const [inviteToast, setInviteToast] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomIsHost, setRoomIsHost] = useState(false);
  const [roomPlayers, setRoomPlayers] = useState<RoomPlayer[]>([]);
  const roomManagerRef = useRef<PrivateRoomManager | null>(null);
  const voiceChatRef = useRef<VoiceChatManager | null>(null);
  const [voiceSnapshot, setVoiceSnapshot] = useState<VoiceChatSnapshot>({
    connected: false,
    micEnabled: false,
    deafened: false,
    isTeamOnly: false,
    myTeam: 'blue',
    error: null,
    peers: [],
  });
  const localRoomIdRef = useRef<string>(
    `player-${Math.random().toString(36).slice(2, 9)}`
  );
  const [profile, setProfile] = useState<PlayerProfile>(() => profileRef.current);
  const [muted, setMuted] = useState(() => profileRef.current.muted);
  const [musicVol, setMusicVol] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem('ka_music_vol');
      const n = raw === null ? 0.7 : Number(raw);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.7;
    } catch {
      return 0.7;
    }
  });
  const [sfxVol, setSfxVol] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem('ka_sfx_vol');
      const n = raw === null ? 0.85 : Number(raw);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.85;
    } catch {
      return 0.85;
    }
  });
  const [showLobbyAudio, setShowLobbyAudio] = useState(false);
  const [quality, setQuality] = useState<QualityLevel>(() => {
    try {
      const saved = window.localStorage.getItem('ka_quality');
      if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
    } catch {
      // Ignore storage errors
    }
    const touch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 768);
    return touch ? 'medium' : 'high';
  });
  const handleQualityChange = useCallback((next: QualityLevel) => {
    setQuality(next);
    controllerRef.current?.setQuality(next);
  }, []);
  const lobbyViewTarget =
    garageTab === 'vehicles' || garageTab === 'custom'
      ? 'garage'
      : garageTab === 'store'
        ? 'store'
        : showLeaderboard
          ? 'rank'
          : showFriendsModal || (gameMode === 'private' && roomPlayers.length > 1)
            ? 'friends'
            : 'home';
  useEffect(() => {
    controllerRef.current?.setLobbyView(lobbyViewTarget);
  }, [lobbyViewTarget]);
  const handleMusicVolChange = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setMusicVol(clamped);
    controllerRef.current?.setMusicVolume(clamped);
  }, []);
  const handleSfxVolChange = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setSfxVol(clamped);
    controllerRef.current?.setSfxVolume(clamped);
  }, []);
  const [cameraShakeEnabled, setCameraShakeEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('jj_cam_shake');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const handleToggleCameraShake = useCallback(() => {
    setCameraShakeEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('jj_cam_shake', next ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      controllerRef.current?.setCameraShakeEnabled(next);
      return next;
    });
  }, []);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [reviveUsed, setReviveUsed] = useState(false);
  const [coinsDoubled, setCoinsDoubled] = useState(false);
  const [adBusy, setAdBusy] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [autoGas, setAutoGas] = useState(true);

  const [, setLobby] = useState<LobbySnapshot>(INITIAL_LOBBY);
  const [driftCharge, setDriftCharge] = useState(0);
  const [isBoosting, setIsBoosting] = useState(false);
  const [hp, setHp] = useState(100);
  const [maxHp, setMaxHp] = useState(100);
  const [alive, setAlive] = useState(true);
  const [respawnTimer, setRespawnTimer] = useState(0);
  const [weapon, setWeapon] = useState<WeaponState | null>(null);
  const [timeRemaining, setTimeRemaining] = useState(MATCH_DURATION_SECONDS);
  const [, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);
  const [matchOver, setMatchOver] = useState<MatchOverSummary | null>(null);
  const [matchCoinsEarned, setMatchCoinsEarned] = useState(0);
  const [isHidden, setIsHidden] = useState(false);
  const [shieldTimer, setShieldTimer] = useState(0);
  const [isOverdrive, setIsOverdrive] = useState(false);
  const [overdriveBanner, setOverdriveBanner] = useState(false);
  const [streakBanner, setStreakBanner] = useState<{
    id: number;
    label: string;
    rewardText: string;
    bonusCoins: number;
    streak: number;
  } | null>(null);
  const [damageNumbers, setDamageNumbers] = useState<DamageNumberEvent[]>([]);
  const [overheadTags, setOverheadTags] = useState<KartOverheadTag[]>([]);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [impactFlash, setImpactFlash] = useState(0);
  const [killToast, setKillToast] = useState<{ id: number; text: string } | null>(null);
  const [healToast, setHealToast] = useState<{ id: number; text: string } | null>(null);
  const [pickupToast, setPickupToast] = useState<{ id: number; type: WeaponState['type']; label: string } | null>(null);
  const [botTierToast, setBotTierToast] = useState<{ id: number; text: string } | null>(null);
  const botTierTimerRef = useRef<number | null>(null);
  const matchStartMsRef = useRef<number>(Date.now());
  const playerDeathsRef = useRef<number>(0);
  const prevAliveRef = useRef<boolean>(true);
  const [weaponPopKey, setWeaponPopKey] = useState(0);
  const [damageFlash, setDamageFlash] = useState(false);
  const [healFlash, setHealFlash] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const healToastTimerRef = useRef<number | null>(null);
  const pickupToastTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const healFlashTimerRef = useRef<number | null>(null);
  const impactFlashTimerRef = useRef<number | null>(null);
  const streakTimerRef = useRef<number | null>(null);
  const overdriveBannerTimerRef = useRef<number | null>(null);
  const matchCoinsRef = useRef(0);

  const updateProfile = useCallback((updater: (prev: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => {
      const next = updater(prev);
      profileRef.current = next;
      savePlayerProfile(next);
      return next;
    });
  }, []);

  const refreshMyRankSummary = useCallback(async () => {
    await fetchGlobalLeaderboard('all', 100, profileRef.current.playerId);
  }, []);

  useEffect(() => {
    if (screen !== 'menu') return;
    const t = window.setTimeout(() => {
      void refreshMyRankSummary();
    }, 350);
    return () => window.clearTimeout(t);
  }, [screen, refreshMyRankSummary]);

  useEffect(() => {
    const touch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia('(pointer: coarse)').matches);
    setIsTouchDevice(touch);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Signal CrazyGames SDK v3 immediately when mounting/loading starts
    notifyLoadingStart();
    setLoadProgress(28);
    setLoadStatus('Building mountains & clouds...');

    const initialProfile = profileRef.current;
    const initialSkin = getSkinById(initialProfile.selectedSkinId);

    const controller = createArenaScene(container, {
      initialPlayerName: initialProfile.name,
      initialSkin,
      initialTopper: initialProfile.selectedTopperId,
      initialMuted: initialProfile.muted,
      onLobbyChange: (snapshot) => setLobby(snapshot),
      onLeaderboardChange: (entries) => setLeaderboard(entries),
      onKillFeedChange: (items) => setKillFeed(items),
      onMuteChange: (m) => {
        setMuted(m);
        updateProfile((p) => ({ ...p, muted: m }));
      },
      onPlayerKill: (victimName) => {
        matchCoinsRef.current += COINS_PER_KILL;
        setMatchCoinsEarned(matchCoinsRef.current);
        updateProfile((p) => ({ ...p, coins: p.coins + COINS_PER_KILL }));

        setKillToast({ id: Date.now(), text: `KO! ${victimName} +${COINS_PER_KILL}` });
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setKillToast(null), 1500);
      },
      onWeaponPickup: (picked) => {
        setWeaponPopKey((k) => k + 1);
        const ammoSuffix = picked.ammo > 0 ? ` x${picked.ammo}` : '';
        setPickupToast({
          id: Date.now(),
          type: picked.type,
          label: `${getWeaponDisplayName(picked.type)}${ammoSuffix}`,
        });
        if (pickupToastTimerRef.current) window.clearTimeout(pickupToastTimerRef.current);
        pickupToastTimerRef.current = window.setTimeout(() => setPickupToast(null), 1350);
      },
      onKillStreak: (streak, label, rewardText, bonusCoins) => {
        setStreakBanner({ id: Date.now(), streak, label, rewardText, bonusCoins });
        matchCoinsRef.current += bonusCoins;
        setMatchCoinsEarned(matchCoinsRef.current);
        updateProfile((p) => ({ ...p, coins: p.coins + bonusCoins }));
        if (streakTimerRef.current) window.clearTimeout(streakTimerRef.current);
        streakTimerRef.current = window.setTimeout(() => setStreakBanner(null), 2400);
      },
      onDamageNumber: (evt) => {
        setDamageNumbers((prev) => [...prev.slice(-14), evt]);
        window.setTimeout(() => {
          setDamageNumbers((prev) => prev.filter((item) => item.id !== evt.id));
        }, 950);
      },
      onOverheadTags: (tags) => {
        setOverheadTags(tags);
      },
      onImpactFlash: (intensity) => {
        setImpactFlash(intensity);
        if (impactFlashTimerRef.current) window.clearTimeout(impactFlashTimerRef.current);
        impactFlashTimerRef.current = window.setTimeout(() => setImpactFlash(0), 120);
      },
      onOverdrive: () => {
        setOverdriveBanner(true);
        if (overdriveBannerTimerRef.current) window.clearTimeout(overdriveBannerTimerRef.current);
        overdriveBannerTimerRef.current = window.setTimeout(() => setOverdriveBanner(false), 2100);
      },
      onPlayerDamaged: () => {
        setDamageFlash(true);
        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => setDamageFlash(false), 180);
      },
      onPlayerHealed: (amount) => {
        setHealFlash(true);
        if (healFlashTimerRef.current) window.clearTimeout(healFlashTimerRef.current);
        healFlashTimerRef.current = window.setTimeout(() => setHealFlash(false), 260);

        setHealToast({ id: Date.now(), text: `+${amount} HP` });
        if (healToastTimerRef.current) window.clearTimeout(healToastTimerRef.current);
        healToastTimerRef.current = window.setTimeout(() => setHealToast(null), 1150);
      },
      onLocalStateBroadcast: (state) => {
        roomManagerRef.current?.sendKartState({
          ...state,
          id: localRoomIdRef.current,
        });
      },
      onBotDifficultyChange: (tier) => {
        const text = tier === 'hard' ? 'Pro Bots Unleashed!' : 'Bots Heating Up!';
        setBotTierToast({ id: Date.now(), text });
        if (botTierTimerRef.current) window.clearTimeout(botTierTimerRef.current);
        botTierTimerRef.current = window.setTimeout(() => setBotTierToast(null), 1900);
      },
      onMatchOver: (summary) => {
        setMatchOver(summary);
        if (summary?.winnerIsPlayer) {
          matchCoinsRef.current += COINS_WIN_BONUS;
          setMatchCoinsEarned(matchCoinsRef.current);
          updateProfile((p) => ({ ...p, coins: p.coins + COINS_WIN_BONUS }));
        }
        if (summary) {
          const playerEntry = summary.standings.find((s) => s.isPlayer);
          const placementIdx = summary.standings.findIndex((s) => s.isPlayer);
          const rules = summary.mode ?? 'deathmatch';
          const durationSec = Math.max(1, Math.round((Date.now() - matchStartMsRef.current) / 1000));
          const kills = playerEntry?.kills ?? 0;
          const deaths = playerDeathsRef.current;
          const won = summary.winnerIsPlayer;
          const score = calculateMatchScore(kills, deaths, won);
          const isNewBest = score > profileRef.current.bestScore;
          const missionCoins = recordMatch(kills, won);
          if (missionCoins) updateProfile((p) => ({ ...p, coins: p.coins + missionCoins }));

          setLastMatchStats({ kills, deaths, score, isNewBest });
          let newlyUnlocked: VehicleSpec | null = null;
          updateProfile((p) => {
            const nextKills = p.totalKills + kills;
            const nextWins = p.totalWins + (won ? 1 : 0);
            const nextBest = Math.max(p.bestScore, score);
            const unlockedSet = new Set(p.unlockedVehicles);
            for (const v of VEHICLES) {
              if (
                !unlockedSet.has(v.id) &&
                isVehicleMilestoneMet(v.id, {
                  totalKills: nextKills,
                  totalWins: nextWins,
                  bestScore: nextBest,
                })
              ) {
                unlockedSet.add(v.id);
                newlyUnlocked = v;
              }
            }
            return {
              ...p,
              totalKills: nextKills,
              bestScore: nextBest,
              totalWins: nextWins,
              unlockedVehicles: Array.from(unlockedSet),
              gems: p.gems + (won ? 5 : 1),
            };
          });
          if (newlyUnlocked) {
            setUnlockedVehicleBanner(newlyUnlocked);
          }

          void submitMatchScore({
            playerId: profileRef.current.playerId,
            playerName: profileRef.current.name || 'You',
            rules,
            kills,
            deaths,
            score,
            won,
            durationSec,
          }).then(() => {
            void refreshMyRankSummary();
          });

          void trackAnalyticsMatchEnd({
            playerName: profileRef.current.name || 'You',
            rules,
            roomType: roomManagerRef.current?.getCode() ? 'private_code' : 'quickmatch',
            roomCode: roomManagerRef.current?.getCode() ?? null,
            kills,
            deaths,
            placement: placementIdx >= 0 ? placementIdx + 1 : null,
            teamWin: rules === 'team4v4' ? won : null,
            durationSec,
          });
        }
      },
      onNetworkHit: (payload) => {
        roomManagerRef.current?.sendHitEvent(payload);
      },
      onPlayerTelemetry: (data) => {
        if (prevAliveRef.current && !data.alive) {
          playerDeathsRef.current += 1;
        }
        prevAliveRef.current = data.alive;
        const roundedDrift = Math.round(data.driftCharge * 20) / 20;
        const roundedTime = Math.ceil(data.timeRemaining);
        const roundedRespawn = Math.round(data.respawnTimer * 10) / 10;
        const roundedShield = Math.round(data.shieldTimer * 10) / 10;
        setDriftCharge((prev) => (prev === roundedDrift ? prev : roundedDrift));
        setIsBoosting((prev) => (prev === data.isBoosting ? prev : data.isBoosting));
        setHp((prev) => (prev === data.hp ? prev : data.hp));
        setMaxHp((prev) => (prev === data.maxHp ? prev : data.maxHp));
        setAlive((prev) => (prev === data.alive ? prev : data.alive));
        setRespawnTimer((prev) => (prev === roundedRespawn ? prev : roundedRespawn));
        setWeapon((prev) => {
          if (!prev && !data.weapon) return prev;
          if (
            prev &&
            data.weapon &&
            prev.type === data.weapon.type &&
            prev.ammo === data.weapon.ammo
          ) {
            return prev;
          }
          return data.weapon;
        });
        setTimeRemaining((prev) => (Math.ceil(prev) === roundedTime ? prev : roundedTime));
        setIsHidden((prev) => (prev === data.isHidden ? prev : data.isHidden));
        setShieldTimer((prev) => (prev === roundedShield ? prev : roundedShield));
        setIsOverdrive((prev) => (prev === data.isOverdrive ? prev : data.isOverdrive));
        setAliveCount((prev) => (prev === data.aliveCount ? prev : data.aliveCount));
        setTotalCount((prev) => (prev === data.totalCount ? prev : data.totalCount));
        setPlayerRank((prev) => (prev === data.playerRank ? prev : data.playerRank));
        setSpectatingName((prev) => (prev === data.spectatingName ? prev : data.spectatingName));
        setZoneShrinking((prev) => (prev === data.zoneShrinking ? prev : data.zoneShrinking));
        setOutsideZone((prev) => (prev === data.outsideZone ? prev : data.outsideZone));
        const zr = Math.round(data.zoneRadius);
        setZoneRadiusMeters((prev) => (prev === zr ? prev : zr));
        setLiveKillStreak((prev) => (prev === data.playerKillStreak ? prev : data.playerKillStreak));
        const st = Math.round(data.killStreakTimeLeft * 10) / 10;
        setStreakTimeLeft((prev) => (prev === st ? prev : st));
        setReplayActive((prev) => (prev === data.replayActive ? prev : data.replayActive));
        setReplayPaused((prev) => (prev === data.replayPaused ? prev : data.replayPaused));
        const rProg = Math.round(data.replayProgress * 50) / 50;
        setReplayProgress((prev) => (prev === rProg ? prev : rProg));
        setActiveWeather((prev) => (prev === data.weather ? prev : data.weather));
        setBlueScore((prev) => (prev === data.blueScore ? prev : data.blueScore));
        setRedScore((prev) => (prev === data.redScore ? prev : data.redScore));
        setCrownHolderName((prev) => (prev === data.crownHolderName ? prev : data.crownHolderName));
        setCrownHolderIsPlayer((prev) => (prev === data.crownHolderIsPlayer ? prev : data.crownHolderIsPlayer));
        setCrownHolderPoints((prev) => (prev === data.crownHolderPoints ? prev : data.crownHolderPoints));
        setPlayerCrownPoints((prev) => (prev === data.playerCrownPoints ? prev : data.playerCrownPoints));
        setCrownTargetPoints((prev) => (prev === data.crownTargetPoints ? prev : data.crownTargetPoints));
        setKillCamName((prev) => (prev === data.killCamName ? prev : data.killCamName));
        setActiveMapId((prev) => (prev === data.mapId ? prev : data.mapId));
      },
    });
    controllerRef.current = controller;
    controller.setCameraShakeEnabled(cameraShakeEnabled);
    controller.setPlayerLoadout(
      profileRef.current.selectedVehicleId,
      profileRef.current.upgrades,
      profileRef.current.selectedTrailId
    );
    setLoadProgress(100);
    setLoadStatus('Ready!');

    // Paint Hero/Lobby immediately on first frame; defer SDK/network checks until after paint
    const voiceMgr = new VoiceChatManager((snap) => setVoiceSnapshot(snap));
    voiceChatRef.current = voiceMgr;

    let deferredInitTimer: number | null = null;
    const firstFrameId = window.requestAnimationFrame(() => {
      setIsLoading(false);
      notifyLoadingStop();
      deferredInitTimer = window.setTimeout(() => {
        void initCrazyGames();
        void checkServerHealth(getDefaultServerUrl()).then((ok) => {
          setConnectionStatus(ok ? 'online' : 'offline');
        });
      }, 0);
    });
    setAdLifecycleHooks({
      onStart: () => {
        setAdBusy(true);
        controllerRef.current?.setPaused(true);
        controllerRef.current?.setMuted(true);
      },
      onEnd: () => {
        setAdBusy(false);
        controllerRef.current?.setPaused(false);
        controllerRef.current?.setMuted(profileRef.current.muted);
      },
    });

    let lastSyncedWeather: string | null = null;
    const roomManager = new PrivateRoomManager({
      onPlayersChange: (players) => {
        setRoomPlayers(players);
        controllerRef.current?.syncRoomPlayers(players, localRoomIdRef.current);
        const colRoom = roomManager.getColyseusRoom();
        if (colRoom) {
          voiceChatRef.current?.attachRoom(colRoom, false, roomManager.getMatchRules());
        }
      },
      onRulesChange: (rules) => {
        setMatchRules(rules);
        controllerRef.current?.setMatchRules(rules);
      },
      onMatchStart: (rules, fillBots) => {
        setMatchRules(rules);
        controllerRef.current?.setMatchRules(rules);
        controllerRef.current?.setServerCrownAuthoritative(roomManager.isServerConnected());
        setShowFriendsModal(false);
        setGameMode('private');
        controllerRef.current?.setGameMode('private');
        controllerRef.current?.setPrivateBotBackfill(fillBots);
        matchCoinsRef.current = 0;
        setMatchCoinsEarned(0);
        setReviveUsed(false);
        setCoinsDoubled(false);
        setScreen('playing');
        controllerRef.current?.startMatch();
        void trackAnalyticsJoin({
          playerName: profileRef.current.name || 'Racer',
          mode: 'private',
          roomCode: roomManagerRef.current?.getCode() ?? null,
        });
      },
      onRemoteState: (state) => {
        controllerRef.current?.applyRemoteKartState(state);
      },
      onRoomSync: (sync) => {
        if (sync.mapId && ['ruins', 'alpine', 'canyon', 'neon', 'glacier'].includes(sync.mapId)) {
          const nextMap = sync.mapId as MapId;
          if (controllerRef.current?.getMapId() !== nextMap) {
            controllerRef.current?.setMapId(nextMap);
            setActiveMapId(nextMap);
          }
        }
        if (
          sync.weather &&
          sync.weather !== lastSyncedWeather &&
          (sync.weather === 'MORNING' ||
            sync.weather === 'EVENING' ||
            sync.weather === 'RAIN' ||
            sync.weather === 'MONSOON')
        ) {
          lastSyncedWeather = sync.weather;
          controllerRef.current?.setWeather(sync.weather);
          setActiveWeather(sync.weather);
        }
        if (typeof sync.safeZoneRadius === 'number') {
          controllerRef.current?.applyServerZoneRadius(sync.safeZoneRadius);
        }
        if (typeof sync.crownHolderId === 'string') {
          controllerRef.current?.setServerCrownAuthoritative(roomManager.isServerConnected());
          controllerRef.current?.applyServerCrownSync({
            crownHolderId: sync.crownHolderId || null,
            crownX: sync.crownX ?? 0,
            crownZ: sync.crownZ ?? 0,
            crownDropped: Boolean(sync.crownDropped),
            crownPointsById: sync.crownPointsById,
          });
        }
      },
      onCrownEvent: (evt) => {
        controllerRef.current?.handleServerCrownEvent(evt);
      },
      onServerMatchOver: (summary) => {
        controllerRef.current?.applyServerMatchOver(summary);
      },
      onError: (msg) => {
        setRoomCode(null);
        setRoomIsHost(false);
        setRoomError(msg);
      },
    });
    roomManagerRef.current = roomManager;

    // Detect shareable ?room=XXXX invite link on load
    const urlParams = new URLSearchParams(window.location.search);
    const rawRoom = urlParams.get('room');
    if (rawRoom !== null) {
      const cleanCode = rawRoom.trim().toUpperCase().replace(/\D/g, '').slice(0, 4);
      urlParams.delete('room');
      const nextSearch = urlParams.toString();
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);

      if (cleanCode.length === 4) {
        const safeName = profileRef.current.name.trim() || 'You';
        const skin = getSkinById(profileRef.current.selectedSkinId);
        setInviteJoinCode(cleanCode);
        setShowFriendsModal(true);
        setGameMode('private');
        controller.setGameMode('private');
        roomManager.joinRoom(cleanCode, localRoomIdRef.current, safeName, skin.bodyColor);
        setRoomCode(cleanCode);
        setRoomIsHost(false);
        setInviteToast(`Joined invite for room ${cleanCode}`);
        window.setTimeout(() => setInviteToast(null), 2800);
      } else {
        setShowFriendsModal(true);
        setRoomError('Invalid or expired room invite link.');
      }
    }

    return () => {
      window.cancelAnimationFrame(firstFrameId);
      if (deferredInitTimer !== null) window.clearTimeout(deferredInitTimer);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (healToastTimerRef.current) window.clearTimeout(healToastTimerRef.current);
      if (pickupToastTimerRef.current) window.clearTimeout(pickupToastTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (healFlashTimerRef.current) window.clearTimeout(healFlashTimerRef.current);
      if (impactFlashTimerRef.current) window.clearTimeout(impactFlashTimerRef.current);
      if (streakTimerRef.current) window.clearTimeout(streakTimerRef.current);
      if (overdriveBannerTimerRef.current) window.clearTimeout(overdriveBannerTimerRef.current);
      voiceChatRef.current?.disconnect();
      voiceChatRef.current = null;
      roomManager.dispose();
      roomManagerRef.current = null;
      controllerRef.current = null;
      controller.dispose();
    };
  }, [updateProfile]);

  // Auto-open Daily Reward popup once every 24h shortly after first hero frame paints
  useEffect(() => {
    if (isLoading || dailyAutoOpenedRef.current) return;
    if (screen !== 'menu' || showFriendsModal) return;
    const t = window.setTimeout(() => {
      if (dailyAutoOpenedRef.current) return;
      dailyAutoOpenedRef.current = true;
      const fresh = getDailyRewardStatus();
      setDailyStatus(fresh);
      if (fresh.canClaim) {
        setShowDailyModal(true);
      }
    }, 700);
    return () => window.clearTimeout(t);
  }, [isLoading, screen, showFriendsModal]);

  // Keep touch auto-gas synced when playing on touch devices
  useEffect(() => {
    if (!isTouchDevice) return;
    const active = screen === 'playing' && !matchOver;
    controllerRef.current?.setTouchInput({
      gas: active && autoGas,
      ...(active ? {} : { steerAxis: 0, throttleAxis: 0 }),
    });
  }, [isTouchDevice, screen, matchOver, autoGas]);

  // Show a concise dismissible 3-second control strip on the player's first match
  useEffect(() => {
    if (screen !== 'playing' || matchOver) return;
    try {
      if (localStorage.getItem('kart_arena_ctrl_hint_seen_v1') === '1') return;
      localStorage.setItem('kart_arena_ctrl_hint_seen_v1', '1');
    } catch {
      return;
    }
    setShowCtrlHint(true);
    const t = window.setTimeout(() => setShowCtrlHint(false), 3200);
    return () => window.clearTimeout(t);
  }, [screen, matchOver]);

  // Track fullscreen state strictly driven by the user's Fullscreen toggle button (no auto-fullscreen!)
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const syncFs = () => setIsFullscreen(Boolean(getFullscreenElement()));
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const getMiniMapState = useCallback((): MiniMapState | null => {
    return controllerRef.current?.getMiniMapState() ?? null;
  }, []);

  const handleNameChange = (val: string) => {
    const clean = val.slice(0, 16);
    updateProfile((p) => ({ ...p, name: clean }));
    const skin = getSkinById(profileRef.current.selectedSkinId);
    controllerRef.current?.setPlayerAppearance(
      clean || 'You',
      skin,
      profileRef.current.selectedTopperId
    );
  };

  const handleSelectSkin = (skin: KartSkin) => {
    updateProfile((p) => ({ ...p, selectedSkinId: skin.id }));
    controllerRef.current?.setPlayerAppearance(
      profileRef.current.name || 'You',
      skin,
      profileRef.current.selectedTopperId
    );
  };

  const handleSelectTopper = (topperId: TopperId) => {
    updateProfile((p) => ({ ...p, selectedTopperId: topperId }));
    const skin = getSkinById(profileRef.current.selectedSkinId);
    controllerRef.current?.setPlayerAppearance(
      profileRef.current.name || 'You',
      skin,
      topperId
    );
  };

  const syncLoadout = (p: PlayerProfile) => {
    controllerRef.current?.setPlayerLoadout(p.selectedVehicleId, p.upgrades, p.selectedTrailId);
  };

  const handleSelectVehicle = (vehicle: VehicleSpec) => {
    if (!profileRef.current.unlockedVehicles.includes(vehicle.id)) return;
    updateProfile((p) => {
      const next = { ...p, selectedVehicleId: vehicle.id };
      syncLoadout(next);
      return next;
    });
    void syncRemoteProfilePrefs({
      playerId: profileRef.current.playerId,
      equipped_kart: vehicle.id,
    });
  };

  const handlePurchaseVehicle = (vehicle: VehicleSpec): { ok: boolean; message: string } => {
    const cur = profileRef.current;
    if (cur.unlockedVehicles.includes(vehicle.id)) {
      handleSelectVehicle(vehicle);
      return { ok: true, message: `${vehicle.name} equipped` };
    }
    if (
      !isVehicleMilestoneMet(vehicle.id, {
        totalKills: cur.totalKills,
        totalWins: cur.totalWins,
        bestScore: cur.bestScore,
      })
    ) {
      return {
        ok: false,
        message: `Locked: ${vehicle.freeMilestoneLabel}`,
      };
    }
    updateProfile((p) => {
      const next: PlayerProfile = {
        ...p,
        unlockedVehicles: [...p.unlockedVehicles, vehicle.id],
        selectedVehicleId: vehicle.id,
      };
      syncLoadout(next);
      return next;
    });
    return { ok: true, message: `Unlocked & equipped ${vehicle.name}` };
  };

  const handleUpgradeStat = (key: UpgradeKey): { ok: boolean; message: string } => {
    const track = UPGRADE_TRACKS.find((t) => t.key === key);
    if (!track) return { ok: false, message: 'Invalid upgrade' };
    const cur = profileRef.current;
    const currentLvl = cur.upgrades[key] ?? 1;
    const cost = getUpgradeCost(track, currentLvl);
    if (cost === null) {
      return { ok: false, message: `${track.name} is already maxed` };
    }
    if (cur.coins < cost) {
      return {
        ok: false,
        message: `Insufficient Coins — Need ${cost - cur.coins} more`,
      };
    }
    const nextLvl = currentLvl + 1;
    updateProfile((p) => {
      const next: PlayerProfile = {
        ...p,
        coins: p.coins - cost,
        upgrades: {
          ...p.upgrades,
          [key]: nextLvl,
        },
      };
      syncLoadout(next);
      return next;
    });
    void purchaseRemoteProfileItem({
      playerId: cur.playerId,
      itemType: 'upgrade',
      itemId: key,
      currency: 'coins',
    });
    return { ok: true, message: `${track.name} upgraded to Lv.${nextLvl}` };
  };

  const handlePurchaseSkin = (
    skin: KartSkin,
    currency: 'coins' | 'gems'
  ): { ok: boolean; message: string } => {
    const cur = profileRef.current;
    if (cur.unlockedSkins.includes(skin.id)) {
      handleSelectSkin(skin);
      return { ok: true, message: `${skin.name} equipped` };
    }
    if (currency === 'gems') {
      const costGems = skin.costGems ?? 15;
      if (cur.gems < costGems) {
        return { ok: false, message: `Insufficient Gems — Need ${costGems - cur.gems} more` };
      }
      updateProfile((p) => ({
        ...p,
        gems: p.gems - costGems,
        unlockedSkins: [...p.unlockedSkins, skin.id],
        selectedSkinId: skin.id,
      }));
    } else {
      const costCoins = skin.costCoins ?? 300;
      if (cur.coins < costCoins) {
        return { ok: false, message: `Insufficient Coins — Need ${costCoins - cur.coins} more` };
      }
      updateProfile((p) => ({
        ...p,
        coins: p.coins - costCoins,
        unlockedSkins: [...p.unlockedSkins, skin.id],
        selectedSkinId: skin.id,
      }));
    }
    controllerRef.current?.setPlayerAppearance(
      profileRef.current.name || 'You',
      skin,
      profileRef.current.selectedTopperId
    );
    return { ok: true, message: `Unlocked & equipped ${skin.name}` };
  };

  const handleSelectTrail = (trail: BoostTrailSpec) => {
    if (!profileRef.current.unlockedTrails.includes(trail.id)) return;
    updateProfile((p) => {
      const next = { ...p, selectedTrailId: trail.id };
      syncLoadout(next);
      return next;
    });
  };

  const handlePurchaseTrail = (
    trail: BoostTrailSpec,
    currency: 'coins' | 'gems'
  ): { ok: boolean; message: string } => {
    const cur = profileRef.current;
    if (cur.unlockedTrails.includes(trail.id)) {
      handleSelectTrail(trail);
      return { ok: true, message: `${trail.name} trail equipped` };
    }
    if (currency === 'gems') {
      const costGems = trail.costGems ?? 10;
      if (cur.gems < costGems) {
        return { ok: false, message: `Insufficient Gems — Need ${costGems - cur.gems} more` };
      }
      updateProfile((p) => {
        const next: PlayerProfile = {
          ...p,
          gems: p.gems - costGems,
          unlockedTrails: [...p.unlockedTrails, trail.id],
          selectedTrailId: trail.id,
        };
        syncLoadout(next);
        return next;
      });
    } else {
      if (cur.coins < trail.costCoins) {
        return {
          ok: false,
          message: `Insufficient Coins — Need ${trail.costCoins - cur.coins} more`,
        };
      }
      updateProfile((p) => {
        const next: PlayerProfile = {
          ...p,
          coins: p.coins - trail.costCoins,
          unlockedTrails: [...p.unlockedTrails, trail.id],
          selectedTrailId: trail.id,
        };
        syncLoadout(next);
        return next;
      });
    }
    return { ok: true, message: `Unlocked & equipped ${trail.name}` };
  };

  const handleChangeMatchRules = (rules: MatchRules) => {
    setMatchRules(rules);
    controllerRef.current?.setMatchRules(rules);
    roomManagerRef.current?.setMatchRules(rules);
  };

  const handlePlay = () => {
    const safeName = profile.name.trim() || 'You';
    const skin = getSkinById(profile.selectedSkinId);
    updateProfile((p) => ({ ...p, name: safeName }));
    roomManagerRef.current?.leaveRoom();
    setRoomCode(null);
    setRoomIsHost(false);
    setGameMode('solo');
    controllerRef.current?.setGameMode('solo');
    controllerRef.current?.setServerCrownAuthoritative(false);
    controllerRef.current?.setMatchRules(matchRules);
    controllerRef.current?.setPlayerAppearance(safeName, skin, profile.selectedTopperId);
    matchCoinsRef.current = 0;
    setMatchCoinsEarned(0);
    setReviveUsed(false);
    setCoinsDoubled(false);
    setScreen('matchmaking');
  };

  const handleMatchmakingComplete = useCallback((publicRoom?: unknown) => {
    const safeName = profileRef.current.name.trim() || 'You';
    const skin = getSkinById(profileRef.current.selectedSkinId);
    matchStartMsRef.current = Date.now();
    playerDeathsRef.current = 0;
    prevAliveRef.current = true;
    setScreen('playing');
    controllerRef.current?.startMatch();
    if (gameMode === 'solo') {
      if (publicRoom) {
        voiceChatRef.current?.attachRoom(publicRoom as never, true, matchRules);
      } else {
        void voiceChatRef.current?.connectPublicRoom(safeName, skin.bodyColor, matchRules);
      }
    }
    void trackAnalyticsJoin({
      playerName: safeName,
      mode: 'quick',
      weather: activeWeather,
    });
  }, [activeWeather, gameMode, matchRules]);

  const handleMatchmakingCancel = useCallback(() => {
    controllerRef.current?.setLobbyFillCount(1);
    setScreen('menu');
  }, []);

  const handleOpenFriends = () => {
    setShowFriendsModal(true);
  };

  const handleCreateRoom = () => {
    setRoomError(null);
    const safeName = profile.name.trim() || 'You';
    const skin = getSkinById(profile.selectedSkinId);
    setGameMode('private');
    controllerRef.current?.setGameMode('private');
    const code = roomManagerRef.current?.createRoom(
      localRoomIdRef.current,
      safeName,
      skin.bodyColor
    );
    if (code) {
      setRoomCode(code);
      setRoomIsHost(true);
    }
  };

  const handleJoinRoom = (code: string) => {
    setRoomError(null);
    const safeName = profile.name.trim() || 'You';
    const skin = getSkinById(profile.selectedSkinId);
    setGameMode('private');
    controllerRef.current?.setGameMode('private');
    roomManagerRef.current?.joinRoom(
      code,
      localRoomIdRef.current,
      safeName,
      skin.bodyColor
    );
    setRoomCode(code);
    setRoomIsHost(false);
  };

  const handleStartPrivateMatch = (fillBots: boolean) => {
    roomManagerRef.current?.startMatch(fillBots);
  };

  const handleLeaveRoom = () => {
    setRoomError(null);
    roomManagerRef.current?.leaveRoom();
    setRoomCode(null);
    setRoomIsHost(false);
    setShowFriendsModal(false);
    setGameMode('solo');
    controllerRef.current?.setGameMode('solo');
    controllerRef.current?.setServerCrownAuthoritative(false);
  };

  const handlePlayAgain = () => {
    showMidgameAd(() => {
      matchCoinsRef.current = 0;
      setMatchCoinsEarned(0);
      setReviveUsed(false);
      setCoinsDoubled(false);
      controllerRef.current?.restartMatch();
    });
  };

  const handleRewardDoubleCoins = () => {
    if (adBusy || coinsDoubled || matchCoinsRef.current <= 0) return;
    showRewardedAd(() => {
      const bonus = matchCoinsRef.current;
      matchCoinsRef.current += bonus;
      setMatchCoinsEarned(matchCoinsRef.current);
      setCoinsDoubled(true);
      updateProfile((p) => ({ ...p, coins: p.coins + bonus }));
    });
  };

  const handleRewardSecondChance = () => {
    if (adBusy || reviveUsed || gameMode !== 'solo' || matchRules !== 'elimination') return;
    showRewardedAd(() => {
      setReviveUsed(true);
      controllerRef.current?.revivePlayer();
    });
  };

  const handleReturnToMenu = () => {
    setMatchOver(null);
    setScreen('menu');
    voiceChatRef.current?.disconnect();
    controllerRef.current?.returnToMenu();
  };

  const handleToggleMute = () => {
    const nextMuted = controllerRef.current?.toggleMute();
    if (typeof nextMuted === 'boolean') setMuted(nextMuted);
  };

  const handleClaimDailyReward = () => {
    if (!dailyStatus.canClaim) return;
    const reward = dailyStatus.rewardCoins;
    const next = claimDailyReward();
    setDailyStatus(next);
    updateProfile((p) => ({ ...p, coins: p.coins + reward }));
    void creditRemoteProfileReward({
      playerId: profileRef.current.playerId,
      coinsDelta: reward,
    });
  };

  const [activeTouches, setActiveTouches] = useState<
    Record<'left' | 'right' | 'gas' | 'brake' | 'drift' | 'fire', boolean>
  >({
    left: false,
    right: false,
    gas: false,
    brake: false,
    drift: false,
    fire: false,
  });

  const bindTouch = (key: 'left' | 'right' | 'gas' | 'brake' | 'drift' | 'fire') => {
    const release = (e: React.SyntheticEvent<HTMLButtonElement>) => {
      e.preventDefault();
      controllerRef.current?.setTouchInput({ [key]: false });
      setActiveTouches((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
    };
    return {
      draggable: false,
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore on browsers without pointer capture
        }
        controllerRef.current?.setTouchInput({ [key]: true });
        setActiveTouches((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };

  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));

  const timerUrgent = timeRemaining <= 30 && !matchOver && screen === 'playing';

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-sky-300 select-none touch-none [-webkit-touch-callout:none]">
      {/* Ultra-fast Loading Screen with CrazyGames SDK v3 loadingStart/loadingStop hooks */}
      <LoadingScreen
        visible={isLoading}
        progress={loadProgress}
        statusText={loadStatus}
      />

      {/* Full-screen responsive 3D canvas */}
      <div
        ref={containerRef}
        className={screen === 'playing' ? 'h-full w-full cursor-crosshair' : 'h-full w-full'}
      />

      {/* Subtle Wasteland Sand & Dust edge framing (weather-tuned split-tone, zero JS cost) */}
      <div className="sand-edge-vignette" data-weather={activeWeather} aria-hidden="true" />

      {/* Radial white/orange impact flash on heavy hits & explosions */}
      {impactFlash > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-100"
          style={{
            background: `radial-gradient(ellipse at center, transparent 42%, rgba(220,38,38,${impactFlash * 0.42}) 78%, rgba(153,27,27,${impactFlash * 0.72}) 100%)`,
          }}
        />
      )}

      {/* Floating 3D-to-2D Lobby Overhead Tags: NAME + READY */}
      {(screen === 'menu' || screen === 'matchmaking') && overheadTags.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {overheadTags.map((tag) => (
            <div
              key={`lobby-${tag.id}`}
              style={{ left: tag.x, top: tag.y }}
              className="flex -translate-x-1/2 -translate-y-full flex-col items-center gap-0.5 absolute"
            >
              <span className="rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] font-black tracking-wider text-white uppercase shadow backdrop-blur-sm">
                {tag.name}
              </span>
              <span className="rounded-full border border-emerald-300/80 bg-emerald-500/85 px-2 py-0.5 text-[8px] font-black tracking-widest text-slate-950 uppercase shadow">
                READY
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Top-Right Lobby Status Pill (Menu) */}
      {screen === 'menu' && (
        <div
          className="pointer-events-none fixed top-3 right-3 z-20 hidden items-center gap-2 rounded-full border border-white/25 bg-slate-900/75 px-3.5 py-1.5 text-[10px] font-black tracking-widest text-white uppercase shadow-lg backdrop-blur-md sm:flex"
          style={{ paddingTop: 'max(0.375rem, env(safe-area-inset-top))' }}
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
          <span>
            {gameMode === 'private' && roomCode
              ? `LOBBY: ${roomPlayers.length}/${MAX_PLAYERS} PLAYERS READY`
              : 'LOBBY: 1 PLAYER READY'}
          </span>
        </div>
      )}

      {/* Floating 3D-to-2D Kart Overhead Tags: YOU (100 HP) + slim enemy/team HP bars */}
      {screen === 'playing' && !matchOver && overheadTags.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {overheadTags.map((tag) => {
            const pct = Math.max(0, Math.min(100, (tag.hp / tag.maxHp) * 100));
            const barCol =
              tag.team === 'blue'
                ? 'bg-sky-400'
                : tag.team === 'red'
                  ? 'bg-rose-500'
                  : pct > 55
                    ? 'bg-emerald-400'
                    : pct > 28
                      ? 'bg-amber-400'
                      : 'bg-rose-500';
            if (tag.isPlayer) {
              return (
                <div
                  key={tag.id}
                  style={{ left: tag.x, top: tag.y }}
                  className={
                    tag.team === 'blue'
                      ? 'absolute -translate-x-1/2 -translate-y-full rounded-full border border-sky-300/80 bg-sky-950/80 px-2.5 py-0.5 font-mono text-[10px] font-black tracking-wide text-sky-100 shadow-lg backdrop-blur-sm'
                      : 'absolute -translate-x-1/2 -translate-y-full rounded-full border border-white/35 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[10px] font-black tracking-wide text-white shadow-lg backdrop-blur-sm'
                  }
                >
                  YOU ({tag.hp} HP)
                </div>
              );
            }
            return (
              <div
                key={tag.id}
                style={{ left: tag.x, top: tag.y }}
                className="absolute flex -translate-x-1/2 -translate-y-full flex-col items-center gap-0.5"
              >
                {tag.isRevenge && (
                  <div className="flex items-center gap-1 rounded border border-rose-400/90 bg-rose-950/90 px-1.5 py-0.5 text-[8px] font-black tracking-widest text-rose-200 uppercase shadow">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-2.5 w-2.5 text-rose-300" aria-hidden="true">
                      <polygon points="8,1 15,8 8,15 1,8" />
                      <circle cx="8" cy="8" r="2" fill="currentColor" />
                    </svg>
                    <span>PAYBACK</span>
                  </div>
                )}
                {tag.hasCrown && (
                  <span className="rounded border border-amber-200/95 bg-amber-400/95 px-1.5 py-0.5 text-[8px] font-black tracking-widest text-slate-950 uppercase shadow-[0_0_12px_rgba(250,204,21,0.75)]">
                    {matchRules === 'crownrush' ? 'CROWN' : 'CROWN 2X'}
                  </span>
                )}
                {tag.team && (
                  <span
                    className={
                      tag.team === 'blue'
                        ? 'rounded px-1 text-[8px] font-black tracking-wider text-sky-200 uppercase bg-sky-950/75'
                        : 'rounded px-1 text-[8px] font-black tracking-wider text-rose-200 uppercase bg-rose-950/75'
                    }
                  >
                    {tag.name}
                  </span>
                )}
                <div className="h-1.5 w-11 overflow-hidden rounded-full border border-slate-950/70 bg-slate-950/75 shadow">
                  <div
                    className={`h-full rounded-full ${barCol} transition-all duration-100`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Floating 3D-to-2D Damage Numbers */}
      {screen === 'playing' && !matchOver && damageNumbers.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
          {damageNumbers.map((dn) => (
            <div
              key={dn.id}
              style={{ left: dn.x, top: dn.y }}
              className={
                dn.isBlocked
                  ? 'animate-float-damage absolute font-mono text-sm font-black tracking-wide text-cyan-300 drop-shadow-[0_2px_6px_rgba(8,145,178,0.95)]'
                  : dn.isCrit
                    ? 'animate-float-damage absolute font-mono text-xl font-black tracking-wider text-yellow-300 drop-shadow-[0_3px_8px_rgba(234,88,12,0.95)]'
                    : 'animate-float-damage absolute font-mono text-base font-black text-white drop-shadow-[0_2px_5px_rgba(15,23,42,0.95)]'
              }
            >
              {dn.text}
            </div>
          ))}
        </div>
      )}

      {/* Kill Streak Reward Announcer Banner */}
      {streakBanner && screen === 'playing' && (
        <div
          key={streakBanner.id}
          className="animate-banner-pop pointer-events-none fixed top-24 left-1/2 z-30 flex flex-col items-center gap-1"
        >
          <div className="rounded-2xl border-2 border-yellow-200/90 bg-gradient-to-r from-orange-500 via-amber-400 to-rose-500 px-6 py-1.5 text-xl font-black tracking-widest text-slate-950 uppercase shadow-[0_0_32px_rgba(250,204,21,0.8)] sm:text-2xl">
            {streakBanner.label} · +{streakBanner.bonusCoins}
          </div>
          <div className="rounded-full border border-amber-300/50 bg-slate-950/88 px-3 py-0.5 text-[10px] font-black tracking-wider text-amber-200 uppercase backdrop-blur-sm">
            {streakBanner.rewardText}
          </div>
        </div>
      )}

      {/* Final 30s OVERDRIVE! Banner */}
      {overdriveBanner && screen === 'playing' && (
        <div className="animate-banner-pop pointer-events-none fixed top-36 left-1/2 z-30">
          <div className="rounded-3xl border-2 border-amber-100 bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 px-9 py-2.5 text-center shadow-[0_0_45px_rgba(249,115,22,0.9)]">
            <div className="flex items-center justify-center gap-2 text-3xl font-black tracking-[0.18em] text-white uppercase drop-shadow">
              <BoltIcon className="h-7 w-7 text-yellow-200" />
              <span>OVERDRIVE!</span>
              <BoltIcon className="h-7 w-7 text-yellow-200" />
            </div>
            <div className="text-[11px] font-black tracking-widest text-amber-100 uppercase">
              1.2× Speed · 2× Faster Boxes
            </div>
          </div>
        </div>
      )}

      {/* Red vignette flash when player takes damage */}
      {damageFlash && (
        <div
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-150"
          style={{
            boxShadow: 'inset 0 0 110px 32px rgba(239, 68, 68, 0.62)',
          }}
        />
      )}

      {/* Subtle green screen-edge flash when healed */}
      {healFlash && (
        <div
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-200"
          style={{
            boxShadow: 'inset 0 0 95px 28px rgba(16, 185, 129, 0.48)',
          }}
        />
      )}

      {/* Floating +40 HP toast */}
      {healToast && screen === 'playing' && (
        <div className="pointer-events-none fixed bottom-28 left-1/2 z-20 -translate-x-1/2">
          <div className="flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-500/90 px-4 py-1 text-xs font-black tracking-wider text-slate-950 shadow-lg">
            <PlusIcon className="h-3.5 w-3.5" />
            <span>{healToast.text}</span>
          </div>
        </div>
      )}

      {/* Brief lower-center Weapon Pickup Toast (~1.2s) */}
      {pickupToast && screen === 'playing' && (
        <div
          key={pickupToast.id}
          className="animate-pickup-toast pointer-events-none fixed bottom-28 left-1/2 z-30"
        >
          <div
            className={`flex items-center gap-2 rounded-full border-2 px-4 py-1 text-xs font-black tracking-widest uppercase shadow-2xl ${getWeaponBadgeStyle(pickupToast.type).pill}`}
          >
            <WeaponIcon type={pickupToast.type} className="h-4 w-4 shrink-0" />
            <span>+ {pickupToast.label}</span>
          </div>
        </div>
      )}

      {/* Floating +1 KILL toast */}
      {killToast && screen === 'playing' && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-20 -translate-x-1/2">
          <div className="animate-bounce flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-1.5 text-sm font-black tracking-wide text-slate-950 shadow-xl">
            <span>{killToast.text}</span>
            <CoinIcon className="h-4 w-4" />
          </div>
        </div>
      )}

      {/* Subtle Bot Difficulty Step-Up Toast */}
      {botTierToast && screen === 'playing' && (
        <div className="pointer-events-none fixed top-28 left-1/2 z-20 -translate-x-1/2">
          <div className="animate-weapon-pop rounded-full border border-orange-300/75 bg-slate-900/85 px-4 py-1 text-[11px] font-black tracking-widest text-orange-200 uppercase shadow-lg backdrop-blur-md">
            {botTierToast.text}
          </div>
        </div>
      )}

      {/* Invite Link Toast */}
      {inviteToast && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-40 -translate-x-1/2">
          <div className="animate-weapon-pop rounded-full border border-cyan-300/80 bg-slate-900/90 px-4 py-1.5 text-xs font-black tracking-wide text-cyan-200 shadow-xl backdrop-blur-md">
            {inviteToast}
          </div>
        </div>
      )}

      {/* ===================== PRE-MATCH MATCHMAKING OVERLAY ===================== */}
      {screen === 'matchmaking' && (
        <MatchmakingOverlay
          playerName={profile.name}
          playerColor={getSkinById(profile.selectedSkinId).cssBody}
          matchRules={matchRules}
          onFillProgress={(count) => controllerRef.current?.setLobbyFillCount(count)}
          onCountdownTick={(label) => controllerRef.current?.playCountdownBeep(label === 'GO!')}
          onComplete={handleMatchmakingComplete}
          onCancel={handleMatchmakingCancel}
        />
      )}

      {/* ===================== ESPORTS SIDE-PANEL SHOWROOM LOBBY ===================== */}
      {screen === 'menu' && (() => {
        const mods = computeKartModifiers(profile.selectedVehicleId, profile.upgrades);
        const speedPct = Math.min(100, Math.round((mods.speedMult - 0.92) * 520));
        const boostPct = Math.min(100, Math.round((mods.boostDurationMult - 0.88) * 210));
        const armorPct = Math.min(100, Math.round((mods.maxHp / 130) * 100));
        const vehicleSpec = getVehicleById(profile.selectedVehicleId);
        const modeDesc =
          matchRules === 'elimination'
            ? 'Last kart standing inside the shrinking zone'
            : matchRules === 'grandprix'
              ? 'Top score and eliminations win the cup'
              : matchRules === 'team4v4'
                ? 'Blue vs Red — squad up & outscore rivals'
                : matchRules === 'crownrush'
                  ? 'Hold the crown to score · Hit holder to drop · First to 60 pts'
                  : 'Most KOs in 3 min wins — instant respawn';

        return (
          <div
            className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4"
            style={{
              paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
              paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))',
              paddingLeft: 'max(0.6rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.6rem, env(safe-area-inset-right))',
            }}
          >
            {/* Top Bar (Ultra-Slim, Overflow-Safe) */}
            <div className="flex min-w-0 items-center justify-between gap-2 overflow-hidden">
              {/* Top-Left: Resilient Avatar + Editable Nickname + Coins + Gems */}
              <div className="pointer-events-auto flex min-w-0 items-center gap-[var(--ui-gap)] overflow-hidden">
                <ProfileAvatar
                  name={profile.name}
                  sizeClass="h-[clamp(1.75rem,3.8vmin,2.35rem)] w-[clamp(1.75rem,3.8vmin,2.35rem)]"
                  roundedClass="rounded-xl"
                />
                <div className="relative flex min-w-0 items-center">
                  <input
                    type="text"
                    value={profile.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    maxLength={16}
                    placeholder="Your name..."
                    aria-label="Edit nickname"
                    className="touch-target-min w-[clamp(5.4rem,18vw,9rem)] min-w-0 rounded-full border border-white/25 bg-slate-950/75 py-1 pr-6 pl-3 text-[var(--fs-xs)] font-bold text-white shadow-lg outline-none backdrop-blur-md placeholder:text-white/40 focus:border-cyan-400"
                  />
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none absolute right-2 h-3 w-3 text-slate-400"
                    aria-hidden="true"
                  >
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </div>

                <div className="flex shrink-0 items-center gap-1 rounded-full border border-amber-300/45 bg-slate-950/75 px-2.5 py-1 text-[var(--fs-xs)] font-black text-amber-300 shadow-lg backdrop-blur-md">
                  <CoinIcon className="h-3.5 w-3.5" />
                  <span className="font-mono">{profile.coins.toLocaleString()}</span>
                </div>

                <div className="hidden shrink-0 items-center gap-1 rounded-full border border-fuchsia-300/40 bg-slate-950/75 px-2.5 py-1 text-[var(--fs-xs)] font-black text-fuchsia-200 shadow-lg backdrop-blur-md sm:flex">
                  <GemIcon className="h-3.5 w-3.5 text-fuchsia-300" />
                  <span className="font-mono">{profile.gems.toLocaleString()}</span>
                </div>
              </div>

              {/* Top-Right: Online Dot + Lobby Count + Compact Mute & Weather Icon Buttons */}
              <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
                <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-slate-950/75 px-2.5 py-1 text-[var(--fs-2xs)] font-bold tracking-wider text-slate-200 uppercase shadow-lg backdrop-blur-md">
                  <span
                    className={
                      connectionStatus === 'online'
                        ? 'h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                        : connectionStatus === 'connecting'
                          ? 'h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400'
                          : 'h-1.5 w-1.5 rounded-full bg-slate-400'
                    }
                  />
                  <span className="landscape-hide-meta hidden sm:inline">
                    {connectionStatus === 'online'
                      ? 'Online'
                      : connectionStatus === 'connecting'
                        ? 'Sync...'
                        : 'Offline'}
                  </span>
                </span>

                <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-slate-950/75 px-2.5 py-1 text-[var(--fs-2xs)] font-black tracking-widest text-white uppercase shadow-lg backdrop-blur-md">
                  <span className="whitespace-nowrap">
                    <span className="landscape-hide-meta hidden sm:inline">LOBBY: </span>
                    {gameMode === 'private' && roomCode
                      ? `${roomPlayers.length}/${matchRules === 'team4v4' ? 4 : MAX_PLAYERS}`
                      : `1/${matchRules === 'team4v4' ? 4 : MAX_PLAYERS}`}
                    <span className="landscape-hide-meta hidden md:inline"> READY</span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const next = !weatherAuto;
                    setWeatherAuto(next);
                    controllerRef.current?.setWeatherAutoCycle(next);
                  }}
                  aria-label="Toggle auto weather cycle"
                  title={weatherAuto ? 'Weather: Auto Cycle' : 'Weather: Locked'}
                  className="touch-target-min flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-slate-950/75 text-cyan-200 shadow-lg backdrop-blur-md transition hover:border-cyan-300/60 sm:h-8 sm:w-8"
                >
                  <WeatherIcon type={activeWeather} className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => void toggleFullscreenMode()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="touch-target-min flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-slate-950/75 text-white shadow-lg backdrop-blur-md transition hover:border-cyan-300/60 hover:bg-slate-800 sm:h-8 sm:w-8"
                >
                  {isFullscreen ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-amber-300" aria-hidden="true">
                      <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                      <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                      <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                      <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-cyan-200" aria-hidden="true">
                      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                    </svg>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="touch-target-min flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-slate-950/75 text-white shadow-lg backdrop-blur-md transition hover:bg-slate-800 sm:h-8 sm:w-8"
                >
                  {muted ? (
                    <VolumeOffIcon className="h-3.5 w-3.5 text-rose-300" />
                  ) : (
                    <VolumeOnIcon className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowLobbyAudio((v) => !v)}
                    aria-label="Audio settings"
                    title="Music & SFX Volume"
                    className="touch-target-min flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-slate-950/75 text-amber-200 shadow-lg backdrop-blur-md transition hover:border-amber-300/60 sm:h-8 sm:w-8"
                  >
                    <SettingsIcon className="h-3.5 w-3.5" />
                  </button>
                  {showLobbyAudio && (
                    <div className="aaa-hud-panel fixed top-12 right-3 z-50 flex w-52 flex-col gap-2.5 rounded-2xl p-3 text-white shadow-2xl">
                      <label className="flex flex-col gap-1 text-[10px] font-black tracking-wider text-amber-200 uppercase">
                        <span className="flex justify-between">
                          <span>Music</span>
                          <span className="font-mono text-white">{Math.round(musicVol * 100)}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(musicVol * 100)}
                          onChange={(e) => handleMusicVolChange(Number(e.target.value) / 100)}
                          className="h-1.5 w-full cursor-pointer accent-amber-400"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[10px] font-black tracking-wider text-amber-200 uppercase">
                        <span className="flex justify-between">
                          <span>SFX</span>
                          <span className="font-mono text-white">{Math.round(sfxVol * 100)}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(sfxVol * 100)}
                          onChange={(e) => handleSfxVolChange(Number(e.target.value) / 100)}
                          className="h-1.5 w-full cursor-pointer accent-amber-400"
                        />
                      </label>
                      <div className="flex flex-col gap-1 text-[10px] font-black tracking-wider text-amber-200 uppercase">
                        <span>Graphics</span>
                        <div className="grid grid-cols-3 gap-1">
                          {(['low', 'medium', 'high'] as const).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => handleQualityChange(lvl)}
                              className={
                                quality === lvl
                                  ? 'cursor-pointer rounded-md border border-amber-300/80 bg-amber-400 py-1 text-[9px] font-black text-slate-950 uppercase'
                                  : 'cursor-pointer rounded-md border border-white/15 bg-white/8 py-1 text-[9px] font-bold text-slate-200 uppercase hover:bg-white/16'
                              }
                            >
                              {lvl === 'medium' ? 'Med' : lvl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Desktop & Landscape Center Space: Left Nav Rail | Open 3D Showroom | Right Match Card */}
            <div className="my-auto hidden items-center justify-between gap-4 md:flex">
              {/* Left Floating Nav Rail */}
              <div className="pointer-events-auto aaa-hud-panel flex flex-col gap-1.5 rounded-2xl p-1.5">
                <button
                  type="button"
                  onClick={() => setGarageTab('vehicles')}
                  className="flex w-16 cursor-pointer flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 py-2 text-[9px] font-black tracking-wider text-white/90 uppercase transition hover:border-amber-300/60 hover:bg-amber-400/15"
                >
                  <KartMiniIcon className="h-4 w-4 text-amber-300" />
                  <span>Garage</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGarageTab('store')}
                  className="flex w-16 cursor-pointer flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 py-2 text-[9px] font-black tracking-wider text-white/90 uppercase transition hover:border-amber-300/60 hover:bg-amber-400/15"
                >
                  <StoreIcon className="h-4 w-4 text-amber-300" />
                  <span>Store</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLeaderboard(true)}
                  className="flex w-16 cursor-pointer flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 py-2 text-[9px] font-black tracking-wider text-white/90 uppercase transition hover:border-amber-300/60 hover:bg-amber-400/15"
                >
                  <TrophyIcon className="h-4 w-4 text-amber-300" />
                  <span>Rank</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDailyModal(true)}
                  className="relative flex w-16 cursor-pointer flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/5 py-2 text-[9px] font-black tracking-wider text-white/90 uppercase transition hover:border-amber-300/60 hover:bg-amber-400/15"
                >
                  <CoinIcon className="h-4 w-4 text-amber-300" />
                  <span>Daily</span>
                  {dailyStatus.canClaim && (
                    <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 animate-ping rounded-full bg-amber-300" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenFriends}
                  className="flex w-16 cursor-pointer flex-col items-center gap-1 rounded-xl border border-amber-300/35 bg-amber-500/12 py-2 text-[9px] font-black tracking-wider text-amber-100 uppercase transition hover:brightness-115"
                >
                  <WifiIcon className="h-4 w-4 text-amber-300" />
                  <span>{gameMode === 'private' && roomCode ? roomCode : 'Friends'}</span>
                </button>
              </div>

              {/* Right Floating Match Panel: Clear Mode Cards + Friends Count + ONE Big Play Button */}
              <div className="pointer-events-auto aaa-hud-panel flex w-[clamp(15rem,23vw,18.5rem)] flex-col gap-2.5 rounded-2xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black tracking-widest text-amber-200 uppercase">
                    Mode Select
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = getNextMapId(activeMapId);
                      setActiveMapId(next);
                      controllerRef.current?.setMapId(next);
                    }}
                    title="Cycle Arena Map"
                    className="cursor-pointer rounded border border-white/20 bg-white/8 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-200 uppercase transition hover:border-amber-300/60"
                  >
                    MAP: {getMapById(activeMapId).shortLabel}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {([
                    { id: 'deathmatch', title: 'Deathmatch', sub: 'Most KOs · 3m' },
                    { id: 'elimination', title: 'Elimination', sub: 'Last kart wins' },
                    { id: 'grandprix', title: 'Grand Prix', sub: 'Race & battle' },
                    { id: 'team4v4', title: '4v4 Team', sub: 'Blue vs Red' },
                  ] as const).map((m) => {
                    const active = matchRules === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleChangeMatchRules(m.id)}
                        className={
                          active
                            ? 'aaa-hud-panel-active flex cursor-pointer flex-col items-start rounded-xl px-2.5 py-2 text-left transition'
                            : 'flex cursor-pointer flex-col items-start rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-left transition hover:border-white/25 hover:bg-white/10'
                        }
                      >
                        <span
                          className={`text-[10px] font-black tracking-wider uppercase ${
                            active ? 'text-amber-200' : 'text-white/85'
                          }`}
                        >
                          {m.title}
                        </span>
                        <span className="text-[9px] font-medium text-slate-400">{m.sub}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => handleChangeMatchRules('crownrush')}
                    className={
                      matchRules === 'crownrush'
                        ? 'col-span-2 flex cursor-pointer items-center justify-between rounded-xl border border-yellow-300/90 bg-gradient-to-r from-amber-500/35 via-yellow-500/25 to-amber-500/35 px-3 py-2 text-left shadow-[0_0_20px_rgba(250,204,21,0.22)] transition'
                        : 'col-span-2 flex cursor-pointer items-center justify-between rounded-xl border border-amber-300/30 bg-amber-500/10 px-3 py-2 text-left transition hover:border-amber-300/60 hover:bg-amber-500/18'
                    }
                  >
                    <div className="flex items-center gap-2">
                      <TrophyIcon className="h-4 w-4 shrink-0 text-amber-300" />
                      <div className="flex flex-col">
                        <span className="text-[10px] font-black tracking-wider text-amber-200 uppercase">
                          Crown Rush
                        </span>
                        <span className="text-[9px] font-medium text-amber-100/70">
                          Hold crown · 60 pts · 3m
                        </span>
                      </div>
                    </div>
                    <span className="rounded bg-amber-400/90 px-1.5 py-0.5 text-[8px] font-black tracking-wider text-slate-950 uppercase">
                      New
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleOpenFriends}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/15 bg-white/6 px-3 py-1.5 text-[10px] font-bold tracking-wider text-slate-200 uppercase transition hover:border-amber-300/50 hover:bg-white/12"
                >
                  <span>Friends Room</span>
                  <span className="font-mono font-black text-amber-300">
                    {gameMode === 'private' && roomCode ? `${roomCode} (${roomPlayers.length})` : 'Invite'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handlePlay}
                  className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-amber-100/90 bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 py-3.5 text-slate-950 shadow-[0_12px_32px_rgba(245,158,11,0.45)] transition hover:brightness-110 active:scale-[0.98]"
                >
                  <span className="text-lg font-black tracking-[0.18em] uppercase">PLAY</span>
                  <span className="text-[9px] font-extrabold tracking-widest uppercase opacity-75">
                    {gameMode === 'private' && roomCode ? 'Ready · Private' : 'Quick Match · 8s'}
                  </span>
                </button>
              </div>
            </div>

            {/* Bottom-Left Live Kart Stats Card (Desktop & Landscape) */}
            <div className="landscape-hide-meta hidden items-end justify-between md:flex">
              <div className="pointer-events-auto flex w-56 flex-col gap-2 rounded-2xl border border-white/15 bg-slate-950/70 p-3 text-white shadow-xl backdrop-blur-md">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black tracking-wide text-cyan-200 uppercase">
                    {vehicleSpec.name}
                  </span>
                  <span className="font-mono text-[9px] font-bold text-slate-400 uppercase">
                    LV {profile.upgrades.speed}/{profile.upgrades.boost}/{profile.upgrades.armor}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5 text-[9px] font-bold uppercase">
                  <div className="flex items-center gap-2">
                    <GaugeIcon className="h-3 w-3 shrink-0 text-cyan-300" />
                    <span className="w-10 text-slate-300">Speed</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full rounded-full bg-cyan-400 transition-all duration-300"
                        style={{ width: `${speedPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <FlameIcon className="h-3 w-3 shrink-0 text-amber-300" />
                    <span className="w-10 text-slate-300">Boost</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${boostPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <ShieldIcon className="h-3 w-3 shrink-0 text-emerald-300" />
                    <span className="w-10 text-slate-300">Armor</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${armorPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <span className="rounded-full border border-white/15 bg-slate-950/60 px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-300 uppercase backdrop-blur-sm">
                Drag to inspect kart
              </span>
            </div>

            {/* Portrait Mobile (< 768px): Clean Non-Overlapping 3-Row Bottom Dock */}
            <div className="pointer-events-auto flex w-full flex-col gap-1.5 md:hidden">
              <div className="aaa-hud-panel grid grid-cols-5 gap-1 rounded-2xl p-1.5 text-white">
                <button
                  type="button"
                  onClick={() => setGarageTab('vehicles')}
                  className="touch-target-min flex flex-col items-center justify-center gap-0.5 rounded-xl bg-white/8 py-1 text-[9px] font-black uppercase"
                >
                  <KartMiniIcon className="h-3.5 w-3.5 text-amber-300" />
                  <span>Garage</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGarageTab('store')}
                  className="touch-target-min flex flex-col items-center justify-center gap-0.5 rounded-xl bg-white/8 py-1 text-[9px] font-black uppercase"
                >
                  <StoreIcon className="h-3.5 w-3.5 text-amber-300" />
                  <span>Store</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLeaderboard(true)}
                  className="touch-target-min flex flex-col items-center justify-center gap-0.5 rounded-xl bg-white/8 py-1 text-[9px] font-black uppercase"
                >
                  <TrophyIcon className="h-3.5 w-3.5 text-amber-300" />
                  <span>Rank</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDailyModal(true)}
                  className="touch-target-min relative flex flex-col items-center justify-center gap-0.5 rounded-xl bg-white/8 py-1 text-[9px] font-black uppercase"
                >
                  <CoinIcon className="h-3.5 w-3.5 text-amber-300" />
                  <span>Daily</span>
                  {dailyStatus.canClaim && (
                    <span className="absolute top-1 right-1 h-1.5 w-1.5 animate-ping rounded-full bg-amber-300" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenFriends}
                  className="touch-target-min flex flex-col items-center justify-center gap-0.5 rounded-xl border border-amber-300/35 bg-amber-500/15 py-1 text-[9px] font-black text-amber-100 uppercase"
                >
                  <WifiIcon className="h-3.5 w-3.5 text-amber-300" />
                  <span>{gameMode === 'private' && roomCode ? roomCode : 'Friends'}</span>
                </button>
              </div>

              <div className="aaa-hud-panel flex flex-col gap-1.5 rounded-2xl p-2">
                <div className="grid grid-cols-5 gap-1">
                  {([
                    { id: 'deathmatch', label: 'DM' },
                    { id: 'elimination', label: 'Elim' },
                    { id: 'grandprix', label: 'GP' },
                    { id: 'team4v4', label: '4v4' },
                    { id: 'crownrush', label: 'Crown' },
                  ] as const).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleChangeMatchRules(m.id)}
                      className={
                        matchRules === m.id
                          ? 'touch-target-min truncate rounded-lg border border-amber-300/80 bg-amber-400 px-1 py-1 text-[9px] font-black text-slate-950 uppercase'
                          : 'touch-target-min truncate rounded-lg border border-white/10 bg-white/6 px-1 py-1 text-[9px] font-bold text-white/75 uppercase'
                      }
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <p className="truncate text-center text-[10px] font-medium text-slate-300">
                  {modeDesc}
                </p>
                <button
                  type="button"
                  onClick={handlePlay}
                  className="touch-target-min flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-amber-100/90 bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 py-2.5 text-slate-950 shadow-lg active:scale-95"
                >
                  <span className="text-sm font-black tracking-[0.16em] uppercase">PLAY</span>
                  <span className="text-[9px] font-extrabold uppercase opacity-75">· 8s</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================== ACTIVE GAMEPLAY HUD (GLASSMORPHISM) ===================== */}
      {screen === 'playing' && (
        <>
          {/* Lightweight Color Grading Overlay (consistent filmic mood across mobile & desktop) */}
          <div
            className="color-grade-overlay"
            style={{
              background:
                activeWeather === 'RAIN' || activeWeather === 'MONSOON'
                  ? 'linear-gradient(180deg, rgba(56,110,165,0.45), rgba(15,23,42,0.35))'
                  : activeMapId === 'neon'
                    ? 'linear-gradient(160deg, rgba(6,182,212,0.35), rgba(99,102,241,0.35))'
                    : activeMapId === 'canyon'
                      ? 'linear-gradient(180deg, rgba(245,158,11,0.36), rgba(120,53,15,0.28))'
                      : activeMapId === 'glacier'
                        ? 'linear-gradient(180deg, rgba(125,211,252,0.32), rgba(30,58,138,0.22))'
                        : 'linear-gradient(180deg, rgba(251,191,36,0.24), rgba(20,40,25,0.2))',
            }}
          />

          {/* Contextual Edge Vignettes (Crown VIP / Danger Zone / Slow-Mo Replay) */}
          {matchOver && replayActive && <div className="replay-cinema-vignette" />}
          {!matchOver && outsideZone && <div className="danger-zone-vignette" />}
          {!matchOver && matchRules === 'crownrush' && crownHolderIsPlayer && (
            <div className="crown-vip-vignette" />
          )}

          {/* Subtle warm edge speed streaks during Boost (non-occluding) */}
          {isBoosting && !matchOver && <div className="boost-speed-streaks" />}

          {/* Minimal 2-second Kill-Cam Banner */}
          {killCamName && !matchOver && (
            <div className="pointer-events-none fixed top-20 left-1/2 z-30 -translate-x-1/2 rounded-full border border-rose-500/75 bg-slate-950/90 px-4 py-1 text-xs font-black tracking-widest text-rose-200 uppercase shadow-2xl backdrop-blur-md">
              KO&apos;D BY {killCamName}
            </div>
          )}

          {/* Dismissible 3-second First-Match Control Strip (positioned below timer/sub-pill) */}
          {showCtrlHint && !matchOver && (
            <button
              type="button"
              onClick={() => setShowCtrlHint(false)}
              className="aaa-hud-panel fixed top-[5.25rem] left-1/2 z-30 -translate-x-1/2 cursor-pointer whitespace-nowrap rounded-full px-4 py-1.5 text-[10px] font-black tracking-wider text-amber-100 uppercase"
            >
              {isTouchDevice
                ? 'Left Joystick: Steer/Drive · Right: Fire/Boost'
                : 'WASD / Arrows: Drive · Space: Drift · F / Click: Fire'}
            </button>
          )}

          {/* Unified 3-Column Non-Overlapping Top HUD Bar (Safe-Area Aware) */}
          <div
            className="pointer-events-none fixed inset-x-0 top-0 z-20 grid grid-cols-[1fr_auto_1fr] items-start gap-2 px-2.5 pt-2.5 sm:px-3.5 sm:pt-3.5"
            style={{
              paddingTop: 'max(0.625rem, env(safe-area-inset-top))',
              paddingLeft: 'max(0.625rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.625rem, env(safe-area-inset-right))',
            }}
          >
            {/* Top-Left Column: Compact ALIVE Counter + Optional Weather & Kill Feed (Desktop) */}
            <div className="flex min-w-0 flex-col items-start justify-self-start gap-1.5">
              <div className="aaa-hud-panel flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-black tracking-wider text-white sm:px-3 sm:text-xs">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                <span className="whitespace-nowrap font-mono tabular-nums">
                  {aliveCount}/{totalCount}
                  <span className="hidden sm:inline"> ALIVE</span>
                </span>
                <WifiIcon
                  className={
                    connectionStatus === 'online'
                      ? 'h-3.5 w-3.5 shrink-0 text-amber-300'
                      : 'h-3.5 w-3.5 shrink-0 text-slate-400'
                  }
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !weatherAuto;
                  setWeatherAuto(next);
                  controllerRef.current?.setWeatherAutoCycle(next);
                }}
                title="Toggle Auto Weather Cycle"
                className="pointer-events-auto aaa-hud-panel hidden cursor-pointer items-center gap-1.5 rounded-lg px-2 py-0.5 text-[9px] font-black tracking-[0.12em] text-slate-200 uppercase transition hover:border-amber-300/60 sm:flex"
              >
                <WeatherIcon type={activeWeather} className="h-3 w-3 text-amber-200" />
                <span>
                  {activeWeather === 'EVENING'
                    ? 'SUNSET'
                    : activeWeather === 'RAIN'
                      ? 'RAIN'
                      : activeWeather === 'MORNING'
                        ? 'DAY'
                        : activeWeather}
                </span>
                <span className="rounded bg-white/10 px-1 text-[8px] text-amber-200">
                  {weatherAuto ? 'AUTO' : 'LOCK'}
                </span>
              </button>

              {killFeed.length > 0 && (
                <div className="pointer-events-none mt-0.5 hidden flex-col gap-1 md:flex">
                  {killFeed.map((item) => (
                    <div
                      key={item.id}
                      className={
                        item.involvesPlayer
                          ? 'aaa-hud-panel-active flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[10px] font-semibold text-amber-100'
                          : 'aaa-hud-panel flex items-center gap-1.5 rounded-lg px-2.5 py-0.5 text-[10px] font-medium text-white/85'
                      }
                    >
                      <WeaponIcon type={item.weapon} className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate max-w-[14rem]">{item.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Top-Center Column: Clean Timer + Single Contextual Sub-Pill */}
            <div className="flex flex-col items-center justify-self-center gap-1">
              <div
                className={
                  isOverdrive || timerUrgent
                    ? 'animate-overdrive-timer rounded-xl border border-amber-300/90 bg-gradient-to-r from-amber-600/85 via-orange-600/85 to-amber-600/85 px-3.5 py-1 font-mono text-base font-black tracking-wider text-yellow-100 backdrop-blur-md sm:px-5 sm:py-1.5 sm:text-xl'
                    : 'aaa-hud-panel rounded-xl px-3.5 py-1 font-mono text-base font-black tracking-wider text-white sm:px-5 sm:py-1.5 sm:text-xl'
                }
              >
                {formatTime(timeRemaining)}
              </div>

              {matchRules === 'team4v4' ? (
                <div className="aaa-hud-panel flex items-center gap-2 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-black sm:text-xs">
                  <span className="text-sky-300">B {blueScore}</span>
                  <span className="text-white/35">:</span>
                  <span className="text-rose-400">{redScore} R</span>
                </div>
              ) : matchRules === 'crownrush' ? (
                <div className="aaa-hud-panel-active flex flex-col items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-[9px] font-black text-amber-200 sm:text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(250,204,21,0.9)]" />
                    {crownHolderIsPlayer ? (
                      <span className="text-yellow-200">
                        YOU {playerCrownPoints}/{crownTargetPoints}
                      </span>
                    ) : crownHolderName ? (
                      <span>
                        {crownHolderName} {crownHolderPoints}/{crownTargetPoints} · YOU {playerCrownPoints}
                      </span>
                    ) : (
                      <span>
                        CROWN OPEN · YOU {playerCrownPoints}/{crownTargetPoints}
                      </span>
                    )}
                  </div>
                  <div className="relative h-1 w-28 overflow-hidden rounded-full bg-white/15 sm:w-36">
                    <div
                      className="h-full rounded-full bg-rose-400/75 transition-all duration-200"
                      style={{
                        width: `${Math.min(100, (crownHolderPoints / Math.max(1, crownTargetPoints)) * 100)}%`,
                      }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 rounded-full bg-amber-300 transition-all duration-200"
                      style={{
                        width: `${Math.min(100, (playerCrownPoints / Math.max(1, crownTargetPoints)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ) : gameMode === 'private' && roomCode ? (
                <div className="aaa-hud-panel rounded-md px-2 py-0.5 font-mono text-[9px] font-black tracking-[0.14em] text-amber-200 uppercase">
                  {roomCode}
                </div>
              ) : (
                <div className="aaa-hud-panel hidden rounded-md px-2 py-0.5 font-mono text-[9px] font-black tracking-[0.14em] text-slate-300 uppercase sm:block">
                  PUBLIC
                </div>
              )}

              {zoneShrinking && !matchOver && (
                <span
                  className={
                    outsideZone
                      ? 'animate-pulse flex items-center gap-1 rounded-full border border-rose-300 bg-rose-600 px-2.5 py-0.5 text-[9px] font-black tracking-[0.14em] text-white uppercase shadow-[0_0_14px_rgba(225,29,72,0.8)]'
                      : 'flex items-center gap-1 rounded-full border border-rose-400/75 bg-rose-600/80 px-2.5 py-0.5 text-[9px] font-black tracking-[0.14em] text-white uppercase shadow'
                  }
                >
                  <WarningIcon className="h-3 w-3" />
                  <span>{outsideZone ? `RETURN · ${zoneRadiusMeters}m` : `ZONE · ${zoneRadiusMeters}m`}</span>
                </span>
              )}
              {liveKillStreak >= 2 && !matchOver && (
                <div className="flex flex-col items-center gap-0.5 rounded-lg border border-amber-300/80 bg-amber-500/25 px-2.5 py-0.5 backdrop-blur-sm">
                  <span className="font-mono text-[9px] font-black tracking-wider text-amber-200 uppercase">
                    STREAK ×{liveKillStreak}
                  </span>
                  <div className="h-0.5 w-16 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-amber-300 transition-all duration-100"
                      style={{ width: `${Math.min(100, (streakTimeLeft / 10) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
              {isOverdrive && !matchOver && (
                <span className="flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[9px] font-black tracking-[0.16em] text-slate-950 uppercase shadow">
                  <BoltIcon className="h-3 w-3" />
                  <span>Overdrive</span>
                </span>
              )}
            </div>

            {/* Top-Right Column: Single Non-Overlapping Button Row + Stacked MiniMap & Settings Popover */}
            <div className="pointer-events-auto relative flex flex-col items-end justify-self-end gap-2">
              <div className="flex shrink-0 items-center gap-1.5">
                <VoiceChatControl
                  snapshot={voiceSnapshot}
                  alignRight
                  compact
                  onToggleMic={() => void voiceChatRef.current?.toggleMic()}
                  onToggleDeafen={() => voiceChatRef.current?.toggleDeafen()}
                  onToggleMutePeer={(peerId) => voiceChatRef.current?.toggleMutePeer(peerId)}
                  onReportPeer={(peerId) => voiceChatRef.current?.reportPeer(peerId)}
                />
                <button
                  type="button"
                  onClick={() => void toggleFullscreenMode()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="aaa-hud-panel flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white transition hover:border-amber-300/60 active:scale-95"
                >
                  {isFullscreen ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-amber-300" aria-hidden="true">
                      <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                      <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                      <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                      <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-cyan-200" aria-hidden="true">
                      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="aaa-hud-panel flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white transition hover:border-amber-300/60 active:scale-95"
                >
                  {muted ? (
                    <VolumeOffIcon className="h-3.5 w-3.5 text-rose-400" />
                  ) : (
                    <VolumeOnIcon className="h-3.5 w-3.5 text-amber-300" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettingsMenu((s) => !s)}
                  aria-label="Settings"
                  className={
                    showSettingsMenu
                      ? 'aaa-hud-panel-active flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-amber-200 transition active:scale-95'
                      : 'aaa-hud-panel flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white transition hover:border-amber-300/60 active:scale-95'
                  }
                >
                  <SettingsIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsMenu(false);
                    handleReturnToMenu();
                  }}
                  aria-label="Exit to Lobby"
                  title="Exit to Lobby"
                  className="aaa-hud-panel flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border-rose-400/45 bg-rose-950/60 px-2 text-[10px] font-black tracking-wider text-rose-100 uppercase transition hover:bg-rose-600/60 active:scale-95 sm:px-2.5"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="h-3.5 w-3.5 shrink-0">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  <span className="hidden sm:inline">Lobby</span>
                </button>
              </div>

              {/* MiniMap stacked cleanly BELOW the button row (zero overlap!) */}
              <div className="pointer-events-none hidden md:block">
                <MiniMap getState={getMiniMapState} size={102} />
              </div>

              {/* Settings Popover anchored directly beneath the top-right button row */}
              {showSettingsMenu && (
                <div className="aaa-hud-panel absolute top-10 right-0 z-50 flex w-52 flex-col gap-2 rounded-2xl p-3 text-white shadow-2xl">
                  <div className="flex items-center justify-between text-[10px] font-black tracking-widest text-amber-200 uppercase">
                    <span>Coins</span>
                    <span className="flex items-center gap-1 font-mono text-amber-300">
                      <CoinIcon className="h-3.5 w-3.5" />
                      {profile.coins}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/12 bg-white/6 px-3 py-2 text-xs font-bold transition hover:bg-white/14"
                  >
                    <span>Audio</span>
                    <span className={muted ? 'text-rose-300' : 'text-amber-300'}>
                      {muted ? 'Muted' : 'On'}
                    </span>
                  </button>
                  <label className="flex flex-col gap-1 px-1 text-[10px] font-black tracking-wider text-amber-200 uppercase">
                    <span className="flex justify-between">
                      <span>Music</span>
                      <span className="font-mono text-white">{Math.round(musicVol * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(musicVol * 100)}
                      onChange={(e) => handleMusicVolChange(Number(e.target.value) / 100)}
                      className="h-1.5 w-full cursor-pointer accent-amber-400"
                    />
                  </label>
                  <label className="flex flex-col gap-1 px-1 text-[10px] font-black tracking-wider text-amber-200 uppercase">
                    <span className="flex justify-between">
                      <span>SFX</span>
                      <span className="font-mono text-white">{Math.round(sfxVol * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(sfxVol * 100)}
                      onChange={(e) => handleSfxVolChange(Number(e.target.value) / 100)}
                      className="h-1.5 w-full cursor-pointer accent-amber-400"
                    />
                  </label>
                  <div className="flex flex-col gap-1 px-1 text-[10px] font-black tracking-wider text-amber-200 uppercase">
                    <span>Graphics</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(['low', 'medium', 'high'] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => handleQualityChange(lvl)}
                          className={
                            quality === lvl
                              ? 'cursor-pointer rounded-md border border-amber-300/80 bg-amber-400 py-1 text-[9px] font-black text-slate-950 uppercase'
                              : 'cursor-pointer rounded-md border border-white/15 bg-white/8 py-1 text-[9px] font-bold text-slate-200 uppercase hover:bg-white/16'
                          }
                        >
                          {lvl === 'medium' ? 'Med' : lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleCameraShake}
                    className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/12 bg-white/6 px-3 py-2 text-xs font-bold transition hover:bg-white/14"
                  >
                    <span>Camera Shake</span>
                    <span className={cameraShakeEnabled ? 'text-amber-300' : 'text-slate-400'}>
                      {cameraShakeEnabled ? 'On' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !weatherAuto;
                      setWeatherAuto(next);
                      controllerRef.current?.setWeatherAutoCycle(next);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/12 bg-white/6 px-3 py-2 text-xs font-bold transition hover:bg-white/14"
                  >
                    <span>Weather Cycle</span>
                    <span className="text-amber-300">{weatherAuto ? 'Auto' : 'Locked'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsMenu(false);
                      handleReturnToMenu();
                    }}
                    className="w-full cursor-pointer rounded-xl border border-rose-400/50 bg-rose-600/80 py-2 text-xs font-black tracking-wider text-white uppercase shadow transition hover:bg-rose-500"
                  >
                    Exit to Lobby
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Respawn overlay (Deathmatch) OR Spectator Controls (Elimination) */}
          {!alive && !matchOver && matchRules === 'deathmatch' && (
            <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
              <div className="rounded-3xl border border-rose-300/70 bg-slate-950/75 px-7 py-4 text-center text-white shadow-2xl backdrop-blur-md">
                <div className="text-sm font-black tracking-widest text-rose-400 uppercase">
                  Destroyed!
                </div>
                <div className="mt-1 font-mono text-2xl font-black text-white">
                  Respawning in {respawnTimer.toFixed(1)}s
                </div>
              </div>
            </div>
          )}

          {!alive && !matchOver && matchRules === 'elimination' && (
            <div className="fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
              {gameMode === 'solo' && !reviveUsed && (
                <button
                  type="button"
                  disabled={adBusy}
                  onClick={handleRewardSecondChance}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-emerald-200 bg-gradient-to-r from-emerald-500 to-cyan-400 px-5 py-1.5 text-xs font-black tracking-widest text-slate-950 uppercase shadow-[0_0_24px_rgba(16,185,129,0.7)] transition hover:brightness-110 active:scale-95 disabled:opacity-50"
                >
                  <FilmIcon className="h-3.5 w-3.5" />
                  <span>{adBusy ? 'Loading Ad...' : 'Second Chance (Revive)'}</span>
                </button>
              )}
              <div className="rounded-full border border-rose-300/80 bg-rose-950/85 px-5 py-1.5 text-xs font-black tracking-widest text-rose-200 uppercase shadow-xl backdrop-blur-md">
                ELIMINATED!{playerRank ? ` — Rank #${playerRank}` : ''}
              </div>
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/40 bg-slate-900/80 px-3 py-2 text-white shadow-xl backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => controllerRef.current?.spectatePrev()}
                  className="cursor-pointer rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] font-black tracking-wider uppercase transition hover:bg-white/20"
                >
                  ◀ Prev
                </button>
                <div className="min-w-32 text-center">
                  <div className="text-[9px] font-bold tracking-widest text-sky-300 uppercase">
                    Spectating
                  </div>
                  <div className="truncate text-xs font-black text-white">
                    {spectatingName ?? 'Waiting...'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.spectateNext()}
                  className="cursor-pointer rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] font-black tracking-wider uppercase transition hover:bg-white/20"
                >
                  Next ▶
                </button>
              </div>
            </div>
          )}

          {/* Bottom-Center Status & Weapon Card (Exact Glassmorphism Style) */}
          {!matchOver && alive && (
            <div
              className={
                isTouchDevice
                  ? 'pointer-events-none fixed bottom-[164px] left-1/2 z-10 flex w-[min(320px,92vw)] -translate-x-1/2 flex-col items-center gap-1 sm:bottom-2.5 sm:w-[clamp(220px,36vw,300px)]'
                  : 'pointer-events-none fixed bottom-3.5 left-1/2 z-10 flex w-[min(360px,92vw)] -translate-x-1/2 flex-col items-center gap-1.5'
              }
              style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            >
              {(driftCharge > 0.05 || isBoosting) && (
                <div className="h-1.5 w-36 overflow-hidden rounded-full border border-white/30 bg-slate-900/70">
                  <div
                    className={
                      isBoosting
                        ? 'h-full w-full bg-gradient-to-r from-cyan-400 to-yellow-300'
                        : driftCharge >= 0.31
                          ? 'h-full bg-gradient-to-r from-sky-400 to-cyan-300'
                          : 'h-full bg-gradient-to-r from-amber-400 to-orange-500'
                    }
                    style={{ width: isBoosting ? '100%' : `${Math.round(driftCharge * 100)}%` }}
                  />
                </div>
              )}

              <div className="aaa-hud-panel flex w-full flex-col gap-1.5 rounded-xl p-2 text-white sm:gap-2 sm:p-2.5">
                {/* Top Row: HP label + 10-Block Segmented Health Bar + numeric HP */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black tracking-widest text-amber-200/85 uppercase">
                    HP
                  </span>
                  <div className="grid flex-1 grid-cols-10 gap-1">
                    {Array.from({ length: 10 }, (_, idx) => {
                      const threshold = (idx + 1) * 10;
                      const filled = hp >= threshold - 4;
                      const segColor =
                        hpPct > 55
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.5)]'
                          : hpPct > 28
                            ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.5)]'
                            : 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.55)]';
                      return (
                        <span
                          key={idx}
                          className={`h-2 rounded-[2px] transition-colors duration-100 ${
                            filled ? segColor : 'bg-white/10'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="font-mono text-[10px] font-black tabular-nums text-white sm:text-[11px]">
                    {Math.round(hp)}/{maxHp}
                  </span>
                </div>

                {/* Bottom Row: Tactical Active Weapon Box + Stealth HIDDEN Badge */}
                <div className="flex items-stretch gap-2">
                  {weapon ? (
                    <div
                      key={weaponPopKey}
                      className="animate-weapon-pop aaa-hud-panel-active flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 py-1.5"
                    >
                      <WeaponIcon type={weapon.type} className="h-7 w-7 shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-[10px] font-black tracking-wider text-amber-100 uppercase sm:text-[11px]">
                          {getWeaponDisplayName(weapon.type)}
                        </span>
                        <span className="font-mono text-[10px] font-bold tabular-nums text-amber-300/90">
                          {weapon.ammo < 0 ? 'AMMO: INF' : `AMMO: ${weapon.ammo}/${weapon.maxAmmo}`}
                        </span>
                      </div>
                    </div>
                  ) : shieldTimer > 0 ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-cyan-300/75 bg-cyan-950/75 px-2.5 py-1.5 shadow-[0_0_16px_rgba(34,211,238,0.28)]">
                      <WeaponIcon type="ice" className="h-7 w-7 shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-[10px] font-black tracking-wider text-cyan-100 uppercase">
                          SHIELD ACTIVE
                        </span>
                        <span className="font-mono text-[10px] font-bold tabular-nums text-cyan-200">
                          {shieldTimer.toFixed(1)}s LEFT
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-white/12 bg-black/40 px-2.5 py-1.5 text-white/65">
                      <CrateIcon className="h-6 w-6 shrink-0 text-amber-300/80" />
                      <div className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-[10px] font-black tracking-wider uppercase">
                          NO WEAPON
                        </span>
                        <span className="font-mono text-[9px] text-amber-200/75">
                          FIND ? BOX
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Square Stealth Status Badge */}
                  <div
                    className={
                      isHidden
                        ? 'flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-emerald-400/75 bg-emerald-950/70 px-1 py-1 text-emerald-200 shadow-[0_0_14px_rgba(52,211,153,0.35)]'
                        : 'flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-white/12 bg-black/40 px-1 py-1 text-white/35'
                    }
                  >
                    <LeafIcon className="h-4 w-4" />
                    <span className="text-[8px] font-black tracking-wider uppercase">
                      HIDDEN
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Mobile Touch Controls (Circular Translucent Glass Multi-Touch Layout) */}
          {isTouchDevice && !matchOver && alive && (
            <>
              {/* Bottom-Left: Smooth Round Virtual Analog Joystick */}
              <div
                className="fixed bottom-[clamp(0.65rem,2dvh,1.15rem)] left-[clamp(0.65rem,2vw,1.25rem)] z-20 touch-none"
                style={{
                  paddingBottom: 'env(safe-area-inset-bottom)',
                  paddingLeft: 'env(safe-area-inset-left)',
                  touchAction: 'none',
                }}
              >
                <VirtualJoystick
                  onChange={(steerAxis, throttleAxis) =>
                    controllerRef.current?.setTouchInput({ steerAxis, throttleAxis })
                  }
                />
              </div>

              {/* Bottom-Right: GAS + BRAKE + AUTO-GAS above, DRIFT bottom-left, large glowing cyan FIRE */}
              <div
                className="fixed right-[clamp(0.65rem,2vw,1.25rem)] bottom-[clamp(0.65rem,2dvh,1.15rem)] z-20 flex flex-col items-end gap-[clamp(0.45rem,1.4dvh,0.7rem)] touch-none"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingRight: 'env(safe-area-inset-right)' }}
              >
                <div className="flex items-center gap-[clamp(0.45rem,1.4vw,0.75rem)]">
                  <button
                    type="button"
                    onClick={() => setAutoGas((g) => !g)}
                    className={
                      autoGas
                        ? 'touch-target-min flex items-center justify-center rounded-full border border-amber-300/85 bg-amber-400/85 px-[clamp(0.65rem,1.6vw,0.95rem)] text-[var(--fs-2xs)] font-black tracking-wider text-slate-950 uppercase shadow backdrop-blur-md active:scale-95'
                        : 'touch-target-min flex items-center justify-center rounded-full border border-white/40 bg-slate-900/75 px-[clamp(0.65rem,1.6vw,0.95rem)] text-[var(--fs-2xs)] font-bold tracking-wider text-white/85 uppercase shadow backdrop-blur-md active:scale-95'
                    }
                  >
                    AUTO-GAS
                  </button>
                  <button
                    type="button"
                    {...bindTouch('brake')}
                    aria-label="Brake or Reverse"
                    className={
                      activeTouches.brake
                        ? 'flex h-[var(--touch-btn-sm)] w-[var(--touch-btn-sm)] scale-95 touch-none items-center justify-center rounded-full border-2 border-rose-200 bg-rose-500/75 text-[var(--fs-2xs)] font-black tracking-wider text-white uppercase shadow-[0_0_18px_rgba(244,63,94,0.7)] backdrop-blur-md'
                        : 'flex h-[var(--touch-btn-sm)] w-[var(--touch-btn-sm)] touch-none items-center justify-center rounded-full border-2 border-rose-300/80 bg-rose-500/45 text-[var(--fs-2xs)] font-black tracking-wider text-rose-100 uppercase shadow-lg backdrop-blur-md'
                    }
                  >
                    BRAKE
                  </button>
                  <button
                    type="button"
                    {...bindTouch('gas')}
                    className={
                      activeTouches.gas
                        ? 'flex h-[var(--touch-btn-md)] w-[var(--touch-btn-md)] scale-95 touch-none items-center justify-center rounded-full border-2 border-amber-200 bg-amber-400/80 text-[var(--fs-xs)] font-black tracking-wider text-slate-950 uppercase shadow-[0_0_20px_rgba(251,191,36,0.75)] backdrop-blur-md'
                        : 'flex h-[var(--touch-btn-md)] w-[var(--touch-btn-md)] touch-none items-center justify-center rounded-full border-2 border-amber-300/85 bg-amber-500/50 text-[var(--fs-xs)] font-black tracking-wider text-amber-100 uppercase shadow-lg backdrop-blur-md'
                    }
                  >
                    GAS
                  </button>
                </div>
                <div className="flex items-end gap-[clamp(0.55rem,1.6vw,0.85rem)]">
                  <button
                    type="button"
                    {...bindTouch('drift')}
                    className={
                      activeTouches.drift
                        ? 'flex h-[var(--touch-btn-md)] w-[var(--touch-btn-md)] scale-95 touch-none flex-col items-center justify-center gap-0.5 rounded-full border-2 border-sky-200 bg-sky-500/70 text-[var(--fs-2xs)] font-black tracking-wider text-white uppercase shadow-[0_0_18px_rgba(56,189,248,0.7)] backdrop-blur-md'
                        : 'flex h-[var(--touch-btn-md)] w-[var(--touch-btn-md)] touch-none flex-col items-center justify-center gap-0.5 rounded-full border-2 border-white/50 bg-slate-900/70 text-[var(--fs-2xs)] font-black tracking-wider text-white uppercase shadow-xl backdrop-blur-md'
                    }
                  >
                    <FlameIcon className="h-[clamp(1rem,2.6vmin,1.3rem)] w-[clamp(1rem,2.6vmin,1.3rem)] text-sky-200" />
                    <span>BOOST</span>
                  </button>
                  <button
                    type="button"
                    {...bindTouch('fire')}
                    className={
                      activeTouches.fire
                        ? 'relative flex h-[var(--touch-btn-lg)] w-[var(--touch-btn-lg)] scale-95 touch-none flex-col items-center justify-center gap-0.5 rounded-full border-2 border-cyan-100 bg-cyan-400/85 text-slate-950 shadow-[0_0_28px_rgba(34,211,238,0.9)] backdrop-blur-md'
                        : 'relative flex h-[var(--touch-btn-lg)] w-[var(--touch-btn-lg)] touch-none flex-col items-center justify-center gap-0.5 rounded-full border-2 border-cyan-300/95 bg-cyan-500/50 text-white shadow-[0_0_24px_rgba(34,211,238,0.65)] backdrop-blur-md'
                    }
                  >
                    {weapon ? (
                      <span className="absolute -top-2 right-0 rounded-full border border-cyan-200/70 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[9px] font-black text-cyan-200 shadow">
                        {weapon.ammo < 0 ? 'INF' : `x${weapon.ammo}`}
                      </span>
                    ) : null}
                    {weapon ? (
                      <WeaponIcon type={weapon.type} className="h-[clamp(1.5rem,4vmin,2rem)] w-[clamp(1.5rem,4vmin,2rem)]" />
                    ) : (
                      <BlastIcon className="h-[clamp(1.5rem,4vmin,2rem)] w-[clamp(1.5rem,4vmin,2rem)]" />
                    )}
                    <span className="text-[var(--fs-2xs)] font-black tracking-widest uppercase">
                      FIRE
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Desktop / Laptop Keyboard Controls Strip (hidden on touch/mobile) */}
          {!isTouchDevice && !matchOver && alive && (
            <div className="pointer-events-none fixed bottom-3.5 left-3.5 z-20 hidden items-end gap-3 rounded-2xl border border-white/20 bg-slate-950/75 px-3.5 py-2.5 text-white shadow-xl backdrop-blur-md md:flex">
              {/* WASD Cluster */}
              <div className="flex flex-col items-center gap-1">
                <kbd className="flex h-5 w-5 items-center justify-center rounded border border-white/30 border-b-2 border-b-slate-500 bg-slate-800 font-mono text-[9px] font-black text-white">
                  W
                </kbd>
                <div className="flex gap-1">
                  <kbd className="flex h-5 w-5 items-center justify-center rounded border border-white/30 border-b-2 border-b-slate-500 bg-slate-800 font-mono text-[9px] font-black text-white">
                    A
                  </kbd>
                  <kbd className="flex h-5 w-5 items-center justify-center rounded border border-white/30 border-b-2 border-b-slate-500 bg-slate-800 font-mono text-[9px] font-black text-white">
                    S
                  </kbd>
                  <kbd className="flex h-5 w-5 items-center justify-center rounded border border-white/30 border-b-2 border-b-slate-500 bg-slate-800 font-mono text-[9px] font-black text-white">
                    D
                  </kbd>
                </div>
                <span className="text-[8px] font-bold tracking-wider text-white/60 uppercase">
                  Drive
                </span>
              </div>

              {/* SPACE Drift */}
              <div className="flex flex-col items-center gap-1 border-l border-white/10 pl-3">
                <kbd className="flex h-5 w-14 items-center justify-center rounded border border-amber-200/75 border-b-2 border-b-amber-700 bg-amber-400 font-mono text-[9px] font-black tracking-wider text-slate-950">
                  SPACE
                </kbd>
                <span className="text-[8px] font-bold tracking-wider text-amber-200/80 uppercase">
                  Drift
                </span>
              </div>

              {/* F + Right-Click Fire */}
              <div className="flex flex-col items-center gap-1 border-l border-white/10 pl-3">
                <div className="flex items-center gap-1">
                  <kbd className="flex h-5 w-5 items-center justify-center rounded border border-cyan-200/75 border-b-2 border-b-cyan-800 bg-cyan-400 font-mono text-[9px] font-black text-slate-950">
                    F
                  </kbd>
                  <span className="flex h-5 w-4 items-center justify-center rounded border border-white/25 bg-slate-800">
                    <svg viewBox="0 0 20 26" className="h-3.5 w-3" fill="none">
                      <rect
                        x="2"
                        y="2"
                        width="16"
                        height="22"
                        rx="7"
                        stroke="rgba(255,255,255,0.65)"
                        strokeWidth="2"
                      />
                      <path d="M17 9C17 5.134 13.866 2 10 2V11H17V9Z" fill="#22d3ee" />
                      <line x1="10" y1="2" x2="10" y2="11" stroke="rgba(255,255,255,0.75)" strokeWidth="1.5" />
                      <line x1="3" y1="11" x2="17" y2="11" stroke="rgba(255,255,255,0.55)" strokeWidth="1.5" />
                    </svg>
                  </span>
                </div>
                <span className="text-[8px] font-bold tracking-wider text-cyan-200/80 uppercase">
                  Fire
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================== PLAY WITH FRIENDS (4-DIGIT ROOM) ===================== */}
      {showFriendsModal && screen === 'menu' && (
        <PrivateRoomModal
          roomCode={roomCode}
          isHost={roomIsHost}
          players={roomPlayers}
          matchRules={matchRules}
          initialJoinCode={inviteJoinCode}
          errorMessage={roomError}
          onChangeMatchRules={handleChangeMatchRules}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onStartMatch={handleStartPrivateMatch}
          onLeaveRoom={handleLeaveRoom}
          onClose={() => setShowFriendsModal(false)}
        />
      )}

      {/* ===================== 7-DAY DAILY STREAK REWARD MODAL ===================== */}
      {showDailyModal && screen === 'menu' && (
        <DailyRewardModal
          status={dailyStatus}
          onClaim={handleClaimDailyReward}
          onClose={() => setShowDailyModal(false)}
        />
      )}

      {/* ===================== GLOBAL LEADERBOARD MODAL ===================== */}
      {showLeaderboard && screen === 'menu' && (
        <LeaderboardModal
          profile={profile}
          onClose={() => setShowLeaderboard(false)}
        />
      )}

      {/* ===================== ARMORY & GARAGE MODAL ===================== */}
      {garageTab && screen === 'menu' && (
        <GarageModal
          initialTab={garageTab}
          profile={profile}
          onClose={() => setGarageTab(null)}
          onPurchaseVehicle={handlePurchaseVehicle}
          onSelectVehicle={handleSelectVehicle}
          onUpgradeStat={handleUpgradeStat}
          onSelectTopper={handleSelectTopper}
          onPurchaseSkin={handlePurchaseSkin}
          onSelectSkin={handleSelectSkin}
          onPurchaseTrail={handlePurchaseTrail}
          onSelectTrail={handleSelectTrail}
        />
      )}

      {/* ===================== MATCH OVER OVERLAY ===================== */}
      {screen !== 'playing' && <FunPanel />}

      {matchOver && screen === 'playing' && (
        <div
          className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-end p-3 sm:items-end sm:justify-center sm:p-5"
          style={{
            paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
            paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
            paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
          }}
        >
          {/* Slow-Mo Winning Moment Replay Bar (top-left, unobstructed 3D viewport!) */}
          {replayActive && (
            <div className="pointer-events-auto fixed top-3 left-3 z-30 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300/65 bg-slate-950/82 px-3 py-2 text-white shadow-[0_8px_28px_rgba(0,0,0,0.6)] backdrop-blur-md">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black tracking-widest text-amber-200 uppercase">
                    Replay · {replaySpeed}x
                  </span>
                  <span className="max-w-[7rem] truncate rounded bg-white/10 px-1.5 py-0.5 text-[8px] font-bold text-slate-200 uppercase">
                    {matchOver.winnerName}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Scrub replay progress"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    controllerRef.current?.scrubReplay(p);
                    setReplayProgress(p);
                  }}
                  className="h-1.5 w-32 cursor-pointer overflow-hidden rounded-full bg-white/18 sm:w-36"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-200 transition-all duration-75"
                    style={{ width: `${Math.round(replayProgress * 100)}%` }}
                  />
                </button>
              </div>
              <div className="flex items-center gap-1">
                {([0.25, 0.35, 0.5] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => {
                      setReplaySpeed(sp);
                      controllerRef.current?.setReplaySpeed(sp);
                    }}
                    className={
                      replaySpeed === sp
                        ? 'cursor-pointer rounded-md bg-amber-400 px-1.5 py-0.5 font-mono text-[8px] font-black text-slate-950'
                        : 'cursor-pointer rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[8px] font-bold text-white/75 hover:bg-white/20'
                    }
                  >
                    {sp}x
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const p = controllerRef.current?.toggleReplayPause() ?? false;
                  setReplayPaused(p);
                }}
                className="cursor-pointer rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-[9px] font-black uppercase hover:bg-white/20"
              >
                {replayPaused ? 'Play' : 'Pause'}
              </button>
              <button
                type="button"
                aria-label="Restart replay"
                onClick={() => {
                  controllerRef.current?.restartReplay();
                  setReplayPaused(false);
                }}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-amber-300/40 bg-amber-500/20 text-amber-200 hover:bg-amber-500/35"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
            </div>
          )}

          <div className="pointer-events-auto flex max-h-[54dvh] w-full flex-col items-center gap-3 overflow-y-auto rounded-[var(--ui-radius)] border border-white/35 bg-slate-950/82 p-4 text-white shadow-2xl backdrop-blur-md sm:max-h-[88dvh] sm:w-[min(92vw,22.5rem)] sm:p-5">
            <div className="text-xs font-black tracking-widest text-amber-300 uppercase">
              Match Over · {getMapById(activeMapId).name}
            </div>
            {lastMatchStats?.isNewBest && (
              <div className="animate-weapon-pop rounded-full border border-amber-300 bg-amber-400/25 px-3 py-0.5 text-[10px] font-black tracking-widest text-amber-200 uppercase">
                New Personal Best!
              </div>
            )}
            <div className="text-center">
              <div className="flex items-center justify-center gap-2 text-2xl font-black">
                {matchOver.winnerIsPlayer && <TrophyIcon className="h-6 w-6 text-amber-300" />}
                <span>
                  {matchOver.mode === 'elimination'
                    ? matchOver.winnerIsPlayer
                      ? 'VICTORY! LAST KART STANDING'
                      : `Winner: ${matchOver.winnerName}`
                    : matchOver.winnerIsPlayer
                      ? 'Victory!'
                      : `${matchOver.winnerName} Wins!`}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-center gap-2 text-sm font-semibold text-cyan-200">
                <span>
                  {matchOver.mode === 'crownrush'
                    ? `${matchOver.winnerPoints ?? 0}/60 PTS · ${matchOver.winnerKills} KOs`
                    : `${matchOver.winnerKills} ${matchOver.winnerKills === 1 ? 'Kill' : 'Kills'}`}
                </span>
                <span className="text-white/30">·</span>
                <span className="flex items-center gap-1 text-amber-300">
                  <span>+{matchCoinsEarned}</span>
                  <CoinIcon className="h-4 w-4" />
                </span>
              </div>
              {lastMatchStats && (
                <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[10px]">
                  <div className="flex flex-col">
                    <span className="text-white/50 uppercase">Kills</span>
                    <span className="font-mono text-xs font-black text-cyan-200">
                      {lastMatchStats.kills}
                    </span>
                  </div>
                  <div className="flex flex-col border-x border-white/10">
                    <span className="text-white/50 uppercase">Deaths</span>
                    <span className="font-mono text-xs font-black text-rose-300">
                      {lastMatchStats.deaths}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-white/50 uppercase">Score</span>
                    <span className="font-mono text-xs font-black text-amber-300">
                      {lastMatchStats.score}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex w-full flex-col gap-1.5 rounded-2xl bg-white/5 p-3">
              {matchOver.standings.slice(0, 5).map((entry, idx) => (
                <div
                  key={entry.id}
                  className={
                    entry.isPlayer
                      ? 'flex items-center justify-between rounded-lg bg-cyan-500/30 px-2.5 py-1.5 text-xs font-bold text-cyan-100 ring-1 ring-cyan-300/60'
                      : 'flex items-center justify-between rounded-lg px-2.5 py-1 text-xs text-white/90'
                  }
                >
                  <div className="flex items-center gap-2">
                    <span className="w-4 font-mono text-white/60">#{idx + 1}</span>
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-white/40"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span>{entry.name}</span>
                  </div>
                  <span className="font-mono font-bold text-amber-300">
                    {matchOver.mode === 'crownrush' ? `${entry.points ?? 0} PTS` : entry.kills}
                  </span>
                </div>
              ))}
            </div>

            {matchCoinsEarned > 0 && !coinsDoubled && (
              <button
                type="button"
                disabled={adBusy}
                onClick={handleRewardDoubleCoins}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-amber-200/85 bg-gradient-to-r from-amber-500 to-yellow-400 py-2.5 text-xs font-black tracking-widest text-slate-950 uppercase shadow-lg transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
              >
                <FilmIcon className="h-4 w-4" />
                <span>{adBusy ? 'Loading Ad...' : `2x Coins (Watch Ad) +${matchCoinsEarned}`}</span>
              </button>
            )}

            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={handlePlayAgain}
                className="flex-1 cursor-pointer rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 py-3 text-sm font-black tracking-wider text-slate-950 uppercase shadow-lg transition hover:brightness-110 active:scale-[0.98]"
              >
                Rematch
              </button>
              <button
                type="button"
                onClick={() => {
                  const arenaLabel = getMapById(activeMapId).name;
                  const modeLabel =
                    matchRules === 'team4v4'
                      ? '4v4 Team'
                      : matchRules === 'elimination'
                        ? 'Elimination'
                        : matchRules === 'grandprix'
                          ? 'Grand Prix'
                          : matchRules === 'crownrush'
                            ? 'Crown Rush'
                            : 'Deathmatch';
                  const inviteUrl = roomCode
                    ? `${window.location.origin}/?room=${roomCode}`
                    : window.location.origin;
                  void shareVictoryCard({
                    playerName: profile.name || 'Racer',
                    modeLabel,
                    arenaLabel,
                    kills: lastMatchStats?.kills ?? 0,
                    deaths: lastMatchStats?.deaths ?? 0,
                    score: lastMatchStats?.score ?? 0,
                    won: matchOver.winnerIsPlayer,
                    inviteUrl,
                  }).then((result) => {
                    setShareToast(
                      result === 'shared'
                        ? 'Shared match card'
                        : 'Card saved & link copied'
                    );
                    window.setTimeout(() => setShareToast(null), 2200);
                  });
                }}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-cyan-300/60 bg-cyan-500/20 px-4 py-3 text-xs font-black tracking-wider text-cyan-100 uppercase transition hover:bg-cyan-500/30"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98" />
                </svg>
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="cursor-pointer rounded-2xl border border-white/25 bg-white/10 px-3 py-3 text-xs font-bold text-white uppercase transition hover:bg-white/20"
              >
                Lobby
              </button>
            </div>
            {shareToast && (
              <div className="text-center text-[11px] font-bold tracking-wide text-emerald-300 uppercase">
                {shareToast}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== NEW COMBAT VEHICLE UNLOCKED PROMPT ===================== */}
      {unlockedVehicleBanner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setUnlockedVehicleBanner(null)}
        >
          <div
            className="flex w-[min(92vw,24rem)] flex-col items-center gap-3 rounded-2xl border-2 border-amber-300/80 bg-slate-950/95 p-5 text-center text-white shadow-[0_0_48px_rgba(250,204,21,0.35)]"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="rounded-full border border-amber-300/60 bg-amber-500/20 px-3 py-0.5 text-[10px] font-black tracking-widest text-amber-200 uppercase">
              New Combat Vehicle Unlocked
            </span>
            <h2 className="text-2xl font-black tracking-wider text-white uppercase">
              {unlockedVehicleBanner.name}
            </h2>
            <p className="text-xs text-slate-300">{unlockedVehicleBanner.subtitle}</p>
            <div className="grid w-full grid-cols-3 gap-2 text-[11px] font-bold">
              <div className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5">
                <div className="text-[9px] text-slate-400">SPD</div>
                <div className="font-mono text-cyan-300">+{unlockedVehicleBanner.speedBonusPct}%</div>
              </div>
              <div className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5">
                <div className="text-[9px] text-slate-400">BOOST</div>
                <div className="font-mono text-amber-300">+{unlockedVehicleBanner.boostBonusPct}%</div>
              </div>
              <div className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5">
                <div className="text-[9px] text-slate-400">HULL</div>
                <div className="font-mono text-emerald-300">+{unlockedVehicleBanner.hullBonus} HP</div>
              </div>
            </div>
            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => {
                  handleSelectVehicle(unlockedVehicleBanner);
                  setUnlockedVehicleBanner(null);
                }}
                className="flex-1 cursor-pointer rounded-xl bg-amber-400 py-2.5 text-xs font-black tracking-widest text-slate-950 uppercase transition hover:brightness-110"
              >
                Equip Now
              </button>
              <button
                type="button"
                onClick={() => setUnlockedVehicleBanner(null)}
                className="cursor-pointer rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white uppercase hover:bg-white/20"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
