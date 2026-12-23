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
