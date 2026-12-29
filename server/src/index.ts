import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import { PulseStore } from './store.js';
import { AntigravityWatcher } from './antigravity.js';
import { DemoSimulator } from './demo.js';
import { NetworkPairingService } from './network.js';
import { PushNotificationService } from './push.js';
import { PCProviderBridge } from './pcBridge.js';
import { ChatService } from './chat.js';
import { registerRoutes } from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const dataDir = path.join(rootDir, 'server', 'data');
const webDistDir = path.join(rootDir, 'web', 'dist');

const PORT = Number(process.env.AI_PULSE_PORT ?? 4789);
const HOST = process.env.AI_PULSE_HOST ?? '0.0.0.0';

async function main(): Promise<void> {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
    },
  });

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  await app.register(websocket);

  const store = new PulseStore(dataDir);
  const pairing = new NetworkPairingService(dataDir, PORT);
  const cfg = pairing.getConfig();
  const push = new PushNotificationService(dataDir, cfg.vapidPublicKey, cfg.vapidPrivateKey);
  const demo = new DemoSimulator(store);
  const antigravity = new AntigravityWatcher(store, dataDir);
  const pcBridge = new PCProviderBridge(store);
  const chat = new ChatService(dataDir, store, antigravity, pcBridge);
  antigravity.setHiddenCheck((convId) => chat.isHiddenConversation(convId));

  registerRoutes(app, { store, demo, pairing, push, antigravity, chat, pcBridge });

  // Serve built PWA frontend dynamically from disk (wildcard: true so rebuilds never 404)
  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: true,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/ws') || req.url.startsWith('/assets/')) {
        return reply.code(404).send({ error: 'Not Found' });
      }
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
      return reply.sendFile('index.html');
    });
  }

  antigravity.start(3000);

  if (process.env.AI_PULSE_DEMO === '1') {
    demo.start();
  }

  const shutdown = async () => {
    antigravity.stop();
    demo.stop();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ port: PORT, host: HOST });

  const info = await pairing.getPairingInfo();
  console.log('');
  console.log('======================================================');
  console.log('  AI Pulse Core — Running');
  console.log(`  Local:    http://127.0.0.1:${PORT}`);
  console.log(`  LAN PWA:  ${info.localUrl}`);
  if (info.publicUrl) {
    console.log(`  Public:   ${info.activeUrl}`);
  }
  console.log(`  Token:    ${info.token}`);
  console.log('======================================================');
  console.log('');
}

main().catch((err) => {
  console.error('Fatal error starting AI Pulse Core:', err);
  process.exit(1);
});
