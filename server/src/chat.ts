import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { PulseStore } from './store.js';
import type { AntigravityWatcher } from './antigravity.js';
import type { PCProviderBridge } from './pcBridge.js';

export type ProviderId = 'claude' | 'gemini' | 'codex' | 'antigravity' | 'chatgpt' | 'grok';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: number;
  authorLabel?: string;
}

export interface ChatThreadRecord {
  id: string;
  title: string;
  provider: ProviderId;
  messages: ChatMessage[];
  linkedConvIds: string[];
  pendingConvId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatThreadSummary {
  id: string;
  title: string;
  provider: ProviderId;
  lastMessage: string;
  messageCount: number;
  isThinking: boolean;
  updatedAt: number;
}

type ChatUpdateListener = (payload: {
  projectId: string;
  messages: ChatMessage[];
  isThinking: boolean;
  title: string;
}) => void;

export class ChatService {
  private threads = new Map<string, ChatThreadRecord>();
  private hiddenConvIds = new Set<string>();
  private providerKeys: Partial<Record<ProviderId, string>> = {};
  private threadsPath: string;
  private keysPath: string;
  private listeners = new Set<ChatUpdateListener>();
  private syncTimer: NodeJS.Timeout | null = null;

  constructor(
    dataDir: string,
    private store: PulseStore,
    private antigravity: AntigravityWatcher,
    private pcBridge?: PCProviderBridge
  ) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.threadsPath = path.join(dataDir, 'chat-threads.json');
    this.keysPath = path.join(dataDir, 'provider-keys.json');
    this.loadKeys();
    this.loadThreads();
    this.startReplyWatcher();
  }

  public isHiddenConversation(convId: string): boolean {
    return this.hiddenConvIds.has(convId);
  }

  private loadKeys(): void {
    try {
      if (fs.existsSync(this.keysPath)) {
        this.providerKeys = JSON.parse(fs.readFileSync(this.keysPath, 'utf-8')) as Partial<Record<ProviderId, string>>;
      }
    } catch {
      this.providerKeys = {};
    }
  }

  public setProviderApiKey(provider: ProviderId, apiKey: string): void {
    const clean = apiKey.trim();
    if (clean) this.providerKeys[provider] = clean;
    else delete this.providerKeys[provider];
    try {
      fs.writeFileSync(this.keysPath, JSON.stringify(this.providerKeys, null, 2), 'utf-8');
    } catch {
      // Ignore write failures
    }
  }

  public hasProviderApiKey(provider: ProviderId): boolean {
    if (this.providerKeys[provider]) return true;
    if (provider === 'claude') return Boolean(process.env.ANTHROPIC_API_KEY);
    if (provider === 'gemini') return Boolean(process.env.GEMINI_API_KEY);
    if (provider === 'grok') return Boolean(process.env.XAI_API_KEY);
    if (provider === 'chatgpt' || provider === 'codex') return Boolean(process.env.OPENAI_API_KEY);
    return false;
  }

