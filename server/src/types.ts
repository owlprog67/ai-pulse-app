export type ProjectStatus = 'working' | 'waiting_for_user' | 'done' | 'error' | 'idle';

export type StageStatus = 'pending' | 'working' | 'waiting_for_user' | 'done' | 'error';

export type ProjectSource = 'antigravity' | 'api' | 'demo';

export interface Stage {
  id: string;
  title: string;
  status: StageStatus;
  progress: number; // 0..100
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  etaSeconds?: number | null;
  note?: string;
}

export interface Project {
  id: string;
  name: string;
  agent: string; // e.g. "Antigravity", "Claude Code", "Cursor", "Blender Pipeline"
  source: ProjectSource;
  status: ProjectStatus;
  progress: number; // 0..100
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

export interface StageUpdateInput {
  stageId?: string;
  stageIndex?: number;
  title?: string;
  status?: StageStatus;
  progress?: number;
  etaSeconds?: number | null;
  note?: string;
  lastAction?: string;
  projectName?: string;
  agent?: string;
  projectStatus?: ProjectStatus;
  projectProgress?: number;
  workspacePath?: string;
  deepLink?: string;
  needsConfirmationPrompt?: string;
}

export interface ProjectUpsertInput {
  name?: string;
  agent?: string;
  source?: ProjectSource;
  status?: ProjectStatus;
  progress?: number;
  stages?: Array<Partial<Stage> & { title: string }>;
  lastAction?: string;
  startedAt?: number;
  updatedAt?: number;
  etaSeconds?: number | null;
  workspacePath?: string;
  deepLink?: string;
  needsConfirmationPrompt?: string;
}

export interface WidgetSummary {
  serverTime: number;
  activeCount: number;
  waitingCount: number;
  doneCount: number;
  errorCount: number;
  primary: {
    id: string;
    name: string;
    agent: string;
    status: ProjectStatus;
    progress: number;
    currentStage: string;
    stageCount: number;
    completedStages: number;
    etaSeconds: number | null;
    elapsedSeconds: number;
    lastAction: string;
    updatedAt: number;
  } | null;
  projects: Array<{
    id: string;
    name: string;
    status: ProjectStatus;
    progress: number;
    currentStage: string;
    etaSeconds: number | null;
  }>;
}
