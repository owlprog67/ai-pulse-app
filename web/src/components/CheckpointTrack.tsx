import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { AlertCircle, Check, X } from 'lucide-react';
import type { ProjectStatus, Stage } from '../types/pulse';

interface CheckpointTrackProps {
  stages: Stage[];
  projectStatus: ProjectStatus;
  compact?: boolean;
  showActiveCaption?: boolean;
  progressPercent?: number;
}

/**
 * Single horizontal line with circular checkpoints.
 * Features GSAP rolling progress fill, liquid traveling sheen, and tactile pop-roll
 * + expanding completion ripple whenever a checkpoint turns green/done.
 */
export function CheckpointTrack({
  stages,
  projectStatus,
  compact = false,
  showActiveCaption = true,
  progressPercent,
}: CheckpointTrackProps) {
  const fillRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Record<string, HTMLElement | null>>({});
  const prevDoneRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [ripplingIds, setRipplingIds] = useState<Record<string, number>>({});

  const safeStages = useMemo<Stage[]>(() => {
    if (stages.length > 0) return stages;
    return [
      { id: 'fallback-1', title: 'Запуск', status: 'done', progress: 100 },
      {
        id: 'fallback-2',
        title: projectStatus === 'done' ? 'Завершено' : 'Выполнение',
        status: projectStatus === 'done' ? 'done' : projectStatus === 'error' ? 'error' : 'working',
        progress: projectStatus === 'done' ? 100 : 50,
      },
    ];
  }, [stages, projectStatus]);

  const fillRatio = useMemo(() => {
    const count = safeStages.length;
    if (count <= 1) {
      return safeStages[0]?.status === 'done' || projectStatus === 'done' ? 1 : (safeStages[0]?.progress ?? 0) / 100;
    }
    if (projectStatus === 'done' || safeStages.every((s) => s.status === 'done')) {
      return 1;
    }

    const segments = count - 1;
    let highestDone = -1;
    for (let i = 0; i < count; i += 1) {
      if (safeStages[i].status === 'done') highestDone = i;
    }

    const activeIdx = safeStages.findIndex(
      (s) => s.status === 'working' || s.status === 'waiting_for_user' || s.status === 'error'
    );

    if (activeIdx === -1) {
      return highestDone >= 0 ? highestDone / segments : 0;
    }

    if (activeIdx === 0) {
      const p = Math.max(0, Math.min(100, safeStages[0].progress)) / 100;
      return (p * 0.35) / segments;
    }

    const baseIndex = Math.max(highestDone, activeIdx - 1);
    const activeFrac = Math.max(0.12, Math.min(0.92, (safeStages[activeIdx].progress || 30) / 100));
    const exactPos = baseIndex + activeFrac * (activeIdx - baseIndex);
    return Math.max(0, Math.min(1, exactPos / segments));
  }, [safeStages, projectStatus]);

  // Smooth GSAP rolling progress bar fill
  useEffect(() => {
    const el = fillRef.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      gsap.set(el, { scaleX: fillRatio });
    } else {
      gsap.to(el, {
        scaleX: fillRatio,
        duration: 0.52,
        ease: 'power3.out',
        overwrite: 'auto',
      });
    }
  }, [fillRatio]);

  // Tactile pop-roll + expanding ripple when a checkpoint newly finishes
  useEffect(() => {
    const currentDone = new Set<string>();
    for (const s of safeStages) {
      if (s.status === 'done' || projectStatus === 'done') currentDone.add(s.id);
    }

    if (!mountedRef.current) {
      mountedRef.current = true;
      prevDoneRef.current = currentDone;
      return;
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const newlyDone: string[] = [];
    currentDone.forEach((id) => {
      if (!prevDoneRef.current.has(id)) newlyDone.push(id);
    });
    prevDoneRef.current = currentDone;

    if (newlyDone.length === 0 || compact || reduced) return;

    const stamp = Date.now();
    setRipplingIds((prev) => {
      const next = { ...prev };
      for (const id of newlyDone) next[id] = stamp;
      return next;
    });

    for (const id of newlyDone) {
      const node = nodeRefs.current[id];
      if (node) {
        gsap.fromTo(
          node,
          { scale: 0.62, rotation: -18 },
          {
            scale: 1,
            rotation: 0,
            duration: 0.46,
            ease: 'back.out(2.4)',
            overwrite: 'auto',
          }
        );
      }
    }

    const clearTimer = window.setTimeout(() => {
      setRipplingIds((prev) => {
        const next = { ...prev };
        for (const id of newlyDone) {
          if (next[id] === stamp) delete next[id];
        }
        return next;
      });
    }, 700);

    return () => window.clearTimeout(clearTimer);
  }, [safeStages, projectStatus, compact]);

  const activeColor =
    projectStatus === 'done'
      ? 'var(--status-done)'
      : projectStatus === 'error'
        ? 'var(--status-error)'
        : projectStatus === 'waiting_for_user'
          ? 'var(--status-waiting)'
          : 'var(--status-working)';

  const activeStageIndex = useMemo(() => {
    const idx = safeStages.findIndex(
      (s) => s.status === 'waiting_for_user' || s.status === 'working' || s.status === 'error'
    );
    if (idx !== -1) return idx;
    return safeStages.length - 1;
  }, [safeStages]);

  const displayedStage =
    hoveredIdx !== null && safeStages[hoveredIdx] ? safeStages[hoveredIdx] : safeStages[activeStageIndex];

  const doneCount = safeStages.filter((s) => s.status === 'done').length;
  const nodePx = compact ? 9 : 18;
  const linePx = compact ? 2 : 3;

  return (
    <div className="w-full">
      <div
        className="relative flex w-full items-center justify-between"
        style={{ height: compact ? 12 : 24 }}
      >
        {/* Base muted track */}
        <div
          className="pointer-events-none absolute rounded-full"
          style={{
            height: linePx,
            left: nodePx / 2,
            right: nodePx / 2,
            backgroundColor: 'rgba(255, 255, 255, 0.11)',
          }}
        />

        {/* Animated filled line with traveling liquid sheen while active */}
        <div
          ref={fillRef}
          className="pointer-events-none absolute origin-left overflow-hidden rounded-full"
          style={{
            height: linePx,
            left: nodePx / 2,
            right: nodePx / 2,
            backgroundColor: activeColor,
            transform: `scaleX(${fillRatio})`,
          }}
        >
          {!compact && projectStatus === 'working' && <span className="liquid-track-sheen" aria-hidden="true" />}
        </div>

        {/* Circular checkpoints */}
        {safeStages.map((stage, idx) => {
          const isDone = stage.status === 'done' || projectStatus === 'done';
          const isWorking = !isDone && stage.status === 'working';
          const isWaiting = !isDone && stage.status === 'waiting_for_user';
          const isError = !isDone && stage.status === 'error';
          const isRippling = Boolean(ripplingIds[stage.id]);

          const circleBg = isDone
            ? projectStatus === 'done'
              ? 'var(--status-done)'
              : 'var(--status-working)'
            : isError
              ? 'var(--status-error)'
              : isWaiting
                ? 'var(--status-waiting)'
                : '#14161A';

          const circleBorder = isDone
            ? circleBg
            : isWorking
              ? 'var(--status-working)'
              : isWaiting
                ? 'var(--status-waiting)'
                : isError
                  ? 'var(--status-error)'
                  : 'rgba(255, 255, 255, 0.2)';

          if (compact) {
            return (
              <span
                key={stage.id}
                aria-hidden="true"
                className="relative z-10 inline-block shrink-0 rounded-full"
                style={{
                  width: nodePx,
                  height: nodePx,
                  backgroundColor: circleBg,
                  border: `1.5px solid ${circleBorder}`,
                }}
              />
            );
          }

          return (
            <button
              key={stage.id}
              ref={(el) => {
                nodeRefs.current[stage.id] = el;
              }}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              onClick={(e) => {
                e.stopPropagation();
                setHoveredIdx((prev) => (prev === idx ? null : idx));
              }}
              aria-label={`Этап ${idx + 1}: ${stage.title}`}
              className="relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-[transform,background-color,border-color] duration-150 hover:scale-115"
              style={{
                width: nodePx,
                height: nodePx,
                backgroundColor: circleBg,
                border: `2px solid ${circleBorder}`,
              }}
            >
              {isWorking && (
                <span
                  aria-hidden="true"
                  className="beacon-ring pointer-events-none absolute -inset-[3px] rounded-full"
                  style={{ border: '1.5px solid var(--status-working)' }}
                />
              )}

              {isRippling && (
                <span
                  aria-hidden="true"
                  className="checkpoint-ripple pointer-events-none absolute -inset-[2px] rounded-full"
                  style={{ border: `1.5px solid ${circleBg}` }}
                />
              )}

              {isDone && <Check size={10.5} strokeWidth={3} color="#0A0B0D" aria-hidden="true" />}
              {isWorking && (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--status-working)' }}
                  aria-hidden="true"
                />
              )}
              {isWaiting && <AlertCircle size={10} strokeWidth={2.6} color="#0A0B0D" aria-hidden="true" />}
              {isError && <X size={10} strokeWidth={3} color="#0A0B0D" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {showActiveCaption && !compact && displayedStage && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
          <span className="min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>
            {hoveredIdx !== null ? `${hoveredIdx + 1}. ` : ''}
            {displayedStage.title}
          </span>
          <span className="mono-num shrink-0 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {doneCount}/{safeStages.length}
            {typeof progressPercent === 'number' ? ` · ${progressPercent}%` : ''}
          </span>
        </div>
      )}
    </div>
  );
}
