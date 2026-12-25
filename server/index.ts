import { createServer } from 'http';
import express from 'express';
import cors from 'cors';
import colyseus from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ArenaRoom, privateRoomCodes } from './ArenaRoom.js';
import {
  computeAdminStats,
  endAnalyticsSession,
  extractClientIp,
  heartbeatAnalyticsSession,
  recordAnalyticsMatch,
  startAnalyticsSession,
} from './analytics.js';
import {
  getGlobalLeaderboard,
  saveMatchScore,
  validateScorePayload,
} from './leaderboard.js';
import {
  creditBoundedReward,
  getOrCreateProfile,
  purchaseProfileItem,
  updateProfilePreferences,
} from './profiles.js';

const { Server } = colyseus;

const PORT = Number(process.env.PORT) || 2567;
const app = express();

// Allow official frontend domains + local dev
const ALLOWED_ORIGINS = [
  'https://jj-car-clash-1.onrender.com',
  'https://jj-car-clash.onrender.com',
  'http://localhost:5173',
  'http://localhost:4173',
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin) || origin.endsWith('.onrender.com')) {
        callback(null, true);
      } else {
        callback(null, true); // keep permissive for CrazyGames/iframe embeds
      }
    },
    allowedHeaders: ['Content-Type', 'x-admin-token'],
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);
app.use(express.json());
app.use(express.text({ type: 'text/plain' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'kart-battle-arena-colyseus' });
});

// Resolve a 4-digit private friend room code -> Colyseus roomId
app.get('/room/:code', (req, res) => {
  const code = String(req.params.code || '').replace(/\D/g, '').slice(0, 4);
  const roomId = privateRoomCodes.get(code);
  if (!roomId) {
    res.status(404).json({ ok: false, error: 'Room not found' });
    return;
  }
  res.json({ ok: true, roomCode: code, roomId });
});

// Analytics: session start (device, referrer, mode, weather, IP geo)
app.post('/api/analytics/join', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      session_id?: string;
      player_name?: string;
      device?: string;
      browser_os?: string;
      referrer?: string;
      mode?: string;
      room_code?: string | null;
      weather?: string | null;
    };
    const ip = extractClientIp(req.headers['x-forwarded-for'], req.socket.remoteAddress);
    const headerCountry = String(
      req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'] || ''
    ).trim();
    const rec = await startAnalyticsSession({
      sessionId: body.session_id,
      playerName: body.player_name,
      device: body.device,
      browserOs: body.browser_os,
      ip,
      headerCountry,
      referrer: body.referrer || (req.headers.referer as string | undefined),
      mode: body.mode,
      roomCode: body.room_code,
      weather: body.weather,
    });
    res.json({ ok: true, session_id: rec.session_id });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

// Analytics: throttled 30s heartbeat
app.post('/api/analytics/heartbeat', (req, res) => {
  try {
    const sessionId = (req.body as { session_id?: string } | undefined)?.session_id;
    heartbeatAnalyticsSession(sessionId);
    res.json({ ok: true });
  } catch {
    res.status(200).json({ ok: true });
  }
});

// Analytics: match lifecycle completion (deathmatch, elimination, f1, 4v4)
app.post('/api/analytics/match', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      session_id?: string;
      player_name?: string;
      mode?: string;
      room_type?: string;
      room_code?: string | null;
      kills?: number;
      deaths?: number;
      placement?: number | null;
      team_win?: boolean | null;
      duration_sec?: number;
    };
    const rec = await recordAnalyticsMatch({
      sessionId: body.session_id,
      playerName: body.player_name,
      mode: body.mode,
      roomType: body.room_type,
      roomCode: body.room_code,
      kills: body.kills,
      deaths: body.deaths,
      placement: body.placement,
      teamWin: body.team_win,
      durationSec: body.duration_sec,
    });
    res.json({ ok: true, match_id: rec.match_id });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

// Analytics: beacon-friendly leave endpoint (works on tab close)
app.post('/api/analytics/leave', (req, res) => {
  try {
    let payload = req.body;
    if (typeof payload === 'string') {
      payload = JSON.parse(payload);
    }
    const sessionId = (payload as { session_id?: string } | undefined)?.session_id;
    endAnalyticsSession(sessionId);
    res.json({ ok: true });
  } catch {
    res.status(200).json({ ok: true });
  }
});

