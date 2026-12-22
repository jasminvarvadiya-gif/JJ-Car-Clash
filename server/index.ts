import { createServer } from 'http';
import express from 'express';
import cors from 'cors';
import colyseus from 'colyseus';
const { Server } = colyseus;
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ArenaRoom, privateRoomCodes } from './ArenaRoom.js';

const PORT = Number(process.env.PORT) || 2567;
const app = express();

app.use(cors());
app.use(express.json());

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
