import { useCallback, useEffect, useState } from 'react';
import type { ProviderId } from '../config/providers';
import { PROVIDERS } from '../config/providers';
import type { Project, Stage } from '../types/pulse';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: number;
  authorLabel?: string;
}

const THREADS_KEY = 'ai_pulse_chat_threads_v2';
const API_KEYS_STORAGE = 'ai_pulse_provider_api_keys_v1';

function loadThreads(): Record<string, ChatMessage[]> {
  try {
    const raw = localStorage.getItem(THREADS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, ChatMessage[]>;
  } catch {
    return {};
  }
}

function loadApiKeys(): Partial<Record<ProviderId, string>> {
  try {
    const raw = localStorage.getItem(API_KEYS_STORAGE);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<ProviderId, string>>;
  } catch {
    return {};
  }
}

async function callDirectBrowserProvider(
  provider: Exclude<ProviderId, 'antigravity'>,
  apiKey: string,
  history: ChatMessage[]
): Promise<string> {
  const theme = PROVIDERS[provider];

  if (provider === 'claude') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: theme.defaultModel,
        max_tokens: 1500,
        messages: history
          .filter((m) => m.role !== 'system')
          .map((m) => ({ role: m.role, content: m.text })),
      }),
    });
    if (!res.ok) {
      throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 140)}`);
    }
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    return data.content?.map((c) => c.text ?? '').join('\n').trim() || 'Пустой ответ Claude';
  }

  if (provider === 'gemini') {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(theme.defaultModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: history
            .filter((m) => m.role !== 'system')
            .map((m) => ({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.text }],
            })),
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 140)}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return (
      data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n').trim() ||
      'Пустой ответ Gemini'
    );
  }

  if (provider === 'grok') {
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: theme.defaultModel,
        messages: history.map((m) => ({ role: m.role, content: m.text })),
      }),
    });
    if (!res.ok) {
      throw new Error(`xAI Grok API ${res.status}: ${(await res.text()).slice(0, 140)}`);
    }
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() || 'Пустой ответ Grok';
  }

  // OpenAI: ChatGPT & Codex
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: theme.defaultModel,
      messages: history.map((m) => ({ role: m.role, content: m.text })),
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI API ${res.status}: ${(await res.text()).slice(0, 140)}`);
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() || 'Пустой ответ OpenAI';
}

interface UseProviderChatParams {
  provider: ProviderId;
  serverBase: string;
  serverToken: string;
  hasBackendServer: boolean;
  onUpsertLocalProject: (project: Project) => void;
}

