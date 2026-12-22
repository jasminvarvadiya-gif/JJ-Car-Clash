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
} from './game/scene';
import { MAX_PLAYERS, type LobbySnapshot } from './game/botManager';
import type { WeaponState } from './game/weapons';
import {
  DRIVER_TOPPERS,
  KART_SKINS,
  getSkinById,
  loadPlayerProfile,
  savePlayerProfile,
  type KartSkin,
  type PlayerProfile,
  type TopperId,
} from './game/skins';
import { MiniMap, type MiniMapState } from './components/MiniMap';
import { WeaponIcon, getWeaponDisplayName } from './components/WeaponIcon';
import {
  BlastIcon,
  BoltIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CoinIcon,
  CrateIcon,
  FilmIcon,
  KartMiniIcon,
  LeafIcon,
  PlusIcon,
  RotateDeviceIcon,
  SettingsIcon,
  TopperIcon,
  TrophyIcon,
  VolumeOffIcon,
  VolumeOnIcon,
  WarningIcon,
  WeatherIcon,
  WifiIcon,
} from './components/Icons';
import type { WeatherType } from './game/weather';
import { PrivateRoomModal } from './components/PrivateRoomModal';
import { LoadingScreen } from './components/LoadingScreen';
import { trackAnalyticsJoin } from './game/analyticsClient';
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
    case 'rocket':
      return {
        card: 'border-orange-300/80 bg-orange-950/70 shadow-[0_0_20px_rgba(249,115,22,0.45)]',
        box: 'bg-orange-500/30 ring-orange-300/85',
        label: 'text-orange-200',
        pill: 'border-orange-200/85 bg-gradient-to-r from-orange-500 to-amber-400 text-slate-950',
      };
    case 'mg':
      return {
        card: 'border-amber-300/80 bg-amber-950/70 shadow-[0_0_20px_rgba(251,191,36,0.4)]',
        box: 'bg-amber-400/25 ring-amber-300/80',
        label: 'text-amber-200',
        pill: 'border-amber-200/85 bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950',
      };
    case 'mine':
      return {
        card: 'border-rose-300/80 bg-rose-950/70 shadow-[0_0_20px_rgba(244,63,94,0.42)]',
        box: 'bg-rose-500/30 ring-rose-300/80',
        label: 'text-rose-200',
        pill: 'border-rose-200/85 bg-gradient-to-r from-rose-500 to-red-400 text-white',
      };
    case 'shield':
      return {
        card: 'border-cyan-300/85 bg-cyan-950/75 shadow-[0_0_22px_rgba(34,211,238,0.5)]',
        box: 'bg-cyan-500/30 ring-cyan-200/90',
        label: 'text-cyan-100',
        pill: 'border-cyan-200/90 bg-gradient-to-r from-cyan-400 to-sky-300 text-slate-950',
      };
    case 'homing':
      return {
        card: 'border-fuchsia-300/85 bg-fuchsia-950/75 shadow-[0_0_22px_rgba(217,70,239,0.5)]',
        box: 'bg-fuchsia-500/30 ring-fuchsia-200/85',
        label: 'text-fuchsia-200',
        pill: 'border-fuchsia-200/90 bg-gradient-to-r from-fuchsia-400 to-pink-400 text-slate-950',
      };
    case 'emp':
      return {
        card: 'border-sky-300/85 bg-sky-950/75 shadow-[0_0_22px_rgba(56,189,248,0.5)]',
        box: 'bg-sky-400/30 ring-sky-200/90',
        label: 'text-sky-100',
        pill: 'border-sky-100/90 bg-gradient-to-r from-sky-400 to-cyan-300 text-slate-950',
      };
    case 'disc':
      return {
        card: 'border-yellow-300/85 bg-orange-950/75 shadow-[0_0_22px_rgba(250,204,21,0.48)]',
        box: 'bg-amber-500/30 ring-yellow-200/90',
        label: 'text-yellow-200',
        pill: 'border-yellow-200/90 bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950',
      };
    case 'spread':
      return {
        card: 'border-red-300/85 bg-red-950/75 shadow-[0_0_22px_rgba(239,68,68,0.48)]',
        box: 'bg-red-500/30 ring-rose-200/85',
        label: 'text-rose-200',
        pill: 'border-rose-200/85 bg-gradient-to-r from-red-500 to-orange-400 text-white',
      };
  }
}

