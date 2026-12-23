const DAILY_STORAGE_KEY = 'jj_kart_daily_reward_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

export const DAILY_REWARD_AMOUNTS = [50, 75, 100, 150, 200, 300, 500] as const;

interface StoredDailyState {
  lastClaimAt: number | null; // epoch ms
  streakDay: number; // 0..7
}

export interface DailyRewardStatus {
  canClaim: boolean;
  currentDay: number; // 1..7
  claimedToday: boolean;
  rewardCoins: number;
  nextClaimInMs: number;
}

function readStored(): StoredDailyState {
  if (typeof window === 'undefined') {
    return { lastClaimAt: null, streakDay: 0 };
  }
  try {
    const raw = window.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return { lastClaimAt: null, streakDay: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredDailyState>;
    return {
      lastClaimAt: typeof parsed.lastClaimAt === 'number' ? parsed.lastClaimAt : null,
      streakDay:
        typeof parsed.streakDay === 'number'
          ? Math.max(0, Math.min(7, parsed.streakDay))
          : 0,
    };
  } catch {
    return { lastClaimAt: null, streakDay: 0 };
  }
}

export function formatRemainingCooldown(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hrs}h ${mins}m`;
}

export function getDailyRewardStatus(now = Date.now()): DailyRewardStatus {
  const stored = readStored();

  if (stored.lastClaimAt !== null) {
    const elapsed = now - stored.lastClaimAt;
    if (elapsed < DAY_MS) {
      const day = Math.max(1, Math.min(7, stored.streakDay || 1));
      return {
        canClaim: false,
        currentDay: day,
        claimedToday: true,
        rewardCoins: DAILY_REWARD_AMOUNTS[day - 1],
        nextClaimInMs: DAY_MS - elapsed,
      };
    }

    const nextDay = elapsed <= DAY_MS * 2 ? (stored.streakDay % 7) + 1 : 1;
    return {
      canClaim: true,
      currentDay: nextDay,
      claimedToday: false,
      rewardCoins: DAILY_REWARD_AMOUNTS[nextDay - 1],
      nextClaimInMs: 0,
    };
  }

  return {
    canClaim: true,
    currentDay: 1,
    claimedToday: false,
    rewardCoins: DAILY_REWARD_AMOUNTS[0],
    nextClaimInMs: 0,
  };
}

export function claimDailyReward(): DailyRewardStatus {
  const now = Date.now();
  const status = getDailyRewardStatus(now);
  if (!status.canClaim) return status;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        DAILY_STORAGE_KEY,
        JSON.stringify({
          lastClaimAt: now,
          streakDay: status.currentDay,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  return {
    canClaim: false,
    currentDay: status.currentDay,
    claimedToday: true,
    rewardCoins: status.rewardCoins,
    nextClaimInMs: DAY_MS,
  };
}
