import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  Download,
  History,
  KeyRound,
  Link2,
  MessageSquare,
  Monitor,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Server,
  Square,
  Terminal,
} from 'lucide-react';
import {
  getProviderCssVars,
  PROVIDER_LIST,
  PROVIDERS,
  type ProviderId,
} from '../config/providers';
import type { Project } from '../types/pulse';
import type { ChatMessage } from '../hooks/useProviderChat';
import { formatRelativeTime } from '../utils/format';
import { ProviderGlyph } from './ProviderGlyph';
import { CheckpointTrack } from './CheckpointTrack';
import { ProjectAccordion } from './ProjectAccordion';
import { ArchivableTaskCard } from './ArchivableTaskCard';

gsap.registerPlugin(Flip);

interface ProviderWorkspaceProps {
  provider: ProviderId;
  roomKey: string;
  projects: Project[];
  threads: Record<string, ChatMessage[]>;
  providerApiKey: string;
  customServerUrl: string;
  customServerToken: string;
  hasBackendServer: boolean;
  backendConnected: boolean;
  demoRunning: boolean;
  sending: boolean;
  thinkingByProject?: Record<string, boolean>;
  chatError: string | null;
  nowMs: number;
  onChangeProvider: (p: ProviderId) => void;
  onBackToPicker: () => void;
  onRegenerateKey: () => void;
  onSaveProviderApiKey: (key: string) => void;
  onConnectCustomServer: (url: string, token: string) => void;
  onDisconnectCustomServer: () => void;
  onToggleDemo: () => Promise<void>;
  onConfirmProject: (id: string) => Promise<void>;
  onSelectProject: (projectId: string) => void;
  onSendPrompt: (opts: { projectId: string | null; title?: string; prompt: string }) => Promise<string | null>;
}

const RECENT_DONE_GRACE_MS = 6500;

