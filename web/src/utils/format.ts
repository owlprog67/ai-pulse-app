import type { Project, ProjectStatus, StageStatus } from '../types/pulse';

export function formatDurationShort(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds)) {
    return '—';
  }
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;

  if (h > 0) {
    return `${h}ч ${String(m).padStart(2, '0')}м`;
  }
  if (m > 0) {
    return `${m}м ${String(s).padStart(2, '0')}с`;
  }
  return `${s}с`;
}

export function formatClock(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds)) {
    return '00:00';
  }
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatEta(etaSeconds: number | null | undefined, source: Project['etaSource']): string {
  if (etaSeconds === null || etaSeconds === undefined) return '—';
  const prefix = source === 'estimated' ? '~' : '';
  if (etaSeconds <= 0) return `${prefix}<5с`;
  return `${prefix}${formatDurationShort(etaSeconds)}`;
}

export function computeLiveEtaSeconds(project: Project, nowMs: number): number | null {
  if (project.etaSeconds === null || project.status === 'done' || project.status === 'error' || project.status === 'idle') {
    return null;
  }
  const driftSec = Math.max(0, Math.floor((nowMs - project.updatedAt) / 1000));
  return Math.max(0, project.etaSeconds - driftSec);
}

export function computeStageElapsedSeconds(
  startedAt: number | undefined,
  finishedAt: number | undefined,
  durationMs: number | undefined,
  nowMs: number
): number {
  if (typeof durationMs === 'number' && finishedAt) {
    return Math.max(0, Math.floor(durationMs / 1000));
  }
  if (startedAt) {
    return Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  }
  return 0;
}

export function pluralStages(count: number): string {
  const n = Math.abs(count) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return `${count} этапов`;
  if (n1 > 1 && n1 < 5) return `${count} этапа`;
  if (n1 === 1) return `${count} этап`;
  return `${count} этапов`;
}

export function formatRelativeTime(timestampMs: number): string {
  const formatter = new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return formatter.format(new Date(timestampMs));
}

export const STATUS_META: Record<
  ProjectStatus | StageStatus,
  { label: string; colorVar: string; softBgVar: string }
> = {
  working: {
    label: 'В работе',
    colorVar: 'var(--status-working)',
    softBgVar: 'var(--status-working-soft)',
  },
  waiting_for_user: {
    label: 'Ждёт ответа',
    colorVar: 'var(--status-waiting)',
    softBgVar: 'var(--status-waiting-soft)',
  },
  done: {
    label: 'Готово',
    colorVar: 'var(--status-done)',
    softBgVar: 'var(--status-done-soft)',
  },
  error: {
    label: 'Ошибка',
    colorVar: 'var(--status-error)',
    softBgVar: 'var(--status-error-soft)',
  },
  idle: {
    label: 'Пауза',
    colorVar: 'var(--status-idle)',
    softBgVar: 'var(--status-idle-soft)',
  },
  pending: {
    label: 'Ожидает',
    colorVar: 'var(--text-dim)',
    softBgVar: 'rgba(255, 255, 255, 0.04)',
  },
};

export function playSoftTone(kind: 'done' | 'waiting_for_user' | 'error'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'done') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (kind === 'waiting_for_user') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.11);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.31);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.22);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.start(now);
      osc.stop(now + 0.27);
    }
    setTimeout(() => void ctx.close(), 450);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}
