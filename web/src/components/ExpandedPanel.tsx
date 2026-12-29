import { useMemo, useState } from 'react';
import { Check, ChevronUp, History, Play, SlidersHorizontal } from 'lucide-react';
import type { AntigravitySyncStatus, Project } from '../types/pulse';
import { ProjectAccordion } from './ProjectAccordion';

interface ExpandedPanelProps {
  projects: Project[];
  connected: boolean;
  demoRunning: boolean;
  antigravity: AntigravitySyncStatus;
  nowMs: number;
  onCollapse: () => void;
  onOpenSettings: () => void;
  onToggleDemo: () => Promise<void>;
  onConfirmProject: (id: string) => Promise<void>;
  onFocusProject: (project: Project) => Promise<{ ok: boolean; label: string } | void>;
}

const RECENT_DONE_GRACE_MS = 6000;

export function ExpandedPanel({
  projects,
  connected,
  demoRunning,
  nowMs,
  onCollapse,
  onOpenSettings,
  onToggleDemo,
  onConfirmProject,
  onFocusProject,
}: ExpandedPanelProps) {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleProject = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Completed tasks stay briefly visible (6s) with green "Завершено", then auto-close into «История»
  const { activeProjects, historyProjects } = useMemo(() => {
    const active: Project[] = [];
    const history: Project[] = [];

    for (const p of projects) {
      if (p.status === 'done') {
        const justFinished = p.completedAt && nowMs - p.completedAt < RECENT_DONE_GRACE_MS;
        if (justFinished) {
          active.push(p);
        } else {
          history.push(p);
        }
      } else {
        active.push(p);
      }
    }

    return { activeProjects: active, historyProjects: history };
  }, [projects, nowMs]);

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{
        backgroundColor: '#0B0C0F',
        border: '1px solid rgba(255, 255, 255, 0.09)',
      }}
    >
      {/* Calm, Uncluttered Draggable Header */}
      <header className="drag-region flex shrink-0 items-center justify-between gap-2 px-4 py-3">
        {/* Left: Understated Bybit-style wordmark + live dot */}
        <div className="flex shrink-0 items-center gap-2">
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: connected ? 'var(--status-done)' : 'var(--status-error)',
            }}
            aria-hidden="true"
          />
          <span
            className="text-[13.5px] font-bold tracking-[0.04em]"
            style={{ color: 'var(--text-primary)' }}
            translate="no"
          >
            PULS
            <span style={{ color: 'var(--accent-primary)' }}>E</span>
          </span>
        </div>

        {/* Center: Clean 2-tab Segmented Control (Активные | История) */}
        <div
          className="no-drag inline-flex items-center rounded-[10px] p-0.5"
          style={{
            backgroundColor: '#14161B',
            border: '1px solid rgba(255, 255, 255, 0.06)',
          }}
          role="tablist"
          aria-label="Разделы задач"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'active'}
            onClick={() => setTab('active')}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-medium transition-[background-color,color] duration-150"
            style={{
              backgroundColor: tab === 'active' ? '#20232B' : 'transparent',
              color: tab === 'active' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            <span>Активные</span>
            {activeProjects.length > 0 && (
              <span
                className="mono-num text-[11px] font-semibold"
                style={{ color: tab === 'active' ? 'var(--accent-primary)' : 'var(--text-muted)' }}
              >
                {activeProjects.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-medium transition-[background-color,color] duration-150"
            style={{
              backgroundColor: tab === 'history' ? '#20232B' : 'transparent',
              color: tab === 'history' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            <span>История</span>
            {historyProjects.length > 0 && (
              <span className="mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {historyProjects.length}
              </span>
            )}
          </button>
        </div>

        {/* Right: Only Settings + Collapse */}
        <div className="no-drag flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Настройки, QR и режимы"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] transition-[background-color,color] duration-150 hover:bg-[rgba(255,255,255,0.06)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <SlidersHorizontal size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Свернуть в компактный вид"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] transition-[background-color,color] duration-150 hover:bg-[rgba(255,255,255,0.06)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronUp size={15} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="pulse-scroll flex-1 space-y-2.5 overflow-y-auto px-3 pb-3.5 pt-0.5">
        {tab === 'active' ? (
          activeProjects.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center rounded-[18px] px-5 py-10 text-center"
              style={{
                backgroundColor: '#131418',
                border: '1px solid rgba(255, 255, 255, 0.06)',
              }}
            >
              <span
                className="inline-flex h-10 w-10 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'rgba(22, 199, 132, 0.14)',
                  color: 'var(--status-done)',
                }}
                aria-hidden="true"
              >
                <Check size={19} strokeWidth={2.6} />
              </span>
              <p className="mt-3 text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                Нет активных задач
              </p>
              <p className="mt-1 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Новые задачи из Antigravity появятся здесь автоматически. Завершённые переносятся в «Историю».
              </p>

              <div className="mt-4 flex items-center gap-2">
                {historyProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-medium transition-[background-color] duration-150 hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: '#1C1E25',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <History size={13} strokeWidth={1.9} aria-hidden="true" />
                    История ({historyProjects.length})
                  </button>
                )}

                {!demoRunning && (
                  <button
                    type="button"
                    onClick={() => void onToggleDemo()}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold"
                    style={{
                      backgroundColor: 'var(--accent-primary)',
                      color: '#090A0C',
                    }}
                  >
                    <Play size={11} strokeWidth={2.4} aria-hidden="true" />
                    Демо
                  </button>
                )}
              </div>
            </div>
          ) : (
            activeProjects.map((project) => (
              <ProjectAccordion
                key={project.id}
                project={project}
                expanded={Boolean(expandedIds[project.id])}
                nowMs={nowMs}
                isDesktop={true}
                onToggle={() => toggleProject(project.id)}
                onConfirm={(id) => void onConfirmProject(id)}
                onFocusProject={onFocusProject}
              />
            ))
          )
        ) : historyProjects.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center rounded-[18px] px-5 py-10 text-center"
            style={{
              backgroundColor: '#131418',
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <History size={20} strokeWidth={1.7} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
            <p className="mt-2.5 text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              История пока пуста
            </p>
            <p className="mt-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              Завершённые задачи автоматически сохранятся здесь.
            </p>
          </div>
        ) : (
          historyProjects.map((project) => (
            <ProjectAccordion
              key={project.id}
              project={project}
              expanded={Boolean(expandedIds[project.id])}
              nowMs={nowMs}
              isDesktop={true}
              compactHistory={true}
              onToggle={() => toggleProject(project.id)}
              onFocusProject={onFocusProject}
            />
          ))
        )}
      </main>
    </div>
  );
}