  public subscribe(listener: ChatUpdateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyUpdate(record: ChatThreadRecord): void {
    const payload = {
      projectId: record.id,
      messages: record.messages,
      isThinking: Boolean(record.pendingConvId),
      title: record.title,
    };
    for (const fn of this.listeners) {
      fn(payload);
    }
  }

  private loadThreads(): void {
    try {
      if (!fs.existsSync(this.threadsPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.threadsPath, 'utf-8')) as Record<string, unknown>;
      for (const [k, raw] of Object.entries(parsed)) {
        if (Array.isArray(raw)) {
          // Migrate legacy v1 message array into full persistent record
          const msgs = raw as ChatMessage[];
          this.threads.set(k, {
            id: k,
            title: msgs[0]?.text?.slice(0, 48) || k,
            provider: k.startsWith('ag-') ? 'antigravity' : 'claude',
            messages: msgs,
            linkedConvIds: k.startsWith('ag-') ? [k.slice(3)] : [],
            createdAt: msgs[0]?.timestamp ?? Date.now(),
            updatedAt: msgs[msgs.length - 1]?.timestamp ?? Date.now(),
          });
        } else if (raw && typeof raw === 'object' && Array.isArray((raw as ChatThreadRecord).messages)) {
          const rec = raw as ChatThreadRecord;
          const linked = Array.isArray(rec.linkedConvIds) ? rec.linkedConvIds : [];
          for (const subId of linked.slice(1)) {
            this.hiddenConvIds.add(subId);
          }
          this.threads.set(k, {
            ...rec,
            linkedConvIds: linked,
          });
        }
      }
    } catch {
      // Ignore corrupt thread file
    }
  }

  private saveThreads(): void {
    try {
      const obj: Record<string, ChatThreadRecord> = {};
      for (const [k, rec] of this.threads.entries()) {
        obj[k] = {
          ...rec,
          messages: rec.messages.slice(-80),
        };
      }
      fs.writeFileSync(this.threadsPath, JSON.stringify(obj, null, 2), 'utf-8');
    } catch {
      // Ignore write failures
    }
  }

  private startReplyWatcher(): void {
    if (this.syncTimer) return;
    this.syncTimer = setInterval(() => {
      void this.syncAllPendingAntigravityThreads();
    }, 2000);
  }

  private async syncAllPendingAntigravityThreads(): Promise<void> {
    for (const record of this.threads.values()) {
      if (record.provider !== 'antigravity') continue;
      if (!record.pendingConvId && record.linkedConvIds.length === 0) continue;
      await this.syncAntigravityRecord(record);
    }
  }

  private async syncAntigravityRecord(record: ChatThreadRecord): Promise<boolean> {
    let changed = false;
    const existingIds = new Set(record.messages.map((m) => m.id));

    for (let idx = 0; idx < record.linkedConvIds.length; idx += 1) {
      const convId = record.linkedConvIds[idx];
      const transcriptMsgs = this.antigravity.readConversationMessages(convId);
      const isContinuation = idx > 0;

      for (const tm of transcriptMsgs) {
        if (existingIds.has(tm.id)) continue;
        // For continuation conversations created by ChatService, we already stored the clean user prompt,
        // so only merge the real assistant replies from the continuation transcript!
        if (isContinuation && tm.role === 'user') continue;
        // For initial conversation created via mobile/web, skip duplicate first user prompt if identical text exists
        if (!isContinuation && tm.role === 'user') {
          const alreadyHasSameUser = record.messages.some(
            (m) => m.role === 'user' && m.text.trim() === tm.text.trim()
          );
          if (alreadyHasSameUser) continue;
        }
        record.messages.push({
          ...tm,
          authorLabel: tm.role === 'assistant' ? 'Antigravity' : undefined,
        });
        existingIds.add(tm.id);
        record.updatedAt = Math.max(record.updatedAt, tm.timestamp);
        changed = true;
      }
    }

    if (record.pendingConvId) {
      const pendingId = record.pendingConvId;
      const pendingMsgs = this.antigravity.readConversationMessages(pendingId);
      const hasAssistantReply = pendingMsgs.some((m) => m.role === 'assistant');
      const runState = await this.antigravity.getConversationRunState(pendingId);
      const timedOut = Date.now() - record.updatedAt > 4 * 60 * 1000;

      if ((hasAssistantReply && runState !== 'running') || (runState === 'idle' && Date.now() - record.updatedAt > 4000) || timedOut) {
        record.pendingConvId = undefined;
        changed = true;

        // Auto-archive internal continuation turn so Antigravity IDE sidebar stays completely clean
        if (record.linkedConvIds.length > 1 && pendingId !== record.linkedConvIds[0]) {
          void this.antigravity.archiveConversation(pendingId);
        }

        const latestAssistant = [...record.messages].reverse().find((m) => m.role === 'assistant');
        this.store.upsertProject(record.id, {
          name: record.title,
          agent: 'Antigravity',
          source: 'antigravity',
          status: 'done',
          progress: 100,
          lastAction: latestAssistant ? latestAssistant.text.slice(0, 120) : 'Ответ Antigravity получен',
          stages: [
            { id: 'ag-1', title: 'Промпт отправлен', status: 'done', progress: 100 },
            { id: 'ag-2', title: 'Ответ Antigravity', status: 'done', progress: 100 },
            { id: 'ag-3', title: 'Готово', status: 'done', progress: 100 },
          ],
        });
      }
    }

    if (changed) {
      record.messages.sort((a, b) => a.timestamp - b.timestamp);
      this.saveThreads();
      this.notifyUpdate(record);
    }
    return changed;
  }

  private ensureRecordForProject(projectId: string): ChatThreadRecord {
    let record = this.threads.get(projectId);
    if (!record) {
      const proj = this.store.getProject(projectId);
      const isAg = projectId.startsWith('ag-');
      const convId = isAg ? projectId.slice(3) : '';
      const initialMsgs = isAg ? this.antigravity.readConversationMessages(convId) : [];
      record = {
        id: projectId,
        title: proj?.name || initialMsgs[0]?.text?.slice(0, 48) || projectId,
        provider: isAg
          ? 'antigravity'
          : projectId.startsWith('claude-')
            ? 'claude'
            : projectId.startsWith('gemini-')
              ? 'gemini'
              : projectId.startsWith('codex-')
                ? 'codex'
                : projectId.startsWith('grok-')
                  ? 'grok'
                  : 'chatgpt',
        messages: initialMsgs.map((m) => ({
          ...m,
          authorLabel: m.role === 'assistant' ? (proj?.agent || 'Antigravity') : undefined,
        })),
        linkedConvIds: convId ? [convId] : [],
        createdAt: proj?.startedAt ?? Date.now(),
        updatedAt: proj?.updatedAt ?? Date.now(),
      };
      this.threads.set(projectId, record);
      this.saveThreads();
    }
    return record;
  }

  public async getThreadState(projectId: string): Promise<{
    messages: ChatMessage[];
    isThinking: boolean;
    title: string;
  }> {
    const record = this.ensureRecordForProject(projectId);
    if (record.provider === 'antigravity') {
      await this.syncAntigravityRecord(record);
    }
    return {
      messages: record.messages,
      isThinking: Boolean(record.pendingConvId),
      title: record.title,
    };
  }

  public getMessages(projectId: string): ChatMessage[] {
    const record = this.ensureRecordForProject(projectId);
    if (record.provider === 'antigravity' && record.linkedConvIds.length > 0) {
      // Synchronous fast merge for immediate reads
      const existingIds = new Set(record.messages.map((m) => m.id));
      let changed = false;
      for (let idx = 0; idx < record.linkedConvIds.length; idx += 1) {
        const convId = record.linkedConvIds[idx];
        const msgs = this.antigravity.readConversationMessages(convId);
        for (const tm of msgs) {
          if (existingIds.has(tm.id)) continue;
          if (idx > 0 && tm.role === 'user') continue;
          if (idx === 0 && tm.role === 'user' && record.messages.some((m) => m.role === 'user' && m.text.trim() === tm.text.trim())) {
            continue;
          }
          record.messages.push({ ...tm, authorLabel: tm.role === 'assistant' ? 'Antigravity' : undefined });
          existingIds.add(tm.id);
          changed = true;
        }
      }
      if (changed) {
        record.messages.sort((a, b) => a.timestamp - b.timestamp);
        this.saveThreads();
      }
    }
    return record.messages;
  }

  public listThreads(): ChatThreadSummary[] {
    // Also ensure recent live Antigravity projects are visible in the persistent chat list (excluding hidden helper turns)
    for (const p of this.store.getSortedProjects()) {
      if (p.id.startsWith('ag-') && !this.hiddenConvIds.has(p.id.slice(3)) && !this.threads.has(p.id)) {
        this.ensureRecordForProject(p.id);
      }
    }

    const list: ChatThreadSummary[] = [];
    for (const rec of this.threads.values()) {
      if (rec.id.startsWith('ag-') && this.hiddenConvIds.has(rec.id.slice(3))) continue;
      const last = rec.messages[rec.messages.length - 1];
      list.push({
        id: rec.id,
        title: rec.title,
        provider: rec.provider,
        lastMessage: last ? last.text.slice(0, 110) : 'Нет сообщений',
        messageCount: rec.messages.length,
        isThinking: Boolean(rec.pendingConvId),
        updatedAt: rec.updatedAt,
      });
    }
    return list.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
  }

  private appendMessage(
    record: ChatThreadRecord,
    role: ChatMessage['role'],
    text: string,
    authorLabel?: string
  ): ChatMessage {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      role,
      text,
      timestamp: Date.now(),
      authorLabel,
    };
    record.messages.push(msg);
    record.updatedAt = msg.timestamp;
    this.saveThreads();
    return msg;
  }

