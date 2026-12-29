import { AlertCircle, Check, Circle, Pause, X } from 'lucide-react';
import type { ProjectStatus, StageStatus } from '../types/pulse';

interface StatusGlyphProps {
  status: ProjectStatus | StageStatus;
  size?: 'sm' | 'md';
}

export function StatusGlyph({ status, size = 'md' }: StatusGlyphProps) {
  const dim = size === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px]';
  const iconPx = size === 'sm' ? 11 : 12;

  if (status === 'working') {
    return (
      <span
        className={`relative inline-flex ${dim} shrink-0 items-center justify-center`}
        aria-hidden="true"
      >
        <span
          className="beacon-ring absolute h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: 'var(--status-working)' }}
        />
        <span
          className="relative h-2 w-2 rounded-full"
          style={{ backgroundColor: 'var(--status-working)' }}
        />
      </span>
    );
  }

  if (status === 'waiting_for_user') {
    return (
      <span
        className={`relative inline-flex ${dim} shrink-0 items-center justify-center rounded-full`}
        style={{
          backgroundColor: 'var(--status-waiting-soft)',
          color: 'var(--status-waiting)',
        }}
        aria-hidden="true"
      >
        <span
          className="beacon-ring absolute inset-0 rounded-full"
          style={{ border: '1px solid var(--status-working)' }}
        />
        <AlertCircle size={iconPx} strokeWidth={2.2} className="waiting-blink relative" />
      </span>
    );
  }

  if (status === 'done') {
    return (
      <span
        className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full`}
        style={{
          backgroundColor: 'var(--status-done-soft)',
          color: 'var(--status-done)',
        }}
        aria-hidden="true"
      >
        <Check size={iconPx} strokeWidth={2.5} />
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full`}
        style={{
          backgroundColor: 'var(--status-error-soft)',
          color: 'var(--status-error)',
        }}
        aria-hidden="true"
      >
        <X size={iconPx} strokeWidth={2.5} />
      </span>
    );
  }

  if (status === 'idle') {
    return (
      <span
        className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full`}
        style={{
          backgroundColor: 'var(--status-idle-soft)',
          color: 'var(--status-idle)',
        }}
        aria-hidden="true"
      >
        <Pause size={iconPx - 1} strokeWidth={2.2} />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex ${dim} shrink-0 items-center justify-center`}
      style={{ color: 'var(--text-dim)' }}
      aria-hidden="true"
    >
      <Circle size={iconPx - 1} strokeWidth={2} />
    </span>
  );
}
