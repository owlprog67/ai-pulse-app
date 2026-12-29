import { useEffect, useState } from 'react';
import { ArrowRight, Check, Layers, Play, Smartphone, Terminal } from 'lucide-react';
import type { OverlayMode, Project } from '../types/pulse';
import { DynamicIslandBar } from './DynamicIslandBar';
import { CompactIsland } from './CompactIsland';
import { ProjectAccordion } from './ProjectAccordion';

interface WelcomeLandingProps {
  nowMs: number;
  onEnterMonitor: (withDemo: boolean) => void;
  onOpenConnect: () => void;
}

export function WelcomeLanding({ nowMs, onEnterMonitor, onOpenConnect }: WelcomeLandingProps) {
  const [previewMode, setPreviewMode] = useState<OverlayMode>('expanded');
  const [simStep, setSimStep] = useState<number>(2);
  const [simProgress, setSimProgress] = useState<number>(64);

  // Subtle live ticker inside the hero preview card so visitors see real Bybit checkpoint motion
  useEffect(() => {
    const id = window.setInterval(() => {
      setSimProgress((prev) => {
        if (prev >= 96) {
          setSimStep((s) => (s >= 4 ? 1 : s + 1));
          return 22;
        }
        return prev + 4;
      });
    }, 1200);
    return () => window.clearInterval(id);
  }, []);

  const previewStages: Project['stages'] = [
    { id: 'p1', title: 'Анализ репозитория', status: simStep > 0 ? 'done' : 'working', progress: simStep > 0 ? 100 : simProgress, durationMs: 28_000 },
    { id: 'p2', title: 'Архитектура API', status: simStep > 1 ? 'done' : simStep === 1 ? 'working' : 'pending', progress: simStep > 1 ? 100 : simStep === 1 ? simProgress : 0, durationMs: 41_000 },
    { id: 'p3', title: 'Сборка интерфейса', status: simStep > 2 ? 'done' : simStep === 2 ? 'working' : 'pending', progress: simStep > 2 ? 100 : simStep === 2 ? simProgress : 0, etaSeconds: 32 },
    { id: 'p4', title: 'Автотесты и проверка', status: simStep > 3 ? 'done' : simStep === 3 ? 'working' : 'pending', progress: simStep > 3 ? 100 : simStep === 3 ? simProgress : 0, etaSeconds: 24 },
    { id: 'p5', title: 'Деплой в продакшен', status: simStep >= 4 ? 'done' : 'pending', progress: simStep >= 4 ? 100 : 0 },
  ];

  const isAllDone = simStep >= 4;
  const totalPct = isAllDone
    ? 100
    : Math.round(
        previewStages.reduce((acc, s) => acc + (s.status === 'done' ? 100 : s.progress), 0) /
          previewStages.length
      );

  const previewProject: Project = {
    id: 'landing-preview',
    name: 'Релиз платёжного модуля v3',
    agent: 'Claude Code',
    source: 'demo',
    status: isAllDone ? 'done' : 'working',
    progress: totalPct,
    currentStageIndex: Math.min(simStep, previewStages.length - 1),
    stages: previewStages,
    lastAction: isAllDone
      ? 'Все проверки пройдены · сборка готова'
      : `Выполнение этапа «${previewStages[Math.min(simStep, 4)].title}» (${simProgress}%)`,
    startedAt: nowMs - 142_000,
    updatedAt: nowMs,
    completedAt: isAllDone ? nowMs : undefined,
    etaSeconds: isAllDone ? null : Math.max(8, (4 - simStep) * 28 + Math.round((100 - simProgress) * 0.25)),
    etaSource: 'agent',
  };

  const cyclePreviewMode = () => {
    setPreviewMode((m) => (m === 'island' ? 'compact' : m === 'compact' ? 'expanded' : 'island'));
  };

  return (
    <div className="min-h-dvh w-full" style={{ backgroundColor: '#090A0C', color: 'var(--text-primary)' }}>
      {/* Clean Institutional Header */}
      <header
        className="sticky top-0 z-20 px-5 py-4"
        style={{
          backgroundColor: 'rgba(9, 10, 12, 0.9)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
        }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: 'var(--status-done)' }}
              aria-hidden="true"
            />
            <span className="text-[16px] font-bold tracking-[0.06em]" translate="no">
              PULS<span style={{ color: 'var(--accent-primary)' }}>E</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenConnect}
              className="hidden h-9 cursor-pointer items-center rounded-[9px] px-3 text-[13px] font-medium transition-[background-color,color] duration-150 hover:bg-[rgba(255,255,255,0.06)] sm:inline-flex"
              style={{ color: 'var(--text-secondary)' }}
            >
              Подключить агента
            </button>
            <button
              type="button"
              onClick={() => onEnterMonitor(false)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[9px] px-3.5 text-[13px] font-semibold transition-[background-color] duration-150"
              style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
            >
              Открыть монитор
              <ArrowRight size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Asymmetric Hero */}
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-12 sm:pt-16">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left: Sharp Editorial Copy + CTAs */}
          <div className="lg:col-span-6">
            <p className="text-[13px] font-medium" style={{ color: 'var(--accent-primary)' }}>
              Монитор ИИ-агентов для браузера, Windows и iPhone
            </p>

            <h1
              className="mt-3 text-[34px] font-bold leading-[1.12] tracking-[-0.025em] sm:text-[44px]"
              style={{ color: 'var(--text-primary)', textWrap: 'balance' }}
            >
              Живой контроль этапов ваших нейросетей
            </h1>

            <p className="mt-4 max-w-lg text-[15px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
              Один чистый экран для Claude Code, Cursor, Antigravity и любых скриптов. Горизонтальная линия
              чекпоинтов, обратный отсчёт ETA, автоматический перенос завершённых задач в историю и мгновенное
              подключение без сложной настройки.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterMonitor(true)}
                className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-[12px] px-5 text-[14.5px] font-semibold transition-[opacity] duration-150 hover:opacity-90"
                style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
              >
                <Play size={14} strokeWidth={2.5} aria-hidden="true" />
                Запустить живое демо
              </button>

              <button
                type="button"
                onClick={() => onEnterMonitor(false)}
                className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-[12px] px-5 text-[14.5px] font-semibold transition-[background-color] duration-150 hover:bg-[#1C1F27]"
                style={{
                  backgroundColor: '#13151B',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: 'var(--text-primary)',
                }}
              >
                Создать свою сессию
                <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} strokeWidth={2.5} style={{ color: 'var(--status-done)' }} aria-hidden="true" />
                Личная изолированная сессия
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} strokeWidth={2.5} style={{ color: 'var(--status-done)' }} aria-hidden="true" />
                Без регистрации
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} strokeWidth={2.5} style={{ color: 'var(--status-done)' }} aria-hidden="true" />
                API-ключ в 1 клик
              </span>
            </div>
          </div>

          {/* Right: Interactive Live 3-Mode Bybit Showcase */}
          <div className="lg:col-span-6">
            <div
              className="rounded-[22px] p-5"
              style={{
                backgroundColor: '#0E1014',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              {/* Mode selector pills */}
              <div className="mb-5 flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  Интерактивный виджет (нажмите стрелку)
                </span>
                <div
                  className="inline-flex rounded-[9px] p-0.5"
                  style={{ backgroundColor: '#16181F', border: '1px solid rgba(255, 255, 255, 0.06)' }}
                >
                  {(
                    [
                      { id: 'island', label: 'Island' },
                      { id: 'compact', label: 'Полоска' },
                      { id: 'expanded', label: 'Карточка' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPreviewMode(item.id)}
                      className="h-7 cursor-pointer rounded-[7px] px-2.5 text-[11.5px] font-medium transition-[background-color,color] duration-150"
                      style={{
                        backgroundColor: previewMode === item.id ? '#232732' : 'transparent',
                        color: previewMode === item.id ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live preview stage */}
              <div className="flex min-h-[268px] items-center justify-center">
                {previewMode === 'island' ? (
                  <div className="h-[40px] w-[272px] overflow-hidden rounded-[12px]">
                    <DynamicIslandBar
                      project={previewProject}
                      activeCount={2}
                      connected={true}
                      nowMs={nowMs}
                      onNextMode={cyclePreviewMode}
                    />
                  </div>
                ) : previewMode === 'compact' ? (
                  <div className="h-[54px] w-full max-w-[424px] overflow-hidden rounded-[14px]">
                    <CompactIsland
                      project={previewProject}
                      activeCount={2}
                      historyCount={4}
                      connected={true}
                      nowMs={nowMs}
                      onExpand={cyclePreviewMode}
                      onOpenSettings={onOpenConnect}
                    />
                  </div>
                ) : (
                  <div className="w-full max-w-[404px]">
                    <ProjectAccordion
                      project={previewProject}
                      expanded={false}
                      nowMs={nowMs}
                      isDesktop={false}
                      onToggle={() => {}}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Clean 3-column capability strip (hairline separated, zero card clutter) */}
        <section
          aria-label="Возможности"
          className="mt-16 grid grid-cols-1 gap-8 pt-10 md:grid-cols-3"
          style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}
        >
          <div className="space-y-2">
            <Layers size={18} strokeWidth={1.8} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Этапы на одной линии
            </h2>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Каждый пройденный шаг заполняет линию до следующего кружка. Завершённые задачи сами закрываются в
              раздел «История», не захламляя экран.
            </p>
          </div>

          <div className="space-y-2">
            <Terminal size={18} strokeWidth={1.8} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Личный API-ключ в 1 клик
            </h2>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              У каждого пользователя своя изолированная сессия. Готовые команды для Claude Code, Cursor, Antigravity и
              любых Node/Python-скриптов.
            </p>
          </div>

          <div className="space-y-2">
            <Smartphone size={18} strokeWidth={1.8} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
            <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Веб, Windows и iPhone
            </h2>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Работает прямо в браузере на любом устройстве, устанавливается как PWA на iPhone и подключается к
              локальному Windows-оверлею.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