  public async createChat(input: {
    provider: ProviderId;
    title?: string;
    prompt: string;
    apiKey?: string;
    model?: string;
  }): Promise<{ ok: boolean; projectId: string; messages: ChatMessage[]; isThinking?: boolean; error?: string }> {
    const cleanPrompt = input.prompt.trim();
    const title = input.title?.trim() || cleanPrompt.slice(0, 48);

    if (input.provider === 'antigravity') {
      const created = await this.antigravity.createConversation(title, cleanPrompt, input.model);
      if (!created.ok || !created.conversationId) {
        return {
          ok: false,
          projectId: '',
          messages: [],
          error: created.error ?? 'Antigravity ConversationService недоступен',
        };
      }
      const projectId = `ag-${created.conversationId}`;
      const now = Date.now();
      const record: ChatThreadRecord = {
        id: projectId,
        title,
        provider: 'antigravity',
        messages: [],
        linkedConvIds: [created.conversationId],
        pendingConvId: created.conversationId,
        createdAt: now,
        updatedAt: now,
      };
      this.threads.set(projectId, record);
      this.appendMessage(record, 'user', cleanPrompt);

      this.store.upsertProject(projectId, {
        name: title,
        agent: 'Antigravity',
        source: 'antigravity',
        status: 'working',
        etaSeconds: 15,
        lastAction: 'Antigravity формирует ответ…',
        stages: [
          { id: 'ag-1', title: 'Промпт отправлен', status: 'done', progress: 100 },
          { id: 'ag-2', title: 'Ответ Antigravity', status: 'working', progress: 45 },
          { id: 'ag-3', title: 'Готово', status: 'pending', progress: 0 },
        ],
      });

      this.notifyUpdate(record);
      return { ok: true, projectId, messages: record.messages, isThinking: true };
    }

    const projectId = `${input.provider}-${Date.now()}`;
    return await this.sendToProviderChat({
      projectId,
      provider: input.provider,
      title,
      prompt: cleanPrompt,
      apiKey: input.apiKey,
      model: input.model,
    });
  }

