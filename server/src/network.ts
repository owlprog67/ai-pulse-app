import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import webpush from 'web-push';
import type { PairingInfo } from './types.js';

export interface PersistedServerConfig {
  authToken: string;
  publicUrl: string | null;
  vapidPublicKey: string;
  vapidPrivateKey: string;
}

export class NetworkPairingService {
  private configPath: string;
  private config: PersistedServerConfig;

  constructor(dataDir: string, private port: number) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.configPath = path.join(dataDir, 'server-config.json');
    this.config = this.loadOrCreateConfig();
  }

  private loadOrCreateConfig(): PersistedServerConfig {
    try {
      if (fs.existsSync(this.configPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf-8')) as Partial<PersistedServerConfig>;
        if (parsed.authToken && parsed.vapidPublicKey && parsed.vapidPrivateKey) {
          return {
            authToken: parsed.authToken,
            publicUrl: process.env.AI_PULSE_PUBLIC_URL?.trim() || parsed.publicUrl || null,
            vapidPublicKey: parsed.vapidPublicKey,
            vapidPrivateKey: parsed.vapidPrivateKey,
          };
        }
      }
    } catch {
      // Regenerate below
    }

    const vapid = webpush.generateVAPIDKeys();
    const fresh: PersistedServerConfig = {
      authToken: process.env.AI_PULSE_TOKEN?.trim() || crypto.randomBytes(18).toString('base64url'),
      publicUrl: process.env.AI_PULSE_PUBLIC_URL?.trim() || null,
      vapidPublicKey: vapid.publicKey,
      vapidPrivateKey: vapid.privateKey,
    };
    this.saveConfig(fresh);
    return fresh;
  }

  private saveConfig(cfg: PersistedServerConfig): void {
    fs.writeFileSync(this.configPath, JSON.stringify(cfg, null, 2), 'utf-8');
  }

  public getConfig(): PersistedServerConfig {
    return this.config;
  }

  public setPublicUrl(url: string | null): void {
    const cleaned = url ? url.trim().replace(/\/+$/, '') : null;
    this.config = { ...this.config, publicUrl: cleaned || null };
    this.saveConfig(this.config);
  }

  public rotateToken(): string {
    const nextToken = crypto.randomBytes(18).toString('base64url');
    this.config = { ...this.config, authToken: nextToken };
    this.saveConfig(this.config);
    return nextToken;
  }

  public detectLanIp(): string {
    const ifaces = os.networkInterfaces();
    const candidates: Array<{ address: string; score: number }> = [];

    for (const [name, list] of Object.entries(ifaces)) {
      if (!list) continue;
      const lower = name.toLowerCase();
      if (
        lower.includes('wsl') ||
        lower.includes('hyper-v') ||
        lower.includes('vethernet') ||
        lower.includes('docker') ||
        lower.includes('virtualbox') ||
        lower.includes('vmware') ||
        lower.includes('loopback')
      ) {
        continue;
      }

      for (const info of list) {
        if (info.family !== 'IPv4' || info.internal) continue;
        let score = 10;
        if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) score += 40;
        if (lower.includes('ethernet') || lower.includes('eth')) score += 25;
        if (info.address.startsWith('192.168.')) score += 30;
        else if (info.address.startsWith('10.')) score += 20;
        else if (info.address.startsWith('172.')) score += 10;
        candidates.push({ address: info.address, score });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates[0]?.address ?? '127.0.0.1';
  }

  public async getPairingInfo(): Promise<PairingInfo> {
    const lanIp = this.detectLanIp();
    const localBase = `http://${lanIp}:${this.port}`;
    const activeBase = this.config.publicUrl || localBase;
    const activeUrl = `${activeBase}/?token=${encodeURIComponent(this.config.authToken)}`;

    const qrDataUrl = await QRCode.toDataURL(activeUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 220,
      color: {
        dark: '#EAECEF',
        light: '#12151C',
      },
    });

    const qrSvg = await QRCode.toString(activeUrl, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
      color: {
        dark: '#EAECEF',
        light: '#12151C',
      },
    });

    return {
      port: this.port,
      lanIp,
      localUrl: `${localBase}/?token=${encodeURIComponent(this.config.authToken)}`,
      publicUrl: this.config.publicUrl,
      activeUrl,
      token: this.config.authToken,
      qrDataUrl,
      qrSvg,
      scriptableConfig: {
        serverUrl: activeBase,
        token: this.config.authToken,
      },
    };
  }
}
