import crypto from 'crypto';

export type AnalyticsDevice = 'mobile' | 'tablet' | 'desktop';
export type AnalyticsMode = 'quick' | 'private';

export interface SessionRecord {
  session_id: string;
  player_name: string;
  ip: string;
  device: AnalyticsDevice;
  browser_os: string;
  country: string;
  city: string;
  referrer: string;
  mode: AnalyticsMode;
  room_code: string | null;
  weather: string | null;
  joined_at: string; // ISO string
  left_at: string | null;
  duration_sec: number;
  active: boolean;
}

export interface MatchRecord {
  match_id: string;
  session_id: string | null;
  player_name: string;
  mode: 'deathmatch' | 'elimination' | 'f1' | '4v4' | 'crownrush';
  room_type: 'quickmatch' | 'private_code';
  room_code: string | null;
  kills: number;
  deaths: number;
  placement: number | null;
  team_win: boolean | null;
  duration_sec: number;
  ended_at: string;
}

export interface RoomMetaSnapshot {
  roomId: string;
  isPrivate: boolean;
  roomCode: string;
  mode: string;
  realPlayers: number;
}

export interface AdminStatsResponse {
  livePlayers: number;
  activeRooms: number;
  quickMatches: number;
  privateRooms: number;
  totalSessionsToday: number;
  totalMatchesToday: number;
  avgPlaytimeSec: number;
  totalPlaytimeSec: number;
  topCountries: Array<{ label: string; count: number }>;
  topReferrers: Array<{ label: string; count: number }>;
  modeBreakdown: Array<{ label: string; count: number }>;
  deviceSplit: { mobile: number; tablet: number; desktop: number };
  storageMode: 'supabase' | 'memory';
  recentSessions: SessionRecord[];
  recentMatches: MatchRecord[];
}

const MAX_MEMORY_SESSIONS = 500;
const sessionsById = new Map<string, SessionRecord>();
const matchesById = new Map<string, MatchRecord>();
const activeRooms = new Map<string, RoomMetaSnapshot>();

// Optional Supabase REST persistence (zero SDK bundle weight!)
function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export function normalizeReferrer(raw?: string | null): string {
  const val = (raw || '').trim().toLowerCase();
  if (!val) return 'Direct';
  if (val.includes('instagram')) return 'Instagram';
  if (val.includes('whatsapp') || val.includes('wa.me')) return 'WhatsApp';
  if (val.includes('crazygames')) return 'CrazyGames';
  if (val.includes('poki')) return 'Poki';
  if (val.includes('youtube') || val.includes('youtu.be')) return 'YouTube';
  if (val.includes('tiktok')) return 'TikTok';
  if (val.includes('twitter') || val.includes('x.com')) return 'X / Twitter';
  if (val.includes('facebook') || val.includes('fb.')) return 'Facebook';
  if (val.includes('reddit')) return 'Reddit';
  if (val.includes('discord')) return 'Discord';
  if (val.includes('google')) return 'Google';
  if (val.includes('localhost') || val.includes('127.0.0.1')) return 'Local Dev';

  try {
    const host = new URL(raw!).hostname.replace(/^www\./, '');
    return host || 'Direct';
  } catch {
    return raw!.slice(0, 32) || 'Direct';
  }
}

export function extractClientIp(
  forwardedFor?: string | string[],
  remoteAddress?: string
): string {
  const raw = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
  if (raw) {
    const first = raw.split(',')[0]?.trim();
    if (first) return first;
  }
  return (remoteAddress || '').replace(/^::ffff:/, '');
}

