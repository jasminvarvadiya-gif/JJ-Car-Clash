import crypto from 'crypto';

export type ScoreMode = 'deathmatch' | 'elimination' | 'f1' | '4v4' | 'crownrush';
export type LeaderboardPeriod = 'daily' | 'weekly' | 'lifetime';

export interface MatchScoreRecord {
  score_id: string;
  player_id: string;
  player_name: string;
  mode: ScoreMode;
  kills: number;
  deaths: number;
  score: number;
  won: boolean;
  duration_sec: number;
  created_at: string;
}

export interface LeaderboardEntryRow {
  rank: number;
  player_id: string;
  player_name: string;
  best_score: number;
  total_kills: number;
  total_wins: number;
  matches_played: number;
}

const VALID_MODES = new Set<ScoreMode>(['deathmatch', 'elimination', 'f1', '4v4', 'crownrush']);
const MAX_MEMORY_SCORES = 500;
const memoryScores: MatchScoreRecord[] = [];

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export interface ValidatedScoreInput {
  playerId: string;
  playerName: string;
  mode: ScoreMode;
  kills: number;
  deaths: number;
  score: number;
  won: boolean;
  durationSec: number;
}

export function validateScorePayload(raw: unknown):
  | { ok: true; data: ValidatedScoreInput }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid JSON payload.' };
  }
  const b = raw as Record<string, unknown>;
  if (b.isBot === true) {
    return { ok: false, error: 'AI bots cannot submit scores.' };
  }
  const playerId = typeof b.playerId === 'string' ? b.playerId.trim().slice(0, 48) : '';
  const playerName = typeof b.playerName === 'string' ? b.playerName.trim().slice(0, 16) : '';
  const mode = typeof b.mode === 'string' ? (b.mode.trim().toLowerCase() as ScoreMode) : 'deathmatch';

  if (playerId.length < 4) {
    return { ok: false, error: 'Invalid playerId.' };
  }
  if (!VALID_MODES.has(mode)) {
    return { ok: false, error: 'Invalid game mode.' };
  }

  const kills = Number(b.kills);
  const deaths = Number(b.deaths);
  const score = Number(b.score);
  const durationSec = Number(b.durationSec ?? 0);

  if (!Number.isFinite(kills) || kills < 0 || kills > 60) {
    return { ok: false, error: 'Kills out of valid range (0..60).' };
  }
  if (!Number.isFinite(deaths) || deaths < 0 || deaths > 60) {
    return { ok: false, error: 'Deaths out of valid range (0..60).' };
  }
  if (!Number.isFinite(score) || score < 0 || score > 15000) {
    return { ok: false, error: 'Score out of valid range (0..15000).' };
  }
  if (!Number.isFinite(durationSec) || durationSec < 0 || durationSec > 1800) {
    return { ok: false, error: 'Duration out of valid range (0..1800).' };
  }

  const cleanKills = Math.round(kills);
  const cleanDeaths = Math.round(deaths);
  const cleanWon = Boolean(b.won);
  const maxPossibleScore = Math.max(0, cleanKills * 100 + (cleanWon ? 250 : 0));
  if (Math.round(score) > maxPossibleScore + 50) {
    return { ok: false, error: 'Score exceeds maximum possible for match stats.' };
  }

  return {
    ok: true,
    data: {
      playerId,
      playerName: playerName || 'Racer',
      mode,
      kills: cleanKills,
      deaths: cleanDeaths,
      score: Math.round(score),
      won: cleanWon,
      durationSec: Math.round(durationSec),
    },
  };
}

