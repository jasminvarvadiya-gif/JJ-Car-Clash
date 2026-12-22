/**
 * Strongly-typed CrazyGames SDK v3 wrapper with safe local dev fallbacks.
 * Automatically pauses gameplay & audio hooks during ads and simulates
 * rewarded ad completion cleanly on localhost when the SDK is absent.
 */

export type AdBreakType = 'midgame' | 'rewarded';

interface CrazyGamesGameAPI {
  gameplayStart?: () => void;
  gameplayStop?: () => void;
  happytime?: () => void;
  loadingStart?: () => void;
  loadingStop?: () => void;
}

interface CrazyGamesAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown) => void;
}

interface CrazyGamesAdAPI {
  requestAd?: (type: AdBreakType, callbacks: CrazyGamesAdCallbacks) => void;
}

interface CrazyGamesSDK {
  init?: () => Promise<void>;
  game?: CrazyGamesGameAPI;
  ad?: CrazyGamesAdAPI;
}

interface CrazyGamesWindow extends Window {
  CrazyGames?: {
    SDK?: CrazyGamesSDK;
  };
}

export interface AdLifecycleHooks {
  onStart?: () => void;
  onEnd?: () => void;
}

const MIDGAME_COOLDOWN_MS = 60_000;
let initialized = false;
let sdkAvailable = false;
let lastMidgameAdTime = 0;
let activeAdInProgress = false;
let globalAdHooks: AdLifecycleHooks = {};

function getSdk(): CrazyGamesSDK | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as CrazyGamesWindow).CrazyGames?.SDK;
}

export function setAdLifecycleHooks(hooks: AdLifecycleHooks): void {
  globalAdHooks = hooks;
}

export async function initCrazyGames(): Promise<boolean> {
  if (initialized) return sdkAvailable;
  initialized = true;

  const sdk = getSdk();
  if (!sdk) {
    sdkAvailable = false;
    console.info('[CrazyGames] SDK not detected — running in local fallback mode.');
    return false;
  }

  try {
    if (typeof sdk.init === 'function') {
      // Never let a slow or blocked external SDK init hang the loading screen
      await Promise.race([
        sdk.init(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    }
    sdkAvailable = true;
    console.info('[CrazyGames] SDK v3 initialized.');
    return true;
  } catch (err) {
    sdkAvailable = false;
    console.info('[CrazyGames] SDK init failed — using local fallback mode.', err);
    return false;
  }
}

export function isAdPlaying(): boolean {
  return activeAdInProgress;
}

export function gameplayStart(): void {
  if (!sdkAvailable) {
    console.info('[CrazyGames:dev] gameplayStart()');
    return;
  }
  try {
    getSdk()?.game?.gameplayStart?.();
  } catch (err) {
    console.info('[CrazyGames] gameplayStart skipped:', err);
  }
}

export function gameplayStop(): void {
  if (!sdkAvailable) {
    console.info('[CrazyGames:dev] gameplayStop()');
    return;
  }
  try {
    getSdk()?.game?.gameplayStop?.();
  } catch (err) {
    console.info('[CrazyGames] gameplayStop skipped:', err);
  }
}

export function happytime(): void {
  if (!sdkAvailable) {
    console.info('[CrazyGames:dev] happytime()');
    return;
  }
  try {
    getSdk()?.game?.happytime?.();
  } catch (err) {
    console.info('[CrazyGames] happytime skipped:', err);
  }
}

export function notifyLoadingStart(): void {
  if (!sdkAvailable) {
    console.info('[CrazyGames:dev] loadingStart()');
    return;
  }
  try {
    getSdk()?.game?.loadingStart?.();
  } catch (err) {
    console.info('[CrazyGames] loadingStart skipped:', err);
  }
}

export function notifyLoadingStop(): void {
  if (!sdkAvailable) {
    console.info('[CrazyGames:dev] loadingStop()');
    return;
  }
  try {
    getSdk()?.game?.loadingStop?.();
  } catch (err) {
    console.info('[CrazyGames] loadingStop skipped:', err);
  }
}

/**
 * Shows a midgame ad with a safe cooldown so rapid restarts never spam players.
 * Automatically calls lifecycle hooks to mute audio and pause gameplay.
 */
export function showMidgameAd(onComplete: () => void): void {
  if (activeAdInProgress) return;

  const now = Date.now();
  if (now - lastMidgameAdTime < MIDGAME_COOLDOWN_MS) {
    console.info('[CrazyGames] Midgame ad skipped (cooldown active).');
    onComplete();
    return;
  }

  const adApi = sdkAvailable ? getSdk()?.ad : undefined;
  if (!adApi?.requestAd) {
    lastMidgameAdTime = now;
    console.info('[CrazyGames:dev] Midgame ad simulated (skipped instantaneously).');
    onComplete();
    return;
  }

  activeAdInProgress = true;
  lastMidgameAdTime = now;
  const finish = () => {
    if (!activeAdInProgress) return;
    activeAdInProgress = false;
    globalAdHooks.onEnd?.();
    onComplete();
  };

  try {
    adApi.requestAd('midgame', {
      adStarted: () => {
        globalAdHooks.onStart?.();
      },
      adFinished: finish,
      adError: (err) => {
        console.info('[CrazyGames] Midgame ad error/blocked:', err);
        finish();
      },
    });
  } catch (err) {
    console.info('[CrazyGames] Midgame ad threw:', err);
    finish();
  }
}

/**
 * Shows a rewarded ad. Automatically pauses gameplay and mutes audio.
 * On localhost / outside CrazyGames, simulates a short 650ms rewarded completion.
 */
export function showRewardedAd(
  onReward: () => void,
  onError?: () => void
): void {
  if (activeAdInProgress) return;

  const adApi = sdkAvailable ? getSdk()?.ad : undefined;
  if (!adApi?.requestAd) {
    activeAdInProgress = true;
    globalAdHooks.onStart?.();
    console.info('[CrazyGames:dev] Simulating rewarded ad...');
    window.setTimeout(() => {
      activeAdInProgress = false;
      globalAdHooks.onEnd?.();
      onReward();
    }, 650);
    return;
  }

  activeAdInProgress = true;
  try {
    adApi.requestAd('rewarded', {
      adStarted: () => {
        globalAdHooks.onStart?.();
      },
      adFinished: () => {
        activeAdInProgress = false;
        globalAdHooks.onEnd?.();
        onReward();
      },
      adError: (err) => {
        console.info('[CrazyGames] Rewarded ad error/skipped:', err);
        activeAdInProgress = false;
        globalAdHooks.onEnd?.();
        onError?.();
      },
    });
  } catch (err) {
    console.info('[CrazyGames] Rewarded ad threw:', err);
    activeAdInProgress = false;
    globalAdHooks.onEnd?.();
    onError?.();
  }
}
