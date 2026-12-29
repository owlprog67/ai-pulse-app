import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AntigravitySyncStatus, PairingInfo, Project, PulseEvent, SystemSnapshot } from '../types/pulse';

const TOKEN_STORAGE_KEY = 'ai_pulse_auth_token';
const SERVER_STORAGE_KEY = 'ai_pulse_server_base';

const STATUS_PRIORITY: Record<Project['status'], number> = {
  waiting_for_user: 0,
  working: 1,
  error: 2,
  idle: 3,
  done: 4,
};

function sortProjects(list: Project[]): Project[] {
  return [...list].sort((a, b) => {
    const diff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (diff !== 0) return diff;
    if (a.status === 'done') {
      return (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt);
    }
    if (b.startedAt !== a.startedAt) return b.startedAt - a.startedAt;
    return a.id.localeCompare(b.id);
  });
}

function getInitialToken(): string {
  const params = new URLSearchParams(window.location.search);
  const urlToken = params.get('token');
  if (urlToken) {
    localStorage.setItem(TOKEN_STORAGE_KEY, urlToken);
    // Keep URL tidy without reloading
    params.delete('token');
    const clean = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${clean ? `?${clean}` : ''}`);
    return urlToken;
  }
  return localStorage.getItem(TOKEN_STORAGE_KEY) ?? '';
}

function getInitialServerBase(): string {
  const params = new URLSearchParams(window.location.search);
  const urlServer = params.get('server');
  if (urlServer) {
    const cleaned = urlServer.replace(/\/+$/, '');
    localStorage.setItem(SERVER_STORAGE_KEY, cleaned);
    return cleaned;
  }
  const stored = localStorage.getItem(SERVER_STORAGE_KEY);
  if (stored) return stored;

  // In Electron loaded from file:// or localhost:5173 dev server, default to local AI Pulse Core
  if (window.location.protocol === 'file:') {
    return 'http://127.0.0.1:4789';
  }
  return '';
}

export interface UsePulseSocketOptions {
  enabled?: boolean;
  onImportantEvent?: (ev: PulseEvent) => void;
}

export function usePulseSocket(options?: UsePulseSocketOptions) {
  const enabled = options?.enabled ?? true;
  const [serverBase, setServerBaseState] = useState<string>(() => getInitialServerBase());
  const [token, setTokenState] = useState<string>(() => getInitialToken());
  const [connected, setConnected] = useState<boolean>(false);
  const [authError, setAuthError] = useState<boolean>(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [events, setEvents] = useState<PulseEvent[]>([]);
  const [demoRunning, setDemoRunning] = useState<boolean>(false);
  const [antigravity, setAntigravity] = useState<AntigravitySyncStatus>({
    mode: 'standby',
    connected: false,
    lastSyncAt: null,
    trackedCount: 0,
  });
  const [pairing, setPairing] = useState<PairingInfo | null>(null);

  const eventCallbackRef = useRef(options?.onImportantEvent);
  eventCallbackRef.current = options?.onImportantEvent;

  const setToken = useCallback((next: string) => {
    const cleaned = next.trim();
    setTokenState(cleaned);
    if (cleaned) localStorage.setItem(TOKEN_STORAGE_KEY, cleaned);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthError(false);
  }, []);

  const setServerBase = useCallback((next: string) => {
    const cleaned = next.trim().replace(/\/+$/, '');
    setServerBaseState(cleaned);
    if (cleaned) localStorage.setItem(SERVER_STORAGE_KEY, cleaned);
    else localStorage.removeItem(SERVER_STORAGE_KEY);
  }, []);

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const headers = new Headers(init?.headers ?? {});
      if (!headers.has('Content-Type') && init?.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(`${serverBase}${path}`, { ...init, headers });
      if (res.status === 401) {
        setAuthError(true);
        throw new Error('Требуется токен авторизации AI Pulse');
      }
      if (!res.ok) {
        throw new Error(`Ошибка сервера (${res.status})`);
      }
      setAuthError(false);
      return (await res.json()) as T;
    },
    [serverBase, token]
  );

  const refreshPairing = useCallback(async () => {
    try {
      const info = await apiFetch<PairingInfo>('/api/pairing');
      setPairing(info);
    } catch {
      // Ignore if unauthorized
    }
  }, [apiFetch]);

  // WebSocket lifecycle with exponential backoff reconnect
  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;
    let disposed = false;

    const buildWsUrl = () => {
      const httpBase = serverBase || window.location.origin;
      const wsBase = httpBase.replace(/^http/, 'ws');
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      return `${wsBase}/ws${qs}`;
    };

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(buildWsUrl());
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        setAuthError(false);
        void refreshPairing();
        pingTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as { type: string; payload: unknown };
          if (msg.type === 'snapshot') {
            const snap = msg.payload as SystemSnapshot;
            setProjects(sortProjects(snap.projects));
            setEvents(snap.events);
            setDemoRunning(snap.demoRunning);
            setAntigravity(snap.antigravity);
          } else if (msg.type === 'project_upsert') {
            const updated = msg.payload as Project;
            setProjects((prev) => {
              const filtered = prev.filter((p) => p.id !== updated.id);
              return sortProjects([updated, ...filtered]);
            });
          } else if (msg.type === 'project_delete') {
            const { id } = msg.payload as { id: string };
            setProjects((prev) => prev.filter((p) => p.id !== id));
          } else if (msg.type === 'event') {
            const ev = msg.payload as PulseEvent;
            setEvents((prev) => [ev, ...prev].slice(0, 50));
            if (ev.type === 'done' || ev.type === 'waiting_for_user' || ev.type === 'error') {
              eventCallbackRef.current?.(ev);
            }
          } else if (msg.type === 'demo_state') {
            setDemoRunning(Boolean((msg.payload as { demoRunning?: boolean }).demoRunning));
          } else if (msg.type === 'antigravity_state') {
            setAntigravity(msg.payload as AntigravitySyncStatus);
          }
        } catch {
          // Ignore malformed wire message
        }
      };

      ws.onclose = (ev) => {
        setConnected(false);
        if (pingTimer) window.clearInterval(pingTimer);
        if (ev.code === 4001) {
          setAuthError(true);
          return;
        }
        scheduleReconnect();
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      attempt += 1;
      const delay = Math.min(8000, 600 * Math.pow(1.5, Math.min(attempt, 6)));
      reconnectTimer = window.setTimeout(connect, delay);
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      ws?.close();
    };
  }, [enabled, serverBase, token, refreshPairing]);

  const toggleDemo = useCallback(
    async (enabled?: boolean) => {
      const res = await apiFetch<{ ok: boolean; demoRunning: boolean }>('/api/demo/toggle', {
        method: 'POST',
        body: JSON.stringify(typeof enabled === 'boolean' ? { enabled } : {}),
      });
      setDemoRunning(res.demoRunning);
    },
    [apiFetch]
  );

  const confirmProject = useCallback(
    async (projectId: string) => {
      await apiFetch(`/api/projects/${encodeURIComponent(projectId)}/confirm`, {
        method: 'POST',
      });
    },
    [apiFetch]
  );

  const removeProject = useCallback(
    async (projectId: string) => {
      await apiFetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: 'DELETE',
      });
    },
    [apiFetch]
  );

  const updatePublicUrl = useCallback(
    async (publicUrl: string | null) => {
      const info = await apiFetch<PairingInfo>('/api/pairing/public-url', {
        method: 'POST',
        body: JSON.stringify({ publicUrl }),
      });
      setPairing(info);
      return info;
    },
    [apiFetch]
  );

  const primaryProject = useMemo(() => {
    if (projects.length === 0) return null;
    return (
      projects.find((p) => p.status === 'waiting_for_user' || p.status === 'working' || p.status === 'error') ??
      null
    );
  }, [projects]);

  const counts = useMemo(() => {
    let working = 0;
    let waiting = 0;
    let done = 0;
    let error = 0;
    for (const p of projects) {
      if (p.status === 'working') working += 1;
      else if (p.status === 'waiting_for_user') waiting += 1;
      else if (p.status === 'done') done += 1;
      else if (p.status === 'error') error += 1;
    }
    return { working, waiting, done, error, activeTotal: working + waiting };
  }, [projects]);

  return {
    serverBase,
    setServerBase,
    token,
    setToken,
    connected,
    authError,
    projects,
    primaryProject,
    counts,
    events,
    demoRunning,
    antigravity,
    pairing,
    apiFetch,
    refreshPairing,
    toggleDemo,
    confirmProject,
    removeProject,
    updatePublicUrl,
  };
}
