import { useMemo, useState } from 'react';
import { Bell, Check, History, KeyRound, Play, SlidersHorizontal } from 'lucide-react';
import type { Project } from '../types/pulse';
import { ProjectAccordion } from './ProjectAccordion';

interface MobilePwaViewProps {
  projects: Project[];
  connected: boolean;
  authError: boolean;
  demoRunning: boolean;
  nowMs: number;
  webPushSubscribed: boolean;
  onSubmitToken: (token: string) => void;
  onToggleDemo: () => Promise<void>;
  onConfirmProject: (id: string) => Promise<void>;
  onOpenSettings: () => void;
}

const RECENT_DONE_GRACE_MS = 6000;

export function MobilePwaView({
  projects,
  connected,
  authError,
  demoRunning,
  nowMs,
  webPushSubscribed,
  onSubmitToken,
  onToggleDemo,
  onConfirmProject,
  onOpenSettings,
}: MobilePwaViewProps) {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [tokenInput, setTokenInput] = useState('');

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

  if (authError) {
    return (
      <div className="safe-top safe-bottom flex min-h-dvh items-center justify-center p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitToken(tokenInput);
          }}
          className="w-full max-w-sm rounded-[20px] p-5"
          style={{ backgroundColor: '#131418', border: '1px solid rgba(255, 255, 255, 0.1)' }}
        >
          <div className="flex items-center gap-2.5">
            <KeyRound size={18} strokeWidth={1.9} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
            <h1 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Вход в Pulse
            </h1>
          </div>
          <p className="mt-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            Отсканируйте QR с ПК или введите токен доступа
          </p>

          <label
            htmlFor="pulse-token-input"
            className="mt-4 block text-[12px] font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            Токен доступа
          </label>
          <input
            id="pulse-token-input"
            name="token"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Токен из настроек ПК…"
            className="mono-num mt-1.5 h-11 w-full rounded-[10px] px-3 text-[13px]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            className="mt-3 h-11 w-full cursor-pointer rounded-[10px] text-[13.5px] font-semibold"
            style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
          >
            Подключиться
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-dvh w-full" style={{ backgroundColor: '#0A0B0D' }}>
      <header
        className="safe-top sticky top-0 z-30 px-4 pb-3"
        style={{
          backgroundColor: 'rgba(10, 11, 13, 0.94)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
        }}
      >
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: connected ? 'var(--status-done)' : 'var(--status-error)' }}
              aria-hidden="true"
            />
            <h1 className="text-[15px] font-bold tracking-[0.04em]" style={{ color: 'var(--text-primary)' }} translate="no">
              PULS<span style={{ color: 'var(--accent-primary)' }}>E</span>
            </h1>
          </div>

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
                <span className="mono-num text-[11px]" style={{ color: 'var(--accent-primary)' }}>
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

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Настройки, Push и QR"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px]"
            style={{
              backgroundColor: '#14161B',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              color: webPushSubscribed ? 'var(--text-primary)' : 'var(--accent-primary)',
            }}
          >
            {webPushSubscribed ? (
              <SlidersHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Bell size={16} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="safe-bottom mx-auto max-w-xl space-y-3 px-4 pt-4">
        {tab === 'active' ? (
          activeProjects.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center rounded-[18px] px-5 py-12 text-center"
              style={{ backgroundColor: '#131418', border: '1px solid rgba(255, 255, 255, 0.06)' }}
            >
              <span
                className="inline-flex h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: 'rgba(22, 199, 132, 0.14)', color: 'var(--status-done)' }}
                aria-hidden="true"
              >
                <Check size={19} strokeWidth={2.6} />
              </span>
              <p className="mt-3 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                Нет активных задач
              </p>
              <p className="mt-1 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                Завершённые задачи сохраняются в разделе «История».
              </p>
              <div className="mt-4 flex items-center gap-2">
                {historyProjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-[13px] font-medium"
                    style={{ backgroundColor: '#1C1E25', color: 'var(--text-primary)' }}
                  >
                    <History size={14} aria-hidden="true" />
                    История ({historyProjects.length})
                  </button>
                )}
                {!demoRunning && (
                  <button
                    type="button"
                    onClick={() => void onToggleDemo()}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] px-4 text-[13px] font-semibold"
                    style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
                  >
                    <Play size={12} aria-hidden="true" />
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
                isDesktop={false}
                onToggle={() => setExpandedIds((prev) => ({ ...prev, [project.id]: !prev[project.id] }))}
                onConfirm={(id) => void onConfirmProject(id)}
              />
            ))
          )
        ) : historyProjects.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center rounded-[18px] px-5 py-12 text-center"
            style={{ backgroundColor: '#131418', border: '1px solid rgba(255, 255, 255, 0.06)' }}
          >
            <History size={22} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
            <p className="mt-2.5 text-[14.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              История пуста
            </p>
          </div>
        ) : (
          historyProjects.map((project) => (
            <ProjectAccordion
              key={project.id}
              project={project}
              expanded={Boolean(expandedIds[project.id])}
              nowMs={nowMs}
              isDesktop={false}
              compactHistory={true}
              onToggle={() => setExpandedIds((prev) => ({ ...prev, [project.id]: !prev[project.id] }))}
            />
          ))
        )}
      </main>
    </div>
  );
}
