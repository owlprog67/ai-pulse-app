import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { WebSocket } from '@fastify/websocket';
import type { PushSubscription } from 'web-push';
import type { PulseStore } from './store.js';
import type { DemoSimulator } from './demo.js';
import type { NetworkPairingService } from './network.js';
import type { PushNotificationService } from './push.js';
import type { AntigravityWatcher } from './antigravity.js';
import type { ChatService, ProviderId } from './chat.js';
import type { PCProviderBridge } from './pcBridge.js';
import type { ProjectUpsertInput, StageUpdateInput } from './types.js';

interface RouteDeps {
  store: PulseStore;
  demo: DemoSimulator;
  pairing: NetworkPairingService;
  push: PushNotificationService;
  antigravity: AntigravityWatcher;
  chat: ChatService;
  pcBridge: PCProviderBridge;
}

function isTrustedDirectLocal(req: FastifyRequest): boolean {
  const ip = req.ip;
  const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip === 'localhost';
  if (!isLoopback) return false;
  // Never bypass auth for reverse-proxied traffic (Tailscale Funnel, Cloudflare Tunnel, nginx)
  if (req.headers['x-forwarded-for'] || req.headers['x-forwarded-host'] || req.headers['cf-connecting-ip']) {
    return false;
  }
  const host = String(req.headers.host ?? '').toLowerCase();
  return host.startsWith('127.0.0.1') || host.startsWith('localhost') || host.startsWith('[::1]');
}

function extractToken(req: FastifyRequest): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const query = req.query as Record<string, string | undefined>;
  if (query?.token) return query.token.trim();
  const headerToken = req.headers['x-ai-pulse-token'];
  if (typeof headerToken === 'string') return headerToken.trim();
  return null;
}