  public async sendMessage(input: {
    projectId: string;
    provider?: ProviderId;
    prompt: string;
    apiKey?: string;
    model?: string;
  }): Promise<{ ok: boolean; projectId: string; messages: ChatMessage[]; isThinking?: boolean; error?: string }> {
    const cleanPrompt = input.prompt.trim();
    const record = this.ensureRecordForProject(input.projectId);

    if (record.provider === 'antigravity' || input.projectId.startsWith('ag-') || input.provider === 'antigravity') {
      // First sync any latest Antigravity replies before building memory prompt
      await this.syncAntigravityRecord(record);

      const historyWindow = record.messages.slice(-12);
      const memoryPrompt =
        historyWindow.length > 0
          ? `Ты продолжаешь текущий чат с пользователем. Вот предыдущие реплики этого диалога:\n${historyWindow
              .map((m) => `${m.role === 'user' ? 'Пользователь' : 'Ты'}: ${m.text.slice(0, 700)}`)
              .join('\n\n')}\n\nПользователь только что написал:\n${cleanPrompt}\n\nОтветь напрямую пользователю в этом же диалоге, без упоминаний про перенос истории.`
          : cleanPrompt;

      const created = await this.antigravity.createConversation(
        record.title,
        memoryPrompt,
        input.model,
        ['ai-pulse-turn']
      );
      if (!created.ok || !created.conversationId) {
        return {
          ok: false,
          projectId: record.id,
          messages: record.messages,
          error: created.error ?? 'Не удалось отправить сообщение в Antigravity',
        };
      }

      // Immediately hide helper turn BEFORE any poll and keep the EXACT same persistent chat ID & history!
      this.hiddenConvIds.add(created.conversationId);
      this.appendMessage(record, 'user', cleanPrompt);
      record.linkedConvIds.push(created.conversationId);
      record.pendingConvId = created.conversationId;
      this.saveThreads();

      this.store.upsertProject(record.id, {
        name: record.title,
        agent: 'Antigravity',
        source: 'antigravity',
        status: 'working',
        etaSeconds: 15,
        lastAction: 'Antigravity отвечает на новое сообщение…',
        stages: [
          { id: 'ag-1', title: 'Сообщение отправлено', status: 'done', progress: 100 },
          { id: 'ag-2', title: 'Ответ Antigravity', status: 'working', progress: 45 },
          { id: 'ag-3', title: 'Готово', status: 'pending', progress: 0 },
        ],
      });

      this.notifyUpdate(record);
      return { ok: true, projectId: record.id, messages: record.messages, isThinking: true };
    }

    const provider: Exclude<ProviderId, 'antigravity'> = input.provider ?? record.provider;

    return await this.sendToProviderChat({
      projectId: record.id,
      provider,
      title: record.title,
      prompt: cleanPrompt,
      apiKey: input.apiKey,
      model: input.model,
    });
  }

