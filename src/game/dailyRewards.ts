const DAILY_STORAGE_KEY = 'jj_kart_daily_reward_v1';

export const DAILY_REWARD_AMOUNTS = [50, 75, 100, 150, 200, 300, 500] as const;

interface StoredDailyState {
  lastClaimDate: string | null; // YYYY-MM-DD local
  streakDay: number; // 0..7
}

export interface DailyRewardStatus {
  canClaim: boolean;
  currentDay: number; // 1..7 (day to claim now, or last claimed today)
  claimedToday: boolean;
  rewardCoins: number;
}

function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

function readStored(): StoredDailyState {
  if (typeof window === 'undefined') {
    return { lastClaimDate: null, streakDay: 0 };
  }
  try {
    const raw = window.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return { lastClaimDate: null, streakDay: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredDailyState>;
    return {
      lastClaimDate: typeof parsed.lastClaimDate === 'string' ? parsed.lastClaimDate : null,
      streakDay: typeof parsed.streakDay === 'number' ? Math.max(0, Math.min(7, parsed.streakDay)) : 0,
    };
  } catch {
    return { lastClaimDate: null, streakDay: 0 };
  }
}

export function getDailyRewardStatus(): DailyRewardStatus {
  const stored = readStored();
  const today = getLocalDateKey();
  const yesterday = getYesterdayKey();

  if (stored.lastClaimDate === today) {
    const day = Math.max(1, Math.min(7, stored.streakDay || 1));
    return {
      canClaim: false,
      currentDay: day,
      claimedToday: true,
      rewardCoins: DAILY_REWARD_AMOUNTS[day - 1],
    };
  }

  const nextDay =
    stored.lastClaimDate === yesterday
      ? (stored.streakDay % 7) + 1
      : 1;

  return {
    canClaim: true,
    currentDay: nextDay,
    claimedToday: false,
    rewardCoins: DAILY_REWARD_AMOUNTS[nextDay - 1],
  };
}

export function claimDailyReward(): DailyRewardStatus {
  const status = getDailyRewardStatus();
  if (!status.canClaim) return status;

  const today = getLocalDateKey();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        DAILY_STORAGE_KEY,
        JSON.stringify({
          lastClaimDate: today,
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
  };
}
