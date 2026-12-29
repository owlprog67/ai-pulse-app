import { useCallback, useEffect, useState } from 'react';
import type { OverlayMode, OverlayPreset, Project, PulseEvent } from './types/pulse';
import type { ProviderId } from './config/providers';
import { useLiveClock } from './hooks/useLiveClock';
import { usePulseSocket } from './hooks/usePulseSocket';
import { useStandaloneWorkspace } from './hooks/useStandaloneWorkspace';
import { useProviderChat } from './hooks/useProviderChat';
import { useWebPush } from './hooks/useWebPush';
import { playSoftTone } from './utils/format';
import { DynamicIslandBar } from './components/DynamicIslandBar';
import { CompactIsland } from './components/CompactIsland';
import { ExpandedPanel } from './components/ExpandedPanel';
import { SettingsDrawer } from './components/SettingsDrawer';
import { MobilePwaView } from './components/MobilePwaView';
import { ProviderLanding } from './components/ProviderLanding';
import { ProviderWorkspace } from './components/ProviderWorkspace';

const SELECTED_PROVIDER_KEY = 'ai_pulse_selected_provider_v1';

function detectOverlayClient(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.aiPulseDesktop?.isElectron) return true;
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'overlay';
}

function detectPublicCloudClient(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.aiPulseDesktop?.isElectron) return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'overlay') return false;
  if (params.get('cloud') === '1' || params.get('welcome') === '1') return true;
  if (import.meta.env.VITE_PUBLIC_CLOUD === 'true') return true;
  return window.location.hostname.endsWith('github.io');
}

function readInitialProvider(): ProviderId | null {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const fromHash = hashParams.get('provider') as ProviderId | null;
  if (fromHash && ['claude', 'gemini', 'codex', 'antigravity', 'chatgpt', 'grok'].includes(fromHash)) {
    localStorage.setItem(SELECTED_PROVIDER_KEY, fromHash);
    return fromHash;
  }
  const saved = localStorage.getItem(SELECTED_PROVIDER_KEY) as ProviderId | null;
  if (saved && ['claude', 'gemini', 'codex', 'antigravity', 'chatgpt', 'grok'].includes(saved)) {
    return saved;
  }
  return null;
}

function PublicCloudApp() {
  const nowMs = useLiveClock(1000);
  const standalone = useStandaloneWorkspace();

  const [selectedProvider, setSelectedProvider] = useState<ProviderId | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1') return null;
    return readInitialProvider();
  });

  const [customServerUrl, setCustomServerUrl] = useState<string>(
    () => localStorage.getItem('ai_pulse_custom_srv_url') ?? ''
  );
  const [customServerToken, setCustomServerToken] = useState<string>(
    () => localStorage.getItem('ai_pulse_custom_srv_token') ?? ''
  );

  const hasCustomServer = Boolean(customServerUrl);
  const remotePulse = usePulseSocket({ enabled: hasCustomServer });

  const activeProvider: ProviderId = selectedProvider ?? 'antigravity';

  const chat = useProviderChat({
    provider: activeProvider,
    serverBase: customServerUrl,
    serverToken: customServerToken,
    hasBackendServer: hasCustomServer,
    onUpsertLocalProject: standalone.upsertLocalProject,
  });

  const handleSelectProvider = useCallback((p: ProviderId) => {
    localStorage.setItem(SELECTED_PROVIDER_KEY, p);
    setSelectedProvider(p);
  }, []);

  const handleCustomConnect = useCallback((url: string, token: string) => {
    const cleaned = url.trim().replace(/\/+$/, '');
    localStorage.setItem('ai_pulse_custom_srv_url', cleaned);
    localStorage.setItem('ai_pulse_custom_srv_token', token.trim());
    localStorage.setItem('ai_pulse_server_base', cleaned);
    localStorage.setItem('ai_pulse_auth_token', token.trim());
    setCustomServerUrl(cleaned);
    setCustomServerToken(token.trim());
    window.location.reload();
  }, []);

  const handleCustomDisconnect = useCallback(() => {
    localStorage.removeItem('ai_pulse_custom_srv_url');
    localStorage.removeItem('ai_pulse_custom_srv_token');
    localStorage.removeItem('ai_pulse_server_base');
    localStorage.removeItem('ai_pulse_auth_token');
    setCustomServerUrl('');
    setCustomServerToken('');
    window.location.reload();
  }, []);

  if (!selectedProvider) {
    return <ProviderLanding onSelectProvider={handleSelectProvider} />;
  }

  const projects = hasCustomServer ? remotePulse.projects : standalone.projects;
  const demoRunning = hasCustomServer ? remotePulse.demoRunning : standalone.demoRunning;

  return (
    <ProviderWorkspace
      provider={selectedProvider}
      roomKey={standalone.roomKey}
      projects={projects}
      threads={chat.threads}
      providerApiKey={chat.apiKeys[selectedProvider] ?? ''}
      customServerUrl={customServerUrl}
      customServerToken={customServerToken}
      hasBackendServer={hasCustomServer}
      backendConnected={remotePulse.connected}
      demoRunning={demoRunning}
      sending={chat.sending}
      thinkingByProject={chat.thinkingByProject}
      chatError={chat.chatError}
      nowMs={nowMs}
      onChangeProvider={handleSelectProvider}
      onBackToPicker={() => {
        localStorage.removeItem(SELECTED_PROVIDER_KEY);
        setSelectedProvider(null);
      }}
      onRegenerateKey={standalone.regenerateRoomKey}
      onSaveProviderApiKey={(k) => chat.setProviderApiKey(selectedProvider, k)}
      onConnectCustomServer={handleCustomConnect}
      onDisconnectCustomServer={handleCustomDisconnect}
      onToggleDemo={hasCustomServer ? () => remotePulse.toggleDemo() : standalone.toggleDemo}
      onConfirmProject={hasCustomServer ? remotePulse.confirmProject : standalone.confirmProject}
      onSelectProject={(projectId) => void chat.fetchServerMessages(projectId)}
      onSendPrompt={chat.sendPrompt}
    />
  );
}

