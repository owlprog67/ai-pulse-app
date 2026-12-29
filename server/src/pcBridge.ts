import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { PulseStore } from './store.js';
import type { ProviderId } from './chat.js';

const execFileAsync = promisify(execFile);

export interface PCProviderStatus {
  id: ProviderId;
  name: string;
  installed: boolean;
  connectionType: string;
  binaryPath?: string;
  detail: string;
  canRunLocally: boolean;
}

async function findExecutable(cmd: string): Promise<string | null> {
  try {
    const checker = process.platform === 'win32' ? 'where.exe' : 'which';
    const { stdout } = await execFileAsync(checker, [cmd], { timeout: 2500 });
    const first = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

export class PCProviderBridge {
  private cache: { ts: number; items: PCProviderStatus[] } | null = null;

  constructor(private store: PulseStore) {}

  public async detectProviders(force = false): Promise<PCProviderStatus[]> {
    const now = Date.now();
    if (!force && this.cache && now - this.cache.ts < 15_000) {
      return this.cache.items;
    }

    const home = os.homedir();
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');

    const [claudeBin, geminiBin, codexBin, grokBin] = await Promise.all([
      findExecutable('claude'),
      findExecutable('gemini'),
      findExecutable('codex'),
      findExecutable('grok'),
    ]);

    const agConnected = Boolean(this.store.getAntigravityStatus().connected);
    const claudeDesktopExists =
      fs.existsSync(path.join(localAppData, 'AnthropicClaude', 'claude.exe')) ||
      fs.existsSync('/Applications/Claude.app');
    const claudeConfigExists = fs.existsSync(path.join(home, '.claude'));
    const geminiDirExists = fs.existsSync(path.join(home, '.gemini'));
    const codexDirExists = fs.existsSync(path.join(home, '.codex'));
    const chatgptDesktopExists =
      fs.existsSync(path.join(localAppData, 'Programs', 'ChatGPT')) ||
      fs.existsSync('/Applications/ChatGPT.app');

    const items: PCProviderStatus[] = [
      {
        id: 'claude',
        name: 'Claude',
        installed: Boolean(claudeBin || claudeDesktopExists),
        connectionType: 'Claude Code Hooks + Local CLI',
        binaryPath: claudeBin || (claudeDesktopExists ? 'Claude Desktop' : undefined),
        detail: claudeBin
          ? `Найден Claude Code CLI (${path.basename(claudeBin)})`
          : claudeDesktopExists
            ? 'Найден Claude Desktop на ПК'
            : claudeConfigExists
              ? 'Найдена папка ~/.claude, установите Claude Code CLI'
              : 'Установите Claude Code CLI на ПК',
        canRunLocally: Boolean(claudeBin),
      },
      {
        id: 'gemini',
        name: 'Gemini',
        installed: Boolean(geminiBin),
        connectionType: 'Gemini CLI (@google/gemini-cli)',
        binaryPath: geminiBin || undefined,
        detail: geminiBin
          ? `Найден Gemini CLI (${path.basename(geminiBin)})`
          : geminiDirExists
            ? 'Папка ~/.gemini найдена, установите @google/gemini-cli'
            : 'Установите Gemini CLI на ПК',
        canRunLocally: Boolean(geminiBin),
      },
      {
        id: 'codex',
        name: 'Codex',
        installed: Boolean(codexBin),
        connectionType: 'OpenAI Codex CLI + config.toml notify',
        binaryPath: codexBin || undefined,
        detail: codexBin
          ? `Найден Codex CLI (${path.basename(codexBin)})`
          : codexDirExists
            ? 'Папка ~/.codex найдена, установите @openai/codex'
            : 'Установите OpenAI Codex CLI на ПК',
        canRunLocally: Boolean(codexBin),
      },
      {
        id: 'antigravity',
        name: 'AntiGravity',
        installed: agConnected || fs.existsSync(path.join(home, '.gemini', 'antigravity')),
        connectionType: 'Native Antigravity Language Server',
        binaryPath: agConnected ? 'ConversationService (Live)' : undefined,
        detail: agConnected
          ? 'Подключён напрямую к Antigravity IDE на ПК'
          : 'Запустите Antigravity IDE на ПК для авто-синхронизации',
        canRunLocally: agConnected,
      },
      {
        id: 'chatgpt',
        name: 'ChatGPT',
        installed: chatgptDesktopExists || Boolean(process.env.OPENAI_API_KEY),
        connectionType: 'ChatGPT Desktop + Web Bridge',
        binaryPath: chatgptDesktopExists ? 'ChatGPT Desktop' : undefined,
        detail: chatgptDesktopExists
          ? 'Найден ChatGPT Desktop на ПК'
          : 'Установите ChatGPT Desktop на ПК или подключите мост chatgpt.com',
        canRunLocally: false,
      },
      {
        id: 'grok',
        name: 'Grok',
        installed: Boolean(grokBin || process.env.XAI_API_KEY),
        connectionType: 'xAI Grok CLI + grok.com Bridge',
        binaryPath: grokBin || undefined,
        detail: grokBin
          ? `Найден Grok CLI (${path.basename(grokBin)})`
          : process.env.XAI_API_KEY
            ? 'Найден XAI_API_KEY в переменных ПК'
            : 'Установите Grok CLI на ПК или подключите мост grok.com',
        canRunLocally: Boolean(grokBin),
      },
    ];

    this.cache = { ts: now, items };
    return items;
  }

  public async runLocalCliPrompt(
    provider: Exclude<ProviderId, 'antigravity' | 'chatgpt'>,
    prompt: string
  ): Promise<string | null> {
    const bin = await findExecutable(provider);
    if (!bin) return null;

    const args =
      provider === 'claude'
        ? ['-p', prompt]
        : provider === 'gemini'
          ? ['-p', prompt]
          : provider === 'codex'
            ? ['exec', prompt]
            : ['-p', prompt];

    try {
      const { stdout, stderr } = await execFileAsync(bin, args, {
        timeout: 90_000,
        maxBuffer: 2 * 1024 * 1024,
      });
      const out = (stdout || stderr || '').trim();
      return out || null;
    } catch {
      return null;
    }
  }

  public installLocalHook(
    provider: ProviderId,
    serverBase: string,
    token: string
  ): { ok: boolean; path?: string; message: string } {
    const home = os.homedir();
    const base = serverBase.replace(/\/+$/, '');

    if (provider === 'claude') {
      const claudeDir = path.join(home, '.claude');
      const settingsPath = path.join(claudeDir, 'settings.json');
      try {
        fs.mkdirSync(claudeDir, { recursive: true });
        let data: Record<string, unknown> = {};
        if (fs.existsSync(settingsPath)) {
          data = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')) as Record<string, unknown>;
        }
        const hooks = (data.hooks as Record<string, unknown>) ?? {};
        const cmd = `curl -sS -X POST "${base}/api/projects/claude-pc/stage" -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" -d "{\\"projectName\\":\\"Claude Code (ПК)\\",\\"agent\\":\\"Claude Code\\",\\"stageId\\":\\"stop\\",\\"title\\":\\"Ответ готов\\",\\"status\\":\\"done\\",\\"progress\\":100,\\"lastAction\\":\\"Claude Code завершил задачу на ПК\\"}"`;
        hooks.Stop = [{ hooks: [{ type: 'command', command: cmd }] }];
        data.hooks = hooks;
        fs.writeFileSync(settingsPath, JSON.stringify(data, null, 2), 'utf-8');
        return { ok: true, path: settingsPath, message: 'Хук Claude Code записан в ~/.claude/settings.json' };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : 'Ошибка записи ~/.claude/settings.json' };
      }
    }

    if (provider === 'codex') {
      const codexDir = path.join(home, '.codex');
      const configPath = path.join(codexDir, 'config.toml');
      try {
        fs.mkdirSync(codexDir, { recursive: true });
        const existing = fs.existsSync(configPath) ? fs.readFileSync(configPath, 'utf-8') : '';
        const notifyLine = `notify = ["curl", "-sS", "-X", "POST", "${base}/api/projects/codex-pc/stage", "-H", "Authorization: Bearer ${token}", "-H", "Content-Type: application/json", "-d", "{\\"projectName\\":\\"Codex CLI (ПК)\\",\\"agent\\":\\"Codex\\",\\"stageId\\":\\"done\\",\\"title\\":\\"Задача завершена\\",\\"status\\":\\"done\\",\\"progress\\":100}"]`;
        const updated = existing.includes('notify =')
          ? existing.replace(/^notify\s*=.*$/m, notifyLine)
          : `${existing.trim()}\n\n# AI Pulse Hook\n${notifyLine}\n`;
        fs.writeFileSync(configPath, updated.trimStart(), 'utf-8');
        return { ok: true, path: configPath, message: 'Хук Codex CLI записан в ~/.codex/config.toml' };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : 'Ошибка записи ~/.codex/config.toml' };
      }
    }

    return {
      ok: false,
      message: `Для ${provider} используйте инструкцию подключения на ПК во вкладке «Подключение».`,
    };
  }
}