async function lookupGeo(ip: string): Promise<{ country: string; city: string }> {
  if (!ip || ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.')) {
    return { country: 'Local', city: 'Dev' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1400);
  try {
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,city`,
      { signal: controller.signal }
    );
    if (!res.ok) return { country: 'Unknown', city: 'Unknown' };
    const data = (await res.json()) as { status?: string; country?: string; city?: string };
    if (data.status === 'success') {
      return {
        country: data.country || 'Unknown',
        city: data.city || 'Unknown',
      };
    }
  } catch {
    // Never block session creation if geo service is slow or rate-limited
  } finally {
    clearTimeout(timer);
  }
  return { country: 'Unknown', city: 'Unknown' };
}

async function upsertSupabaseSession(rec: SessionRecord): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg) return;
  const basePayload = {
    session_id: rec.session_id,
    player_name: rec.player_name,
    device: rec.device,
    country: rec.country,
    city: rec.city,
    referrer: rec.referrer,
    mode: rec.mode,
    room_code: rec.room_code,
    weather: rec.weather,
    joined_at: rec.joined_at,
    left_at: rec.left_at,
    duration_sec: rec.duration_sec,
  };
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates',
  };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/sessions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...basePayload, ip: rec.ip, browser_os: rec.browser_os }),
    });
    if (!res.ok) {
      // Fallback if optional `ip` / `browser_os` columns haven't been added in Supabase yet
      const res2 = await fetch(`${cfg.url}/rest/v1/sessions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...basePayload, ip: rec.ip }),
      });
      if (!res2.ok) {
        await fetch(`${cfg.url}/rest/v1/sessions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(basePayload),
        });
      }
    }
  } catch (err) {
    console.warn('[Analytics] Supabase upsert skipped:', err);
  }
}

async function insertSupabaseMatch(rec: MatchRecord): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/rest/v1/matches`, {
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
    // Gracefully ignore if `matches` table hasn't been created yet
  }
}

async function fetchSupabaseMatches(limit = 200): Promise<MatchRecord[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/matches?select=*&order=ended_at.desc&limit=${limit}`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Partial<MatchRecord>>;
    return rows.map((r) => ({
      match_id: String(r.match_id || ''),
      session_id: r.session_id ?? null,
      player_name: String(r.player_name || 'Racer'),
      mode:
        r.mode === 'elimination' || r.mode === 'f1' || r.mode === '4v4'
          ? r.mode
          : 'deathmatch',
      room_type: r.room_type === 'private_code' ? 'private_code' : 'quickmatch',
      room_code: r.room_code ?? null,
      kills: Number(r.kills || 0),
      deaths: Number(r.deaths || 0),
      placement: typeof r.placement === 'number' ? r.placement : null,
      team_win: typeof r.team_win === 'boolean' ? r.team_win : null,
      duration_sec: Number(r.duration_sec || 0),
      ended_at: String(r.ended_at || new Date().toISOString()),
    }));
  } catch {
    return null;
  }
}

async function fetchSupabaseSessions(limit = 500): Promise<SessionRecord[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/sessions?select=*&order=joined_at.desc&limit=${limit}`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<Partial<SessionRecord>>;
    return rows.map((r) => ({
      session_id: String(r.session_id || ''),
      player_name: String(r.player_name || 'Racer'),
      ip: String(r.ip || 'Unknown'),
      device: r.device === 'mobile' ? 'mobile' : r.device === 'tablet' ? 'tablet' : 'desktop',
      browser_os: String(r.browser_os || 'Unknown'),
      country: String(r.country || 'Unknown'),
      city: String(r.city || 'Unknown'),
      referrer: String(r.referrer || 'Direct'),
      mode: r.mode === 'private' ? 'private' : 'quick',
      room_code: r.room_code ?? null,
      weather: r.weather ?? null,
      joined_at: String(r.joined_at || new Date().toISOString()),
      left_at: r.left_at ?? null,
      duration_sec: Number(r.duration_sec || 0),
      active: sessionsById.get(String(r.session_id))?.active ?? !r.left_at,
    }));
  } catch {
    return null;
  }
}