export function ProviderWorkspace({
  provider,
  roomKey,
  projects,
  threads,
  providerApiKey,
  customServerUrl,
  customServerToken,
  hasBackendServer,
  backendConnected,
  demoRunning,
  sending,
  thinkingByProject = {},
  chatError,
  nowMs,
  onChangeProvider,
  onBackToPicker,
  onRegenerateKey,
  onSaveProviderApiKey,
  onConnectCustomServer,
  onDisconnectCustomServer,
  onToggleDemo,
  onConfirmProject,
  onSelectProject,
  onSendPrompt,
}: ProviderWorkspaceProps) {
  const theme = PROVIDERS[provider];
  const [section, setSection] = useState<'workspace' | 'models' | 'connect' | 'history'>('workspace');
  const [addedModels, setAddedModels] = useState<ProviderId[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('ai_pulse_added_models_v1') || '[]') as ProviderId[];
      if (Array.isArray(saved) && saved.length > 0) return saved.includes(provider) ? saved : [...saved, provider];
    } catch {
      // ignore
    }
    return ['antigravity', provider].filter((v, i, arr) => arr.indexOf(v) === i) as ProviderId[];
  });

  const addModelToWorkspace = (pid: ProviderId) => {
    setAddedModels((prev) => {
      const next = prev.includes(pid) ? prev : [...prev, pid];
      localStorage.setItem('ai_pulse_added_models_v1', JSON.stringify(next));
      return next;
    });
  };
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [newChatTitle, setNewChatTitle] = useState('');
  const [promptInput, setPromptInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [apiKeyDraft, setApiKeyDraft] = useState(providerApiKey);
  const [srvUrlDraft, setSrvUrlDraft] = useState(customServerUrl);
  const [srvTokenDraft, setSrvTokenDraft] = useState(customServerToken);
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [archivedIds, setArchivedIds] = useState<Record<string, true>>({});
  const [pcStatusMap, setPcStatusMap] = useState<
    Partial<Record<ProviderId, { installed: boolean; detail: string; connectionType: string; binaryPath?: string }>>
  >({});
  const [hookInstallMsg, setHookInstallMsg] = useState<string | null>(null);
  const [completionToast, setCompletionToast] = useState<{ id: string; title: string } | null>(null);
  const prevStatusMapRef = useRef<Record<string, string>>({});
  const seededStatusRef = useRef(false);

  // Fire clean completion toast + browser Notification whenever ANY task finishes!
  useEffect(() => {
    if (!seededStatusRef.current) {
      seededStatusRef.current = true;
      const initial: Record<string, string> = {};
      for (const p of projects) initial[p.id] = p.status;
      prevStatusMapRef.current = initial;
      return;
    }

    for (const p of projects) {
      const prev = prevStatusMapRef.current[p.id];
      if (prev && prev !== 'done' && p.status === 'done') {
        setCompletionToast({ id: p.id, title: p.name });
        window.setTimeout(() => {
          setCompletionToast((curr) => (curr?.id === p.id ? null : curr));
        }, 4200);
        const androidBridge = (window as unknown as { AndroidPulse?: { notify?: (t: string, b: string) => void } })
          .AndroidPulse;
        if (androidBridge?.notify) {
          androidBridge.notify('AI Pulse · Задача выполнена', `${p.name} — всё готово`);
        } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('AI Pulse · Задача выполнена', {
              body: `${p.name} — всё готово`,
              icon: './icon-192.png',
            });
          } catch {
            // Ignore restricted webview notification errors
          }
        }
      }
    }

    const nextMap: Record<string, string> = {};
    for (const p of projects) nextMap[p.id] = p.status;
    prevStatusMapRef.current = nextMap;
  }, [projects]);

  // GSAP refs for Flip sliding pills, color wash veil, blur-dissolve section body, chat feed, history bounce
  const rootRef = useRef<HTMLDivElement>(null);
  const colorWashRef = useRef<HTMLDivElement>(null);
  const sectionBodyRef = useRef<HTMLDivElement>(null);
  const chatFeedRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const historyCountRef = useRef<HTMLSpanElement>(null);

  const tabBarRef = useRef<HTMLDivElement>(null);
  const tabPillRef = useRef<HTMLDivElement>(null);
  const tabFlipStateRef = useRef<Flip.FlipState | null>(null);

  const providerBarRef = useRef<HTMLDivElement>(null);
  const providerPillRef = useRef<HTMLDivElement>(null);
  const providerFlipStateRef = useRef<Flip.FlipState | null>(null);

  const prevProviderRef = useRef<ProviderId>(provider);
  const prevMsgCountRef = useRef<number>(0);

  useEffect(() => {
    setApiKeyDraft(providerApiKey);
    setHookInstallMsg(null);
  }, [provider, providerApiKey]);

  // Query locally installed PC models from AI Pulse Core when connected to a PC server
  useEffect(() => {
    if (!hasBackendServer || !customServerUrl) return;
    let cancelled = false;
    const headers: HeadersInit = {};
    if (customServerToken) headers.Authorization = `Bearer ${customServerToken}`;
    void fetch(`${customServerUrl.replace(/\/+$/, '')}/api/pc/providers`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { providers?: Array<{ id: ProviderId; installed: boolean; detail: string; connectionType: string; binaryPath?: string }> } | null) => {
        if (cancelled || !data?.providers) return;
        const map: Partial<Record<ProviderId, { installed: boolean; detail: string; connectionType: string; binaryPath?: string }>> = {};
        for (const item of data.providers) {
          map[item.id] = item;
        }
        setPcStatusMap(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasBackendServer, customServerUrl, customServerToken, section]);

  const handleDownloadPcScript = () => {
    const content = theme.pcConnection.buildPcScript(endpointBase, authTokenForSnippet);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-pulse-${provider}-pc.ps1`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleInstallHookOnPc = async () => {
    if (!hasBackendServer || !customServerUrl) return;
    setHookInstallMsg('Установка хука на ПК…');
    try {
      const headers: HeadersInit = {};
      if (customServerToken) headers.Authorization = `Bearer ${customServerToken}`;
      const res = await fetch(`${customServerUrl.replace(/\/+$/, '')}/api/pc/install-hook/${provider}`, {
        method: 'POST',
        headers,
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      setHookInstallMsg(data.message ?? (data.ok ? 'Хук успешно записан на ПК' : 'Не удалось записать хук'));
    } catch {
      setHookInstallMsg('Нет связи с локальным сервером на ПК');
    }
  };

  const shareLink = useMemo(() => {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}#provider=${provider}&room=${encodeURIComponent(roomKey)}`;
  }, [provider, roomKey]);

  // Generate live scannable QR code tailored to the selected provider's colors
  useEffect(() => {
    void QRCode.toDataURL(shareLink, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 210,
      color: {
        dark: '#F4F4F6',
        light: theme.card,
      },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [shareLink, theme.card]);

  // Initial smooth blur-dissolve workspace entrance
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        root,
        { opacity: 0, filter: 'blur(6px)' },
        { opacity: 1, filter: 'blur(0px)', duration: 0.42, ease: 'power3.out', clearProps: 'filter' }
      );
    }, rootRef);

    return () => ctx.revert();
  }, []);

  // Color wash veil wave when switching between the 5 neural networks
  useEffect(() => {
    if (prevProviderRef.current === provider) return;
    prevProviderRef.current = provider;

    const veil = colorWashRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!veil || reduced) return;

    gsap.killTweensOf(veil);
    gsap.fromTo(
      veil,
      { scaleX: 0, opacity: 0.34, transformOrigin: 'left center' },
      {
        scaleX: 1,
        opacity: 0,
        duration: 0.68,
        ease: 'power3.out',
      }
    );
  }, [provider]);

  // Helper to position a Flip sliding pill cleanly inside its active button
  const positionPill = useCallback((bar: HTMLDivElement | null, pill: HTMLDivElement | null, selector: string) => {
    if (!bar || !pill) return;
    const activeBtn = bar.querySelector<HTMLElement>(selector);
    if (!activeBtn) return;
    pill.style.width = `${activeBtn.offsetWidth}px`;
    pill.style.height = `${activeBtn.offsetHeight}px`;
    pill.style.left = `${activeBtn.offsetLeft}px`;
    pill.style.top = `${activeBtn.offsetTop}px`;
  }, []);

  // GSAP Flip gliding highlight for the 3-tab switcher (also tracks dynamic badge widths)
  useLayoutEffect(() => {
    const bar = tabBarRef.current;
    const pill = tabPillRef.current;
    if (!bar || !pill) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    positionPill(bar, pill, `[data-tab-id="${section}"]`);

    if (tabFlipStateRef.current && !reduced) {
      Flip.from(tabFlipStateRef.current, {
        duration: 0.38,
        ease: 'power3.inOut',
        absolute: false,
      });
    }
    tabFlipStateRef.current = null;
  }, [section, projects.length, archivedIds, positionPill]);

  // GSAP Flip gliding highlight for the 5-model quick-switch bar
  useLayoutEffect(() => {
    const bar = providerBarRef.current;
    const pill = providerPillRef.current;
    if (!bar || !pill) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    positionPill(bar, pill, `[data-provider-pill="${provider}"]`);

    if (providerFlipStateRef.current && !reduced) {
      Flip.from(providerFlipStateRef.current, {
        duration: 0.4,
        ease: 'power3.inOut',
        absolute: false,
      });
    }
    providerFlipStateRef.current = null;
  }, [provider, positionPill]);

  // Re-align pills on viewport resize
  useEffect(() => {
    const onResize = () => {
      positionPill(tabBarRef.current, tabPillRef.current, `[data-tab-id="${section}"]`);
      positionPill(providerBarRef.current, providerPillRef.current, `[data-provider-pill="${provider}"]`);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [section, provider, positionPill]);

  // Blur-dissolve section transition whenever switching tabs
  useEffect(() => {
    const body = sectionBodyRef.current;
    if (!body) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        body,
        { opacity: 0, y: 12, filter: 'blur(6px)' },
        {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          duration: 0.38,
          ease: 'power3.out',
          clearProps: 'filter,transform',
        }
      );
    }, sectionBodyRef);

    return () => ctx.revert();
  }, [section]);

  const switchSection = (next: 'workspace' | 'models' | 'connect' | 'history') => {
    if (next === section) return;
    if (tabPillRef.current) {
      tabFlipStateRef.current = Flip.getState(tabPillRef.current);
    }
    setSection(next);
  };

  const switchProvider = (next: ProviderId) => {
    if (next === provider) return;
    if (providerPillRef.current) {
      providerFlipStateRef.current = Flip.getState(providerPillRef.current);
    }
    onChangeProvider(next);
  };

  const handleTaskArchived = useCallback((projectId: string) => {
    setArchivedIds((prev) => ({ ...prev, [projectId]: true }));
    const badge = historyCountRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (badge && !reduced) {
      gsap.fromTo(
        badge,
        { scale: 1 },
        {
          scale: 1.42,
          duration: 0.22,
          ease: 'power2.out',
          yoyo: true,
          repeat: 1,
        }
      );
    }
  }, []);

  const { activeProjects, historyProjects } = useMemo(() => {
    const active: Project[] = [];
    const history: Project[] = [];
    for (const p of projects) {
      if (p.status === 'done') {
        const alreadyDissolved = Boolean(archivedIds[p.id]);
        const withinGrace = p.completedAt && nowMs - p.completedAt < RECENT_DONE_GRACE_MS;
        if (!alreadyDissolved && withinGrace) active.push(p);
        else history.push(p);
      } else {
        active.push(p);
      }
    }
    return { activeProjects: active, historyProjects: history };
  }, [projects, nowMs, archivedIds]);

  const selectedProject = useMemo(
    () => (selectedChatId ? projects.find((p) => p.id === selectedChatId) ?? null : null),
    [selectedChatId, projects]
  );

  const currentMessages = useMemo(
    () => (selectedChatId ? threads[selectedChatId] ?? [] : []),
    [selectedChatId, threads]
  );

  // Smoothly glide & blur-dissolve newly arriving chat bubbles
  useEffect(() => {
    const feed = chatFeedRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (feed && !reduced && currentMessages.length > prevMsgCountRef.current) {
      const bubbles = feed.querySelectorAll<HTMLElement>('.chat-msg-item');
      const last = bubbles[bubbles.length - 1];
      if (last) {
        gsap.fromTo(
          last,
          { opacity: 0, y: 14, scale: 0.98, filter: 'blur(4px)' },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            filter: 'blur(0px)',
            duration: 0.36,
            ease: 'power3.out',
            clearProps: 'filter,transform',
          }
        );
      }
    }
    prevMsgCountRef.current = currentMessages.length;
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length, sending, selectedChatId]);

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleOpenChat = (projectId: string) => {
    setSelectedChatId(projectId);
    if (section !== 'workspace') switchSection('workspace');
    onSelectProject(projectId);
  };

  const handleStartNewChat = () => {
    setSelectedChatId(null);
    setNewChatTitle('');
    if (section !== 'workspace') switchSection('workspace');
  };

  const handleSubmitPrompt = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = promptInput.trim();
    if (!text || sending) return;
    setPromptInput('');
    const resultId = await onSendPrompt({
      projectId: selectedChatId,
      title: selectedChatId ? undefined : newChatTitle.trim() || undefined,
      prompt: text,
    });
    if (resultId) {
      setSelectedChatId(resultId);
      setNewChatTitle('');
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }
  };

  const endpointBase = customServerUrl ? customServerUrl.replace(/\/+$/, '') : 'http://127.0.0.1:4789';
  const authTokenForSnippet = customServerToken || roomKey;

  const modelConfigSnippet = theme.pcConnection.buildConfigSnippet(endpointBase, authTokenForSnippet);
  const pcStatus = pcStatusMap[provider];

  const isConnectedLive =
    hasBackendServer ? backendConnected : provider !== 'antigravity' && Boolean(providerApiKey);

  return (
    <div
      ref={rootRef}
      className="relative min-h-dvh w-full overflow-x-clip transition-[background-color] duration-500"
      style={{
        ...getProviderCssVars(theme),
        backgroundColor: theme.canvas,
        color: 'var(--text-primary)',
      }}
    >
      {/* Sweeping color-wash veil triggered smoothly when switching neural networks */}
      <div
        ref={colorWashRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40"
        style={{
          opacity: 0,
          background: `linear-gradient(90deg, transparent 0%, ${theme.accent}42 45%, ${theme.accent}18 80%, transparent 100%)`,
        }}
      />

      {/* Quiet studio ambient provider aura */}
      <div
        aria-hidden="true"
        className="ambient-aura pointer-events-none fixed -top-44 right-1/4 h-[380px] w-[620px] rounded-full transition-[background] duration-500"
        style={{
          background: `radial-gradient(ellipse at center, ${theme.accent}14 0%, transparent 72%)`,
          filter: 'blur(42px)',
        }}
      />

      {/* Floating completion notification toast (bottom-right) */}
      {completionToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-5 z-50 flex items-center gap-2.5 rounded-[14px] px-4 py-3 shadow-2xl"
          style={{
            backgroundColor: theme.elevated,
            border: '1px solid rgba(22, 199, 132, 0.45)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: '#16C784', color: '#07080B' }}
          >
            <Check size={14} strokeWidth={3} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold">Задача выполнена</div>
            <div className="max-w-[240px] truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              {completionToast.title}
            </div>
          </div>
        </div>
      )}

      {/* Top Infrastructure Bar */}
      <header
        className="safe-top sticky top-0 z-30 px-4 pb-3 transition-[background-color] duration-400"
        style={{
          backgroundColor: `${theme.canvas}EB`,
          backdropFilter: 'blur(14px)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          {/* Left: Back + Brand Logo + Active Provider Identity */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBackToPicker}
              aria-label="Вернуться к выбору нейросети"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] transition-[background-color,transform] duration-150 hover:bg-[rgba(255,255,255,0.06)] active:scale-95"
              style={{ color: 'var(--text-muted)' }}
            >
              <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
            </button>

            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-[10px]"
              style={{
                backgroundColor: provider === 'chatgpt' ? '#FFFFFF' : theme.accentSoft,
                color: provider === 'chatgpt' ? '#060607' : theme.accent,
                border: provider === 'codex' ? '1px solid rgba(255,255,255,0.16)' : 'none',
              }}
            >
              <ProviderGlyph
                provider={provider}
                size={18}
                color={provider === 'chatgpt' ? '#060607' : theme.accent}
              />
            </span>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold leading-tight" translate="no">
                  {theme.name}
                </span>
                <span
                  className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[10.5px] font-medium transition-[background-color,color] duration-300"
                  style={{
                    backgroundColor: isConnectedLive ? 'rgba(16, 185, 129, 0.14)' : theme.accentSoft,
                    color: isConnectedLive ? '#16C784' : theme.secondaryPillText,
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: isConnectedLive ? '#16C784' : theme.accent }}
                  />
                  {isConnectedLive ? 'Подключено' : 'Песочница'}
                </span>
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }} translate="no">
                {theme.role}
              </div>
            </div>
          </div>

          {/* Center: GSAP Flip Gliding 3-Section Switcher */}
          <div
            ref={tabBarRef}
            className="relative inline-flex items-center rounded-[11px] p-1"
            style={{ backgroundColor: theme.surface, border: '1px solid rgba(255, 255, 255, 0.07)' }}
            role="tablist"
            aria-label="Разделы приложения"
          >
            {/* Gliding Flip Pill */}
            <div
              ref={tabPillRef}
              aria-hidden="true"
              className="pointer-events-none absolute rounded-[8px] transition-[background-color,border-color] duration-300"
              style={{
                backgroundColor: theme.elevated,
                border: `1px solid ${theme.accentBorder}`,
              }}
            />

            {(
              [
                { id: 'workspace', label: 'Чат и задачи', icon: MessageSquare, count: activeProjects.length },
                { id: 'models', label: 'Нейросети', icon: Cpu, count: addedModels.length },
                { id: 'connect', label: 'Подключение', icon: QrCode, count: 0 },
                { id: 'history', label: 'История', icon: History, count: historyProjects.length },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-tab-id={tab.id}
                  aria-selected={active}
                  onClick={() => switchSection(tab.id)}
                  className="relative z-10 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-medium transition-[color] duration-200"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  <Icon
                    size={13.5}
                    strokeWidth={1.9}
                    style={{ color: active ? theme.accent : undefined }}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      ref={tab.id === 'history' ? historyCountRef : undefined}
                      className="mono-num inline-block text-[11px] font-semibold"
                      style={{ color: active ? theme.accent : 'var(--text-muted)' }}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right: New Chat + Demo */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onToggleDemo()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold transition-[background-color,border-color,color,transform] duration-200 active:scale-96"
              style={{
                backgroundColor: demoRunning ? theme.accentSoft : theme.surface,
                color: demoRunning ? theme.accent : 'var(--text-secondary)',
                border: `1px solid ${demoRunning ? theme.accentBorder : 'rgba(255, 255, 255, 0.08)'}`,
              }}
            >
              {demoRunning ? <Square size={10} aria-hidden="true" /> : <Play size={10} aria-hidden="true" />}
              Демо
            </button>

            <button
              type="button"
              onClick={handleStartNewChat}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] px-3.5 text-[12.5px] font-semibold transition-[background-color,color,transform] duration-200 hover:brightness-105 active:scale-96"
              style={{ backgroundColor: theme.accent, color: theme.onAccent }}
            >
              <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
              Новый чат
            </button>
          </div>
        </div>

        {/* Quiet 5-Model Quick Switch Strip with GSAP Flip Gliding Indicator */}
        <div
          ref={providerBarRef}
          className="relative mx-auto mt-2.5 flex max-w-6xl items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          <div
            ref={providerPillRef}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-[8px] transition-[background-color,border-color] duration-300"
            style={{
              backgroundColor: theme.accentSoft,
              border: `1px solid ${theme.accentBorder}`,
            }}
          />

          {PROVIDER_LIST.map((p) => {
            const active = p.id === provider;
            return (
              <button
                key={p.id}
                type="button"
                data-provider-pill={p.id}
                onClick={() => switchProvider(p.id)}
                className="relative z-10 inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 text-[11.5px] font-medium transition-[color] duration-200"
                style={{
                  border: active ? '1px solid transparent' : '1px solid rgba(255, 255, 255, 0.06)',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                <ProviderGlyph provider={p.id} size={13.5} color={p.accent} />
                <span translate="no">{p.name}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content Area (blur-dissolves cleanly on tab transitions) */}
      <main className="safe-bottom relative z-10 mx-auto max-w-6xl px-4 pb-12 pt-5">
        <div ref={sectionBodyRef}>
          {section === 'models' ? (
            /* ================= NEURAL NETWORKS HUB (Add & Connect Multiple Models like AntiGravity) ================= */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-[19px] font-bold tracking-[-0.015em]">Ваши нейросети</h1>
                  <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                    Добавляйте и подключайте другие нейросети со своего ПК (Claude, Gemini, Codex, ChatGPT, Grok) —
                    они будут работать в этом же приложении наравне с AntiGravity.
                  </p>
                </div>
                <span
                  className="rounded-[9px] px-3 py-1.5 text-[12px] font-semibold"
                  style={{ backgroundColor: theme.accentSoft, color: theme.accent }}
                >
                  Добавлено: {addedModels.length} из {PROVIDER_LIST.length}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {PROVIDER_LIST.map((p) => {
                  const isAdded = addedModels.includes(p.id);
                  const isCurrent = p.id === provider;
                  const pcInfo = pcStatusMap[p.id];
                  const isChatGpt = p.id === 'chatgpt';

                  return (
                    <article
                      key={p.id}
                      className="flex flex-col justify-between rounded-[18px] p-5 transition-[border-color,transform] duration-200 hover:-translate-y-0.5"
                      style={{
                        backgroundColor: p.card,
                        border: `1px solid ${isCurrent ? p.accent : isAdded ? p.accentBorder : 'rgba(255,255,255,0.08)'}`,
                      }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className="inline-flex h-10 w-10 items-center justify-center rounded-[11px]"
                            style={{
                              backgroundColor: isChatGpt ? '#FFFFFF' : p.accentSoft,
                              color: isChatGpt ? '#060607' : p.accent,
                              border: p.id === 'codex' ? '1px solid rgba(255,255,255,0.16)' : 'none',
                            }}
                          >
                            <ProviderGlyph provider={p.id} size={20} color={isChatGpt ? '#060607' : p.accent} />
                          </span>

                          <span
                            className="rounded-[7px] px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor:
                                pcInfo?.installed || isAdded ? 'rgba(22, 199, 132, 0.14)' : 'rgba(255,255,255,0.05)',
                              color: pcInfo?.installed || isAdded ? '#16C784' : 'var(--text-muted)',
                            }}
                          >
                            {pcInfo?.installed
                              ? 'Найдено на ПК ✓'
                              : isAdded
                                ? 'Добавлено'
                                : 'Не добавлено'}
                          </span>
                        </div>

                        <h2 className="mt-3.5 text-[17px] font-bold" translate="no">
                          {p.name}
                        </h2>
                        <div className="mt-0.5 text-[12px] font-medium" style={{ color: p.secondaryPillText }}>
                          {p.pcConnection.methodBadge}
                        </div>
                        <p className="mt-2 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {pcInfo ? pcInfo.detail : p.pcConnection.pcRequirement}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center gap-2 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                        <button
                          type="button"
                          onClick={() => {
                            addModelToWorkspace(p.id);
                            switchProvider(p.id);
                            switchSection('connect');
                          }}
                          className="h-9 flex-1 cursor-pointer rounded-[9px] px-3 text-[12.5px] font-semibold"
                          style={{
                            backgroundColor: isAdded ? 'rgba(255,255,255,0.06)' : p.accent,
                            color: isAdded ? 'var(--text-primary)' : p.onAccent,
                          }}
                        >
                          {isAdded ? 'Настроить ПК' : 'Добавить'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            addModelToWorkspace(p.id);
                            switchProvider(p.id);
                            setSelectedChatId(null);
                            switchSection('workspace');
                          }}
                          className="h-9 cursor-pointer rounded-[9px] px-3.5 text-[12.5px] font-semibold"
                          style={{ backgroundColor: p.accent, color: p.onAccent }}
                        >
                          Чат
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : section === 'connect' ? (
            /* ================= CONNECTION INFRASTRUCTURE (Link + QR + Code + API Key) ================= */
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left: QR Code + Link + Personal Code */}
              <section
                className="card-spotlight rounded-[20px] p-5 lg:col-span-5"
                style={
                  {
                    backgroundColor: theme.card,
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    '--spotlight-color': `${theme.accent}14`,
                  } as React.CSSProperties
                }
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h1 className="text-[16px] font-semibold">Подключение {theme.name}</h1>
                    <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      Отсканируйте QR на iPhone или Android, либо скопируйте ссылку и личный код.
                    </p>
                  </div>
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[9px]"
                    style={{ backgroundColor: theme.accentSoft, color: theme.accent }}
                  >
                    <QrCode size={16} aria-hidden="true" />
                  </span>
                </div>

                <div className="mt-5 flex justify-center">
                  <div
                    className="rounded-[16px] p-3 transition-[border-color] duration-300"
                    style={{ backgroundColor: theme.card, border: `1px solid ${theme.accentBorder}` }}
                  >
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`QR-код подключения ${theme.name}`}
                        width={196}
                        height={196}
                        className="block rounded-[8px]"
                      />
                    ) : (
                      <div
                        className="flex h-[196px] w-[196px] items-center justify-center text-[12px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Генерация QR…
                      </div>
                    )}
                  </div>
                </div>

                {/* Direct Link */}
                <div className="mt-5 space-y-3">
                  <div>
                    <div className="mb-1 flex items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      <Link2 size={12.5} aria-hidden="true" />
                      Ссылка для входа с телефона или другого браузера
                    </div>
                    <div
                      className="flex items-center gap-2 rounded-[10px] px-3 py-2"
                      style={{ backgroundColor: theme.canvas, border: '1px solid rgba(255, 255, 255, 0.07)' }}
                    >
                      <span
                        className="mono-num min-w-0 flex-1 truncate text-[11.5px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {shareLink}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText('link', shareLink)}
                        aria-label="Скопировать ссылку"
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11.5px] font-semibold"
                        style={{ backgroundColor: theme.accentSoft, color: theme.accent }}
                      >
                        {copiedKey === 'link' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                        {copiedKey === 'link' ? 'Готово' : 'Копия'}
                      </button>
                    </div>
                  </div>

                  {/* Personal Room Code */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      <span className="inline-flex items-center gap-1.5">
                        <KeyRound size={12.5} aria-hidden="true" />
                        Личный код доступа
                      </span>
                      <button
                        type="button"
                        onClick={onRegenerateKey}
                        className="inline-flex cursor-pointer items-center gap-1 hover:underline"
                        style={{ color: theme.secondaryPillText }}
                      >
                        <RefreshCw size={11} aria-hidden="true" />
                        Обновить
                      </button>
                    </div>
                    <div
                      className="flex items-center gap-2 rounded-[10px] px-3 py-2"
                      style={{ backgroundColor: theme.canvas, border: '1px solid rgba(255, 255, 255, 0.07)' }}
                    >
                      <code className="mono-num min-w-0 flex-1 truncate text-[12.5px]" style={{ color: 'var(--text-primary)' }}>
                        {roomKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('code', roomKey)}
                        aria-label="Скопировать код доступа"
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11.5px] font-semibold"
                        style={{ backgroundColor: theme.accent, color: theme.onAccent }}
                      >
                        {copiedKey === 'code' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                        {copiedKey === 'code' ? 'Готово' : 'Копия'}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Right: Model-Specific PC Installation & Connection Architecture */}
              <div className="space-y-5 lg:col-span-7">
                {/* Step 1: Dedicated PC Client Requirement & Detection for THIS Model */}
                <section
                  className="rounded-[20px] p-5"
                  style={{ backgroundColor: theme.card, border: `1px solid ${theme.accentBorder}` }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
                        style={{
                          backgroundColor: provider === 'chatgpt' ? '#FFFFFF' : theme.accentSoft,
                          color: provider === 'chatgpt' ? '#060607' : theme.accent,
                        }}
                      >
                        <ProviderGlyph
                          provider={provider}
                          size={18}
                          color={provider === 'chatgpt' ? '#060607' : theme.accent}
                        />
                      </span>
                      <div>
                        <div className="text-[11px] font-semibold" style={{ color: theme.secondaryPillText }}>
                          {theme.pcConnection.methodBadge}
                        </div>
                        <h2 className="text-[15.5px] font-semibold">{theme.pcConnection.pcAppTitle}</h2>
                      </div>
                    </div>

                    <span
                      className="inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[11px] font-semibold"
                      style={{
                        backgroundColor: pcStatus?.installed
                          ? 'rgba(22, 199, 132, 0.14)'
                          : theme.accentSoft,
                        color: pcStatus?.installed ? '#16C784' : theme.secondaryPillText,
                      }}
                    >
                      <Monitor size={12} aria-hidden="true" />
                      {pcStatus
                        ? pcStatus.installed
                          ? 'Найдено на ПК ✓'
                          : 'Не найдено на ПК'
                        : 'Требуется на ПК клиента'}
                    </span>
                  </div>

                  <p className="mt-2.5 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {pcStatus ? pcStatus.detail : theme.pcConnection.pcRequirement}
                  </p>

                  {/* PC Installation Command + 1-click .ps1 script download */}
                  <div className="mt-3.5">
                    <div className="mb-1.5 flex items-center justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      <span className="inline-flex items-center gap-1.5">
                        <Terminal size={12} aria-hidden="true" />
                        Шаг 1 · Установка / запуск {theme.name} на ПК
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText('install', theme.pcConnection.installCmd)}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline"
                        style={{ color: theme.accent }}
                      >
                        {copiedKey === 'install' ? <Check size={11.5} aria-hidden="true" /> : <Copy size={11.5} aria-hidden="true" />}
                        {copiedKey === 'install' ? 'Скопировано' : 'Копировать'}
                      </button>
                    </div>
                    <div
                      className="mono-num overflow-x-auto rounded-[10px] px-3 py-2.5 text-[12px]"
                      style={{ backgroundColor: theme.canvas, border: '1px solid rgba(255, 255, 255, 0.08)', color: 'var(--text-primary)' }}
                    >
                      {theme.pcConnection.installCmd}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadPcScript}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] px-3.5 text-[12.5px] font-semibold"
                      style={{ backgroundColor: theme.accent, color: theme.onAccent }}
                    >
                      <Download size={13.5} aria-hidden="true" />
                      Скачать скрипт для ПК (.ps1)
                    </button>

                    {hasBackendServer && theme.pcConnection.supportsOneClickHook && (
                      <button
                        type="button"
                        onClick={() => void handleInstallHookOnPc()}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] px-3.5 text-[12.5px] font-semibold"
                        style={{
                          backgroundColor: theme.accentSoft,
                          color: theme.accent,
                          border: `1px solid ${theme.accentBorder}`,
                        }}
                      >
                        Записать хук {theme.name} на ПК
                      </button>
                    )}

                    {hookInstallMsg && (
                      <span className="text-[12px]" style={{ color: '#16C784' }}>
                        {hookInstallMsg}
                      </span>
                    )}
                  </div>
                </section>

                {/* Step 2: Unique Model-Specific Hook / Wrapper / Bridge Config */}
                <section
                  className="rounded-[20px] p-5"
                  style={{ backgroundColor: theme.card, border: '1px solid rgba(255, 255, 255, 0.08)' }}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[14.5px] font-semibold">Шаг 2 · {theme.pcConnection.configTitle}</h2>
                      <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {theme.pcConnection.configDescription}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText('cli', modelConfigSnippet)}
                      className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-[7px] px-2.5 text-[11.5px] font-semibold"
                      style={{ backgroundColor: theme.accentSoft, color: theme.accent }}
                    >
                      {copiedKey === 'cli' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                      {copiedKey === 'cli' ? 'Скопировано' : theme.pcConnection.configFileLabel}
                    </button>
                  </div>
                  <pre
                    className="mono-num pulse-scroll mt-3 overflow-x-auto rounded-[12px] p-3.5 text-[11.5px] leading-relaxed"
                    style={{
                      backgroundColor: theme.canvas,
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {modelConfigSnippet}
                  </pre>
                </section>

                {/* Step 3: Local AI Pulse Core Server Binding on Client's PC */}
                <section
                  className="rounded-[20px] p-5"
                  style={{ backgroundColor: theme.card, border: '1px solid rgba(255, 255, 255, 0.08)' }}
                >
                  <div className="flex items-center gap-2">
                    <Server size={15} style={{ color: theme.accent }} aria-hidden="true" />
                    <h2 className="text-[15px] font-semibold">
                      Шаг 3 · Привязка сервера ПК (AI Pulse Core)
                    </h2>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Укажите адрес и токен вашего ПК (локальный Wi-Fi или Tailscale HTTPS) — приложение автоматически
                    проверит установленный {theme.name} на ПК и откроет живую синхронизацию с телефоном.
                  </p>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (srvUrlDraft.trim()) {
                        onConnectCustomServer(srvUrlDraft.trim(), srvTokenDraft.trim());
                      }
                    }}
                    className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                  >
                    <input
                      type="url"
                      name="srvUrl"
                      autoComplete="off"
                      spellCheck={false}
                      value={srvUrlDraft}
                      onChange={(e) => setSrvUrlDraft(e.target.value)}
                      placeholder="https://my-pc.tailXXXX.ts.net…"
                      className="mono-num h-10 rounded-[10px] px-3 text-[12.5px]"
                      style={{
                        backgroundColor: theme.canvas,
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <input
                      type="text"
                      name="srvToken"
                      autoComplete="off"
                      spellCheck={false}
                      value={srvTokenDraft}
                      onChange={(e) => setSrvTokenDraft(e.target.value)}
                      placeholder="Токен доступа сервера…"
                      className="mono-num h-10 rounded-[10px] px-3 text-[12.5px]"
                      style={{
                        backgroundColor: theme.canvas,
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <div className="flex items-center gap-2 sm:col-span-2">
                      <button
                        type="submit"
                        className="h-10 cursor-pointer rounded-[10px] px-4 text-[13px] font-semibold"
                        style={{ backgroundColor: theme.accent, color: theme.onAccent }}
                      >
                        Подключить ПК
                      </button>
                      {hasBackendServer && (
                        <button
                          type="button"
                          onClick={onDisconnectCustomServer}
                          className="h-10 cursor-pointer rounded-[10px] px-3.5 text-[12.5px] font-medium"
                          style={{ backgroundColor: 'var(--status-error-soft)', color: 'var(--status-error)' }}
                        >
                          Отключить
                        </button>
                      )}
                    </div>
                  </form>
                </section>

                {/* Optional Direct API Key (if user wants instant cloud replies without PC server) */}
                {provider !== 'antigravity' && (
                  <section
                    className="rounded-[20px] p-5"
                    style={{ backgroundColor: theme.card, border: '1px solid rgba(255, 255, 255, 0.08)' }}
                  >
                    <h2 className="text-[14.5px] font-semibold">
                      Дополнительно · Прямой {theme.apiKeyLabel} ({theme.defaultModel})
                    </h2>
                    <p className="mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      Необязательно, если {theme.name} уже подключён через ПК. Ключ хранится только локально в вашем
                      браузере.
                    </p>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onSaveProviderApiKey(apiKeyDraft);
                        switchSection('workspace');
                      }}
                      className="mt-3 flex flex-col gap-2 sm:flex-row"
                    >
                      <input
                        type="password"
                        name="providerApiKey"
                        autoComplete="off"
                        spellCheck={false}
                        value={apiKeyDraft}
                        onChange={(e) => setApiKeyDraft(e.target.value)}
                        placeholder={theme.apiKeyPlaceholder}
                        className="mono-num h-10 min-w-0 flex-1 rounded-[10px] px-3 text-[12.5px]"
                        style={{
                          backgroundColor: theme.canvas,
                          border: '1px solid rgba(255, 255, 255, 0.12)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="submit"
                        className="h-10 shrink-0 cursor-pointer rounded-[10px] px-4 text-[13px] font-semibold"
                        style={{ backgroundColor: theme.accentSoft, color: theme.accent, border: `1px solid ${theme.accentBorder}` }}
                      >
                        Сохранить ключ
                      </button>
                    </form>
                  </section>
                )}
              </div>
            </div>
          ) : section === 'history' ? (
            /* ================= HISTORY ARCHIVE ================= */
            <section className="mx-auto max-w-2xl space-y-2.5">
              {historyProjects.length === 0 ? (
                <div
                  className="rounded-[20px] px-6 py-14 text-center"
                  style={{ backgroundColor: theme.card, border: '1px solid rgba(255, 255, 255, 0.07)' }}
                >
                  <History size={22} className="mx-auto" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  <p className="mt-3 text-[15px] font-semibold">История пока пуста</p>
                  <p className="mt-1 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                    Завершённые чаты и задачи растворяются из списка активных и автоматически переносятся сюда.
                  </p>
                </div>
              ) : (
                historyProjects.map((project) => (
                  <div key={project.id} className="space-y-1.5">
                    <ProjectAccordion
                      project={project}
                      expanded={Boolean(expandedHistory[project.id])}
                      nowMs={nowMs}
                      isDesktop={false}
                      compactHistory={true}
                      onToggle={() =>
                        setExpandedHistory((prev) => ({ ...prev, [project.id]: !prev[project.id] }))
                      }
                    />
                    <div className="flex justify-end px-1">
                      <button
                        type="button"
                        onClick={() => handleOpenChat(project.id)}
                        className="cursor-pointer text-[11.5px] font-medium hover:underline"
                        style={{ color: theme.accent }}
                      >
                        Открыть диалог и написать в этот чат →
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>
          ) : (
            /* ================= TWO-PANE WORKSPACE: TASKS/CHATS + LIVE PROMPT CONSOLE ================= */
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column: Active Tasks & Existing Chats */}
              <aside className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Активные задачи и чаты ({activeProjects.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => switchSection('connect')}
                    className="cursor-pointer text-[12px] font-medium hover:underline"
                    style={{ color: theme.accent }}
                  >
                    QR и ключ →
                  </button>
                </div>

                {activeProjects.length === 0 && historyProjects.length === 0 ? (
                  <div
                    className="rounded-[18px] p-5 text-center"
                    style={{ backgroundColor: theme.card, border: '1px solid rgba(255, 255, 255, 0.07)' }}
                  >
                    <p className="text-[14px] font-semibold">Начните первый чат с {theme.name}</p>
                    <p className="mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      Напишите задачу справа или включите «Демо», чтобы увидеть перекатывание чекпоинтов и распад
                      завершённых карточек в Историю.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeProjects.map((project) => (
                      <ArchivableTaskCard
                        key={project.id}
                        project={project}
                        isSelected={selectedChatId === project.id}
                        accentColor={theme.accent}
                        cardBg={theme.card}
                        nowMs={nowMs}
                        onOpenChat={handleOpenChat}
                        onConfirm={(id) => void onConfirmProject(id)}
                        onArchived={handleTaskArchived}
                      />
                    ))}

                    {/* Quick access to recent completed chats right below */}
                    {historyProjects.length > 0 && (
                      <div className="pt-2">
                        <div
                          className="mb-2 flex items-center justify-between px-1 text-[11.5px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span>Недавние чаты (можно продолжить)</span>
                          <button
                            type="button"
                            onClick={() => switchSection('history')}
                            className="cursor-pointer hover:underline"
                            style={{ color: theme.secondaryPillText }}
                          >
                            Все ({historyProjects.length})
                          </button>
                        </div>
                        <div className="space-y-1.5">
                          {historyProjects.slice(0, 4).map((p) => {
                            const isSelected = selectedChatId === p.id;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleOpenChat(p.id)}
                                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[12px] px-3.5 py-2.5 text-left transition-[background-color,border-color,transform] duration-150 hover:translate-x-0.5 hover:bg-[rgba(255,255,255,0.04)]"
                                style={{
                                  backgroundColor: theme.card,
                                  border: `1px solid ${isSelected ? theme.accent : 'rgba(255, 255, 255, 0.06)'}`,
                                }}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[13px] font-medium" style={{ color: 'var(--text-primary)' }}>
                                    {p.name}
                                  </div>
                                  <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                    {p.agent}
                                  </div>
                                </div>
                                <span className="shrink-0 text-[11px] font-medium" style={{ color: theme.accent }}>
                                  Открыть
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </aside>

              {/* Right Column: Live Prompt & Response Console */}
              <section
                aria-label="Чат с нейросетью"
                className="flex min-h-[540px] flex-col overflow-hidden rounded-[20px] transition-[border-color] duration-300 lg:col-span-7"
                style={{ backgroundColor: theme.card, border: '1px solid rgba(255, 255, 255, 0.08)' }}
              >
                {/* Chat Header */}
                <div className="px-5 py-4" style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.07)' }}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px]" style={{ color: theme.secondaryPillText }} translate="no">
                        {selectedProject ? selectedProject.agent : `${theme.name} · Новый диалог`}
                      </div>
                      {selectedProject ? (
                        <h2 className="mt-0.5 truncate text-[16px] font-semibold">{selectedProject.name}</h2>
                      ) : (
                        <input
                          type="text"
                          name="chatTitle"
                          value={newChatTitle}
                          onChange={(e) => setNewChatTitle(e.target.value)}
                          placeholder="Название новой задачи (необязательно)…"
                          className="mt-1 w-full bg-transparent text-[15px] font-semibold placeholder:text-[#666E7C] focus:outline-none"
                          style={{ color: 'var(--text-primary)' }}
                        />
                      )}
                    </div>

                    {selectedProject && (
                      <button
                        type="button"
                        onClick={handleStartNewChat}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-[8px] px-2.5 text-[12px] font-medium transition-[background-color,transform] duration-150 hover:brightness-110 active:scale-96"
                        style={{ backgroundColor: theme.elevated, color: 'var(--text-secondary)' }}
                      >
                        <Plus size={13} aria-hidden="true" />
                        Новый
                      </button>
                    )}
                  </div>

                  {/* Live Checkpoint Progress inside Chat Header */}
                  {selectedProject && (
                    <div className="mt-3">
                      <CheckpointTrack
                        stages={selectedProject.stages}
                        projectStatus={selectedProject.status}
                        compact={false}
                        showActiveCaption={true}
                        progressPercent={selectedProject.progress}
                      />
                    </div>
                  )}
                </div>

                {/* Message Feed */}
                <div ref={chatFeedRef} className="pulse-scroll flex-1 space-y-4 overflow-y-auto p-5">
                  {currentMessages.length === 0 ? (
                    <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center">
                      <span
                        className="inline-flex h-12 w-12 items-center justify-center rounded-[14px] transition-[background-color] duration-300"
                        style={{
                          backgroundColor: provider === 'chatgpt' ? '#FFFFFF' : theme.accentSoft,
                          color: provider === 'chatgpt' ? '#060607' : theme.accent,
                        }}
                      >
                        <ProviderGlyph
                          provider={provider}
                          size={24}
                          color={provider === 'chatgpt' ? '#060607' : theme.accent}
                        />
                      </span>
                      <h3 className="mt-3.5 text-[16px] font-semibold">Напишите задачу для {theme.name}</h3>
                      <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {isConnectedLive
                          ? `Подключение к ${theme.name} активно — ваш промпт выполнится в реальном времени, а ответ появится прямо здесь.`
                          : `Можете сразу проверить отправку в песочнице или указать ${theme.apiKeyLabel} во вкладке «Подключение», чтобы получать живые ответы ${theme.name}.`}
                      </p>
                    </div>
                  ) : (
                    currentMessages.map((msg) => {
                      const isUser = msg.role === 'user';
                      const senderName = isUser ? 'Вы' : msg.authorLabel ?? theme.name;
                      return (
                        <div
                          key={msg.id}
                          className={`chat-msg-item flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                        >
                          <div className="mb-1 flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            <span>{senderName}</span>
                            <span className="mono-num">{formatRelativeTime(msg.timestamp)}</span>
                          </div>
                          <div
                            className="max-w-[88%] whitespace-pre-wrap rounded-[14px] px-4 py-3 text-[13.5px] leading-[1.55] transition-[background-color,border-color] duration-300"
                            style={{
                              backgroundColor: isUser ? theme.accentSoft : theme.canvas,
                              border: `1px solid ${isUser ? theme.accentBorder : 'rgba(255, 255, 255, 0.08)'}`,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {msg.text}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {(sending || (selectedChatId && thinkingByProject[selectedChatId])) && (
                    <div className="flex items-center gap-2.5 text-[12.5px]" style={{ color: theme.accent }}>
                      <span className="inline-flex items-center gap-1" aria-hidden="true">
                        <span
                          className="typing-wave-dot h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: theme.accent, animationDelay: '0ms' }}
                        />
                        <span
                          className="typing-wave-dot h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: theme.accent, animationDelay: '150ms' }}
                        />
                        <span
                          className="typing-wave-dot h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: theme.accent, animationDelay: '300ms' }}
                        />
                      </span>
                      <span>{theme.name} формирует ответ…</span>
                    </div>
                  )}

                  {chatError && (
                    <div
                      className="rounded-[12px] px-3.5 py-2.5 text-[12.5px]"
                      style={{
                        backgroundColor: 'var(--status-error-soft)',
                        border: '1px solid rgba(246, 70, 93, 0.35)',
                        color: 'var(--status-error)',
                      }}
                      aria-live="polite"
                    >
                      {chatError}
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                {/* Prompt Composer */}
                <form
                  onSubmit={(e) => void handleSubmitPrompt(e)}
                  className="p-3.5"
                  style={{ borderTop: '1px solid rgba(255, 255, 255, 0.07)', backgroundColor: theme.surface }}
                >
                  <div
                    className="flex items-end gap-2 rounded-[14px] p-2 transition-[border-color] duration-200 focus-within:border-[var(--accent-primary)]"
                    style={{ backgroundColor: theme.canvas, border: '1px solid rgba(255, 255, 255, 0.1)' }}
                  >
                    <label htmlFor="prompt-composer" className="sr-only">
                      Текст промпта для {theme.name}
                    </label>
                    <textarea
                      id="prompt-composer"
                      rows={2}
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSubmitPrompt();
                        }
                      }}
                      placeholder={
                        selectedProject
                          ? `Написать продолжение в «${selectedProject.name}»…`
                          : `Напишите задачу или промпт для ${theme.name}…`
                      }
                      className="pulse-scroll max-h-36 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13.5px] leading-relaxed placeholder:text-[#666E7C] focus:outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                    <button
                      type="submit"
                      disabled={sending || !promptInput.trim()}
                      aria-label="Отправить промпт"
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-[13px] font-semibold transition-[opacity,transform,background-color] duration-150 active:scale-96 disabled:cursor-not-allowed disabled:opacity-45"
                      style={{ backgroundColor: theme.accent, color: theme.onAccent }}
                    >
                      <Send size={14} strokeWidth={2.2} aria-hidden="true" />
                      Отправить
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
