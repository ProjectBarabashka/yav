import express from 'express';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { GameRoom } from './rooms/GameRoom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 2567;

const app = express();
const httpServer = createServer(app);

const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer })
});

gameServer.define('game_room', GameRoom);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', project: 'Явь Online' });
});

// Раздаём собранный клиент (client/dist) с того же порта, что и
// WebSocket-сервер — так для доступа извне (туннель/публичный IP)
// достаточно пробросить ОДИН порт, а не два по отдельности.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/health') || req.path.startsWith('/matchmake')) return next();
  res.sendFile(path.join(clientDist, 'index.html'));
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[Явь] Сервер запущен на ws://localhost:${PORT}`);
  console.log(`[Явь] Игра (клиент+сервер вместе) доступна на http://localhost:${PORT}`);
});