// Persistent player match score submission (real humans only, server-validated)
const lastScoreByIp = new Map<string, number>();
app.post('/api/scores', async (req, res) => {
  const parsed = validateScorePayload(req.body);
  if (!parsed.ok) {
    res.status(400).json({ ok: false, error: parsed.error });
    return;
  }
  // Spam rokne ke liye: ek IP se 20 sec mein ek score
  const ip = String(extractClientIp(req.headers['x-forwarded-for'], req.socket.remoteAddress));
  if (Date.now() - (lastScoreByIp.get(ip) ?? 0) < 20000) {
    res.status(429).json({ ok: false, error: 'Too many scores.' });
    return;
  }
  lastScoreByIp.set(ip, Date.now());
  try {
    const rec = await saveMatchScore(parsed.data);
    res.json({ ok: true, score_id: rec.score_id });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

// Global Leaderboard (GET /api/leaderboard?period=daily|weekly|lifetime&mode=all&limit=100&playerId=...)
app.get('/api/leaderboard', async (req, res) => {
  try {
    const period = String(req.query.period || 'lifetime');
    const mode = String(req.query.mode || 'all');
    const limit = Number(req.query.limit || 100);
    const playerId = String(req.query.playerId || '');
    const result = await getGlobalLeaderboard(mode, limit, playerId, period);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

// Persistent Player Profile Endpoints (Supabase + Memory fallback)
app.get('/api/profile', async (req, res) => {
  const playerId = String(req.query.playerId || '').trim().slice(0, 48);
  const nickname = String(req.query.nickname || '').trim().slice(0, 16);
  if (playerId.length < 4) {
    res.status(400).json({ ok: false, error: 'Invalid playerId.' });
    return;
  }
  try {
    const profile = await getOrCreateProfile(playerId, nickname || undefined);
    res.json({ ok: true, profile });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

app.post('/api/profile/sync', async (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim().slice(0, 48) : '';
  if (playerId.length < 4) {
    res.status(400).json({ ok: false, error: 'Invalid playerId.' });
    return;
  }
  try {
    const profile = await updateProfilePreferences(playerId, {
      nickname: typeof body?.nickname === 'string' ? body.nickname : undefined,
      equipped_kart: typeof body?.equipped_kart === 'string' ? body.equipped_kart : undefined,
      equipped_skin: typeof body?.equipped_skin === 'string' ? body.equipped_skin : undefined,
      equipped_trail: typeof body?.equipped_trail === 'string' ? body.equipped_trail : undefined,
    });
    res.json({ ok: true, profile });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

app.post('/api/profile/purchase', async (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim().slice(0, 48) : '';
  const itemType = typeof body?.itemType === 'string' ? body.itemType : '';
  const itemId = typeof body?.itemId === 'string' ? body.itemId.trim().slice(0, 48) : '';
  const currency = body?.currency === 'gems' ? 'gems' : 'coins';

  if (
    playerId.length < 4 ||
    (itemType !== 'vehicle' && itemType !== 'skin' && itemType !== 'trail' && itemType !== 'upgrade') ||
    !itemId
  ) {
    res.status(400).json({ ok: false, error: 'Invalid purchase payload.' });
    return;
  }
  try {
    const result = await purchaseProfileItem({
      playerId,
      itemType,
      itemId,
      currency,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

app.post('/api/profile/reward', async (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const playerId = typeof body?.playerId === 'string' ? body.playerId.trim().slice(0, 48) : '';
  if (playerId.length < 4) {
    res.status(400).json({ ok: false, error: 'Invalid playerId.' });
    return;
  }
  try {
    const result = await creditBoundedReward({
      playerId,
      coinsDelta: Number(body?.coinsDelta || 0),
      gemsDelta: Number(body?.gemsDelta || 0),
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

// Protected Admin Analytics Endpoint (requires x-admin-token header)
app.get('/api/admin/stats', async (req, res) => {
  const configuredToken = process.env.ADMIN_TOKEN?.trim();
  const providedToken = String(req.headers['x-admin-token'] || '').trim();

  if (!configuredToken) {
    res.status(503).json({
      ok: false,
      error: 'ADMIN_TOKEN environment variable is not configured on the server.',
    });
    return;
  }
  if (!providedToken || providedToken !== configuredToken) {
    res.status(401).json({ ok: false, error: 'Unauthorized: invalid admin token.' });
    return;
  }

  try {
    const stats = await computeAdminStats();
    res.json({ ok: true, ...stats });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

const httpServer = createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
  }),
});

// Register public Quick Play & Private Friend Room handlers
gameServer.define('arena', ArenaRoom).filterBy(['isPrivate']);

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[Colyseus] Kart Battle Arena server listening on http://0.0.0.0:${PORT}`);
});