function tryLockLandscape(): void {
  if (typeof window === 'undefined') return;
  try {
    const orient = screen.orientation as unknown as {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient?.lock) {
      void orient.lock('landscape').catch(() => {
        // Browsers like iOS Safari or non-fullscreen tabs ignore orientation lock safely
      });
    }
  } catch {
    // Ignore unsupported browsers
  }
}

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ArenaSceneController | null>(null);
  const profileRef = useRef<PlayerProfile>(loadPlayerProfile());

  const [screen, setScreen] = useState<'menu' | 'playing'>('menu');
  const [isLoading, setIsLoading] = useState(true);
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
  const [activeWeather, setActiveWeather] = useState<WeatherType>('MORNING');
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomIsHost, setRoomIsHost] = useState(false);
  const [roomPlayers, setRoomPlayers] = useState<RoomPlayer[]>([]);
  const roomManagerRef = useRef<PrivateRoomManager | null>(null);
  const localRoomIdRef = useRef<string>(
    `player-${Math.random().toString(36).slice(2, 9)}`
  );
  const [profile, setProfile] = useState<PlayerProfile>(() => profileRef.current);
  const [muted, setMuted] = useState(() => profileRef.current.muted);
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
  const [streakBanner, setStreakBanner] = useState<{ id: number; label: string; streak: number } | null>(null);
  const [damageNumbers, setDamageNumbers] = useState<DamageNumberEvent[]>([]);
  const [overheadTags, setOverheadTags] = useState<KartOverheadTag[]>([]);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [impactFlash, setImpactFlash] = useState(0);
  const [killToast, setKillToast] = useState<{ id: number; text: string } | null>(null);
  const [healToast, setHealToast] = useState<{ id: number; text: string } | null>(null);
  const [pickupToast, setPickupToast] = useState<{ id: number; type: WeaponState['type']; label: string } | null>(null);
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

        setKillToast({ id: Date.now(), text: `+1 KILL vs ${victimName} (+${COINS_PER_KILL})` });
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setKillToast(null), 1500);
      },
      onWeaponPickup: (picked) => {
        setWeaponPopKey((k) => k + 1);
        setPickupToast({
          id: Date.now(),
          type: picked.type,
          label: getWeaponDisplayName(picked.type),
        });
        if (pickupToastTimerRef.current) window.clearTimeout(pickupToastTimerRef.current);
        pickupToastTimerRef.current = window.setTimeout(() => setPickupToast(null), 1250);
      },
      onKillStreak: (streak, label) => {
        setStreakBanner({ id: Date.now(), streak, label });
        if (streakTimerRef.current) window.clearTimeout(streakTimerRef.current);
        streakTimerRef.current = window.setTimeout(() => setStreakBanner(null), 1900);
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
      onMatchOver: (summary) => {
        setMatchOver(summary);
        if (summary?.winnerIsPlayer) {
          matchCoinsRef.current += COINS_WIN_BONUS;
          setMatchCoinsEarned(matchCoinsRef.current);
          updateProfile((p) => ({ ...p, coins: p.coins + COINS_WIN_BONUS }));
        }
      },
      onPlayerTelemetry: (data) => {
        setDriftCharge(data.driftCharge);
        setIsBoosting(data.isBoosting);
        setHp(data.hp);
        setMaxHp(data.maxHp);
        setAlive(data.alive);
        setRespawnTimer(data.respawnTimer);
        setWeapon(data.weapon);
        setTimeRemaining(data.timeRemaining);
        setIsHidden(data.isHidden);
        setShieldTimer(data.shieldTimer);
        setIsOverdrive(data.isOverdrive);
        setAliveCount(data.aliveCount);
        setTotalCount(data.totalCount);
        setPlayerRank(data.playerRank);
        setSpectatingName(data.spectatingName);
        setZoneShrinking(data.zoneShrinking);
        setOutsideZone(data.outsideZone);
        setActiveWeather(data.weather);
      },
    });
    controllerRef.current = controller;
    setLoadProgress(100);
    setLoadStatus('Ready!');

    // Fade out immediately after the first 3D frame paints (never block on network/SDK!)
    const finishTimer = window.setTimeout(() => {
      setIsLoading(false);
      notifyLoadingStop();
    }, 180);

    // Initialize CrazyGames SDK v3 & probe Colyseus online server health in background
    void initCrazyGames();
    void checkServerHealth(getDefaultServerUrl()).then((ok) => {
      setConnectionStatus(ok ? 'online' : 'offline');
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

    const roomManager = new PrivateRoomManager({
      onPlayersChange: (players) => {
        setRoomPlayers(players);
        controllerRef.current?.syncRoomPlayers(players, localRoomIdRef.current);
      },
      onRulesChange: (rules) => {
        setMatchRules(rules);
        controllerRef.current?.setMatchRules(rules);
      },
      onMatchStart: (rules) => {
        setMatchRules(rules);
        controllerRef.current?.setMatchRules(rules);
        setShowFriendsModal(false);
        setGameMode('private');
        controllerRef.current?.setGameMode('private');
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
    });
    roomManagerRef.current = roomManager;

    return () => {
      window.clearTimeout(finishTimer);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (healToastTimerRef.current) window.clearTimeout(healToastTimerRef.current);
      if (pickupToastTimerRef.current) window.clearTimeout(pickupToastTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (healFlashTimerRef.current) window.clearTimeout(healFlashTimerRef.current);
      if (impactFlashTimerRef.current) window.clearTimeout(impactFlashTimerRef.current);
      if (streakTimerRef.current) window.clearTimeout(streakTimerRef.current);
      if (overdriveBannerTimerRef.current) window.clearTimeout(overdriveBannerTimerRef.current);
      roomManager.dispose();
      roomManagerRef.current = null;
      controllerRef.current = null;
      controller.dispose();
    };
  }, [updateProfile]);

  // Keep touch auto-gas synced when playing on touch devices
  useEffect(() => {
    if (!isTouchDevice) return;
    controllerRef.current?.setTouchInput({ gas: screen === 'playing' && !matchOver && autoGas });
  }, [isTouchDevice, screen, matchOver, autoGas]);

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

  const handleChangeMatchRules = (rules: MatchRules) => {
    setMatchRules(rules);
    controllerRef.current?.setMatchRules(rules);
    roomManagerRef.current?.setMatchRules(rules);
  };

  const handlePlay = () => {
    tryLockLandscape();
    const safeName = profile.name.trim() || 'You';
    const skin = getSkinById(profile.selectedSkinId);
    updateProfile((p) => ({ ...p, name: safeName }));
    roomManagerRef.current?.leaveRoom();
    setRoomCode(null);
    setRoomIsHost(false);
    setGameMode('solo');
    controllerRef.current?.setGameMode('solo');
    controllerRef.current?.setMatchRules(matchRules);
    controllerRef.current?.setPlayerAppearance(safeName, skin, profile.selectedTopperId);
    matchCoinsRef.current = 0;
    setMatchCoinsEarned(0);
    setReviveUsed(false);
    setCoinsDoubled(false);
    setScreen('playing');
    controllerRef.current?.startMatch();
    void trackAnalyticsJoin({
      playerName: safeName,
      mode: 'quick',
      weather: activeWeather,
    });
  };

  const handleOpenFriends = () => {
    setShowFriendsModal(true);
  };

  const handleCreateRoom = () => {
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

  const handleStartPrivateMatch = () => {
    tryLockLandscape();
    roomManagerRef.current?.startMatch();
  };

  const handleLeaveRoom = () => {
    roomManagerRef.current?.leaveRoom();
    setRoomCode(null);
    setRoomIsHost(false);
    setShowFriendsModal(false);
    setGameMode('solo');
    controllerRef.current?.setGameMode('solo');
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

  const handleRewardFreeCoins = () => {
    if (adBusy) return;
    showRewardedAd(() => {
      updateProfile((p) => ({ ...p, coins: p.coins + 100 }));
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
    controllerRef.current?.returnToMenu();
  };

  const handleToggleMute = () => {
    const nextMuted = controllerRef.current?.toggleMute();
    if (typeof nextMuted === 'boolean') setMuted(nextMuted);
  };

  const bindTouch = (key: 'left' | 'right' | 'gas' | 'drift' | 'fire') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      controllerRef.current?.setTouchInput({ [key]: true });
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      controllerRef.current?.setTouchInput({ [key]: false });
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      controllerRef.current?.setTouchInput({ [key]: false });
    },
    onPointerLeave: () => {
      controllerRef.current?.setTouchInput({ [key]: false });
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));

  const timerUrgent = timeRemaining <= 30 && !matchOver && screen === 'playing';
  const equippedSkin = getSkinById(profile.selectedSkinId);

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-sky-300 select-none touch-none">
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

      {/* Non-blocking portrait-orientation prompt on narrow portrait screens during gameplay */}
      {screen === 'playing' && (
        <div className="pointer-events-none fixed top-12 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/40 bg-slate-950/75 px-3 py-1 text-[9px] font-bold tracking-wider text-sky-100 uppercase shadow-lg backdrop-blur-md max-sm:portrait:flex">
          <RotateDeviceIcon className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span>Rotate for best play</span>
        </div>
      )}

      {/* Radial white/orange impact flash on heavy hits & explosions */}
      {impactFlash > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-100"
          style={{
            background: `radial-gradient(circle at center, rgba(255,255,255,${impactFlash * 0.48}) 0%, rgba(249,115,22,${impactFlash * 0.42}) 48%, rgba(234,88,12,${impactFlash * 0.25}) 100%)`,
          }}
        />
      )}

      {/* Floating 3D-to-2D Kart Overhead Tags: YOU (100 HP) + slim enemy HP bars */}
      {screen === 'playing' && !matchOver && overheadTags.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {overheadTags.map((tag) => {
            const pct = Math.max(0, Math.min(100, (tag.hp / tag.maxHp) * 100));
            const barCol =
              pct > 55 ? 'bg-emerald-400' : pct > 28 ? 'bg-amber-400' : 'bg-rose-500';
            if (tag.isPlayer) {
              return (
                <div
                  key={tag.id}
                  style={{ left: tag.x, top: tag.y }}
                  className="absolute -translate-x-1/2 -translate-y-full rounded-full border border-white/35 bg-slate-950/70 px-2.5 py-0.5 font-mono text-[10px] font-black tracking-wide text-white shadow-lg backdrop-blur-sm"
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
      {screen === 'playing' && damageNumbers.length > 0 && (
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

      {/* Kill Streak Announcer Banner */}
      {streakBanner && screen === 'playing' && (
        <div
          key={streakBanner.id}
          className="animate-banner-pop pointer-events-none fixed top-28 left-1/2 z-30"
        >
          <div className="rounded-2xl border-2 border-yellow-200/90 bg-gradient-to-r from-orange-500 via-amber-400 to-rose-500 px-7 py-2 text-2xl font-black tracking-widest text-slate-950 uppercase shadow-[0_0_32px_rgba(250,204,21,0.8)]">
            {streakBanner.label}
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

      {/* ===================== UNIFIED PRE-MATCH MENU ===================== */}
      {screen === 'menu' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between gap-4 overflow-y-auto p-4 sm:p-6 lg:flex-row lg:items-center">
          {/* Left/Center Column: Quick Start */}
          <div className="pointer-events-auto flex w-full max-w-xs flex-col gap-3.5 rounded-3xl border border-white/55 bg-slate-900/60 p-5 text-white shadow-2xl backdrop-blur-md lg:ml-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-xs font-black text-amber-300 ring-1 ring-amber-300/60">
                <CoinIcon className="h-3.5 w-3.5" />
                <span className="font-mono">{profile.coins}</span>
              </div>
              <span
                className={
                  connectionStatus === 'online'
                    ? 'flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-200 uppercase ring-1 ring-emerald-400/50'
                    : connectionStatus === 'connecting'
                      ? 'flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-200 uppercase ring-1 ring-amber-400/50'
                      : 'flex items-center gap-1.5 rounded-full bg-slate-800/75 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-300 uppercase ring-1 ring-white/25'
                }
              >
                <span
                  className={
                    connectionStatus === 'online'
                      ? 'h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                      : connectionStatus === 'connecting'
                        ? 'h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400'
                        : 'h-1.5 w-1.5 rounded-full bg-slate-400'
                  }
                />
                <span>
                  {connectionStatus === 'online'
                    ? 'Online'
                    : connectionStatus === 'connecting'
                      ? 'Connecting...'
                      : 'Offline Mode'}
                </span>
              </span>
              <span className="text-[11px] font-bold tracking-wider text-cyan-200 uppercase">
                Live Preview
              </span>
            </div>

            <div>
              <h1 className="bg-gradient-to-r from-cyan-300 via-white to-amber-300 bg-clip-text text-4xl font-black tracking-tight text-transparent drop-shadow">
                KART ARENA
              </h1>
              <p className="mt-0.5 text-xs font-semibold tracking-widest text-sky-100/90 uppercase">
                3D Battle Stadium
              </p>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold tracking-wider text-sky-200 uppercase">
                Player Name
              </label>
              <input
                type="text"
                value={profile.name}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={16}
                placeholder="Enter your name..."
                className="w-full rounded-xl border border-white/35 bg-slate-950/60 px-3.5 py-2.5 text-sm font-bold text-white outline-none placeholder:text-white/40 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/40"
              />
            </div>

            {/* Mode Selector: DEATHMATCH vs ELIMINATION */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/15 bg-slate-950/50 p-1">
              <button
                type="button"
                onClick={() => handleChangeMatchRules('deathmatch')}
                className={
                  matchRules === 'deathmatch'
                    ? 'cursor-pointer rounded-xl bg-cyan-400/90 py-2 text-[10px] font-black tracking-wider text-slate-950 uppercase shadow transition'
                    : 'cursor-pointer rounded-xl py-2 text-[10px] font-bold tracking-wider text-white/70 uppercase transition hover:bg-white/10'
                }
              >
                Deathmatch
              </button>
              <button
                type="button"
                onClick={() => handleChangeMatchRules('elimination')}
                className={
                  matchRules === 'elimination'
                    ? 'cursor-pointer rounded-xl bg-rose-500/90 py-2 text-[10px] font-black tracking-wider text-white uppercase shadow transition'
                    : 'cursor-pointer rounded-xl py-2 text-[10px] font-bold tracking-wider text-white/70 uppercase transition hover:bg-white/10'
                }
              >
                Elimination
              </button>
            </div>

            <button
              type="button"
              onClick={handlePlay}
              className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-300 py-3.5 text-lg font-black tracking-widest text-slate-950 shadow-xl transition hover:brightness-110 active:scale-[0.98]"
            >
              PLAY
            </button>

            <button
              type="button"
              onClick={handleOpenFriends}
              className="w-full cursor-pointer rounded-2xl border border-cyan-300/60 bg-cyan-500/20 py-2.5 text-xs font-black tracking-widest text-cyan-100 uppercase shadow-lg transition hover:bg-cyan-500/35 active:scale-[0.98]"
            >
              Play With Friends (Room Code)
            </button>

            {/* Quick 3-Step Visual Battle Guide */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/15 bg-slate-950/50 p-2.5 text-center">
              <div className="flex flex-col items-center gap-0.5">
                <KartMiniIcon className="h-4 w-4 text-cyan-300" />
                <span className="text-[10px] font-black text-cyan-200">1. Drive</span>
                <span className="text-[9px] text-white/70">Space = Boost</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 border-x border-white/10 px-1">
                <CrateIcon className="h-4 w-4 text-amber-300" />
                <span className="text-[10px] font-black text-amber-200">2. Grab ?</span>
                <span className="text-[9px] text-white/70">Get Weapons</span>
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <BlastIcon className="h-4 w-4 text-rose-400" />
                <span className="text-[10px] font-black text-rose-300">3. Blast</span>
                <span className="text-[9px] text-white/70">Most Kills Wins</span>
              </div>
            </div>
          </div>

          {/* Right-Side Compact Panel: CUSTOMIZE */}
          <div className="pointer-events-auto flex w-full flex-col gap-3.5 rounded-3xl border border-white/55 bg-slate-900/65 p-5 text-white shadow-2xl backdrop-blur-md lg:mr-4 lg:w-76">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black tracking-widest text-amber-300 uppercase">
                Customize
              </h2>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/20"
              >
                {muted ? <VolumeOffIcon className="h-3.5 w-3.5 text-rose-300" /> : <VolumeOnIcon className="h-3.5 w-3.5 text-emerald-300" />}
                <span>{muted ? 'Muted' : 'SFX On'}</span>
              </button>
            </div>

            {/* Kart Paint Swatches */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-sky-100">
                <span>Paint</span>
                <span className="text-white/75">{equippedSkin.name}</span>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {KART_SKINS.map((skin) => {
                  const selected = profile.selectedSkinId === skin.id;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      onClick={() => handleSelectSkin(skin)}
                      title={skin.name}
                      aria-label={`Select ${skin.name}`}
                      className={
                        selected
                          ? 'relative h-9 cursor-pointer overflow-hidden rounded-xl border-2 border-white ring-2 ring-cyan-300 transition scale-105'
                          : 'relative h-9 cursor-pointer overflow-hidden rounded-xl border border-white/35 opacity-85 transition hover:opacity-100 hover:scale-105'
                      }
                      style={{ backgroundColor: skin.cssBody }}
                    >
                      <span
                        className="absolute right-0 bottom-0 left-0 h-2.5"
                        style={{ backgroundColor: skin.cssAccent }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Driver Topper / Hat Selector */}
            <div>
              <div className="mb-1.5 text-[11px] font-bold text-sky-100">Driver Topper</div>
              <div className="grid grid-cols-4 gap-1.5">
                {DRIVER_TOPPERS.map((topper) => {
                  const active = profile.selectedTopperId === topper.id;
                  return (
                    <button
                      key={topper.id}
                      type="button"
                      onClick={() => handleSelectTopper(topper.id)}
                      className={
                        active
                          ? 'flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border border-cyan-300 bg-cyan-400/25 py-2 text-cyan-100 shadow transition'
                          : 'flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border border-white/20 bg-white/5 py-2 text-white/80 transition hover:bg-white/15'
                      }
                    >
                      <TopperIcon id={topper.id} className="h-4 w-4" />
                      <span className="text-[10px] font-bold">{topper.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Arena Mode Badge + Rewarded Free Coins Button */}
            <button
              type="button"
              disabled={adBusy}
              onClick={handleRewardFreeCoins}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-300/75 bg-gradient-to-r from-amber-500/30 to-yellow-400/25 px-3 py-2 text-[11px] font-black tracking-wider text-amber-200 uppercase shadow transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
            >
              <FilmIcon className="h-4 w-4" />
              <span>{adBusy ? 'Loading Ad...' : 'Free Coins (+100)'}</span>
            </button>

            <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-300/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
              <span>6-Player Battle Arena</span>
            </div>

            {/* Weapons Cheat Sheet (all 7 weapons + Shield) */}
            <div className="grid grid-cols-4 gap-1 rounded-2xl border border-white/15 bg-slate-950/45 p-2 text-center">
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="rocket" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-orange-200">Rocket</span>
                <span className="text-[8px] text-white/60">60 DMG</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="homing" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-fuchsia-200">Homing</span>
                <span className="text-[8px] text-white/60">50 DMG</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="emp" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-sky-200">EMP</span>
                <span className="text-[8px] text-white/60">Slow AoE</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="disc" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-yellow-200">Disc</span>
                <span className="text-[8px] text-white/60">3× Bounce</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="spread" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-rose-200">Spread</span>
                <span className="text-[8px] text-white/60">5×20 DMG</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="mg" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-amber-200">MG ×15</span>
                <span className="text-[8px] text-white/60">12 DMG</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="mine" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-rose-300">Mine</span>
                <span className="text-[8px] text-white/60">70 DMG</span>
              </div>
              <div className="flex flex-col items-center gap-0.5 py-0.5">
                <WeaponIcon type="shield" className="h-4 w-4" />
                <span className="text-[9px] font-bold text-cyan-200">Shield</span>
                <span className="text-[8px] text-white/60">5s Block</span>
              </div>
            </div>

            {/* Visual Keycap Controls (instant read, zero reading needed) */}
            <div className="flex items-end justify-between gap-2 rounded-2xl border border-white/15 bg-slate-950/55 px-3 py-2.5">
              {/* Mini WASD / Arrow keycap cluster */}
              <div className="flex flex-col items-center gap-1">
                <kbd className="flex h-6 w-6 items-center justify-center rounded-md border border-white/30 border-b-[3px] border-b-slate-500 bg-slate-800 font-mono text-[10px] font-black text-white shadow">
                  W
                </kbd>
                <div className="flex gap-1">
                  <kbd className="flex h-6 w-6 items-center justify-center rounded-md border border-white/30 border-b-[3px] border-b-slate-500 bg-slate-800 font-mono text-[10px] font-black text-white shadow">
                    A
                  </kbd>
                  <kbd className="flex h-6 w-6 items-center justify-center rounded-md border border-white/30 border-b-[3px] border-b-slate-500 bg-slate-800 font-mono text-[10px] font-black text-white shadow">
                    S
                  </kbd>
                  <kbd className="flex h-6 w-6 items-center justify-center rounded-md border border-white/30 border-b-[3px] border-b-slate-500 bg-slate-800 font-mono text-[10px] font-black text-white shadow">
                    D
                  </kbd>
                </div>
              </div>

              {/* Wide Spacebar Drift/Boost keycap */}
              <div className="flex flex-col items-center gap-1">
                <BoltIcon className="h-3.5 w-3.5 text-amber-300" />
                <kbd className="flex h-6 w-16 items-center justify-center rounded-md border border-amber-200/80 border-b-[3px] border-b-amber-700 bg-amber-400 font-mono text-[9px] font-black tracking-wider text-slate-950 shadow">
                  SPACE
                </kbd>
              </div>

              {/* Fire keycap + Right-Click mouse icon */}
              <div className="flex flex-col items-center gap-1">
                <BlastIcon className="h-3.5 w-3.5 text-rose-400" />
                <div className="flex items-center gap-1">
                  <kbd className="flex h-6 w-6 items-center justify-center rounded-md border border-rose-200/80 border-b-[3px] border-b-rose-800 bg-rose-400 font-mono text-[10px] font-black text-slate-950 shadow">
                    F
                  </kbd>
                  <span
                    className="flex h-6 w-5 items-center justify-center rounded-md border border-white/25 bg-slate-800 shadow"
                    title="Right Click"
                  >
                    <svg viewBox="0 0 20 26" className="h-4 w-3.5" fill="none">
                      <rect
                        x="2"
                        y="2"
                        width="16"
                        height="22"
                        rx="7"
                        stroke="rgba(255,255,255,0.65)"
                        strokeWidth="2"
                      />
                      <path
                        d="M17 9C17 5.134 13.866 2 10 2V11H17V9Z"
                        fill="#fb7185"
                      />
                      <line
                        x1="10"
                        y1="2"
                        x2="10"
                        y2="11"
                        stroke="rgba(255,255,255,0.75)"
                        strokeWidth="1.5"
                      />
                      <line
                        x1="3"
                        y1="11"
                        x2="17"
                        y2="11"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== ACTIVE GAMEPLAY HUD (GLASSMORPHISM) ===================== */}
      {screen === 'playing' && (
        <>
          {/* Top-Left Cluster: ALIVE pill + Online signal + Mode badge + Mute button */}
          <div
            className="fixed top-2.5 left-2.5 z-20 flex flex-col items-start gap-1.5 sm:top-3.5 sm:left-3.5"
            style={{ paddingTop: 'env(safe-area-inset-top)', paddingLeft: 'env(safe-area-inset-left)' }}
          >
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5 rounded-xl border border-white/25 bg-slate-900/75 px-2.5 py-1 text-[11px] font-black tracking-wider text-white shadow-lg backdrop-blur-md sm:px-3 sm:py-1.5 sm:text-xs">
                <span className="font-mono">
                  ALIVE: {aliveCount}/{totalCount}
                </span>
                <WifiIcon
                  className={
                    connectionStatus === 'online'
                      ? 'h-3.5 w-3.5 text-emerald-400'
                      : 'h-3.5 w-3.5 text-emerald-400/75'
                  }
                />
              </div>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/25 bg-slate-900/75 text-white shadow-lg backdrop-blur-md transition hover:bg-slate-800/85 active:scale-95 sm:h-8 sm:w-8"
              >
                {muted ? (
                  <VolumeOffIcon className="h-3.5 w-3.5 text-rose-300" />
                ) : (
                  <VolumeOnIcon className="h-3.5 w-3.5 text-emerald-300" />
                )}
              </button>
            </div>
            <div className="pointer-events-none flex items-center gap-1 rounded-lg border border-white/20 bg-slate-900/70 px-2 py-0.5 text-[9px] font-black tracking-[0.14em] text-sky-200 uppercase shadow backdrop-blur-md">
              <span>{matchRules === 'elimination' ? 'ELIMINATION MODE' : 'DEATHMATCH'}</span>
              <span className="text-white/30">·</span>
              <WeatherIcon type={activeWeather} className="h-3 w-3 text-cyan-200" />
              <span>{activeWeather === 'EVENING' ? 'SUNSET' : activeWeather === 'WINTER' ? 'SNOW' : activeWeather}</span>
            </div>

            {/* Subtle Kill Feed (desktop/tablet) */}
            {killFeed.length > 0 && (
              <div className="pointer-events-none mt-1 hidden flex-col gap-1 sm:flex">
                {killFeed.map((item) => (
                  <div
                    key={item.id}
                    className={
                      item.involvesPlayer
                        ? 'flex items-center gap-1.5 rounded-lg border border-cyan-300/45 bg-slate-900/75 px-2.5 py-1 text-[10px] font-semibold text-cyan-100 shadow backdrop-blur-sm'
                        : 'flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-900/55 px-2.5 py-0.5 text-[10px] font-medium text-white/85 shadow backdrop-blur-sm'
                    }
                  >
                    <WeaponIcon type={item.weapon} className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top-Center Cluster: Bold Timer badge + ROOM: XXXX / PUBLIC sub-pill */}
          <div
            className="pointer-events-none fixed top-2.5 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1 sm:top-3.5"
            style={{ paddingTop: 'env(safe-area-inset-top)' }}
          >
            <div
              className={
                isOverdrive || timerUrgent
                  ? 'animate-overdrive-timer rounded-xl border border-amber-300/90 bg-gradient-to-r from-amber-600/85 via-orange-600/85 to-amber-600/85 px-4 py-1 font-mono text-lg font-black tracking-wider text-yellow-100 backdrop-blur-md sm:px-5 sm:py-1.5 sm:text-xl'
                  : 'rounded-xl border border-white/25 bg-slate-900/75 px-4 py-1 font-mono text-lg font-black tracking-wider text-white shadow-lg backdrop-blur-md sm:px-5 sm:py-1.5 sm:text-xl'
              }
            >
              {formatTime(timeRemaining)}
            </div>
            <div className="rounded-md border border-white/20 bg-slate-900/70 px-2.5 py-0.5 font-mono text-[9px] font-black tracking-[0.16em] text-slate-200 uppercase shadow backdrop-blur-md">
              {gameMode === 'private' && roomCode ? `ROOM: ${roomCode}` : 'PUBLIC'}
            </div>
            {matchRules === 'elimination' && zoneShrinking && !matchOver && (
              <span className="animate-pulse flex items-center gap-1 rounded-full border border-rose-300/70 bg-rose-600/85 px-2.5 py-0.5 text-[9px] font-black tracking-[0.16em] text-white uppercase shadow">
                <WarningIcon className="h-3 w-3" />
                <span>{outsideZone ? 'RETURN TO ZONE!' : 'Zone Shrinking'}</span>
              </span>
            )}
            {isOverdrive && !matchOver && (
              <span className="flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[9px] font-black tracking-[0.18em] text-slate-950 uppercase shadow">
                <BoltIcon className="h-3 w-3" />
                <span>Overdrive</span>
              </span>
            )}
          </div>

          {/* Top-Right Cluster: Settings Gear button beside Circular Radar Mini-Map */}
          <div
            className="fixed top-2.5 right-2.5 z-20 flex items-start gap-2 sm:top-3.5 sm:right-3.5"
            style={{ paddingTop: 'env(safe-area-inset-top)', paddingRight: 'env(safe-area-inset-right)' }}
          >
            <button
              type="button"
              onClick={() => setShowSettingsMenu((s) => !s)}
              aria-label="Settings"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/25 bg-slate-900/75 text-white shadow-lg backdrop-blur-md transition hover:bg-slate-800/85 active:scale-95 sm:h-9 sm:w-9"
            >
              <SettingsIcon className="h-4 w-4" />
            </button>
            <div className="pointer-events-none hidden sm:block">
              <MiniMap getState={getMiniMapState} size={108} />
            </div>
          </div>

          {/* Quick Settings Popover (triggered by gear icon) */}
          {showSettingsMenu && (
            <div className="fixed top-14 right-3 z-30 flex w-48 flex-col gap-2 rounded-2xl border border-white/25 bg-slate-900/90 p-3 text-white shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between text-[10px] font-black tracking-widest text-sky-200 uppercase">
                <span>Coins</span>
                <span className="flex items-center gap-1 font-mono text-amber-300">
                  <CoinIcon className="h-3.5 w-3.5" />
                  {profile.coins}
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleMute}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold transition hover:bg-white/15"
              >
                <span>Audio</span>
                <span className={muted ? 'text-rose-300' : 'text-emerald-300'}>
                  {muted ? 'Muted' : 'On'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsMenu(false);
                  handleReturnToMenu();
                }}
                className="w-full cursor-pointer rounded-xl bg-rose-500/85 py-2 text-xs font-black tracking-wider text-white uppercase shadow transition hover:bg-rose-500"
              >
                Exit to Menu
              </button>
            </div>
          )}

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
                  ? 'pointer-events-none fixed bottom-3 left-1/2 z-10 flex w-[min(320px,62vw)] -translate-x-1/2 flex-col items-center gap-1 sm:w-[340px]'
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

              <div className="flex w-full flex-col gap-2 rounded-2xl border border-white/25 bg-slate-900/80 p-2.5 text-white shadow-[0_10px_32px_rgba(2,6,23,0.65)] backdrop-blur-md">
                {/* Top Row: HP label + 10-Block Segmented Health Bar + numeric HP */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black tracking-widest text-white/85 uppercase">
                    HP
                  </span>
                  <div className="grid flex-1 grid-cols-10 gap-1">
                    {Array.from({ length: 10 }, (_, idx) => {
                      const threshold = (idx + 1) * 10;
                      const filled = hp >= threshold - 4;
                      const segColor =
                        hpPct > 55
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.65)]'
                          : hpPct > 28
                            ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.65)]'
                            : 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.65)]';
                      return (
                        <span
                          key={idx}
                          className={`h-2.5 rounded-sm transition-colors duration-100 ${
                            filled ? segColor : 'bg-white/12'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="font-mono text-[10px] font-black text-white sm:text-[11px]">
                    {Math.round(hp)}/{maxHp}
                  </span>
                </div>

                {/* Bottom Row: Glowing Cyan Active Weapon Box + Square Stealth HIDDEN Badge */}
                <div className="flex items-stretch gap-2">
                  {weapon ? (
                    <div
                      key={weaponPopKey}
                      className="animate-weapon-pop flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-cyan-400/75 bg-slate-950/65 px-2.5 py-1.5 shadow-[0_0_16px_rgba(34,211,238,0.28)]"
                    >
                      <WeaponIcon type={weapon.type} className="h-7 w-7 shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-[10px] font-black tracking-wider text-white uppercase sm:text-[11px]">
                          {getWeaponDisplayName(weapon.type)}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-cyan-200">
                          AMMO: {weapon.ammo}/{weapon.maxAmmo}
                        </span>
                      </div>
                    </div>
                  ) : shieldTimer > 0 ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-cyan-300/85 bg-cyan-950/65 px-2.5 py-1.5 shadow-[0_0_16px_rgba(34,211,238,0.35)]">
                      <WeaponIcon type="shield" className="h-7 w-7 shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-[10px] font-black tracking-wider text-cyan-100 uppercase">
                          SHIELD ACTIVE
                        </span>
                        <span className="font-mono text-[10px] font-bold text-cyan-200">
                          {shieldTimer.toFixed(1)}s LEFT
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-white/15 bg-slate-950/45 px-2.5 py-1.5 text-white/65">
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
                        ? 'flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-emerald-300/85 bg-emerald-500/25 px-1 py-1 text-emerald-200 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
                        : 'flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-white/15 bg-slate-950/45 px-1 py-1 text-white/40'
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
              {/* Bottom-Left: Two large circular chevron steering buttons */}
              <div
                className="fixed bottom-4 left-3 z-20 flex items-center gap-2.5 touch-none sm:left-4"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)' }}
              >
                <button
                  type="button"
                  {...bindTouch('left')}
                  aria-label="Steer Left"
                  className="flex h-14 w-14 touch-none items-center justify-center rounded-full border border-white/45 bg-slate-900/60 text-white shadow-xl backdrop-blur-md transition active:scale-95 active:bg-white/30 sm:h-16 sm:w-16"
                >
                  <ChevronLeftIcon className="h-7 w-7 sm:h-8 sm:w-8" />
                </button>
                <button
                  type="button"
                  {...bindTouch('right')}
                  aria-label="Steer Right"
                  className="flex h-14 w-14 touch-none items-center justify-center rounded-full border border-white/45 bg-slate-900/60 text-white shadow-xl backdrop-blur-md transition active:scale-95 active:bg-white/30 sm:h-16 sm:w-16"
                >
                  <ChevronRightIcon className="h-7 w-7 sm:h-8 sm:w-8" />
                </button>
              </div>

              {/* Bottom-Right: GAS + AUTO-GAS above, DRIFT bottom-left, large glowing cyan FIRE */}
              <div
                className="fixed right-3 bottom-4 z-20 flex flex-col items-end gap-2 touch-none sm:right-4"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingRight: 'env(safe-area-inset-right)' }}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoGas((g) => !g)}
                    className={
                      autoGas
                        ? 'flex h-7 items-center justify-center rounded-full border border-amber-300/80 bg-amber-400/80 px-2.5 text-[9px] font-black tracking-wider text-slate-950 uppercase shadow backdrop-blur-md active:scale-95'
                        : 'flex h-7 items-center justify-center rounded-full border border-white/35 bg-slate-900/70 px-2.5 text-[9px] font-bold tracking-wider text-white/80 uppercase shadow backdrop-blur-md active:scale-95'
                    }
                  >
                    AUTO-GAS
                  </button>
                  <button
                    type="button"
                    {...bindTouch('gas')}
                    className="flex h-12 w-12 touch-none items-center justify-center rounded-full border border-amber-300/80 bg-amber-500/45 text-[10px] font-black tracking-wider text-amber-100 uppercase shadow-lg backdrop-blur-md active:scale-95 active:bg-amber-400/70 sm:h-14 sm:w-14"
                  >
                    GAS
                  </button>
                </div>
                <div className="flex items-end gap-2.5">
                  <button
                    type="button"
                    {...bindTouch('drift')}
                    className="flex h-12 w-12 touch-none items-center justify-center rounded-full border border-white/45 bg-slate-900/65 text-[9px] font-black tracking-wider text-white uppercase shadow-xl backdrop-blur-md active:scale-95 active:bg-white/30 sm:h-14 sm:w-14"
                  >
                    DRIFT
                  </button>
                  <button
                    type="button"
                    {...bindTouch('fire')}
                    className="flex h-16 w-16 touch-none flex-col items-center justify-center gap-0.5 rounded-full border-2 border-cyan-300/90 bg-cyan-500/45 text-white shadow-[0_0_24px_rgba(34,211,238,0.65)] backdrop-blur-md active:scale-95 active:bg-cyan-400/70 sm:h-20 sm:w-20"
                  >
                    {weapon ? (
                      <WeaponIcon type={weapon.type} className="h-6 w-6 sm:h-7 sm:w-7" />
                    ) : (
                      <BlastIcon className="h-6 w-6 sm:h-7 sm:w-7" />
                    )}
                    <span className="text-[9px] font-black tracking-widest uppercase">
                      FIRE
                    </span>
                  </button>
                </div>
              </div>
            </>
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
          onChangeMatchRules={handleChangeMatchRules}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onStartMatch={handleStartPrivateMatch}
          onLeaveRoom={handleLeaveRoom}
          onClose={() => setShowFriendsModal(false)}
        />
      )}

      {/* ===================== MATCH OVER OVERLAY ===================== */}
      {matchOver && screen === 'playing' && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <div className="flex w-80 flex-col items-center gap-4 rounded-3xl border border-white/50 bg-slate-900/90 p-6 text-white shadow-2xl">
            <div className="text-xs font-black tracking-widest text-amber-300 uppercase">
              Match Over
            </div>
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
                  {matchOver.winnerKills} {matchOver.winnerKills === 1 ? 'Kill' : 'Kills'}
                </span>
                <span className="text-white/30">·</span>
                <span className="flex items-center gap-1 text-amber-300">
                  <span>+{matchCoinsEarned}</span>
                  <CoinIcon className="h-4 w-4" />
                </span>
              </div>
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
                  <span className="font-mono font-bold text-amber-300">{entry.kills}</span>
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
                className="flex-1 cursor-pointer rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 py-3 text-sm font-black tracking-wide text-slate-950 shadow-lg transition hover:brightness-110 active:scale-[0.98]"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="cursor-pointer rounded-2xl border border-white/30 bg-white/10 px-4 py-3 text-sm font-bold text-white transition hover:bg-white/20"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
