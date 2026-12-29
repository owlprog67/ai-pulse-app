import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import type { Project } from '../types/pulse';
import { computeLiveEtaSeconds, formatEta } from '../utils/format';
import { StatusGlyph } from './StatusGlyph';
import { CheckpointTrack } from './CheckpointTrack';

interface CompactIslandProps {
  project: Project | null;
  activeCount: number;
  historyCount: number;
  connected: boolean;
  nowMs: number;
  onExpand: () => void;
  onOpenSettings: () => void;
}

export function CompactIsland({
  project,
  activeCount,
  historyCount,
  connected,
  nowMs,
  onExpand,
  onOpenSettings,
}: CompactIslandProps) {
  const etaSec = project ? computeLiveEtaSeconds(project, nowMs) : null;
  const etaText = project ? formatEta(etaSec, project.etaSource) : '—';

  return (
    <div
      className="drag-region relative flex h-full w-full items-center gap-3 overflow-hidden px-3.5"
      style={{
        backgroundColor: '#121317',
        border: '1px solid rgba(255, 255, 255, 0.09)',
      }}
    >
      {/* Left status indicator */}
      {project ? (
        <StatusGlyph status={project.status} size="md" />
      ) : (
        <span
          className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full"
          style={{
            backgroundColor: connected ? 'rgba(22, 199, 132, 0.16)' : 'rgba(246, 70, 93, 0.16)',
            color: connected ? 'var(--status-done)' : 'var(--status-error)',
          }}
          aria-hidden="true"
        >
          <Check size={11} strokeWidth={2.8} />
        </span>
      )}

      {/* Middle: Active task + horizontal checkpoint strip OR calm idle readout */}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        {project ? (
          <>
            <span
              className="truncate text-[12.5px] font-semibold leading-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {project.name}
            </span>
            <CheckpointTrack
              stages={project.stages}
              projectStatus={project.status}
              compact={true}
              showActiveCaption={false}
            />
          </>
        ) : (
          <>
            <span
              className="truncate text-[12.5px] font-medium leading-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {connected ? 'Нет активных задач' : 'Нет связи с сервером'}
            </span>
            <span className="truncate text-[11px] leading-tight" style={{ color: 'var(--text-muted)' }}>
              {historyCount > 0 ? `В истории: ${historyCount}` : 'Ожидание запуска агента'}
            </span>
          </>
        )}
      </div>

      {/* Right telemetry */}
      {project && (
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex flex-col items-end">
            <span
              className="mono-num text-[11.5px] font-semibold leading-tight"
              style={{
                color:
                  project.status === 'waiting_for_user'
                    ? 'var(--status-waiting)'
                    : project.status === 'error'
                      ? 'var(--status-error)'
                      : 'var(--accent-primary)',
              }}
            >
              {project.status === 'waiting_for_user' ? 'Ответ' : etaText}
            </span>
            <span className="mono-num text-[10px] leading-tight" style={{ color: 'var(--text-muted)' }}>
              {project.progress}%
            </span>
          </div>

          {activeCount > 1 && (
            <span
              className="mono-num inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-[5px] px-1 text-[10px] font-semibold"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                color: 'var(--text-secondary)',
              }}
            >
              +{activeCount - 1}
            </span>
          )}
        </div>
      )}

      {/* Minimal non-drag buttons */}
      <div className="no-drag flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Настройки и QR"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] transition-[background-color,color] duration-150 hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <SlidersHorizontal size={13.5} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onExpand}
          aria-label="Развернуть оверлей"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] transition-[background-color,color] duration-150 hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-primary)' }}
        >
          <ChevronDown size={15} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
