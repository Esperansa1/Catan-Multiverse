import express from 'express';
import { createServer } from 'node:http';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { E2E_HOOKS, E2E_MAX_PAYLOAD } from './e2e.js';
import { GameRoom } from './room.js';
import { SERVER } from './config.js';

const app = express();
app.get('/health', (_request, response) => response.json({ status: 'ok' }));
const httpServer = createServer(app);
const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer, ...(E2E_HOOKS ? { maxPayload: E2E_MAX_PAYLOAD } : {}) }) });
gameServer.define('game', GameRoom);
gameServer.listen(SERVER.port).then(() => console.log(`Game server listening on ${SERVER.port}`));
