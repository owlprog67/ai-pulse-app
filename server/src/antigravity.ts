import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PulseStore } from './store.js';
import type { ProjectStatus, Stage, StageStatus } from './types.js';

interface AntigravityConversation {
  id: string;
  metadata?: {
    createTime?: string;
    projectId?: string;
    parentConversationId?: string;
    tags?: string[];
  };
  annotations?: {
    title?: string;
    archived?: boolean;
    pinned?: boolean;
    starred?: boolean;
    tags?: string[];
  };
  state?: {
    summary?: string;
    runState?: 'RUN_STATE_IDLE' | 'RUN_STATE_RUNNING' | 'RUN_STATE_CANCELLING' | string;
    updateTime?: string;
  };
}

interface AntigravityListResponse {
  conversations?: AntigravityConversation[];
}

interface TranscriptEntry {
  step_index?: number;
  source?: string;
  type?: string;
  status?: string;
  created_at?: string;
  model?: string;
  user_input?: string;
  text?: string;
  tool_calls?: Array<{
    name?: string;
    args?: Record<string, unknown>;
  }>;
}

interface ParsedTranscriptInfo {
  title?: string;
  lastAction?: string;
  waitingForUser: boolean;
  waitingPrompt?: string;
  modelLabel?: string;
  stages: Stage[];
  lastEntryMs?: number;
  startedAtMs?: number;
}

function unquoteJsonString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === 'string') return parsed.trim();
  } catch {
    // Already plain string
  }
  return trimmed.replace(/^"|"$/g, '').trim();
}

function formatModelLabel(raw: string | undefined): string {
  if (!raw) return 'Antigravity';
  if (/neon/i.test(raw)) return 'Antigravity · Gemini Pro';
  if (/flash/i.test(raw)) return 'Antigravity · Flash';
  if (/claude/i.test(raw)) return 'Antigravity · Claude';
  return 'Antigravity';
}

export class AntigravityWatcher {
  private timer: NodeJS.Timeout | null = null;
  private lsAddress: string | undefined;
  private csrfToken: string | undefined;
  private brainDir: string;
  private cachePath: string;
  private titleCache: Record<string, string> = {};
  private hiddenCheck?: (convId: string) => boolean;

  public setHiddenCheck(fn: (convId: string) => boolean): void {
    this.hiddenCheck = fn;
  }

  constructor(private store: PulseStore, dataDir: string) {
    this.lsAddress = process.env.ANTIGRAVITY_LS_ADDRESS?.trim() || undefined;
    this.csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN?.trim() || undefined;
    this.brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
    this.cachePath = path.join(dataDir, 'antigravity-cache.json');
    this.loadCache();
  }

