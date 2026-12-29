import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import type { ProjectStatus } from '../types/pulse';

interface ProgressBarProps {
  value: number; // 0..100
  status: ProjectStatus;
  height?: number;
  className?: string;
}

const COLOR_BY_STATUS: Record<ProjectStatus, string> = {
  working: 'var(--status-working)',
  waiting_for_user: 'var(--status-waiting)',
  done: 'var(--status-done)',
  error: 'var(--status-error)',
  idle: 'var(--status-idle)',
};

export function ProgressBar({ value, status, height = 3, className = '' }: ProgressBarProps) {
  const fillRef = useRef<HTMLDivElement>(null);
  const clamped = Math.max(0, Math.min(100, value));

  useEffect(() => {
    const el = fillRef.current;
    if (!el) return;
    const scale = clamped / 100;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      gsap.set(el, { scaleX: scale });
    } else {
      gsap.to(el, {
        scaleX: scale,
        duration: 0.45,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    }
  }, [clamped]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-full ${className}`}
      style={{ height, backgroundColor: 'var(--progress-track)' }}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        ref={fillRef}
        className="h-full w-full origin-left rounded-full"
        style={{
          backgroundColor: COLOR_BY_STATUS[status],
          transform: `scaleX(${clamped / 100})`,
        }}
      />
    </div>
  );
}