export async function startAnalyticsSession(params: {
  sessionId?: string;
  playerName?: string;
  device?: string;
  browserOs?: string;
  ip?: string;
  headerCountry?: string;
  referrer?: string;
  mode?: string;
  roomCode?: string | null;
  weather?: string | null;
}): Promise<SessionRecord> {
  const sessionId =
    params.sessionId && params.sessionId.length >= 8 ? params.sessionId : crypto.randomUUID();
  const device: AnalyticsDevice =
    params.device === 'mobile' ? 'mobile' : params.device === 'tablet' ? 'tablet' : 'desktop';
  const mode: AnalyticsMode = params.mode === 'private' ? 'private' : 'quick';
  const geo = await lookupGeo(params.ip || '');
  const country =
    geo.country !== 'Unknown'
      ? geo.country
      : params.headerCountry && params.headerCountry.length > 0
        ? params.headerCountry
        : 'Unknown';

  const rec: SessionRecord = {
    session_id: sessionId,
    player_name: (params.playerName || 'Racer').trim().slice(0, 16) || 'Racer',
    ip: (params.ip || '').trim() || 'Unknown',
    device,
    browser_os: (params.browserOs || 'Unknown').trim().slice(0, 32) || 'Unknown',
    country,
    city: geo.city,
    referrer: normalizeReferrer(params.referrer),
    mode,
    room_code: params.roomCode || null,
    weather: params.weather || null,
    joined_at: new Date().toISOString(),
    left_at: null,
    duration_sec: 0,
    active: true,
  };

  sessionsById.set(sessionId, rec);
  if (sessionsById.size > MAX_MEMORY_SESSIONS) {
    const oldestKey = sessionsById.keys().next().value;
    if (oldestKey) sessionsById.delete(oldestKey);
  }

  void upsertSupabaseSession(rec);
  return rec;
}

export function heartbeatAnalyticsSession(sessionId?: string): void {
  if (!sessionId) return;
  const rec = sessionsById.get(sessionId);
  if (!rec) return;
  const now = Date.now();
  const joinedMs = new Date(rec.joined_at).getTime();
  rec.duration_sec = Math.max(1, Math.round((now - joinedMs) / 1000));
  rec.active = true;
  void upsertSupabaseSession(rec);
}

export async function recordAnalyticsMatch(params: {
  sessionId?: string;
  playerName?: string;
  mode?: string;
  roomType?: string;
  roomCode?: string | null;
  kills?: number;
  deaths?: number;
  placement?: number | null;
  teamWin?: boolean | null;
  durationSec?: number;
}): Promise<MatchRecord> {
  const mode: MatchRecord['mode'] =
    params.mode === 'elimination' ||
    params.mode === 'f1' ||
    params.mode === '4v4' ||
    params.mode === 'crownrush'
      ? params.mode
      : 'deathmatch';
  const rec: MatchRecord = {
    match_id: crypto.randomUUID(),
    session_id: params.sessionId || null,
    player_name: (params.playerName || 'Racer').trim().slice(0, 16) || 'Racer',
    mode,
    room_type: params.roomType === 'private_code' ? 'private_code' : 'quickmatch',
    room_code: params.roomCode || null,
    kills: Math.max(0, Math.round(params.kills || 0)),
    deaths: Math.max(0, Math.round(params.deaths || 0)),
    placement: typeof params.placement === 'number' ? params.placement : null,
    team_win: typeof params.teamWin === 'boolean' ? params.teamWin : null,
    duration_sec: Math.max(0, Math.round(params.durationSec || 0)),
    ended_at: new Date().toISOString(),
  };

  matchesById.set(rec.match_id, rec);
  if (matchesById.size > MAX_MEMORY_SESSIONS) {
    const oldestKey = matchesById.keys().next().value;
    if (oldestKey) matchesById.delete(oldestKey);
  }
  void insertSupabaseMatch(rec);
  return rec;
}

export function endAnalyticsSession(sessionId?: string): SessionRecord | null {
  if (!sessionId) return null;
  const rec = sessionsById.get(sessionId);
  if (!rec) return null;

  const now = Date.now();
  const joinedMs = new Date(rec.joined_at).getTime();
  rec.left_at = new Date(now).toISOString();
  rec.duration_sec = Math.max(1, Math.round((now - joinedMs) / 1000));
  rec.active = false;

  void upsertSupabaseSession(rec);
  return rec;
}

export function updateRoomSnapshot(snapshot: RoomMetaSnapshot): void {
  activeRooms.set(snapshot.roomId, snapshot);
}