  private loadCache(): void {
    try {
      if (fs.existsSync(this.cachePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.cachePath, 'utf-8')) as {
          lsAddress?: string;
          csrfToken?: string;
          titles?: Record<string, string>;
        };
        if (!this.lsAddress && parsed.lsAddress) this.lsAddress = parsed.lsAddress;
        if (!this.csrfToken && parsed.csrfToken) this.csrfToken = parsed.csrfToken;
        if (parsed.titles) this.titleCache = parsed.titles;
      }
    } catch {
      // Ignore cache read error
    }
  }

  private saveCache(): void {
    try {
      fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
      fs.writeFileSync(
        this.cachePath,
        JSON.stringify(
          {
            lsAddress: this.lsAddress,
            csrfToken: this.csrfToken,
            titles: this.titleCache,
          },
          null,
          2
        ),
        'utf-8'
      );
    } catch {
      // Ignore cache write error
    }
  }

  public start(intervalMs = 2500): void {
    void this.poll();
    this.timer = setInterval(() => {
      void this.poll();
    }, intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public configure(lsAddress?: string, csrfToken?: string): void {
    if (lsAddress) this.lsAddress = lsAddress.trim();
    if (csrfToken) this.csrfToken = csrfToken.trim();
    this.saveCache();
    void this.poll();
  }

  public async createConversation(
    title: string,
    promptText: string,
    model?: string,
    tags?: string[]
  ): Promise<{ ok: boolean; conversationId?: string; error?: string }> {
    if (!this.lsAddress || !this.csrfToken) {
      return { ok: false, error: 'Antigravity Language Server не подключён в текущем процессе' };
    }
    try {
      const url = `http://${this.lsAddress}/product.v1.ConversationService/CreateConversation`;
      const allowedModels = new Set(['flash_lite', 'flash', 'pro']);
      const chosenModel = model && allowedModels.has(model) ? model : 'flash';
      const body: Record<string, unknown> = {
        title: title.slice(0, 80),
        model: chosenModel,
        prompt: [{ text: promptText }],
      };
      if (tags && tags.length > 0) {
        body.tags = tags;
      }
      if (process.env.ANTIGRAVITY_PROJECT_ID) {
        body.projectId = process.env.ANTIGRAVITY_PROJECT_ID;
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': this.csrfToken,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return { ok: false, error: `CreateConversation HTTP ${res.status}: ${errText.slice(0, 120)}` };
      }
      const data = (await res.json()) as { conversation?: { id?: string } };
      const convId = data.conversation?.id;
      if (convId && (!tags || !tags.includes('ai-pulse-turn'))) {
        this.titleCache[convId] = title;
        this.saveCache();
        void this.poll();
      }
      return { ok: Boolean(convId), conversationId: convId };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Ошибка связи с Antigravity' };
    }
  }

  public async archiveConversation(convId: string): Promise<boolean> {
    if (!this.lsAddress || !this.csrfToken) return false;
    try {
      const url = `http://${this.lsAddress}/product.v1.ConversationService/UpdateConversation`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': this.csrfToken,
        },
        body: JSON.stringify({
          conversationId: convId,
          annotations: { archived: true },
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async getConversationRunState(convId: string): Promise<'running' | 'idle' | 'unknown'> {
    if (!this.lsAddress || !this.csrfToken) return 'unknown';
    try {
      const url = `http://${this.lsAddress}/product.v1.ConversationService/GetConversation`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': this.csrfToken,
        },
        body: JSON.stringify({ conversationId: convId }),
      });
      if (!res.ok) return 'unknown';
      const data = (await res.json()) as { state?: { runState?: string }; conversation?: { state?: { runState?: string } } };
      const rs = data.state?.runState ?? data.conversation?.state?.runState;
      if (rs === 'RUN_STATE_RUNNING') return 'running';
      if (rs === 'RUN_STATE_IDLE' || rs === 'RUN_STATE_CANCELLING') return 'idle';
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }

  public readConversationMessages(
    convId: string
  ): Array<{ id: string; role: 'user' | 'assistant' | 'system'; text: string; timestamp: number }> {
    const logsDir = path.join(this.brainDir, convId, '.system_generated', 'logs');
    const fullPath = path.join(logsDir, 'transcript_full.jsonl');
    const compactPath = path.join(logsDir, 'transcript.jsonl');
    const transcriptPath = fs.existsSync(fullPath) ? fullPath : compactPath;
    if (!fs.existsSync(transcriptPath)) return [];

    const out: Array<{ id: string; role: 'user' | 'assistant' | 'system'; text: string; timestamp: number }> = [];
    try {
      const raw = fs.readFileSync(transcriptPath, 'utf-8');
      const lines = raw.split(/\r?\n/).filter(Boolean);
      for (let i = 0; i < lines.length; i += 1) {
        let entry: Record<string, unknown>;
        try {
          entry = JSON.parse(lines[i]) as Record<string, unknown>;
        } catch {
          continue;
        }
        const ts = typeof entry.created_at === 'string' ? Date.parse(entry.created_at) || Date.now() : Date.now();
        const stepId = typeof entry.step_index === 'number' ? entry.step_index : i;
        if (entry.type === 'USER_INPUT' && typeof entry.content === 'string' && entry.content.trim()) {
          const cleaned = entry.content
            .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/g, '')
            .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, '')
            .replace(/<\/?USER_REQUEST>/g, '')
            .trim();
          if (cleaned) {
            out.push({ id: `${convId}-u-${stepId}`, role: 'user', text: cleaned, timestamp: ts });
          }
        } else if (entry.type === 'PLANNER_RESPONSE') {
          const resp =
            (typeof entry.response === 'string' && entry.response.trim()) ||
            (typeof entry.content === 'string' && entry.content.trim()) ||
            '';
          if (resp) {
            out.push({ id: `${convId}-a-${stepId}`, role: 'assistant', text: resp, timestamp: ts });
          }
        }
      }
    } catch {
      // Ignore read errors
    }
    return out.slice(-60);
  }

  private async poll(): Promise<void> {
    if (this.lsAddress && this.csrfToken) {
      const ok = await this.pollLiveApi();
      if (ok) return;
    }
    this.pollLocalBrainDirectory();
  }

  private async pollLiveApi(): Promise<boolean> {
    if (!this.lsAddress || !this.csrfToken) return false;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);

    try {
      const url = `http://${this.lsAddress}/product.v1.ConversationService/ListConversations`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': this.csrfToken,
        },
        body: JSON.stringify({ pageSize: 12, includeArchived: false }),
        signal: controller.signal,
      });

      if (!res.ok) {
        return false;
      }

      const data = (await res.json()) as AntigravityListResponse;
      const conversations = (data.conversations ?? []).filter((c) => {
        if (c.annotations?.archived) return false;
        if (c.metadata?.tags?.includes('ai-pulse-turn')) return false;
        if (c.annotations?.tags?.includes('ai-pulse-turn')) return false;
        if (this.hiddenCheck?.(c.id)) return false;
        return true;
      });
      const now = Date.now();
      let tracked = 0;
      let cacheDirty = false;

      for (const conv of conversations.slice(0, 10)) {
        const updateMs = conv.state?.updateTime ? Date.parse(conv.state.updateTime) : now;
        const createMs = conv.metadata?.createTime ? Date.parse(conv.metadata.createTime) : updateMs;
        const isRunning = conv.state?.runState === 'RUN_STATE_RUNNING';

        const title =
          conv.annotations?.title?.trim() ||
          conv.state?.summary?.trim()?.slice(0, 64) ||
          this.titleCache[conv.id] ||
          `Задача ${conv.id.slice(0, 8)}`;

        if (this.titleCache[conv.id] !== title) {
          this.titleCache[conv.id] = title;
          cacheDirty = true;
        }

        const transcriptInfo = this.inspectBrainConversation(conv.id, isRunning);
        const status = this.mapRunState(conv.state?.runState, transcriptInfo.waitingForUser, isRunning, updateMs, now);
        const stages = this.buildFinalStages(transcriptInfo.stages, status, isRunning, transcriptInfo.lastAction);

        this.store.upsertProject(`ag-${conv.id}`, {
          name: title,
          agent: transcriptInfo.modelLabel ?? 'Antigravity',
          source: 'antigravity',
          status,
          stages,
          startedAt: transcriptInfo.startedAtMs ?? (Number.isNaN(createMs) ? now : createMs),
          updatedAt: Number.isNaN(updateMs) ? now : updateMs,
          lastAction:
            transcriptInfo.lastAction ||
            (isRunning
              ? 'Выполнение активного шага…'
              : status === 'waiting_for_user'
                ? 'Ожидает вашего ответа в Antigravity'
                : 'Все этапы завершены'),
          deepLink: `conversation://${conv.id}`,
          workspacePath: path.join(this.brainDir, conv.id),
          needsConfirmationPrompt:
            status === 'waiting_for_user'
              ? transcriptInfo.waitingPrompt ?? 'Ответьте на уточняющие вопросы в чате Antigravity'
              : undefined,
        });
        tracked += 1;
      }

      if (cacheDirty) {
        this.saveCache();
      }

      this.store.setAntigravityStatus({
        mode: 'live_api',
        connected: true,
        lastSyncAt: now,
        trackedCount: tracked,
        endpoint: this.lsAddress,
      });
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  private pollLocalBrainDirectory(): void {
    const now = Date.now();
    if (!fs.existsSync(this.brainDir)) {
      this.store.setAntigravityStatus({
        mode: 'standby',
        connected: false,
        lastSyncAt: now,
        trackedCount: 0,
      });
      return;
    }

    try {
      const entries = fs
        .readdirSync(this.brainDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !this.hiddenCheck?.(d.name))
        .map((d) => {
          const full = path.join(this.brainDir, d.name);
          const transcript = path.join(full, '.system_generated', 'logs', 'transcript.jsonl');
          const targetStat = fs.existsSync(transcript) ? fs.statSync(transcript) : fs.statSync(full);
          return { id: d.name, full, mtimeMs: targetStat.mtimeMs };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
        .slice(0, 8);

      let tracked = 0;
      for (const entry of entries) {
        const isFreshActive = now - entry.mtimeMs < 25 * 1000;
        const info = this.inspectBrainConversation(entry.id, isFreshActive);
        const status: ProjectStatus = isFreshActive
          ? 'working'
          : info.waitingForUser
            ? 'waiting_for_user'
            : 'done';

        const stages = this.buildFinalStages(info.stages, status, isFreshActive, info.lastAction);
        const title = this.titleCache[entry.id] || info.title || `Задача ${entry.id.slice(0, 8)}`;

        this.store.upsertProject(`ag-${entry.id}`, {
          name: title,
          agent: info.modelLabel ?? 'Antigravity',
          source: 'antigravity',
          status,
          stages,
          startedAt: info.startedAtMs ?? entry.mtimeMs,
          updatedAt: entry.mtimeMs,
          lastAction:
            info.lastAction ||
            (isFreshActive ? 'Выполнение инструментов…' : status === 'waiting_for_user' ? 'Ждёт ответа' : 'Завершено'),
          deepLink: `conversation://${entry.id}`,
          workspacePath: entry.full,
          needsConfirmationPrompt: status === 'waiting_for_user' ? info.waitingPrompt : undefined,
        });
        tracked += 1;
      }

      this.store.setAntigravityStatus({
        mode: tracked > 0 ? 'local_files' : 'standby',
        connected: tracked > 0,
        lastSyncAt: now,
        trackedCount: tracked,
      });
    } catch {
      this.store.setAntigravityStatus({
        mode: 'standby',
        connected: false,
        lastSyncAt: now,
        trackedCount: 0,
      });
    }
  }

  private mapRunState(
    runState: string | undefined,
    waitingForUser: boolean,
    isRunning: boolean,
    updateMs: number,
    now: number
  ): ProjectStatus {
    if (isRunning || runState === 'RUN_STATE_RUNNING') return 'working';
    if (runState === 'RUN_STATE_CANCELLING') return 'idle';
    if (waitingForUser && now - updateMs < 45 * 60 * 1000) return 'waiting_for_user';
    return 'done';
  }

  private buildFinalStages(
    parsedStages: Stage[],
    projectStatus: ProjectStatus,
    isRunning: boolean,
    lastAction?: string
  ): Stage[] {
    if (parsedStages.length > 0) {
      return parsedStages.map((s, idx) => {
        if (projectStatus === 'done') {
          return { ...s, status: 'done', progress: 100 };
        }
        if (projectStatus === 'waiting_for_user' && s.status === 'working') {
          return { ...s, status: 'waiting_for_user', note: lastAction };
        }
        if (idx === parsedStages.length - 1 && isRunning && parsedStages.every((st) => st.status === 'done')) {
          return { ...s, status: 'working', progress: 88, note: lastAction };
        }
        return s;
      });
    }

    // Fallback 4-checkpoint pipeline when a chat has no explicit update_steps checklist
    const isDone = projectStatus === 'done';
    const isWaiting = projectStatus === 'waiting_for_user';
    return [
      { id: 's-init', title: 'Контекст', status: 'done', progress: 100 },
      { id: 's-plan', title: 'Анализ', status: 'done', progress: 100 },
      {
        id: 's-exec',
        title: 'Выполнение',
        status: isDone ? 'done' : isWaiting ? 'waiting_for_user' : 'working',
        progress: isDone ? 100 : isWaiting ? 80 : 60,
        note: lastAction,
      },
      {
        id: 's-done',
        title: 'Готово',
        status: isDone ? 'done' : 'pending',
        progress: isDone ? 100 : 0,
      },
    ];
  }

  private inspectBrainConversation(convId: string, isRunning: boolean): ParsedTranscriptInfo {
    const convDir = path.join(this.brainDir, convId);
    const result: ParsedTranscriptInfo = {
      waitingForUser: false,
      stages: [],
    };

    // 1. Parse compact transcript.jsonl for real update_steps, update_focus, ask_question & toolSummary
    const transcriptPath = path.join(convDir, '.system_generated', 'logs', 'transcript.jsonl');
    try {
      if (fs.existsSync(transcriptPath)) {
        const stat = fs.statSync(transcriptPath);
        const maxBytes = 256 * 1024;
        const readSize = Math.min(stat.size, maxBytes);
        const fd = fs.openSync(transcriptPath, 'r');
        const buf = Buffer.alloc(readSize);
        fs.readSync(fd, buf, 0, readSize, Math.max(0, stat.size - readSize));
        fs.closeSync(fd);

        const lines = buf.toString('utf-8').split(/\r?\n/).filter(Boolean);
        let latestSteps: Array<{ title: string; status: string }> | null = null;
        let lastToolName: string | undefined;
        let sawUserAfterAsk = false;
        let pendingQuestionText: string | undefined;
        const distinctFocuses: string[] = [];

        for (const line of lines) {
          let entry: TranscriptEntry;
          try {
            entry = JSON.parse(line) as TranscriptEntry;
          } catch {
            continue;
          }

          if (entry.created_at) {
            const ts = Date.parse(entry.created_at);
            if (!Number.isNaN(ts)) {
              if (!result.startedAtMs) result.startedAtMs = ts;
              result.lastEntryMs = ts;
            }
          }

          if (entry.model) {
            result.modelLabel = formatModelLabel(entry.model);
          }

          if (entry.source === 'USER' && entry.type === 'USER_INPUT') {
            sawUserAfterAsk = true;
            pendingQuestionText = undefined;
            if (!result.title && typeof entry.user_input === 'string') {
              const cleaned = entry.user_input.replace(/\s+/g, ' ').trim();
              if (cleaned) result.title = cleaned.slice(0, 60);
            }
          }

          if (Array.isArray(entry.tool_calls)) {
            for (const tc of entry.tool_calls) {
              if (!tc?.name) continue;
              lastToolName = tc.name;

              if (tc.name === 'update_steps' && tc.args?.steps) {
                const rawSteps = tc.args.steps;
                let parsedSteps: unknown = rawSteps;
                if (typeof rawSteps === 'string') {
                  try {
                    parsedSteps = JSON.parse(rawSteps);
                  } catch {
                    parsedSteps = null;
                  }
                }
                if (Array.isArray(parsedSteps) && parsedSteps.length > 0) {
                  latestSteps = parsedSteps
                    .filter((s): s is { title: string; status: string } => Boolean(s && typeof s.title === 'string'))
                    .map((s) => ({ title: s.title.trim(), status: String(s.status ?? 'pending') }));
                }
              } else if (tc.name === 'update_focus' && tc.args?.focus) {
                const focus = unquoteJsonString(tc.args.focus);
                if (focus) {
                  result.lastAction = focus;
                  if (!distinctFocuses.includes(focus)) {
                    distinctFocuses.push(focus);
                  }
                }
              } else if (tc.name === 'run_command' && tc.args?.toolSummary) {
                const summary = unquoteJsonString(tc.args.toolSummary);
                if (summary) result.lastAction = summary;
              } else if (tc.name === 'ask_question') {
                sawUserAfterAsk = false;
                pendingQuestionText = 'Ожидает ответа на уточняющие вопросы';
              }
            }
          }
        }

        if (!isRunning && lastToolName === 'ask_question' && !sawUserAfterAsk) {
          result.waitingForUser = true;
          result.waitingPrompt = pendingQuestionText;
          result.lastAction = pendingQuestionText;
        }

        if (latestSteps && latestSteps.length > 0) {
          result.stages = latestSteps.map((s, idx) => {
            const st = mapAntigravityStepStatus(s.status);
            return {
              id: `step-${idx + 1}`,
              title: s.title,
              status: st,
              progress: st === 'done' ? 100 : st === 'working' ? 58 : st === 'waiting_for_user' ? 75 : 0,
            };
          });
        } else if (distinctFocuses.length >= 2) {
          // Turn distinct focus phases into real checkpoint stages when update_steps wasn't used
          const recentPhases = distinctFocuses.slice(-5);
          result.stages = recentPhases.map((phase, idx) => {
            const isLast = idx === recentPhases.length - 1;
            const st: StageStatus = !isLast
              ? 'done'
              : isRunning
                ? 'working'
                : result.waitingForUser
                  ? 'waiting_for_user'
                  : 'done';
            return {
              id: `phase-${idx + 1}`,
              title: phase.length > 44 ? `${phase.slice(0, 42)}…` : phase,
              status: st,
              progress: st === 'done' ? 100 : st === 'working' ? 60 : 80,
            };
          });
        }
      }
    } catch {
      // Ignore transcript read errors
    }

    // 2. Fallback to task.md checklist if transcript didn't have steps
    if (result.stages.length === 0) {
      const taskPath = path.join(convDir, 'task.md');
      try {
        if (fs.existsSync(taskPath)) {
          const content = fs.readFileSync(taskPath, 'utf-8');
          const headingMatch = content.match(/^#\s+(.+)$/m);
          if (headingMatch && !result.title) result.title = headingMatch[1].trim();

          const lines = content.split(/\r?\n/);
          let idx = 0;
          for (const line of lines) {
            const m = line.match(/^\s*[-*]\s+\[( |x|X|\/)\]\s+(.+)$/);
            if (m && result.stages.length < 8) {
              const mark = m[1];
              const label = m[2].replace(/<!--.*?-->/g, '').trim();
              result.stages.push({
                id: `task-${++idx}`,
                title: label,
                status: mark === 'x' || mark === 'X' ? 'done' : mark === '/' ? 'working' : 'pending',
                progress: mark === 'x' || mark === 'X' ? 100 : mark === '/' ? 55 : 0,
              });
            }
          }
        }
      } catch {
        // Ignore task.md read errors
      }
    }

    return result;
  }
}

function mapAntigravityStepStatus(raw: string): StageStatus {
  const s = raw.toLowerCase();
  if (s === 'done' || s === 'completed' || s === 'skipped') return 'done';
  if (s === 'in_progress' || s === 'working' || s === 'running') return 'working';
  if (s === 'failed' || s === 'error') return 'error';
  if (s === 'waiting' || s === 'waiting_for_user') return 'waiting_for_user';
  return 'pending';
}