  private async sendToProviderChat(params: {
    projectId: string;
    provider: Exclude<ProviderId, 'antigravity'>;
    title: string;
    prompt: string;
    apiKey?: string;
    model?: string;
  }): Promise<{ ok: boolean; projectId: string; messages: ChatMessage[]; isThinking?: boolean; error?: string }> {
    const { projectId, provider, title, prompt, apiKey, model } = params;
    const providerLabel: Record<Exclude<ProviderId, 'antigravity'>, string> = {
      claude: 'Claude',
      gemini: 'Gemini',
      codex: 'Codex',
      chatgpt: 'ChatGPT',
      grok: 'Grok',
    };

    let record = this.threads.get(projectId);
    if (!record) {
      const now = Date.now();
      record = {
        id: projectId,
        title,
        provider,
        messages: [],
        linkedConvIds: [],
        createdAt: now,
        updatedAt: now,
      };
      this.threads.set(projectId, record);
    }

    this.appendMessage(record, 'user', prompt);
    const history = record.messages;

    this.store.upsertProject(projectId, {
      name: title,
      agent: providerLabel[provider],
      source: 'api',
      status: 'working',
      etaSeconds: 12,
      lastAction: `Отправка промпта в ${providerLabel[provider]}…`,
      stages: [
        { id: 'c1', title: 'Промпт принят', status: 'done', progress: 100 },
        { id: 'c2', title: `Ответ ${providerLabel[provider]}`, status: 'working', progress: 45 },
        { id: 'c3', title: 'Готово', status: 'pending', progress: 0 },
      ],
    });

    try {
      let replyText: string;
      const resolvedKey = apiKey?.trim() || this.providerKeys[provider]?.trim();
      const hasApiKey = Boolean(resolvedKey || this.hasProviderApiKey(provider));

      if (!hasApiKey && this.pcBridge && provider !== 'chatgpt') {
        const cliReply = await this.pcBridge.runLocalCliPrompt(provider, prompt);
        if (cliReply) {
          replyText = cliReply;
        } else {
          replyText = await this.callExternalProvider(provider, history, resolvedKey, model);
        }
      } else {
        replyText = await this.callExternalProvider(provider, history, resolvedKey, model);
      }
      this.appendMessage(record, 'assistant', replyText, providerLabel[provider]);

      this.store.upsertProject(projectId, {
        name: title,
        agent: providerLabel[provider],
        source: 'api',
        status: 'done',
        progress: 100,
        lastAction: replyText.slice(0, 120),
        stages: [
          { id: 'c1', title: 'Промпт принят', status: 'done', progress: 100 },
          { id: 'c2', title: `Ответ ${providerLabel[provider]}`, status: 'done', progress: 100 },
          { id: 'c3', title: 'Готово', status: 'done', progress: 100 },
        ],
      });

      this.notifyUpdate(record);
      return { ok: true, projectId, messages: record.messages, isThinking: false };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Ошибка запроса к нейросети';
      this.store.upsertProject(projectId, {
        name: title,
        agent: providerLabel[provider],
        source: 'api',
        status: 'error',
        lastAction: errMsg,
        stages: [
          { id: 'c1', title: 'Промпт принят', status: 'done', progress: 100 },
          { id: 'c2', title: `Ответ ${providerLabel[provider]}`, status: 'error', progress: 50 },
          { id: 'c3', title: 'Готово', status: 'pending', progress: 0 },
        ],
      });
      return { ok: false, projectId, messages: record.messages, isThinking: false, error: errMsg };
    }
  }

