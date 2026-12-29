import { getAnalyticsApiBase, toTelemetryMode } from './analyticsClient';
import type { MatchRules } from './roomManager';

export type LeaderboardModeFilter = 'all' | 'deathmatch' | 'elimination' | 'f1' | '4v4' | 'crownrush';
export type LeaderboardPeriodFilter = 'daily' | 'weekly' | 'lifetime';

export interface GlobalLeaderboardRow {
  rank: number;
  player_id: string;
  player_name: string;
  best_score: number;
  total_kills: number;
  total_wins: number;
  matches_played: number;
}

export function calculateMatchScore(kills: number, deaths: number, won: boolean): number {
  return Math.max(0, Math.round(kills * 100 + (won ? 250 : 0) - deaths * 20));
}

export async function submitMatchScore(params: {
  playerId: string;
  playerName: string;
  rules: MatchRules;
  kills: number;
  deaths: number;
  score: number;
  won: boolean;
  durationSec: number;
}): Promise<void> {
  const base = getAnalyticsApiBase();
  try {
    await fetch(`${base}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: params.playerId,
        playerName: params.playerName,
        mode: toTelemetryMode(params.rules),
        kills: Math.max(0, Math.round(params.kills)),
        deaths: Math.max(0, Math.round(params.deaths)),
        score: Math.max(0, Math.round(params.score)),
        won: params.won,
        durationSec: Math.max(0, Math.round(params.durationSec)),
      }),
      keepalive: true,
    });
  } catch {
    // Gracefully ignore when backend is offline
  }
}

export async function fetchGlobalLeaderboard(
  mode: LeaderboardModeFilter = 'all',
  limit = 100,
  playerId = '',
  period: LeaderboardPeriodFilter = 'lifetime'
): Promise<{
  ok: boolean;
  entries: GlobalLeaderboardRow[];
  myRank: GlobalLeaderboardRow | null;
}> {
  const base = getAnalyticsApiBase();
  try {
    const params = new URLSearchParams({
      period,
      mode,
      limit: String(limit),
    });
    if (playerId) params.set('playerId', playerId);
    const res = await fetch(`${base}/api/leaderboard?${params.toString()}`);
    if (!res.ok) return { ok: false, entries: [], myRank: null };
    const data = (await res.json()) as {
      ok?: boolean;
      entries?: GlobalLeaderboardRow[];
      myRank?: GlobalLeaderboardRow | null;
    };
    return {
      ok: Boolean(data.ok),
      entries: Array.isArray(data.entries) ? data.entries : [],
      myRank: data.myRank ?? null,
    };
  } catch {
    return { ok: false, entries: [], myRank: null };
  }
}

export async function syncRemoteProfilePrefs(params: {
  playerId: string;
  nickname?: string;
  equipped_kart?: string;
  equipped_skin?: string;
  equipped_trail?: string;
}): Promise<void> {
  const base = getAnalyticsApiBase();
  try {
    await fetch(`${base}/api/profile/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      keepalive: true,
    });
  } catch {
    // Gracefully ignore when offline
  }
}

export async function purchaseRemoteProfileItem(params: {
  playerId: string;
  itemType: 'vehicle' | 'skin' | 'trail' | 'upgrade';
  itemId: string;
  currency?: 'coins' | 'gems';
}): Promise<void> {
  const base = getAnalyticsApiBase();
  try {
    await fetch(`${base}/api/profile/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // Gracefully ignore when offline
  }
}

export async function creditRemoteProfileReward(params: {
  playerId: string;
  coinsDelta?: number;
  gemsDelta?: number;
}): Promise<void> {
  const base = getAnalyticsApiBase();
  try {
    await fetch(`${base}/api/profile/reward`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // Gracefully ignore when offline
  }
}
