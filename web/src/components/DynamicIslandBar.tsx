import { Check, ChevronDown } from 'lucide-react';
import type { Project } from '../types/pulse';
import { computeLiveEtaSeconds } from '../utils/format';
import { StatusGlyph } from './StatusGlyph';

interface DynamicIslandBarProps {
  project: Project | null;
  activeCount: number;
  connected: boolean;
  nowMs: number;
  onNextMode: () => void;
}

function formatCompactEta(seconds: number | null): string {
  if (seconds === null) return '';
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 3600) return `${Math.floor(s / 3600)}ч`;
  if (s >= 60) return `${Math.floor(s / 60)}м`;
  return `${s}с`;
}

export function DynamicIslandBar({
  project,
  activeCount,
  connected,
  nowMs,
  onNextMode,
}: DynamicIslandBarProps) {
  const etaSec = project ? computeLiveEtaSeconds(project, nowMs) : null;
  const shortEta = formatCompactEta(etaSec);
  const progress = project ? Math.max(0, Math.min(100, project.progress)) : 0;

  const ringColor = !project
    ? connected
      ? 'var(--status-done)'
      : 'var(--status-error)'
    : project.status === 'waiting_for_user'
      ? 'var(--status-waiting)'
      : project.status === 'error'
        ? 'var(--status-error)'
        : project.status === 'done'
          ? 'var(--status-done)'
          : 'var(--accent-primary)';

  const radius = 6.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress / 100);

  return (
    <div
      className="drag-region flex h-full w-full items-center gap-2 overflow-hidden px-3"
      style={{
        backgroundColor: '#0E0F12',
        border: '1px solid rgba(255, 255, 255, 0.1)',
      }}
    >
      {/* Left: Compact status dot */}
      {project ? (
        <StatusGlyph status={project.status} size="sm" />
      ) : (
        <span
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
          style={{
            backgroundColor: connected ? 'rgba(22, 199, 132, 0.16)' : 'rgba(246, 70, 93, 0.16)',
            color: ringColor,
          }}
          aria-hidden="true"
        >
          <Check size={10} strokeWidth={3} />
        </span>
      )}

      {/* Center: Crisp task title */}
      <span
        className="min-w-0 flex-1 truncate text-[12px] font-semibold tracking-[-0.01em]"
        style={{ color: 'var(--text-primary)' }}
      >
        {project ? project.name : connected ? 'Нет задач' : 'Офлайн'}
      </span>

      {/* Right: Circular progress ring + short ETA / % */}
      {project && (
        <div className="flex shrink-0 items-center gap-1.5">
          <svg width="16" height="16" viewBox="0 0 16 16" className="-rotate-90" aria-hidden="true">
            <circle
              cx="8"
              cy="8"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="2"
            />
            <circle
              cx="8"
              cy="8"
              r={radius}
              fill="none"
              stroke={ringColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>

          <span
            className="mono-num text-[11px] font-semibold"
            style={{ color: project.status === 'waiting_for_user' ? 'var(--status-waiting)' : 'var(--text-primary)' }}
          >
            {project.status === 'waiting_for_user'
              ? '!'
              : shortEta || `${progress}%`}
          </span>

          {activeCount > 1 && (
            <span className="mono-num text-[10px]" style={{ color: 'var(--text-muted)' }}>
              +{activeCount - 1}
            </span>
          )}
        </div>
      )}

      {/* Same chevron arrow button to cycle: island -> compact -> expanded */}
      <button
        type="button"
        onClick={onNextMode}
        aria-label="Переключить в средний режим"
        className="no-drag inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] transition-[background-color,color] duration-150 hover:bg-[rgba(255,255,255,0.08)]"
        style={{ color: 'var(--text-primary)' }}
      >
        <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}
