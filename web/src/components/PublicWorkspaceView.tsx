import { useMemo, useState } from 'react';
import { Check, History, Monitor, Play, Plus, Square } from 'lucide-react';
import type { OverlayMode, Project } from '../types/pulse';
import { DynamicIslandBar } from './DynamicIslandBar';
import { CompactIsland } from './CompactIsland';
import { ProjectAccordion } from './ProjectAccordion';

interface PublicWorkspaceViewProps {
  projects: Project[];
  primaryProject: Project | null;
  activeCount: number;
  historyCount: number;
  connectedLabel: string;
  isLiveConnected: boolean;
  demoRunning: boolean;
  nowMs: number;
  onShowWelcome: () => void;
  onToggleDemo: () => Promise<void>;
  onConfirmProject: (id: string) => Promise<void>;
  onOpenConnect: () => void;
}

const RECENT_DONE_GRACE_MS = 6000;

export function PublicWorkspaceView({
  projects,
  primaryProject,
  activeCount,
  historyCount,
  connectedLabel,
  isLiveConnected,
  demoRunning,
  nowMs,
  onShowWelcome,
  onToggleDemo,
  onConfirmProject,
  onOpenConnect,
}: PublicWorkspaceViewProps) {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [overlayPreviewMode, setOverlayPreviewMode] = useState<OverlayMode | null>(null);

  const { activeProjects, historyProjects } = useMemo(() => {
    const active: Project[] = [];
    const history: Project[] = [];
    for (const p of projects) {
      if (p.status === 'done') {
        if (p.completedAt && nowMs - p.completedAt < RECENT_DONE_GRACE_MS) active.push(p);
        else history.push(p);
      } else {
        active.push(p);
      }
    }
    return { activeProjects: active, historyProjects: history };
  }, [projects, nowMs]);

  const cyclePreview = () => {
    setOverlayPreviewMode((prev) =>
      prev === 'island' ? 'compact' : prev === 'compact' ? 'expanded' : 'island'
    );
  };

  return (
    <div className="min-h-dvh w-full" style={{ backgroundColor: '#090A0C' }}>
      {/* Clean Sticky Header */}
      <header
        className="safe-top sticky top-0 z-30 px-4 pb-3"
        style={{
          backgroundColor: 'rgba(9, 10, 12, 0.94)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
        }}
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <button
            type="button"
            onClick={onShowWelcome}
            className="flex cursor-pointer items-center gap-2 rounded-[8px] py-1 pr-2 text-left"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: isLiveConnected ? 'var(--status-done)' : 'var(--accent-primary)' }}
              aria-hidden="true"
            />
            <span className="text-[15px] font-bold tracking-[0.05em]" style={{ color: 'var(--text-primary)' }} translate="no">
              PULS<span style={{ color: 'var(--accent-primary)' }}>E</span>
            </span>
          </button>

          {/* Активные | История */}
          <div
            className="inline-flex items-center rounded-[10px] p-0.5"
            style={{ backgroundColor: '#14161B', border: '1px solid rgba(255, 255, 255, 0.06)' }}
            role="tablist"
            aria-label="Разделы задач"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'active'}
              onClick={() => setTab('active')}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-medium"
              style={{
                backgroundColor: tab === 'active' ? '#20232B' : 'transparent',
                color: tab === 'active' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              Активные
              {activeProjects.length > 0 && (
                <span className="mono-num text-[11px] font-semibold" style={{ color: 'var(--accent-primary)' }}>
                  {activeProjects.length}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'history'}
              onClick={() => setTab('history')}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-medium"
              style={{
                backgroundColor: tab === 'history' ? '#20232B' : 'transparent',
                color: tab === 'history' ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              История
              {historyProjects.length > 0 && (
                <span className="mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {historyProjects.length}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onToggleDemo()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 text-[12px] font-semibold"
              style={{
                backgroundColor: demoRunning ? 'var(--accent-primary-soft)' : '#14161B',
                color: demoRunning ? 'var(--accent-primary)' : 'var(--text-secondary)',
                border: `1px solid ${demoRunning ? 'rgba(247, 166, 0, 0.35)' : 'rgba(255, 255, 255, 0.06)'}`,
              }}
            >
              {demoRunning ? <Square size={10} aria-hidden="true" /> : <Play size={10} aria-hidden="true" />}
              Демо
            </button>

            <button
              type="button"
              onClick={onOpenConnect}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-semibold"
              style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
            >
              <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
              <span className="hidden sm:inline">Подключить</span>
            </button>
          </div>
        </div>
      </header>

      <main className="safe-bottom mx-auto max-w-2xl space-y-4 px-4 pt-5">
        {/* Session Status & Optional PC Overlay 3-Mode Simulator Bar */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-4 py-2.5 text-[12px]"
          style={{ backgroundColor: '#111216', border: '1px solid rgba(255, 255, 255, 0.06)' }}
        >
          <span style={{ color: 'var(--text-muted)' }}>{connectedLabel}</span>
          <button
            type="button"
            onClick={() => setOverlayPreviewMode((prev) => (prev ? null : 'island'))}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] font-medium transition-[background-color] duration-150 hover:bg-[rgba(255,255,255,0.06)]"
            style={{ color: overlayPreviewMode ? 'var(--accent-primary)' : 'var(--text-secondary)' }}
          >
            <Monitor size={13} aria-hidden="true" />
            {overlayPreviewMode ? 'Скрыть превью ПК-оверлея' : 'Превью ПК-оверлея (3 режима)'}
          </button>
        </div>

        {/* Interactive 3-Mode PC Overlay Preview inside Browser */}
        {overlayPreviewMode && (
          <section
            aria-label="Превью ПК-оверлея"
            className="flex flex-col items-center gap-3 rounded-[18px] p-4"
            style={{ backgroundColor: '#0E1014', border: '1px solid rgba(255, 255, 255, 0.08)' }}
          >
            <div className="flex w-full items-center justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>
                Режим:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {overlayPreviewMode === 'island'
                    ? '1. Dynamic Island'
                    : overlayPreviewMode === 'compact'
                      ? '2. Средняя полоска'
                      : '3. Большая карточка'}
                </strong>
              </span>
              <span>Нажмите стрелку ▾ чтобы переключить</span>
            </div>

            {overlayPreviewMode === 'island' ? (
              <div className="h-[40px] w-[264px] overflow-hidden rounded-[12px]">
                <DynamicIslandBar
                  project={primaryProject}
                  activeCount={activeCount}
                  connected={true}
                  nowMs={nowMs}
                  onNextMode={cyclePreview}
                />
              </div>
            ) : overlayPreviewMode === 'compact' ? (
              <div className="h-[54px] w-full max-w-[424px] overflow-hidden rounded-[14px]">
                <CompactIsland
                  project={primaryProject}
                  activeCount={activeCount}
                  historyCount={historyCount}
                  connected={true}
                  nowMs={nowMs}
                  onExpand={cyclePreview}
                  onOpenSettings={onOpenConnect}
                />
              </div>
            ) : (
              <div className="w-full max-w-[404px]">
                {primaryProject ? (
                  <ProjectAccordion
                    project={primaryProject}
                    expanded={false}
                    nowMs={nowMs}
                    isDesktop={false}
                    onToggle={cyclePreview}
                    onConfirm={(id) => void onConfirmProject(id)}
                  />
                ) : (
                  <div className="rounded-[14px] px-4 py-5 text-center text-[12.5px]" style={{ backgroundColor: '#131418', color: 'var(--text-muted)' }}>
                    Нет активных задач — нажмите «Демо» вверху, чтобы увидеть карточку в действии.
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Active / History Lists */}
        {tab === 'active' ? (
          activeProjects.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center rounded-[20px] px-6 py-14 text-center"
              style={{ backgroundColor: '#131418', border: '1px solid rgba(255, 255, 255, 0.07)' }}
            >
              <span
                className="inline-flex h-11 w-11 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(22, 199, 132, 0.14)', color: 'var(--status-done)' }}
                aria-hidden="true"
              >
                <Check size={20} strokeWidth={2.6} />
              </span>
              <h2 className="mt-3.5 text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                Личная сессия готова к работе
              </h2>
              <p className="mt-1.5 max-w-md text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Запустите живое демо, чтобы проверить анимацию чекпоинтов и таймеров, или подключите свои нейросети
                (Claude Code, Cursor, Antigravity) по API-ключу.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void onToggleDemo()}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-[13px] font-semibold"
                  style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
                >
                  <Play size={12} strokeWidth={2.5} aria-hidden="true" />
                  Запустить демо
                </button>
                <button
                  type="button"
                  onClick={onOpenConnect}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-[13px] font-medium hover:bg-[#22252F]"
                  style={{ backgroundColor: '#1B1E26', color: 'var(--text-primary)' }}
                >
                  <Plus size={14} aria-hidden="true" />
                  Подключить агента
                </button>
                {historyProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-[13px] font-medium hover:bg-[#22252F]"
                    style={{ backgroundColor: '#1B1E26', color: 'var(--text-secondary)' }}
                  >
                    <History size={14} aria-hidden="true" />
                    История ({historyProjects.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <section className="space-y-3">
              {activeProjects.map((project) => (
                <ProjectAccordion
                  key={project.id}
                  project={project}
                  expanded={Boolean(expandedIds[project.id])}
                  nowMs={nowMs}
                  isDesktop={false}
                  onToggle={() => setExpandedIds((prev) => ({ ...prev, [project.id]: !prev[project.id] }))}
                  onConfirm={(id) => void onConfirmProject(id)}
                />
              ))}
            </section>
          )
        ) : historyProjects.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center rounded-[20px] px-6 py-14 text-center"
            style={{ backgroundColor: '#131418', border: '1px solid rgba(255, 255, 255, 0.07)' }}
          >
            <History size={22} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
            <p className="mt-2.5 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              История пока пуста
            </p>
            <p className="mt-1 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              Завершённые задачи автоматически переносятся сюда.
            </p>
          </div>
        ) : (
          <section className="space-y-2.5">
            {historyProjects.map((project) => (
              <ProjectAccordion
                key={project.id}
                project={project}
                expanded={Boolean(expandedIds[project.id])}
                nowMs={nowMs}
                isDesktop={false}
                compactHistory={true}
                onToggle={() => setExpandedIds((prev) => ({ ...prev, [project.id]: !prev[project.id] }))}
              />
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