export function removeRoomSnapshot(roomId: string): void {
  activeRooms.delete(roomId);
}

export async function computeAdminStats(): Promise<AdminStatsResponse> {
  const dbSessions = await fetchSupabaseSessions(500);
  const storageMode: 'supabase' | 'memory' = dbSessions ? 'supabase' : 'memory';

  // Merge DB sessions with live in-memory active sessions
  const allMap = new Map<string, SessionRecord>();
  if (dbSessions) {
    for (const s of dbSessions) allMap.set(s.session_id, s);
  }
  for (const s of sessionsById.values()) {
    allMap.set(s.session_id, {
      ...s,
      duration_sec: s.active
        ? Math.max(0, Math.round((Date.now() - new Date(s.joined_at).getTime()) / 1000))
        : s.duration_sec,
    });
  }

  const allSessions = Array.from(allMap.values()).sort(
    (a, b) => new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime()
  );

  // Live room/player stats from Colyseus + active browser sessions
  const rooms = Array.from(activeRooms.values());
  const quickMatches = rooms.filter((r) => !r.isPrivate).length;
  const privateRooms = rooms.filter((r) => r.isPrivate).length;
  const roomPlayers = rooms.reduce((sum, r) => sum + r.realPlayers, 0);
  const activeSessionCount = Array.from(sessionsById.values()).filter((s) => s.active).length;
  const livePlayers = Math.max(roomPlayers, activeSessionCount);

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const todaySessions = allSessions.filter((s) => s.joined_at.startsWith(todayPrefix));

  const dbMatches = await fetchSupabaseMatches(200);
  const matchMap = new Map<string, MatchRecord>();
  if (dbMatches) {
    for (const m of dbMatches) matchMap.set(m.match_id, m);
  }
  for (const m of matchesById.values()) {
    matchMap.set(m.match_id, m);
  }
  const allMatches = Array.from(matchMap.values()).sort(
    (a, b) => new Date(b.ended_at).getTime() - new Date(a.ended_at).getTime()
  );
  const todayMatches = allMatches.filter((m) => m.ended_at.startsWith(todayPrefix));
  const modeCounts = new Map<string, number>();
  for (const m of allMatches) {
    modeCounts.set(m.mode, (modeCounts.get(m.mode) || 0) + 1);
  }

  let totalPlaytimeSec = 0;
  const countryCounts = new Map<string, number>();
  const refCounts = new Map<string, number>();
  const deviceSplit = { mobile: 0, tablet: 0, desktop: 0 };

  for (const s of allSessions) {
    totalPlaytimeSec += Math.max(0, s.duration_sec || 0);
    const geoLabel = s.city && s.city !== 'Unknown' && s.city !== 'Dev'
      ? `${s.country} (${s.city})`
      : s.country || 'Unknown';
    countryCounts.set(geoLabel, (countryCounts.get(geoLabel) || 0) + 1);
    refCounts.set(s.referrer || 'Direct', (refCounts.get(s.referrer || 'Direct') || 0) + 1);
    if (s.device === 'mobile') deviceSplit.mobile += 1;
    else if (s.device === 'tablet') deviceSplit.tablet += 1;
    else deviceSplit.desktop += 1;
  }

  const avgPlaytimeSec =
    allSessions.length > 0 ? Math.round(totalPlaytimeSec / allSessions.length) : 0;

  const sortTop = (map: Map<string, number>, limit = 6) =>
    Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);

  return {
    livePlayers,
    activeRooms: rooms.length,
    quickMatches,
    privateRooms,
    totalSessionsToday: todaySessions.length,
    totalMatchesToday: todayMatches.length,
    avgPlaytimeSec,
    totalPlaytimeSec,
    topCountries: sortTop(countryCounts),
    topReferrers: sortTop(refCounts),
    modeBreakdown: sortTop(modeCounts, 4),
    deviceSplit,
    storageMode,
    recentSessions: allSessions.slice(0, 50),
    recentMatches: allMatches.slice(0, 50),
  };
}