export function registerRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { store, demo, pairing, push, antigravity, chat, pcBridge } = deps;
  const sockets = new Set<WebSocket>();

  const requireAuth = async (req: FastifyRequest, reply: FastifyReply) => {
    if (isTrustedDirectLocal(req)) return;
    const token = extractToken(req);
    if (token !== pairing.getConfig().authToken) {
      return reply.code(401).send({
        error: 'Unauthorized',
        message: 'Передайте корректный Bearer токен или ?token= из QR-кода AI Pulse',
      });
    }
  };

  // Broadcast store changes to all connected WebSockets & push bridges
  store.subscribe(({ type, payload }) => {
    const wire = JSON.stringify({ type, payload, serverTime: Date.now() });
    for (const ws of sockets) {
      if (ws.readyState === 1) {
        ws.send(wire);
      }
    }

    if (type === 'event') {
      void push.notifyEvent(payload as Parameters<PushNotificationService['notifyEvent']>[0]);
    } else if (type === 'project_upsert') {
      const primary = store.getPrimaryProject();
      if (primary) {
        const activeCount = store
          .getSortedProjects()
          .filter((p) => p.status === 'working' || p.status === 'waiting_for_user').length;
        void push.pushIosLiveActivityUpdate(primary, activeCount);
      }
    }
  });

  // Broadcast live chat replies to all connected WebSockets
  chat.subscribe((payload) => {
    const wire = JSON.stringify({ type: 'chat_update', payload, serverTime: Date.now() });
    for (const ws of sockets) {
      if (ws.readyState === 1) {
        ws.send(wire);
      }
    }
  });

  // Public minimal healthcheck
  app.get('/api/health', async () => ({
    ok: true,
    service: 'ai-pulse-core',
    serverTime: Date.now(),
    push: push.getStats(),
    antigravity: store.getAntigravityStatus(),
  }));

  // Snapshot
  app.get('/api/state', { preHandler: requireAuth }, async () => store.getSnapshot());

  // Lightweight summary for iPhone Scriptable / WidgetKit
  app.get('/api/widget/summary', { preHandler: requireAuth }, async () => store.getWidgetSummary());

  // QR & Pairing info
  app.get('/api/pairing', { preHandler: requireAuth }, async () => pairing.getPairingInfo());

  app.post<{ Body: { publicUrl?: string | null } }>(
    '/api/pairing/public-url',
    { preHandler: requireAuth },
    async (req) => {
      pairing.setPublicUrl(req.body?.publicUrl ?? null);
      return pairing.getPairingInfo();
    }
  );

  app.post('/api/pairing/rotate-token', { preHandler: requireAuth }, async () => {
    pairing.rotateToken();
    return pairing.getPairingInfo();
  });

  // Configure Antigravity connection dynamically if launched outside IDE shell
  app.post<{ Body: { lsAddress?: string; csrfToken?: string } }>(
    '/api/antigravity/config',
    { preHandler: requireAuth },
    async (req) => {
      antigravity.configure(req.body?.lsAddress, req.body?.csrfToken);
      return { ok: true, antigravity: store.getAntigravityStatus() };
    }
  );

  // Universal Project Upsert API
  app.patch<{ Params: { id: string }; Body: ProjectUpsertInput }>(
    '/api/projects/:id',
    { preHandler: requireAuth },
    async (req) => {
      const project = store.upsertProject(req.params.id, req.body ?? {});
      return { ok: true, project };
    }
  );

  // Universal Stage Update API (ideal for Claude Code, Cursor, Python/Node pipelines)
  app.post<{ Params: { id: string }; Body: StageUpdateInput }>(
    '/api/projects/:id/stage',
    { preHandler: requireAuth },
    async (req) => {
      const project = store.updateStage(req.params.id, req.body ?? {});
      return { ok: true, project };
    }
  );

  // Confirm waiting_for_user state from overlay or iPhone
  app.post<{ Params: { id: string } }>(
    '/api/projects/:id/confirm',
    { preHandler: requireAuth },
    async (req, reply) => {
      demo.markConfirmed(req.params.id);
      const project = store.confirmWaitingProject(req.params.id);
      if (!project) {
        return reply.code(404).send({ error: 'Project not found' });
      }
      return { ok: true, project };
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/projects/:id',
    { preHandler: requireAuth },
    async (req) => {
      const removed = store.deleteProject(req.params.id);
      return { ok: removed };
    }
  );

  // Generic Event ingestion
  app.post<{
    Body: {
      projectId?: string;
      projectName?: string;
      type?: 'stage_change' | 'waiting_for_user' | 'done' | 'error' | 'info';
      title: string;
      message: string;
    };
  }>('/api/events', { preHandler: requireAuth }, async (req) => {
    const body = req.body;
    const ev = store.addEvent({
      projectId: body.projectId ?? 'system',
      projectName: body.projectName ?? 'AI Pulse',
      type: body.type ?? 'info',
      title: body.title ?? 'Событие',
      message: body.message ?? '',
    });
    return { ok: true, event: ev };
  });

  // Demo Simulator toggle
  app.post<{ Body: { enabled?: boolean } }>(
    '/api/demo/toggle',
    { preHandler: requireAuth },
    async (req) => {
      const next = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !store.isDemoRunning();
      if (next) demo.start();
      else demo.stop();
      return { ok: true, demoRunning: store.isDemoRunning() };
    }
  );

  // Web Push endpoints (iPhone PWA + Desktop browser)
  app.get('/api/push/vapid-public-key', { preHandler: requireAuth }, async () => ({
    publicKey: push.getVapidPublicKey(),
    stats: push.getStats(),
  }));

  app.post<{ Body: PushSubscription }>(
    '/api/push/subscribe',
    { preHandler: requireAuth },
    async (req) => {
      push.subscribeWebPush(req.body);
      return { ok: true, stats: push.getStats() };
    }
  );

  app.post<{ Body: { endpoint: string } }>(
    '/api/push/unsubscribe',
    { preHandler: requireAuth },
    async (req) => {
      push.unsubscribeWebPush(req.body.endpoint);
      return { ok: true, stats: push.getStats() };
    }
  );

  app.post('/api/push/test', { preHandler: requireAuth }, async () => {
    const res = await push.broadcastWebPush({
      title: 'AI Pulse · Проверка связи',
      body: 'Уведомления о завершении этапов и запросах агентов активны',
      tag: 'ai-pulse-test',
      type: 'info',
    });
    return { ok: true, ...res };
  });

  // Native iOS Dynamic Island ActivityKit token registration
  app.post<{
    Body: { activityId: string; pushToken: string; bundleId?: string; sandbox?: boolean };
  }>('/api/ios/live-activity-token', { preHandler: requireAuth }, async (req) => {
    push.registerIosLiveActivity({
      activityId: req.body.activityId,
      pushToken: req.body.pushToken,
      bundleId: req.body.bundleId ?? 'com.aipulse.companion',
      sandbox: req.body.sandbox ?? true,
    });
    return { ok: true, stats: push.getStats() };
  });

  app.delete<{ Params: { activityId: string } }>(
    '/api/ios/live-activity-token/:activityId',
    { preHandler: requireAuth },
    async (req) => {
      push.unregisterIosLiveActivity(req.params.activityId);
      return { ok: true };
    }
  );

  // Detect locally installed AI clients/CLIs on the user's PC + whether server has saved API key
  app.get('/api/pc/providers', { preHandler: requireAuth }, async (req) => {
    const query = req.query as Record<string, string | undefined>;
    const force = query?.refresh === '1';
    const raw = await pcBridge.detectProviders(force);
    const providers = raw.map((p) => ({
      ...p,
      hasApiKey: chat.hasProviderApiKey(p.id),
    }));
    return { ok: true, providers };
  });

  app.post<{ Body: { provider: ProviderId; apiKey: string } }>(
    '/api/pc/provider-key',
    { preHandler: requireAuth },
    async (req, reply) => {
      if (!req.body?.provider) {
        return reply.code(400).send({ ok: false, error: 'Не указана нейросеть' });
      }
      chat.setProviderApiKey(req.body.provider, req.body.apiKey ?? '');
      return { ok: true, provider: req.body.provider, hasApiKey: chat.hasProviderApiKey(req.body.provider) };
    }
  );

  app.post<{ Params: { provider: ProviderId } }>(
    '/api/pc/install-hook/:provider',
    { preHandler: requireAuth },
    async (req) => {
      const info = await pairing.getPairingInfo();
      const base = info.publicUrl || `http://127.0.0.1:4789`;
      return pcBridge.installLocalHook(req.params.provider, base, pairing.getConfig().authToken);
    }
  );

  // Chat & Prompt execution endpoints (list saved chats, read messages, create chat, send follow-up prompt)
  app.get('/api/chats', { preHandler: requireAuth }, async () => ({
    ok: true,
    chats: chat.listThreads(),
  }));

  app.get<{ Params: { id: string } }>(
    '/api/chat/:id/messages',
    { preHandler: requireAuth },
    async (req) => {
      const state = await chat.getThreadState(req.params.id);
      return {
        ok: true,
        projectId: req.params.id,
        title: state.title,
        isThinking: state.isThinking,
        messages: state.messages,
      };
    }
  );

  app.post<{
    Body: { provider: ProviderId; title?: string; prompt: string; apiKey?: string; model?: string };
  }>('/api/chat/create', { preHandler: requireAuth }, async (req, reply) => {
    if (!req.body?.prompt?.trim()) {
      return reply.code(400).send({ ok: false, error: 'Введите текст промпта' });
    }
    return await chat.createChat(req.body);
  });

  app.post<{
    Params: { id: string };
    Body: { provider?: ProviderId; prompt: string; apiKey?: string; model?: string };
  }>('/api/chat/:id/send', { preHandler: requireAuth }, async (req, reply) => {
    if (!req.body?.prompt?.trim()) {
      return reply.code(400).send({ ok: false, error: 'Введите текст сообщения' });
    }
    return await chat.sendMessage({
      projectId: req.params.id,
      provider: req.body.provider,
      prompt: req.body.prompt,
      apiKey: req.body.apiKey,
      model: req.body.model,
    });
  });

  // Real-time WebSocket stream
  app.get('/ws', { websocket: true }, (socket, req) => {
    if (!isTrustedDirectLocal(req)) {
      const token = extractToken(req);
      if (token !== pairing.getConfig().authToken) {
        socket.close(4001, 'Unauthorized');
        return;
      }
    }

    sockets.add(socket);
    socket.send(
      JSON.stringify({
        type: 'snapshot',
        payload: store.getSnapshot(),
        serverTime: Date.now(),
      })
    );

    socket.on('message', (raw: Buffer) => {
      try {
        const msg = JSON.parse(raw.toString('utf-8')) as { type?: string };
        if (msg.type === 'ping') {
          socket.send(JSON.stringify({ type: 'pong', serverTime: Date.now() }));
        } else if (msg.type === 'request_snapshot') {
          socket.send(
            JSON.stringify({
              type: 'snapshot',
              payload: store.getSnapshot(),
              serverTime: Date.now(),
            })
          );
        }
      } catch {
        // Ignore malformed frames
      }
    });

    socket.on('close', () => {
      sockets.delete(socket);
    });
  });
}
