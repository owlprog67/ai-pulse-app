import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AntigravitySyncStatus,
  Project,
  ProjectStatus,
  ProjectUpsertInput,
  PulseEvent,
  Stage,
  StageUpdateInput,
  SystemSnapshot,
  WidgetSummary,
} from './types.js';

interface StageMetric {
  count: number;
  avgMs: number;
  lastMs: number;
}

type StageHistoryMap = Record<string, StageMetric>;

type StoreListener = (message: {
  type: 'snapshot' | 'project_upsert' | 'project_delete' | 'event' | 'demo_state' | 'antigravity_state';
  payload: unknown;
}) => void;

const STATUS_PRIORITY: Record<ProjectStatus, number> = {
  waiting_for_user: 0,
  working: 1,
  error: 2,
  idle: 3,
  done: 4,
};

const DEFAULT_PENDING_STAGE_SECONDS = 90;

export class PulseStore {
  private projects = new Map<string, Project>();
  private events: PulseEvent[] = [];
  private listeners = new Set<StoreListener>();
  private stageHistory: StageHistoryMap = {};
  private historyPath: string;
  private demoRunning = false;
  private antigravityStatus: AntigravitySyncStatus = {
    mode: 'standby',
    connected: false,
    lastSyncAt: null,
    trackedCount: 0,
  };

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.historyPath = path.join(dataDir, 'stage-history.json');
    this.loadHistory();
  }

  private loadHistory(): void {
    try {
      if (fs.existsSync(this.historyPath)) {
        const raw = fs.readFileSync(this.historyPath, 'utf-8');
        const parsed = JSON.parse(raw) as StageHistoryMap;
        if (parsed && typeof parsed === 'object') {
          this.stageHistory = parsed;
        }
      }
    } catch {
      this.stageHistory = {};
    }
  }

  private saveHistory(): void {
    try {
      fs.writeFileSync(this.historyPath, JSON.stringify(this.stageHistory, null, 2), 'utf-8');
    } catch {
      // Ignore transient disk locks
    }
  }

  private normalizeKey(title: string): string {
    return title.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  private recordStageDuration(title: string, durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs < 2000 || durationMs > 6 * 3600 * 1000) {
      return;
    }
    const key = this.normalizeKey(title);
    const existing = this.stageHistory[key];
    if (!existing) {
      this.stageHistory[key] = { count: 1, avgMs: Math.round(durationMs), lastMs: Math.round(durationMs) };
    } else {
      const weight = Math.min(existing.count, 8);
      const nextAvg = Math.round((existing.avgMs * weight + durationMs) / (weight + 1));
      this.stageHistory[key] = {
        count: existing.count + 1,
        avgMs: nextAvg,
        lastMs: Math.round(durationMs),
      };
    }
    this.saveHistory();
  }

  private estimateStageSeconds(title: string, fallbackSeconds = DEFAULT_PENDING_STAGE_SECONDS): number {
    const metric = this.stageHistory[this.normalizeKey(title)];
    if (metric) {
      return Math.max(5, Math.round(metric.avgMs / 1000));
    }
    return fallbackSeconds;
  }

  public subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(
    type: 'snapshot' | 'project_upsert' | 'project_delete' | 'event' | 'demo_state' | 'antigravity_state',
    payload: unknown
  ): void {
    for (const listener of this.listeners) {
      try {
        listener({ type, payload });
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  public setDemoRunning(running: boolean): void {
    if (this.demoRunning === running) return;
    this.demoRunning = running;
    this.emit('demo_state', { demoRunning: running });
  }

  public isDemoRunning(): boolean {
    return this.demoRunning;
  }

  public setAntigravityStatus(status: AntigravitySyncStatus): void {
    const prev = this.antigravityStatus;
    const changed =
      prev.mode !== status.mode ||
      prev.connected !== status.connected ||
      prev.trackedCount !== status.trackedCount ||
      prev.endpoint !== status.endpoint;
    this.antigravityStatus = status;
    if (changed) {
      this.emit('antigravity_state', status);
    }
  }

  public getAntigravityStatus(): AntigravitySyncStatus {
    return this.antigravityStatus;
  }

  // Stable deterministic ordering so active cards never jump or reshuffle on poll ticks
  public getSortedProjects(): Project[] {
    return Array.from(this.projects.values()).sort((a, b) => {
      const pDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (pDiff !== 0) return pDiff;
      if (a.status === 'done') {
        return (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt);
      }
      if (b.startedAt !== a.startedAt) return b.startedAt - a.startedAt;
      return a.id.localeCompare(b.id);
    });
  }

  public getPrimaryProject(): Project | null {
    const sorted = this.getSortedProjects();
    return (
      sorted.find((p) => p.status === 'waiting_for_user' || p.status === 'working' || p.status === 'error') ??
      null
    );
  }

  public getProject(id: string): Project | undefined {
    return this.projects.get(id);
  }

  public getSnapshot(): SystemSnapshot {
    const projects = this.getSortedProjects();
    const primary = this.getPrimaryProject();
    return {
      projects,
      primaryProjectId: primary?.id ?? null,
      events: this.events.slice(0, 50),
      demoRunning: this.demoRunning,
      antigravity: this.antigravityStatus,
      serverTime: Date.now(),
    };
  }

  public getWidgetSummary(): WidgetSummary {
    const now = Date.now();
    const projects = this.getSortedProjects();
    const primary = this.getPrimaryProject();
    const activeCount = projects.filter((p) => p.status === 'working').length;
    const waitingCount = projects.filter((p) => p.status === 'waiting_for_user').length;
    const doneCount = projects.filter((p) => p.status === 'done').length;
    const errorCount = projects.filter((p) => p.status === 'error').length;

    const computeLiveEta = (p: Project): number | null => {
      if (p.etaSeconds === null || p.status === 'done' || p.status === 'error') return null;
      const drift = Math.floor((now - p.updatedAt) / 1000);
      return Math.max(0, p.etaSeconds - drift);
    };

    const primaryStage = primary ? primary.stages[primary.currentStageIndex] : undefined;

    return {
      serverTime: now,
      activeCount,
      waitingCount,
      doneCount,
      errorCount,
      primary: primary
        ? {
            id: primary.id,
            name: primary.name,
            agent: primary.agent,
            status: primary.status,
            progress: primary.progress,
            currentStage: primaryStage?.title ?? primary.lastAction,
            stageCount: primary.stages.length,
            completedStages: primary.stages.filter((s) => s.status === 'done').length,
            etaSeconds: computeLiveEta(primary),
            elapsedSeconds: Math.max(0, Math.floor((now - primary.startedAt) / 1000)),
            lastAction: primary.lastAction,
            updatedAt: primary.updatedAt,
          }
        : null,
      projects: projects
        .filter((p) => p.status !== 'done')
        .slice(0, 6)
        .map((p) => ({
          id: p.id,
          name: p.name,
          status: p.status,
          progress: p.progress,
          currentStage: p.stages[p.currentStageIndex]?.title ?? p.lastAction,
          etaSeconds: computeLiveEta(p),
        })),
    };
  }

  public addEvent(input: Omit<PulseEvent, 'id' | 'timestamp'> & { timestamp?: number }): PulseEvent {
    const ev: PulseEvent = {
      id: crypto.randomUUID(),
      projectId: input.projectId,
      projectName: input.projectName,
      type: input.type,
      title: input.title,
      message: input.message,
      timestamp: input.timestamp ?? Date.now(),
    };
    this.events.unshift(ev);
    if (this.events.length > 100) {
      this.events.length = 100;
    }
    this.emit('event', ev);
    return ev;
  }

  public upsertProject(id: string, input: ProjectUpsertInput): Project {
    const now = Date.now();
    const prev = this.projects.get(id);

    const stages: Stage[] = input.stages
      ? input.stages.map((s, idx) => {
          const prevStage = prev?.stages.find((ps) => (s.id && ps.id === s.id) || ps.title === s.title);
          const status = s.status ?? prevStage?.status ?? 'pending';
          const startedAt =
            s.startedAt ??
            prevStage?.startedAt ??
            (status === 'working' || status === 'waiting_for_user' || status === 'done' ? now : undefined);
          const finishedAt =
            s.finishedAt ??
            prevStage?.finishedAt ??
            (status === 'done' || status === 'error' ? now : undefined);
          const durationMs =
            s.durationMs ??
            (startedAt && finishedAt ? Math.max(0, finishedAt - startedAt) : prevStage?.durationMs);

          if (status === 'done' && prevStage && prevStage.status !== 'done' && durationMs) {
            this.recordStageDuration(s.title, durationMs);
          }

          return {
            id: s.id ?? prevStage?.id ?? `stage-${idx + 1}`,
            title: s.title,
            status,
            progress:
              typeof s.progress === 'number'
                ? clampPercent(s.progress)
                : status === 'done'
                  ? 100
                  : prevStage?.progress ?? 0,
            startedAt,
            finishedAt,
            durationMs,
            etaSeconds: s.etaSeconds !== undefined ? s.etaSeconds : prevStage?.etaSeconds ?? null,
            note: s.note ?? prevStage?.note,
          };
        })
      : prev?.stages ?? [];

    const inferredStatus = input.status ?? this.inferProjectStatus(stages, prev?.status ?? 'working');
    const currentStageIndex = this.findCurrentStageIndex(stages);
    const progress =
      typeof input.progress === 'number'
        ? clampPercent(input.progress)
        : this.computeProjectProgress(stages, inferredStatus);

    const name = input.name ?? prev?.name ?? id;
    const agent = input.agent ?? prev?.agent ?? 'AI Agent';
    const lastAction =
      input.lastAction ??
      stages[currentStageIndex]?.note ??
      stages[currentStageIndex]?.title ??
      prev?.lastAction ??
      'Выполнение задачи…';
    const needsConfirmationPrompt =
      inferredStatus === 'waiting_for_user'
        ? input.needsConfirmationPrompt ?? prev?.needsConfirmationPrompt ?? 'Требуется подтверждение пользователя'
        : undefined;

    // Anti-jitter check: if semantic state has not changed at all, preserve existing timestamps & ETA and skip broadcast
    if (
      prev &&
      this.isSemanticallyEqual(prev, {
        name,
        agent,
        status: inferredStatus,
        progress,
        currentStageIndex,
        lastAction,
        needsConfirmationPrompt,
        stages,
        explicitEta: input.etaSeconds,
      })
    ) {
      return prev;
    }

    const { etaSeconds, etaSource } = this.computeProjectEta(
      stages,
      currentStageIndex,
      inferredStatus,
      input.etaSeconds,
      now
    );

    // Completed timestamp handling:
    // - Already done on first discovery => backdated so it goes straight to History cleanly
    // - Just transitioned from active -> done => stamped with `now` so UI briefly shows "Завершено" then moves to History
    let completedAt = prev?.completedAt;
    if (inferredStatus === 'done') {
      if (!prev) {
        completedAt = input.updatedAt ?? now - 60_000;
      } else if (prev.status !== 'done') {
        completedAt = now;
      }
    } else {
      completedAt = undefined;
    }

    const project: Project = {
      id,
      name,
      agent,
      source: input.source ?? prev?.source ?? 'api',
      status: inferredStatus,
      progress,
      currentStageIndex,
      stages,
      lastAction,
      startedAt: prev?.startedAt ?? input.startedAt ?? now,
      updatedAt: input.updatedAt ?? now,
      completedAt,
      etaSeconds,
      etaSource,
      workspacePath: input.workspacePath ?? prev?.workspacePath,
      deepLink: input.deepLink ?? prev?.deepLink,
      needsConfirmationPrompt,
    };

    this.projects.set(id, project);
    this.emit('project_upsert', project);
    this.maybeEmitTransitionEvent(prev, project);
    return project;
  }

  private isSemanticallyEqual(
    prev: Project,
    next: {
      name: string;
      agent: string;
      status: ProjectStatus;
      progress: number;
      currentStageIndex: number;
      lastAction: string;
      needsConfirmationPrompt?: string;
      stages: Stage[];
      explicitEta: number | null | undefined;
    }
  ): boolean {
    if (
      prev.name !== next.name ||
      prev.agent !== next.agent ||
      prev.status !== next.status ||
      prev.progress !== next.progress ||
      prev.currentStageIndex !== next.currentStageIndex ||
      prev.lastAction !== next.lastAction ||
      prev.needsConfirmationPrompt !== next.needsConfirmationPrompt ||
      prev.stages.length !== next.stages.length
    ) {
      return false;
    }
    if (typeof next.explicitEta === 'number' && Math.round(next.explicitEta) !== prev.etaSeconds) {
      return false;
    }
    for (let i = 0; i < prev.stages.length; i += 1) {
      const a = prev.stages[i];
      const b = next.stages[i];
      if (a.id !== b.id || a.title !== b.title || a.status !== b.status || a.progress !== b.progress) {
        return false;
      }
    }
    return true;
  }

  public updateStage(projectId: string, input: StageUpdateInput): Project {
    const now = Date.now();
    let prev = this.projects.get(projectId);

    if (!prev) {
      prev = this.upsertProject(projectId, {
        name: input.projectName ?? projectId,
        agent: input.agent ?? 'External Agent',
        source: 'api',
        status: input.projectStatus ?? 'working',
        stages: [
          {
            id: input.stageId ?? 'stage-1',
            title: input.title ?? 'Выполнение этапа',
            status: input.status ?? 'working',
            progress: input.progress ?? 0,
            etaSeconds: input.etaSeconds ?? null,
            note: input.note,
          },
        ],
        lastAction: input.lastAction ?? input.note ?? input.title ?? 'Этап запущен',
        workspacePath: input.workspacePath,
        deepLink: input.deepLink,
        needsConfirmationPrompt: input.needsConfirmationPrompt,
      });
      return prev;
    }

    const stages = prev.stages.map((s) => ({ ...s }));
    let targetIdx = -1;

    if (typeof input.stageIndex === 'number' && input.stageIndex >= 0 && input.stageIndex < stages.length) {
      targetIdx = input.stageIndex;
    } else if (input.stageId) {
      targetIdx = stages.findIndex((s) => s.id === input.stageId);
    } else if (input.title) {
      targetIdx = stages.findIndex((s) => this.normalizeKey(s.title) === this.normalizeKey(input.title!));
    } else {
      targetIdx = this.findCurrentStageIndex(stages);
    }

    if (targetIdx === -1) {
      const newStage: Stage = {
        id: input.stageId ?? `stage-${stages.length + 1}`,
        title: input.title ?? `Этап ${stages.length + 1}`,
        status: input.status ?? 'working',
        progress: typeof input.progress === 'number' ? clampPercent(input.progress) : 0,
        startedAt: now,
        etaSeconds: input.etaSeconds ?? null,
        note: input.note,
      };
      stages.push(newStage);
      targetIdx = stages.length - 1;
    } else {
      const st = stages[targetIdx];
      const prevStageStatus = st.status;
      if (input.title) st.title = input.title;
      if (input.status) st.status = input.status;
      if (typeof input.progress === 'number') st.progress = clampPercent(input.progress);
      if (input.etaSeconds !== undefined) st.etaSeconds = input.etaSeconds;
      if (input.note !== undefined) st.note = input.note;

      if ((st.status === 'working' || st.status === 'waiting_for_user') && !st.startedAt) {
        st.startedAt = now;
      }
      if (st.status === 'done') {
        st.progress = 100;
        st.finishedAt = now;
        st.etaSeconds = 0;
        if (st.startedAt) {
          st.durationMs = Math.max(0, now - st.startedAt);
          if (prevStageStatus !== 'done') {
            this.recordStageDuration(st.title, st.durationMs);
          }
        }
      } else if (st.status === 'error') {
        st.finishedAt = now;
        if (st.startedAt) {
          st.durationMs = Math.max(0, now - st.startedAt);
        }
      }
    }

    return this.upsertProject(projectId, {
      name: input.projectName ?? prev.name,
      agent: input.agent ?? prev.agent,
      source: prev.source,
      status: input.projectStatus,
      progress: input.projectProgress,
      stages,
      lastAction: input.lastAction ?? input.note ?? stages[targetIdx]?.title ?? prev.lastAction,
      etaSeconds: input.etaSeconds,
      workspacePath: input.workspacePath ?? prev.workspacePath,
      deepLink: input.deepLink ?? prev.deepLink,
      needsConfirmationPrompt: input.needsConfirmationPrompt ?? prev.needsConfirmationPrompt,
    });
  }

  public confirmWaitingProject(projectId: string): Project | null {
    const prev = this.projects.get(projectId);
    if (!prev) return null;
    const stages = prev.stages.map((s) =>
      s.status === 'waiting_for_user'
        ? { ...s, status: 'working' as const, note: 'Подтверждено пользователем — продолжение работы' }
        : { ...s }
    );
    const updated = this.upsertProject(projectId, {
      status: 'working',
      stages,
      lastAction: 'Подтверждено — агент продолжает выполнение',
      needsConfirmationPrompt: undefined,
    });
    this.addEvent({
      projectId: updated.id,
      projectName: updated.name,
      type: 'info',
      title: 'Подтверждение получено',
      message: `${updated.name}: выполнение продолжено`,
    });
    return updated;
  }

  public deleteProject(id: string): boolean {
    const existed = this.projects.delete(id);
    if (existed) {
      this.emit('project_delete', { id });
    }
    return existed;
  }

  public deleteBySource(source: Project['source']): void {
    for (const [id, project] of this.projects.entries()) {
      if (project.source === source) {
        this.projects.delete(id);
        this.emit('project_delete', { id });
      }
    }
  }

  private inferProjectStatus(stages: Stage[], fallback: ProjectStatus): ProjectStatus {
    if (stages.length === 0) return fallback;
    if (stages.some((s) => s.status === 'error')) return 'error';
    if (stages.some((s) => s.status === 'waiting_for_user')) return 'waiting_for_user';
    if (stages.some((s) => s.status === 'working')) return 'working';
    if (stages.every((s) => s.status === 'done')) return 'done';
    return fallback;
  }

  private findCurrentStageIndex(stages: Stage[]): number {
    if (stages.length === 0) return 0;
    const activeIdx = stages.findIndex(
      (s) => s.status === 'waiting_for_user' || s.status === 'working' || s.status === 'error'
    );
    if (activeIdx !== -1) return activeIdx;
    const firstPending = stages.findIndex((s) => s.status === 'pending');
    if (firstPending !== -1) return firstPending;
    return stages.length - 1;
  }

  private computeProjectProgress(stages: Stage[], status: ProjectStatus): number {
    if (status === 'done') return 100;
    if (stages.length === 0) return 0;
    const total = stages.reduce((acc, s) => {
      if (s.status === 'done') return acc + 100;
      return acc + clampPercent(s.progress);
    }, 0);
    return clampPercent(Math.round(total / stages.length));
  }

  private computeProjectEta(
    stages: Stage[],
    currentStageIndex: number,
    status: ProjectStatus,
    explicitEta: number | null | undefined,
    now: number
  ): { etaSeconds: number | null; etaSource: 'agent' | 'estimated' | 'none' } {
    if (status === 'done' || status === 'error' || status === 'idle') {
      return { etaSeconds: null, etaSource: 'none' };
    }
    if (typeof explicitEta === 'number' && Number.isFinite(explicitEta) && explicitEta >= 0) {
      return { etaSeconds: Math.round(explicitEta), etaSource: 'agent' };
    }

    const currentStage = stages[currentStageIndex];
    if (currentStage && typeof currentStage.etaSeconds === 'number' && currentStage.etaSeconds >= 0) {
      const pendingTail = stages
        .slice(currentStageIndex + 1)
        .filter((s) => s.status === 'pending')
        .reduce((sum, s) => sum + this.estimateStageSeconds(s.title), 0);
      return { etaSeconds: Math.round(currentStage.etaSeconds + pendingTail), etaSource: 'agent' };
    }

    if (stages.length === 0) {
      return { etaSeconds: null, etaSource: 'none' };
    }

    const completedDurations = stages
      .filter((s) => s.status === 'done' && s.durationMs && s.durationMs > 2000)
      .map((s) => s.durationMs! / 1000);
    const localAvgStageSec =
      completedDurations.length > 0
        ? completedDurations.reduce((a, b) => a + b, 0) / completedDurations.length
        : DEFAULT_PENDING_STAGE_SECONDS;

    let remaining = 0;
    if (currentStage && (currentStage.status === 'working' || currentStage.status === 'waiting_for_user')) {
      const elapsedSec = currentStage.startedAt ? Math.max(1, (now - currentStage.startedAt) / 1000) : 0;
      if (currentStage.progress >= 8 && currentStage.progress < 99 && elapsedSec >= 3) {
        remaining += (elapsedSec / currentStage.progress) * (100 - currentStage.progress);
      } else {
        const expected = this.estimateStageSeconds(currentStage.title, localAvgStageSec);
        remaining += Math.max(10, expected - elapsedSec);
      }
    }

    for (let i = 0; i < stages.length; i++) {
      if (i !== currentStageIndex && stages[i].status === 'pending') {
        remaining += this.estimateStageSeconds(stages[i].title, localAvgStageSec);
      }
    }

    return { etaSeconds: Math.max(5, Math.round(remaining)), etaSource: 'estimated' };
  }

  private maybeEmitTransitionEvent(prev: Project | undefined, next: Project): void {
    if (!prev) {
      return;
    }

    if (prev.status !== next.status) {
      if (next.status === 'done') {
        this.addEvent({
          projectId: next.id,
          projectName: next.name,
          type: 'done',
          title: 'Задача завершена',
          message: `${next.name} — перенесена в Историю`,
        });
      } else if (next.status === 'waiting_for_user') {
        this.addEvent({
          projectId: next.id,
          projectName: next.name,
          type: 'waiting_for_user',
          title: 'Ждёт ответа',
          message: next.needsConfirmationPrompt ?? `${next.name}: требуется ваш ответ`,
        });
      } else if (next.status === 'error') {
        this.addEvent({
          projectId: next.id,
          projectName: next.name,
          type: 'error',
          title: 'Ошибка выполнения',
          message: `${next.name}: ${next.lastAction}`,
        });
      }
    }
  }
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}