export function useProviderChat({
  provider,
  serverBase,
  serverToken,
  hasBackendServer,
  onUpsertLocalProject,
}: UseProviderChatParams) {
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>(() => loadThreads());
  const [apiKeys, setApiKeys] = useState<Partial<Record<ProviderId, string>>>(() => loadApiKeys());
  const [sending, setSending] = useState<boolean>(false);
  const [thinkingByProject, setThinkingByProject] = useState<Record<string, boolean>>({});
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(THREADS_KEY, JSON.stringify(threads));
    } catch {
      // Ignore quota
    }
  }, [threads]);

  const setProviderApiKey = useCallback((pid: ProviderId, key: string) => {
    setApiKeys((prev) => {
      const next = { ...prev, [pid]: key.trim() };
      try {
        localStorage.setItem(API_KEYS_STORAGE, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
  }, []);

  const fetchServerMessages = useCallback(
    async (projectId: string) => {
      if (!hasBackendServer || !projectId) return;
      try {
        const headers: HeadersInit = {};
        if (serverToken) headers.Authorization = `Bearer ${serverToken}`;
        const res = await fetch(`${serverBase}/api/chat/${encodeURIComponent(projectId)}/messages`, { headers });
        if (!res.ok) return;
        const data = (await res.json()) as { messages?: ChatMessage[]; isThinking?: boolean };
        if (Array.isArray(data.messages)) {
          setThreads((prev) => ({ ...prev, [projectId]: data.messages! }));
        }
        setThinkingByProject((prev) => ({ ...prev, [projectId]: Boolean(data.isThinking) }));
      } catch {
        // Keep local cache
      }
    },
    [hasBackendServer, serverBase, serverToken]
  );

  // Poll active Antigravity backend chats every 2s until the real reply lands
  useEffect(() => {
    if (!hasBackendServer) return;
    const thinkingIds = Object.keys(thinkingByProject).filter((id) => thinkingByProject[id]);
    if (thinkingIds.length === 0) return;
    const timer = window.setInterval(() => {
      for (const id of thinkingIds) {
        void fetchServerMessages(id);
      }
    }, 2200);
    return () => window.clearInterval(timer);
  }, [hasBackendServer, thinkingByProject, fetchServerMessages]);

  const sendPrompt = useCallback(
    async (opts: { projectId: string | null; title?: string; prompt: string }): Promise<string | null> => {
      const text = opts.prompt.trim();
      if (!text) return null;

      setSending(true);
      setChatError(null);

      const theme = PROVIDERS[provider];
      const providerKey = apiKeys[provider]?.trim() || '';

      // Path 1: Connected to a real AI Pulse Core backend server
      if (hasBackendServer) {
        try {
          const headers: HeadersInit = { 'Content-Type': 'application/json' };
          if (serverToken) headers.Authorization = `Bearer ${serverToken}`;

          const endpoint = opts.projectId
            ? `${serverBase}/api/chat/${encodeURIComponent(opts.projectId)}/send`
            : `${serverBase}/api/chat/create`;

          const res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              provider,
              title: opts.title,
              prompt: text,
              apiKey: providerKey || undefined,
              model: theme.defaultModel,
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            projectId?: string;
            messages?: ChatMessage[];
            isThinking?: boolean;
            error?: string;
          };

          if (!data.ok) {
            setChatError(data.error ?? 'Ошибка отправки промпта на сервер');
            return opts.projectId;
          }

          const finalId = data.projectId || opts.projectId || `${provider}-${Date.now()}`;
          if (Array.isArray(data.messages)) {
            setThreads((prev) => ({ ...prev, [finalId]: data.messages! }));
          }
          if (data.isThinking) {
            setThinkingByProject((prev) => ({ ...prev, [finalId]: true }));
          }
          return finalId;
        } catch (err) {
          setChatError(err instanceof Error ? err.message : 'Нет связи с сервером');
          return opts.projectId;
        } finally {
          setSending(false);
        }
      }

      // Path 2: Standalone Browser Mode (GitHub Pages) — Direct Provider API OR Live Sandbox
      const projectId = opts.projectId || `${provider}-${Date.now()}`;
      const chatTitle = opts.title?.trim() || text.slice(0, 48);
      const now = Date.now();
      const userMsg: ChatMessage = {
        id: `u-${now}`,
        role: 'user',
        text,
        timestamp: now,
      };

      const nextHistory = [...(threads[projectId] ?? []), userMsg];
      setThreads((prev) => ({ ...prev, [projectId]: nextHistory }));

      const makeStages = (phase: 1 | 2 | 3, err?: boolean): Stage[] => [
        { id: 's1', title: 'Промпт принят', status: 'done', progress: 100, durationMs: 1000 },
        {
          id: 's2',
          title: `Ответ ${theme.name}`,
          status: err ? 'error' : phase >= 3 ? 'done' : 'working',
          progress: phase >= 3 ? 100 : 55,
          startedAt: now,
          etaSeconds: phase >= 3 ? 0 : 8,
        },
        {
          id: 's3',
          title: 'Готово',
          status: phase >= 3 ? 'done' : 'pending',
          progress: phase >= 3 ? 100 : 0,
        },
      ];

      onUpsertLocalProject({
        id: projectId,
        name: chatTitle,
        agent: `${theme.name} · ${theme.defaultModel}`,
        source: 'api',
        status: 'working',
        progress: 52,
        currentStageIndex: 1,
        stages: makeStages(2),
        lastAction: `Генерация ответа ${theme.name}…`,
        startedAt: now,
        updatedAt: now,
        etaSeconds: 8,
        etaSource: 'estimated',
      });

      try {
        let replyText: string;

        if (provider !== 'antigravity' && providerKey) {
          replyText = await callDirectBrowserProvider(provider, providerKey, nextHistory);
        } else {
          // Responsive sandbox reply with exact next step to connect live API key / local server
          await new Promise((r) => window.setTimeout(r, 1100));
          replyText =
            provider === 'antigravity'
              ? `Промпт принят в песочнице AntiGravity: «${text}».\n\nЧтобы задачи запускались в вашем реальном AntiGravity и ответы приходили прямо сюда, укажите адрес и токен вашего локального сервера AI Pulse Core во вкладке «Подключение (QR)».`
              : `Промпт принят в песочнице ${theme.name}: «${text}».\n\nЧтобы получать реальные ответы от ${theme.name} (${theme.defaultModel}) прямо в этом окне, вставьте ваш ${theme.apiKeyLabel} во вкладке «Подключение (QR)» — ключ хранится только локально в вашем браузере.`;
        }

        const doneTs = Date.now();
        const assistantMsg: ChatMessage = {
          id: `a-${doneTs}`,
          role: 'assistant',
          text: replyText,
          timestamp: doneTs,
          authorLabel: theme.name,
        };
        setThreads((prev) => ({
          ...prev,
          [projectId]: [...(prev[projectId] ?? nextHistory), assistantMsg],
        }));

        onUpsertLocalProject({
          id: projectId,
          name: chatTitle,
          agent: `${theme.name} · ${theme.defaultModel}`,
          source: 'api',
          status: 'done',
          progress: 100,
          currentStageIndex: 2,
          stages: makeStages(3),
          lastAction: replyText.slice(0, 120),
          startedAt: now,
          updatedAt: doneTs,
          completedAt: doneTs,
          etaSeconds: null,
          etaSource: 'none',
        });

        return projectId;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Ошибка запроса к API';
        setChatError(msg);
        const failTs = Date.now();
        onUpsertLocalProject({
          id: projectId,
          name: chatTitle,
          agent: `${theme.name} · ${theme.defaultModel}`,
          source: 'api',
          status: 'error',
          progress: 50,
          currentStageIndex: 1,
          stages: makeStages(2, true),
          lastAction: msg,
          startedAt: now,
          updatedAt: failTs,
          etaSeconds: null,
          etaSource: 'none',
        });
        return projectId;
      } finally {
        setSending(false);
      }
    },
    [provider, apiKeys, hasBackendServer, serverBase, serverToken, threads, onUpsertLocalProject]
  );

  return {
    threads,
    apiKeys,
    setProviderApiKey,
    sending,
    thinkingByProject,
    chatError,
    setChatError,
    fetchServerMessages,
    sendPrompt,
  };
}