function LocalOverlayOrPrivatePwaApp() {
  const isOverlay = detectOverlayClient();
  const nowMs = useLiveClock(1000);

  const [mode, setMode] = useState<OverlayMode>('compact');
  const [preset, setPreset] = useState<OverlayPreset>('top-center');
  const [opacity, setOpacity] = useState<number>(0.98);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [autostart, setAutostart] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  const handleImportantEvent = useCallback(
    (ev: PulseEvent) => {
      if (soundEnabled && (ev.type === 'done' || ev.type === 'waiting_for_user' || ev.type === 'error')) {
        playSoftTone(ev.type);
      }
      if (window.aiPulseDesktop) {
        void window.aiPulseDesktop.notify({
          title: `AI Pulse · ${ev.title}`,
          body: ev.message,
          sound: false,
          urgency: ev.type === 'error' ? 'error' : ev.type === 'waiting_for_user' ? 'warning' : 'success',
        });
      }
    },
    [soundEnabled]
  );

  const pulse = usePulseSocket({ onImportantEvent: handleImportantEvent });
  const webPush = useWebPush(pulse.apiFetch);

  useEffect(() => {
    if (!isOverlay) return;
    document.documentElement.classList.add('overlay-transparent');

    const bridge = window.aiPulseDesktop;
    if (!bridge) return;

    void bridge.getSettings().then((s) => {
      setPreset(s.preset);
      setMode(s.mode);
      setOpacity(s.opacity);
      setSoundEnabled(s.soundEnabled);
      setAutostart(s.autostart);
    });

    const off = bridge.onSettingsChanged((s) => {
      setPreset(s.preset);
      setMode(s.mode);
      setOpacity(s.opacity);
      setSoundEnabled(s.soundEnabled);
      setAutostart(s.autostart);
    });

    return () => {
      off();
      document.documentElement.classList.remove('overlay-transparent');
    };
  }, [isOverlay]);

  const changeMode = useCallback((next: OverlayMode) => {
    setMode(next);
    void window.aiPulseDesktop?.setMode(next);
  }, []);

  const changePreset = useCallback((next: OverlayPreset) => {
    setPreset(next);
    if (next === 'side-panel') {
      setMode('expanded');
    }
    void window.aiPulseDesktop?.setPreset(next);
  }, []);

  const changeOpacity = useCallback((val: number) => {
    setOpacity(val);
    void window.aiPulseDesktop?.setOpacity(val);
  }, []);

  const toggleSound = useCallback((enabled: boolean) => {
    setSoundEnabled(enabled);
    void window.aiPulseDesktop?.setSoundEnabled(enabled);
  }, []);

  const toggleAutostart = useCallback((enabled: boolean) => {
    setAutostart(enabled);
    void window.aiPulseDesktop?.setAutostart(enabled).then((actual) => setAutostart(actual));
  }, []);

  const openSettings = useCallback(() => {
    if (isOverlay && mode !== 'expanded') {
      changeMode('expanded');
    }
    setSettingsOpen(true);
    void pulse.refreshPairing();
  }, [isOverlay, mode, changeMode, pulse]);

  const focusProject = useCallback(async (project: Project) => {
    if (!window.aiPulseDesktop) return;
    return await window.aiPulseDesktop.focusProject({
      workspacePath: project.workspacePath,
      deepLink: project.deepLink,
      name: project.name,
    });
  }, []);

  if (!isOverlay) {
    return (
      <>
        <MobilePwaView
          projects={pulse.projects}
          connected={pulse.connected}
          authError={pulse.authError}
          demoRunning={pulse.demoRunning}
          nowMs={nowMs}
          webPushSubscribed={webPush.subscribed}
          onSubmitToken={pulse.setToken}
          onToggleDemo={() => pulse.toggleDemo()}
          onConfirmProject={pulse.confirmProject}
          onOpenSettings={openSettings}
        />
        <SettingsDrawer
          open={settingsOpen}
          isDesktop={false}
          preset={preset}
          opacity={opacity}
          soundEnabled={soundEnabled}
          autostart={autostart}
          demoRunning={pulse.demoRunning}
          pairing={pulse.pairing}
          webPush={webPush}
          onClose={() => setSettingsOpen(false)}
          onChangePreset={changePreset}
          onChangeOpacity={changeOpacity}
          onToggleSound={toggleSound}
          onToggleAutostart={toggleAutostart}
          onToggleDemo={() => pulse.toggleDemo()}
          onSavePublicUrl={async (url) => {
            await pulse.updatePublicUrl(url);
          }}
        />
      </>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden" style={{ backgroundColor: '#0B0C0F' }}>
      {mode === 'island' ? (
        <DynamicIslandBar
          project={pulse.primaryProject}
          activeCount={pulse.counts.activeTotal}
          connected={pulse.connected}
          nowMs={nowMs}
          onNextMode={() => changeMode('compact')}
        />
      ) : mode === 'compact' ? (
        <CompactIsland
          project={pulse.primaryProject}
          activeCount={pulse.counts.activeTotal}
          historyCount={pulse.counts.done}
          connected={pulse.connected}
          nowMs={nowMs}
          onExpand={() => changeMode('expanded')}
          onOpenSettings={openSettings}
        />
      ) : (
        <ExpandedPanel
          projects={pulse.projects}
          connected={pulse.connected}
          demoRunning={pulse.demoRunning}
          antigravity={pulse.antigravity}
          nowMs={nowMs}
          onCollapse={() => {
            setSettingsOpen(false);
            changeMode('island');
          }}
          onOpenSettings={openSettings}
          onToggleDemo={() => pulse.toggleDemo()}
          onConfirmProject={pulse.confirmProject}
          onFocusProject={focusProject}
        />
      )}

      <SettingsDrawer
        open={settingsOpen}
        isDesktop={true}
        preset={preset}
        opacity={opacity}
        soundEnabled={soundEnabled}
        autostart={autostart}
        demoRunning={pulse.demoRunning}
        pairing={pulse.pairing}
        webPush={webPush}
        onClose={() => setSettingsOpen(false)}
        onChangePreset={changePreset}
        onChangeOpacity={changeOpacity}
        onToggleSound={toggleSound}
        onToggleAutostart={toggleAutostart}
        onToggleDemo={() => pulse.toggleDemo()}
        onSavePublicUrl={async (url) => {
          await pulse.updatePublicUrl(url);
        }}
      />
    </div>
  );
}

export function App() {
  if (detectPublicCloudClient()) {
    return <PublicCloudApp />;
  }
  return <LocalOverlayOrPrivatePwaApp />;
}
