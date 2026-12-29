import fs from 'node:fs';
import path from 'node:path';
import http2 from 'node:http2';
import crypto from 'node:crypto';
import webpush, { type PushSubscription } from 'web-push';
import type { Project, PulseEvent } from './types.js';

interface IosActivityRegistration {
  activityId: string;
  pushToken: string;
  bundleId: string;
  sandbox: boolean;
  updatedAt: number;
}

export class PushNotificationService {
  private subsPath: string;
  private iosPath: string;
  private subscriptions: PushSubscription[] = [];
  private iosActivities = new Map<string, IosActivityRegistration>();

  constructor(
    dataDir: string,
    private vapidPublicKey: string,
    private vapidPrivateKey: string
  ) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.subsPath = path.join(dataDir, 'webpush-subscriptions.json');
    this.iosPath = path.join(dataDir, 'ios-live-activities.json');

    webpush.setVapidDetails('mailto:ai-pulse@localhost', this.vapidPublicKey, this.vapidPrivateKey);
    this.loadState();
  }

  private loadState(): void {
    try {
      if (fs.existsSync(this.subsPath)) {
        this.subscriptions = JSON.parse(fs.readFileSync(this.subsPath, 'utf-8')) as PushSubscription[];
      }
    } catch {
      this.subscriptions = [];
    }

    try {
      if (fs.existsSync(this.iosPath)) {
        const list = JSON.parse(fs.readFileSync(this.iosPath, 'utf-8')) as IosActivityRegistration[];
        for (const item of list) {
          this.iosActivities.set(item.activityId, item);
        }
      }
    } catch {
      this.iosActivities.clear();
    }
  }

  private saveSubscriptions(): void {
    try {
      fs.writeFileSync(this.subsPath, JSON.stringify(this.subscriptions, null, 2), 'utf-8');
    } catch {
      // Ignore write failures
    }
  }

  private saveIosActivities(): void {
    try {
      fs.writeFileSync(
        this.iosPath,
        JSON.stringify(Array.from(this.iosActivities.values()), null, 2),
        'utf-8'
      );
    } catch {
      // Ignore write failures
    }
  }

  public getVapidPublicKey(): string {
    return this.vapidPublicKey;
  }

  public getStats(): { webPushCount: number; iosLiveActivities: number; apnsConfigured: boolean } {
    return {
      webPushCount: this.subscriptions.length,
      iosLiveActivities: this.iosActivities.size,
      apnsConfigured: this.isApnsConfigured(),
    };
  }

  public subscribeWebPush(sub: PushSubscription): void {
    if (!sub?.endpoint) return;
    const exists = this.subscriptions.some((s) => s.endpoint === sub.endpoint);
    if (!exists) {
      this.subscriptions.push(sub);
      this.saveSubscriptions();
    }
  }

  public unsubscribeWebPush(endpoint: string): void {
    const before = this.subscriptions.length;
    this.subscriptions = this.subscriptions.filter((s) => s.endpoint !== endpoint);
    if (this.subscriptions.length !== before) {
      this.saveSubscriptions();
    }
  }

  public registerIosLiveActivity(reg: Omit<IosActivityRegistration, 'updatedAt'>): void {
    this.iosActivities.set(reg.activityId, { ...reg, updatedAt: Date.now() });
    this.saveIosActivities();
  }

  public unregisterIosLiveActivity(activityId: string): void {
    if (this.iosActivities.delete(activityId)) {
      this.saveIosActivities();
    }
  }

  public async notifyEvent(ev: PulseEvent): Promise<void> {
    if (ev.type !== 'waiting_for_user' && ev.type !== 'done' && ev.type !== 'error') {
      return;
    }
    await this.broadcastWebPush({
      title: `AI Pulse · ${ev.title}`,
      body: ev.message,
      tag: `ai-pulse-${ev.projectId}`,
      projectId: ev.projectId,
      type: ev.type,
    });
  }

  public async broadcastWebPush(payload: {
    title: string;
    body: string;
    tag?: string;
    projectId?: string;
    type?: string;
  }): Promise<{ sent: number; failed: number }> {
    if (this.subscriptions.length === 0) {
      return { sent: 0, failed: 0 };
    }

    const body = JSON.stringify(payload);
    let sent = 0;
    let failed = 0;
    const deadEndpoints = new Set<string>();

    await Promise.all(
      this.subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(sub, body);
          sent += 1;
        } catch (err: unknown) {
          failed += 1;
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            deadEndpoints.add(sub.endpoint);
          }
        }
      })
    );

    if (deadEndpoints.size > 0) {
      this.subscriptions = this.subscriptions.filter((s) => !deadEndpoints.has(s.endpoint));
      this.saveSubscriptions();
    }

    return { sent, failed };
  }

  // APNs Push-to-Update bridge for iOS Dynamic Island Live Activities
  private isApnsConfigured(): boolean {
    return Boolean(
      process.env.APNS_KEY_ID &&
        process.env.APNS_TEAM_ID &&
        (process.env.APNS_PRIVATE_KEY_PATH || process.env.APNS_PRIVATE_KEY)
    );
  }

  private createApnsJwt(): string | null {
    if (!this.isApnsConfigured()) return null;
    const keyId = process.env.APNS_KEY_ID!;
    const teamId = process.env.APNS_TEAM_ID!;
    const privateKey =
      process.env.APNS_PRIVATE_KEY ||
      fs.readFileSync(process.env.APNS_PRIVATE_KEY_PATH!, 'utf-8');

    const header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: keyId })).toString('base64url');
    const claims = Buffer.from(
      JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) })
    ).toString('base64url');
    const signer = crypto.createSign('SHA256');
    signer.update(`${header}.${claims}`);
    const signature = signer.sign({ key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return `${header}.${claims}.${signature}`;
  }

  public async pushIosLiveActivityUpdate(project: Project, activeCount: number): Promise<void> {
    if (this.iosActivities.size === 0 || !this.isApnsConfigured()) return;
    const jwt = this.createApnsJwt();
    if (!jwt) return;

    const nowSec = Math.floor(Date.now() / 1000);
    const currentStage = project.stages[project.currentStageIndex];
    const etaEpoch = project.etaSeconds ? nowSec + project.etaSeconds : null;

    const apnsPayload = JSON.stringify({
      aps: {
        timestamp: nowSec,
        event: project.status === 'done' ? 'end' : 'update',
        'content-state': {
          projectName: project.name,
          stageTitle: currentStage?.title ?? project.lastAction,
          status: project.status,
          progress: project.progress / 100,
          stageCount: Math.max(2, project.stages.length),
          completedStages: project.stages.filter((s) => s.status === 'done').length,
          etaEpoch,
          lastAction: project.lastAction,
          activeCount,
        },
        ...(project.status === 'done' ? { 'dismissal-date': nowSec + 120 } : {}),
      },
    });

    for (const reg of this.iosActivities.values()) {
      const host = reg.sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
      const client = http2.connect(host);
      client.on('error', () => {
        client.close();
      });

      const req = client.request({
        ':method': 'POST',
        ':path': `/3/device/${reg.pushToken}`,
        authorization: `bearer ${jwt}`,
        'apns-push-type': 'liveactivity',
        'apns-topic': `${reg.bundleId}.push-type.liveactivity`,
        'apns-priority': '10',
        'content-type': 'application/json',
      });

      req.on('response', () => {
        client.close();
      });
      req.on('error', () => {
        client.close();
      });
      req.write(apnsPayload);
      req.end();
    }
  }
}
