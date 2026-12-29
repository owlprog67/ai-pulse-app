import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { AlertCircle, ArrowUpRight, Check, ChevronDown, X } from 'lucide-react';
import type { Project } from '../types/pulse';
import {
  computeLiveEtaSeconds,
  computeStageElapsedSeconds,
  formatClock,
  formatDurationShort,
  formatEta,
  pluralStages,
} from '../utils/format';
import { CheckpointTrack } from './CheckpointTrack';
import { StatusGlyph } from './StatusGlyph';

interface ProjectAccordionProps {
  project: Project;
  expanded: boolean;
  nowMs: number;
  isDesktop: boolean;
  compactHistory?: boolean;
  onToggle: () => void;
  onConfirm?: (projectId: string) => void;
  onFocusProject?: (project: Project) => Promise<{ ok: boolean; label: string } | void>;
}

export function ProjectAccordion({
  project,
  expanded,
  nowMs,
  isDesktop,
  compactHistory = false,
  onToggle,
  onConfirm,
  onFocusProject,
}: ProjectAccordionProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const firstMount = useRef(true);
  const [focusFeedback, setFocusFeedback] = useState<string | null>(null);

  useEffect(() => {
    const body = bodyRef.current;
    const inner = innerRef.current;
    if (!body || !inner) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (firstMount.current) {
      firstMount.current = false;
      gsap.set(body, {
        height: expanded ? 'auto' : 0,
        opacity: expanded ? 1 : 0,
        display: expanded ? 'block' : 'none',
      });
      return;
    }

    if (reduced) {
      gsap.set(body, {
        height: expanded ? 'auto' : 0,
        opacity: expanded ? 1 : 0,
        display: expanded ? 'block' : 'none',
      });
      return;
    }

    gsap.killTweensOf(body);

    if (expanded) {
      gsap.set(body, { display: 'block', height: 0, opacity: 0 });
      const targetHeight = inner.scrollHeight;
      gsap.to(body, {
        height: targetHeight,
        opacity: 1,
        duration: 0.25,
        ease: 'power3.out',
        onComplete: () => {
          gsap.set(body, { height: 'auto' });
        },
      });
    } else {
      const currentHeight = body.scrollHeight;
      gsap.fromTo(
        body,
        { height: currentHeight, opacity: 1 },
        {
          height: 0,
          opacity: 0,
          duration: 0.2,
          ease: 'power2.inOut',
          onComplete: () => {
            gsap.set(body, { display: 'none' });
          },
        }
      );
    }
  }, [expanded]);

  const handleFocus = async () => {
    if (!onFocusProject) return;
    const res = await onFocusProject(project);
    const label = res && typeof res === 'object' && 'label' in res ? res.label : 'Открыто';
    setFocusFeedback(label);
    window.setTimeout(() => setFocusFeedback(null), 1800);
  };

  const etaSec = computeLiveEtaSeconds(project, nowMs);
  const etaLabel = formatEta(etaSec, project.etaSource);
  const totalElapsedSec = Math.max(
    0,
    Math.floor(((project.completedAt ?? nowMs) - project.startedAt) / 1000)
  );

  const statusHeading =
    project.status === 'done'
      ? 'Завершено'
      : project.status === 'waiting_for_user'
        ? 'Ждёт ответа'
        : project.status === 'error'
          ? 'Ошибка'
          : project.status === 'idle'
            ? 'Пауза'
            : 'В работе';

  const statusColor =
    project.status === 'done'
      ? 'var(--status-done)'
      : project.status === 'waiting_for_user'
        ? 'var(--status-waiting)'
        : project.status === 'error'
          ? 'var(--status-error)'
          : project.status === 'working'
            ? 'var(--status-working)'
            : 'var(--text-muted)';

  // Compact History Row Layout (clean, calm archive inside «История» tab)
  if (compactHistory) {
    const completedClock = project.completedAt
      ? new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(
          new Date(project.completedAt)
        )
      : '';

    return (
      <article
        className="overflow-hidden rounded-[14px] transition-[border-color,background-color] duration-150"
        style={{
          backgroundColor: '#131418',
          border: '1px solid rgba(255, 255, 255, 0.06)',
        }}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left transition-[background-color] duration-150 hover:bg-[rgba(255,255,255,0.03)]"
        >
          <span
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: 'var(--status-done)' }}
            aria-hidden="true"
          >
            <Check size={12} strokeWidth={3} color="#090A0C" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
              {project.name}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span translate="no">{project.agent}</span>
              <span>·</span>
              <span className="mono-num">{pluralStages(project.stages.length)}</span>
              {completedClock && (
                <>
                  <span>·</span>
                  <span className="mono-num">{completedClock}</span>
                </>
              )}
            </div>
          </div>

          <ChevronDown
            size={14}
            strokeWidth={2}
            aria-hidden="true"
            className="shrink-0 transition-[transform] duration-200"
            style={{
              color: 'var(--text-muted)',
              transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            }}
          />
        </button>

        <div ref={bodyRef} className="overflow-hidden">
          <div
            ref={innerRef}
            className="space-y-3 px-3.5 pb-3.5 pt-2.5"
            style={{ borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}
          >
            <CheckpointTrack
              stages={project.stages}
              projectStatus="done"
              compact={false}
              showActiveCaption={true}
              progressPercent={100}
            />

            {isDesktop && onFocusProject && (
              <button
                type="button"
                onClick={() => void handleFocus()}
                className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[9px] text-[12px] font-medium transition-[background-color] duration-150 hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  color: 'var(--text-primary)',
                }}
              >
                {focusFeedback ?? 'Открыть в Antigravity'}
                <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  // Primary Bybit Live Activity Card (Clean matte surface, zero nested boxes)
  return (
    <article
      className="overflow-hidden rounded-[18px] transition-[border-color] duration-150"
      style={{
        backgroundColor: '#131418',
        border: `1px solid ${
          project.status === 'waiting_for_user'
            ? 'rgba(59, 130, 246, 0.34)'
            : project.status === 'error'
              ? 'rgba(246, 70, 93, 0.34)'
              : 'rgba(255, 255, 255, 0.075)'
        }`,
      }}
    >
      <div className="px-4 pb-4 pt-4">
        {/* Top Row: Agent label + Title on left | ETA or Elapsed on right */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] leading-tight" style={{ color: 'var(--text-muted)' }} translate="no">
              {project.agent}
            </div>
            <h3
              className="mt-1 truncate text-[15px] font-semibold leading-snug tracking-[-0.01em]"
              style={{ color: 'var(--text-primary)' }}
            >
              {project.name}
            </h3>
          </div>

          <div className="shrink-0 text-right">
            <div className="text-[10.5px] leading-tight" style={{ color: 'var(--text-muted)' }}>
              {project.status === 'done' ? 'Время' : 'Осталось'}
            </div>
            <div
              className="mono-num mt-1 text-[13.5px] font-semibold leading-tight"
              style={{
                color: project.status === 'working' ? 'var(--accent-primary)' : 'var(--text-primary)',
              }}
            >
              {project.status === 'done'
                ? formatClock(totalElapsedSec)
                : project.status === 'waiting_for_user'
                  ? 'Пауза'
                  : etaLabel}
            </div>
          </div>
        </div>

        {/* Centerpiece: Single Horizontal Line with Circular Checkpoints */}
        <div className="mt-4">
          <CheckpointTrack
            stages={project.stages}
            projectStatus={project.status}
            compact={false}
            showActiveCaption={true}
            progressPercent={project.progress}
          />
        </div>

        {/* Bottom Signature Row (Bybit screenshot style: solid circle + bold status word) */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="relative inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor:
                  project.status === 'working' ? 'rgba(247, 166, 0, 0.16)' : statusColor,
                border: project.status === 'working' ? '1.5px solid var(--status-working)' : 'none',
              }}
              aria-hidden="true"
            >
              {project.status === 'done' && <Check size={13.5} strokeWidth={3} color="#090A0C" />}
              {project.status === 'error' && <X size={13.5} strokeWidth={3} color="#090A0C" />}
              {project.status === 'waiting_for_user' && (
                <AlertCircle size={13.5} strokeWidth={2.5} color="#090A0C" />
              )}
              {project.status === 'working' && (
                <>
                  <span
                    className="beacon-ring absolute inset-0 rounded-full"
                    style={{ border: '1.5px solid var(--status-working)' }}
                  />
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: 'var(--status-working)' }}
                  />
                </>
              )}
            </span>

            <span
              className="text-[15.5px] font-semibold tracking-[-0.01em]"
              style={{ color: statusColor }}
            >
              {statusHeading}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {isDesktop && onFocusProject && project.status !== 'waiting_for_user' && (
              <button
                type="button"
                onClick={() => void handleFocus()}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[8px] px-2 text-[12px] font-medium transition-[background-color,color] duration-150 hover:bg-[rgba(255,255,255,0.06)]"
                style={{ color: focusFeedback ? 'var(--status-done)' : 'var(--text-secondary)' }}
              >
                {focusFeedback ?? 'Перейти'}
                <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-label={expanded ? 'Скрыть этапы' : 'Показать все этапы'}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] transition-[background-color,color] duration-150 hover:bg-[rgba(255,255,255,0.06)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <ChevronDown
                size={15}
                strokeWidth={2}
                aria-hidden="true"
                className="transition-[transform] duration-200"
                style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Stage Breakdown (clean, borderless internal rhythm) */}
      <div ref={bodyRef} className="overflow-hidden">
        <div
          ref={innerRef}
          className="space-y-2.5 px-4 pb-4 pt-3"
          style={{
            borderTop: '1px solid rgba(255, 255, 255, 0.06)',
            backgroundColor: 'rgba(255, 255, 255, 0.015)',
          }}
        >
          {project.lastAction && (
            <p className="line-clamp-2 text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {project.lastAction}
            </p>
          )}

          {project.stages.length > 0 && (
            <ol className="space-y-1.5 pt-0.5">
              {project.stages.map((stage, idx) => {
                const stageElapsed = computeStageElapsedSeconds(
                  stage.startedAt,
                  stage.finishedAt,
                  stage.durationMs,
                  nowMs
                );
                return (
                  <li key={stage.id} className="flex items-center justify-between gap-2 text-[12px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <StatusGlyph status={stage.status} size="sm" />
                      <span
                        className="truncate"
                        style={{
                          color:
                            stage.status === 'working' || stage.status === 'waiting_for_user'
                              ? 'var(--text-primary)'
                              : stage.status === 'done'
                                ? 'var(--text-secondary)'
                                : 'var(--text-dim)',
                        }}
                      >
                        {idx + 1}. {stage.title}
                      </span>
                    </div>
                    <span className="mono-num shrink-0 text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      {stage.status === 'done' && stageElapsed > 0
                        ? formatClock(stageElapsed)
                        : stage.status === 'working'
                          ? stage.etaSeconds
                            ? `~${formatDurationShort(stage.etaSeconds)}`
                            : formatClock(stageElapsed)
                          : stage.status === 'waiting_for_user'
                            ? 'Ждёт'
                            : '—'}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      {/* Bybit-style Bottom Split Action Bar for waiting_for_user (exact screenshot geometry) */}
      {project.status === 'waiting_for_user' && (
        <div
          className="grid"
          style={{
            gridTemplateColumns: isDesktop && onFocusProject && onConfirm ? '1fr 1fr' : '1fr',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            backgroundColor: '#0E0F13',
          }}
        >
          {isDesktop && onFocusProject && (
            <button
              type="button"
              onClick={() => void handleFocus()}
              className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 text-[13px] font-medium transition-[background-color] duration-150 hover:bg-[rgba(255,255,255,0.04)]"
              style={{
                color: 'var(--text-primary)',
                borderRight: onConfirm ? '1px solid rgba(255, 255, 255, 0.08)' : 'none',
              }}
            >
              {focusFeedback ?? 'Открыть задачу'}
            </button>
          )}

          {onConfirm && (
            <button
              type="button"
              onClick={() => onConfirm(project.id)}
              className="inline-flex h-11 cursor-pointer items-center justify-center text-[13px] font-semibold transition-[background-color] duration-150 hover:bg-[rgba(255,255,255,0.04)]"
              style={{ color: 'var(--accent-primary)' }}
            >
              Подтвердить
            </button>
          )}
        </div>
      )}
    </article>
  );
}