  private async callExternalProvider(
    provider: Exclude<ProviderId, 'antigravity'>,
    messages: ChatMessage[],
    apiKey?: string,
    model?: string
  ): Promise<string> {
    if (provider === 'claude') {
      const key = apiKey?.trim() || process.env.ANTHROPIC_API_KEY?.trim();
      if (!key) throw new Error('Укажите Anthropic API-ключ для Claude в настройках подключения');
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: model || 'claude-3-5-sonnet-latest',
          max_tokens: 1500,
          messages: messages
            .filter((m) => m.role !== 'system')
            .map((m) => ({ role: m.role, content: m.text })),
        }),
      });
      if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 140)}`);
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      return data.content?.map((c) => c.text ?? '').join('\n').trim() || 'Пустой ответ Claude';
    }

    if (provider === 'gemini') {
      const key = apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
      if (!key) throw new Error('Укажите Google Gemini API-ключ в настройках подключения');
      const modelName = model || 'gemini-2.5-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: messages
              .filter((m) => m.role !== 'system')
              .map((m) => ({
                role: m.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: m.text }],
              })),
          }),
        }
      );
      if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 140)}`);
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return (
        data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n').trim() ||
        'Пустой ответ Gemini'
      );
    }

    if (provider === 'grok') {
      const key = apiKey?.trim() || process.env.XAI_API_KEY?.trim();
      if (!key) throw new Error('Установите Grok CLI на ПК или укажите xAI API-ключ в настройках подключения');
      const res = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: model || 'grok-3-mini',
          messages: messages.map((m) => ({ role: m.role, content: m.text })),
        }),
      });
      if (!res.ok) throw new Error(`xAI Grok API ${res.status}: ${(await res.text()).slice(0, 140)}`);
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return data.choices?.[0]?.message?.content?.trim() || 'Пустой ответ Grok';
    }

    const key = apiKey?.trim() || process.env.OPENAI_API_KEY?.trim();
    if (!key) {
      throw new Error(
        provider === 'codex'
          ? 'Укажите OpenAI API-ключ для Codex в настройках подключения'
          : 'Укажите OpenAI API-ключ для ChatGPT в настройках подключения'
      );
    }
    const defaultModel = provider === 'codex' ? 'gpt-4.1' : 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: model || defaultModel,
        messages: messages.map((m) => ({ role: m.role, content: m.text })),
      }),
    });
    if (!res.ok) throw new Error(`OpenAI API ${res.status}: ${(await res.text()).slice(0, 140)}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || 'Пустой ответ OpenAI';
  }
}