async function insertSupabaseScore(rec: MatchScoreRecord): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/rest/v1/match_scores`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(rec),
    });
  } catch {
    // Gracefully fallback to memory if table isn't created yet
  }
}

async function fetchSupabaseScores(
  mode: string,
  sinceIso: string | null,
  limit = 1000
): Promise<MatchScoreRecord[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const modeFilter = mode !== 'all' && VALID_MODES.has(mode as ScoreMode) ? `&mode=eq.${mode}` : '';
    const dateFilter = sinceIso ? `&created_at=gte.${encodeURIComponent(sinceIso)}` : '';
    const res = await fetch(
      `${cfg.url}/rest/v1/match_scores?select=*${modeFilter}${dateFilter}&order=score.desc&limit=${limit}`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Partial<MatchScoreRecord>>;
    return rows.map((r) => ({
      score_id: String(r.score_id || ''),
      player_id: String(r.player_id || ''),
      player_name: String(r.player_name || 'Racer'),
      mode: VALID_MODES.has(r.mode as ScoreMode) ? (r.mode as ScoreMode) : 'deathmatch',
      kills: Number(r.kills || 0),
      deaths: Number(r.deaths || 0),
      score: Number(r.score || 0),
      won: Boolean(r.won),
      duration_sec: Number(r.duration_sec || 0),
      created_at: String(r.created_at || new Date().toISOString()),
    }));
  } catch {
    return null;
  }
}

export async function saveMatchScore(input: ValidatedScoreInput): Promise<MatchScoreRecord> {
  const rec: MatchScoreRecord = {
    score_id: crypto.randomUUID(),
    player_id: input.playerId,
    player_name: input.playerName,
    mode: input.mode,
    kills: input.kills,
    deaths: input.deaths,
    score: input.score,
    won: input.won,
    duration_sec: input.durationSec,
    created_at: new Date().toISOString(),
  };

  memoryScores.unshift(rec);
  if (memoryScores.length > MAX_MEMORY_SCORES) {
    memoryScores.length = MAX_MEMORY_SCORES;
  }
  await insertSupabaseScore(rec);
  return rec;
}

function getPeriodCutoffIso(period: LeaderboardPeriod): string | null {
  const now = Date.now();
  if (period === 'daily') return new Date(now - 24 * 60 * 60 * 1000).toISOString();
  if (period === 'weekly') return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  return null;
}

export async function getGlobalLeaderboard(
  modeParam = 'all',
  limitParam = 100,
  playerIdParam = '',
  periodParam = 'lifetime'
): Promise<{
  storageMode: 'supabase' | 'memory';
  period: LeaderboardPeriod;
  entries: LeaderboardEntryRow[];
  myRank: LeaderboardEntryRow | null;
}> {
  const mode = modeParam.trim().toLowerCase();
  const limit = Math.max(1, Math.min(100, Math.round(limitParam) || 100));
  const targetPlayerId = playerIdParam.trim();
  const rawPeriod = periodParam.trim().toLowerCase();
  const period: LeaderboardPeriod =
    rawPeriod === 'daily' || rawPeriod === 'weekly' ? rawPeriod : 'lifetime';
  const sinceIso = getPeriodCutoffIso(period);

  const dbRows = await fetchSupabaseScores(mode, sinceIso, 1000);
  const storageMode: 'supabase' | 'memory' = dbRows ? 'supabase' : 'memory';

  const merged = new Map<string, MatchScoreRecord>();
  if (dbRows) {
    for (const r of dbRows) merged.set(r.score_id, r);
  }
  for (const r of memoryScores) {
    if (mode !== 'all' && VALID_MODES.has(mode as ScoreMode) && r.mode !== mode) continue;
    if (sinceIso && r.created_at < sinceIso) continue;
    merged.set(r.score_id, r);
  }

  const byPlayer = new Map<string, Omit<LeaderboardEntryRow, 'rank'>>();
  for (const r of merged.values()) {
    if (!r.player_id) continue;
    const prev = byPlayer.get(r.player_id);
    if (!prev) {
      byPlayer.set(r.player_id, {
        player_id: r.player_id,
        player_name: r.player_name,
        best_score: r.score,
        total_kills: r.kills,
        total_wins: r.won ? 1 : 0,
        matches_played: 1,
      });
    } else {
      prev.player_name = r.player_name || prev.player_name;
      prev.best_score = Math.max(prev.best_score, r.score);
      prev.total_kills += r.kills;
      prev.total_wins += r.won ? 1 : 0;
      prev.matches_played += 1;
    }
  }

  const allRanked = Array.from(byPlayer.values())
    .sort((a, b) => b.best_score - a.best_score || b.total_kills - a.total_kills)
    .map((row, idx) => ({
      rank: idx + 1,
      ...row,
    }));

  const myRank = targetPlayerId
    ? allRanked.find((r) => r.player_id === targetPlayerId) ?? null
    : null;

  return { storageMode, period, entries: allRanked.slice(0, limit), myRank };
}
