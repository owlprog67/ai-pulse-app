export type ProjectStatus = 'working' | 'waiting_for_user' | 'done' | 'error' | 'idle';
export type StageStatus = 'pending' | 'working' | 'waiting_for_user' | 'done' | 'error';
export type OverlayPreset = 'top-center' | 'top-right' | 'side-panel';
export type OverlayMode = 'island' | 'compact' | 'expanded';

export interface Stage {
  id: string;
  title: string;
  status: StageStatus;
  progress: number;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  etaSeconds?: number | null;
  note?: string;
}

export interface Project {
  id: string;
  name: string;
  agent: string;
  source: 'antigravity' | 'api' | 'demo';
  status: ProjectStatus;
  progress: number;
  currentStageIndex: number;
  stages: Stage[];
  lastAction: string;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  etaSeconds: number | null;
  etaSource: 'agent' | 'estimated' | 'none';
  workspacePath?: string;
  deepLink?: string;
  needsConfirmationPrompt?: string;
}

export interface PulseEvent {
  id: string;
  projectId: string;
  projectName: string;
  type: 'stage_change' | 'waiting_for_user' | 'done' | 'error' | 'info';
  title: string;
  message: string;
  timestamp: number;
}

export interface AntigravitySyncStatus {
  mode: 'live_api' | 'local_files' | 'standby';
  connected: boolean;
  lastSyncAt: number | null;
  trackedCount: number;
  endpoint?: string;
}

export interface SystemSnapshot {
  projects: Project[];
  primaryProjectId: string | null;
  events: PulseEvent[];
  demoRunning: boolean;
  antigravity: AntigravitySyncStatus;
  serverTime: number;
}

export interface PairingInfo {
  port: number;
  lanIp: string;
  localUrl: string;
  publicUrl: string | null;
  activeUrl: string;
  token: string;
  qrDataUrl: string;
  qrSvg: string;
  scriptableConfig: {
    serverUrl: string;
    token: string;
  };
}

export interface DesktopBridge {
  isElectron: boolean;
  setMode: (mode: OverlayMode) => Promise<void>;
  setPreset: (preset: OverlayPreset) => Promise<void>;
  setOpacity: (opacity: number) => Promise<void>;
  toggleVisible: () => Promise<void>;
  focusProject: (payload: { workspacePath?: string; deepLink?: string; name?: string }) => Promise<{ ok: boolean; label: string }>;
  notify: (payload: { title: string; body: string; sound?: boolean; urgency?: 'normal' | 'warning' | 'error' | 'success' }) => Promise<void>;
  getSettings: () => Promise<{ preset: OverlayPreset; mode: OverlayMode; opacity: number; soundEnabled: boolean; autostart: boolean }>;
  setSoundEnabled: (enabled: boolean) => Promise<void>;
  setAutostart: (enabled: boolean) => Promise<boolean>;
  onSettingsChanged: (cb: (settings: { preset: OverlayPreset; mode: OverlayMode; opacity: number; soundEnabled: boolean; autostart: boolean }) => void) => () => void;
}

declare global {
  interface Window {
    aiPulseDesktop?: DesktopBridge;
  }
}
