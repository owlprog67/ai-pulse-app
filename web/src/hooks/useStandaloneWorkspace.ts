import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Project, Stage } from '../types/pulse';

const ROOM_KEY_STORAGE = 'ai_pulse_personal_room_key';
const PROJECTS_STORAGE = 'ai_pulse_personal_projects_v1';

function generateRoomKey(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `ap_${hex}`;
}

function getOrCreateRoomKey(): string {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const fromHash = hashParams.get('room');
  if (fromHash && /^ap_[a-zA-Z0-9_-]{8,48}$/.test(fromHash)) {
    localStorage.setItem(ROOM_KEY_STORAGE, fromHash);
    return fromHash;
  }
  const stored = localStorage.getItem(ROOM_KEY_STORAGE);
  if (stored) return stored;
  const fresh = generateRoomKey();
  localStorage.setItem(ROOM_KEY_STORAGE, fresh);
  return fresh;
}

function loadSavedProjects(): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Project[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildDemoSeed(now: number): Project[] {
  return [
    {
      id: 'demo-render',
      name: 'Рендер 3D-ролика продукта',
      agent: 'Blender · Cycles Agent',
      source: 'demo',
      status: 'working',
      progress: 56,
      currentStageIndex: 2,
      startedAt: now - 140_000,
      updatedAt: now,
      etaSeconds: 78,
      etaSource: 'agent',
      lastAction: 'Рендер кадра 148/240 · OptiX Denoiser (0.41 с/кадр)',
      stages: [
        { id: 'r1', title: 'Сбор 3D-ассетов и текстур', status: 'done', progress: 100, startedAt: now - 140_000, finishedAt: now - 92_000, durationMs: 48_000 },
        { id: 'r2', title: 'Студийный свет и камера', status: 'done', progress: 100, startedAt: now - 92_000, finishedAt: now - 44_000, durationMs: 48_000 },
        { id: 'r3', title: 'Рендеринг 240 кадров', status: 'working', progress: 62, startedAt: now - 44_000, etaSeconds: 26 },
        { id: 'r4', title: 'Композитинг ACES', status: 'pending', progress: 0 },
        { id: 'r5', title: 'Финальный экспорт 4K', status: 'pending', progress: 0 },
      ],
    },
    {
      id: 'demo-api',
      name: 'Миграция платёжного API v3',
      agent: 'Claude Code',
      source: 'demo',
      status: 'working',
      progress: 48,
      currentStageIndex: 1,
      startedAt: now - 76_000,
      updatedAt: now,
      etaSeconds: 52,
      etaSource: 'estimated',
      lastAction: 'Генерация индексов идемпотентности и проверка webhook-подписей…',
      stages: [
        { id: 'a1', title: 'Анализ эндпоинтов', status: 'done', progress: 100, startedAt: now - 76_000, finishedAt: now - 42_000, durationMs: 34_000 },
        { id: 'a2', title: 'SQL-миграция схемы', status: 'working', progress: 68, startedAt: now - 42_000, etaSeconds: 18 },
        { id: 'a3', title: 'Автотесты и откат', status: 'pending', progress: 0 },
      ],
    },
    {
      id: 'demo-done-1',
      name: 'Сборка дизайн-токенов интерфейса',
      agent: 'Antigravity',
      source: 'demo',
      status: 'done',
      progress: 100,
      currentStageIndex: 2,
      startedAt: now - 420_000,
      updatedAt: now - 210_000,
      completedAt: now - 210_000,
      etaSeconds: null,
      etaSource: 'none',
      lastAction: 'Экспортировано 64 токена CSS и SwiftUI без ошибок',
      stages: [
        { id: 'd1', title: 'Аудит контрастности WCAG', status: 'done', progress: 100, durationMs: 64_000 },
        { id: 'd2', title: 'Генерация палитры Bybit', status: 'done', progress: 100, durationMs: 82_000 },
        { id: 'd3', title: 'Проверка и сборка бандла', status: 'done', progress: 100, durationMs: 64_000 },
      ],
    },
  ];
}

function calcProgress(stages: Stage[], status: Project['status']): number {
  if (status === 'done') return 100;
  if (stages.length === 0) return 0;
  const sum = stages.reduce((acc, s) => acc + (s.status === 'done' ? 100 : s.progress), 0);
  return Math.max(0, Math.min(100, Math.round(sum / stages.length)));
}

export function useStandaloneWorkspace() {
  const [roomKey, setRoomKey] = useState<string>(() => getOrCreateRoomKey());
  const [projects, setProjects] = useState<Project[]>(() => loadSavedProjects());
  const [demoRunning, setDemoRunning] = useState<boolean>(false);
  const tickRef = useRef<number>(0);
  const confirmedApiRef = useRef<boolean>(false);

  // Persist user's non-demo projects across reloads
  useEffect(() => {
    try {
      const nonDemo = projects.filter((p) => p.source !== 'demo');
      localStorage.setItem(PROJECTS_STORAGE, JSON.stringify(nonDemo));
    } catch {
      // Ignore storage quota errors
    }
  }, [projects]);

  const regenerateRoomKey = useCallback(() => {
    const fresh = generateRoomKey();
    localStorage.setItem(ROOM_KEY_STORAGE, fresh);
    setRoomKey(fresh);
  }, []);

  const startDemo = useCallback(() => {
    tickRef.current = 0;
    confirmedApiRef.current = false;
    setDemoRunning(true);
    setProjects((prev) => {
      const nonDemo = prev.filter((p) => p.source !== 'demo');
      return [...buildDemoSeed(Date.now()), ...nonDemo];
    });
  }, []);

  const stopDemo = useCallback(() => {
    setDemoRunning(false);
    setProjects((prev) => prev.filter((p) => p.source !== 'demo'));
  }, []);

  const toggleDemo = useCallback(async () => {
    if (demoRunning) stopDemo();
    else startDemo();
  }, [demoRunning, startDemo, stopDemo]);

  const confirmProject = useCallback(async (projectId: string) => {
    if (projectId === 'demo-api') {
      confirmedApiRef.current = true;
    }
    const now = Date.now();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const stages = p.stages.map((s) =>
          s.status === 'waiting_for_user' ? { ...s, status: 'working' as const } : s
        );
        return {
          ...p,
          status: 'working',
          stages,
          needsConfirmationPrompt: undefined,
          lastAction: 'Подтверждено — агент продолжает выполнение',
          updatedAt: now,
        };
      })
    );
  }, []);

  // Fires a simulated live task (e.g. from the "Проверить прямо сейчас" button in Connect modal)
  const triggerSimulatedWebhookTask = useCallback((agentName: string, taskName: string) => {
    const now = Date.now();
    const id = `sim-${now}`;
    const newProject: Project = {
      id,
      name: taskName,
      agent: agentName,
      source: 'api',
      status: 'working',
      progress: 25,
      currentStageIndex: 1,
      startedAt: now,
      updatedAt: now,
      etaSeconds: 28,
      etaSource: 'agent',
      lastAction: 'Принято событие через REST API · сборка модулей…',
      stages: [
        { id: 's1', title: 'Инициализация', status: 'done', progress: 100, startedAt: now - 4000, finishedAt: now, durationMs: 4000 },
        { id: 's2', title: 'Выполнение кода', status: 'working', progress: 35, startedAt: now, etaSeconds: 12 },
        { id: 's3', title: 'Проверка тестов', status: 'pending', progress: 0 },
        { id: 's4', title: 'Готовый релиз', status: 'pending', progress: 0 },
      ],
    };

    setProjects((prev) => [newProject, ...prev]);

    // Auto-progress this test task over ~14 seconds so user sees full lifecycle -> History!
    const steps: Array<{ delay: number; stageIdx: number; prog: number; eta: number; action: string; done?: boolean }> = [
      { delay: 3200, stageIdx: 1, prog: 90, eta: 16, action: 'Компиляция TypeScript без предупреждений…' },
      { delay: 6200, stageIdx: 2, prog: 50, eta: 9, action: 'Запуск 18 юнит-тестов…' },
      { delay: 9500, stageIdx: 3, prog: 65, eta: 3, action: 'Финализация артефактов релиза…' },
      { delay: 12500, stageIdx: 3, prog: 100, eta: 0, action: 'Задача завершена — через 6 сек перейдёт в «Историю»', done: true },
    ];

    for (const step of steps) {
      window.setTimeout(() => {
        const ts = Date.now();
        setProjects((prev) =>
          prev.map((p) => {
            if (p.id !== id) return p;
            const nextStages: Stage[] = p.stages.map((st, idx) => {
              if (step.done || idx < step.stageIdx) {
                return { ...st, status: 'done', progress: 100, finishedAt: st.finishedAt ?? ts, durationMs: st.durationMs ?? 3200 };
              }
              if (idx === step.stageIdx) {
                return { ...st, status: 'working', progress: step.prog, startedAt: st.startedAt ?? ts, etaSeconds: step.eta };
              }
              return st;
            });
            const nextStatus: Project['status'] = step.done ? 'done' : 'working';
            return {
              ...p,
              status: nextStatus,
              currentStageIndex: step.stageIdx,
              stages: nextStages,
              progress: calcProgress(nextStages, nextStatus),
              etaSeconds: step.done ? null : step.eta,
              lastAction: step.action,
              updatedAt: ts,
              completedAt: step.done ? ts : undefined,
            };
          })
        );
      }, step.delay);
    }
  }, []);

  // Demo simulation loop (1 tick/sec)
  useEffect(() => {
    if (!demoRunning) return;

    const timer = window.setInterval(() => {
      tickRef.current += 1;
      const tick = tickRef.current;
      const now = Date.now();

      setProjects((prev) =>
        prev.map((p) => {
          if (p.id === 'demo-render' && p.status === 'working') {
            const stages = p.stages.map((s) => ({ ...s }));
            const idx = p.currentStageIndex;
            const st = stages[idx];
            if (!st) return p;
            const nextProg = Math.min(100, st.progress + 5);
            const frames = Math.min(240, Math.round((nextProg / 100) * 240));

            if (nextProg >= 100) {
              st.status = 'done';
              st.progress = 100;
              st.finishedAt = now;
              st.durationMs = st.startedAt ? now - st.startedAt : 20_000;

              if (idx + 1 < stages.length) {
                stages[idx + 1] = { ...stages[idx + 1], status: 'working', progress: 8, startedAt: now, etaSeconds: 18 };
                return {
                  ...p,
                  currentStageIndex: idx + 1,
                  stages,
                  progress: calcProgress(stages, 'working'),
                  etaSeconds: (stages.length - 1 - idx) * 18,
                  lastAction: `Запущен этап «${stages[idx + 1].title}»`,
                  updatedAt: now,
                };
              }
              return {
                ...p,
                status: 'done',
                stages,
                progress: 100,
                etaSeconds: null,
                completedAt: now,
                updatedAt: now,
                lastAction: 'Все 5 этапов завершены · ролик сохранён',
              };
            }

            st.progress = nextProg;
            const remStage = Math.max(1, Math.round((100 - nextProg) / 5));
            const remTail = (stages.length - 1 - idx) * 18;
            st.etaSeconds = remStage;
            return {
              ...p,
              stages,
              progress: calcProgress(stages, 'working'),
              etaSeconds: remStage + remTail,
              lastAction:
                st.id === 'r3'
                  ? `Рендер кадра ${frames}/240 · OptiX Denoiser`
                  : `${st.title} (${nextProg}%)`,
              updatedAt: now,
            };
          }

          if (p.id === 'demo-api') {
            if (tick === 4 && p.status === 'working' && !confirmedApiRef.current) {
              const stages = p.stages.map((s, i) =>
                i === 1 ? { ...s, status: 'waiting_for_user' as const, progress: 86 } : s
              );
              return {
                ...p,
                status: 'waiting_for_user',
                stages,
                progress: calcProgress(stages, 'waiting_for_user'),
                needsConfirmationPrompt: 'Применить миграцию индексов в staging-базе перед запуском тестов?',
                lastAction: 'Ждёт подтверждения: применить миграцию 2026_payments.sql',
                updatedAt: now,
              };
            }

            if (confirmedApiRef.current && p.status === 'working') {
              const stages = p.stages.map((s) => ({ ...s }));
              const idx = p.currentStageIndex;
              const st = stages[idx];
              if (!st) return p;
              const nextProg = Math.min(100, st.progress + 9);
              if (nextProg >= 100) {
                st.status = 'done';
                st.progress = 100;
                st.finishedAt = now;
                if (idx + 1 < stages.length) {
                  stages[idx + 1] = { ...stages[idx + 1], status: 'working', progress: 12, startedAt: now, etaSeconds: 12 };
                  return {
                    ...p,
                    currentStageIndex: idx + 1,
                    stages,
                    progress: calcProgress(stages, 'working'),
                    etaSeconds: 12,
                    lastAction: 'Запуск 24 интеграционных тестов платёжного контура…',
                    updatedAt: now,
                  };
                }
                return {
                  ...p,
                  status: 'done',
                  stages,
                  progress: 100,
                  etaSeconds: null,
                  completedAt: now,
                  updatedAt: now,
                  lastAction: '24/24 тестов пройдено · миграция подтверждена',
                };
              }
              st.progress = nextProg;
              return {
                ...p,
                stages,
                progress: calcProgress(stages, 'working'),
                etaSeconds: Math.max(2, Math.round((100 - nextProg) / 9)),
                lastAction: st.id === 'a3' ? `Тесты API: ${Math.min(24, Math.round((nextProg / 100) * 24))}/24` : `Применение миграции (${nextProg}%)`,
                updatedAt: now,
              };
            }
          }

          return p;
        })
      );
    }, 1000);

    return () => window.clearInterval(timer);
  }, [demoRunning]);

  const primaryProject = useMemo(
    () => projects.find((p) => p.status === 'waiting_for_user' || p.status === 'working' || p.status === 'error') ?? null,
    [projects]
  );

  const counts = useMemo(() => {
    let working = 0;
    let waiting = 0;
    let done = 0;
    let error = 0;
    for (const p of projects) {
      if (p.status === 'working') working += 1;
      else if (p.status === 'waiting_for_user') waiting += 1;
      else if (p.status === 'done') done += 1;
      else if (p.status === 'error') error += 1;
    }
    return { working, waiting, done, error, activeTotal: working + waiting };
  }, [projects]);

  const upsertLocalProject = useCallback((proj: Project) => {
    setProjects((prev) => {
      const rest = prev.filter((p) => p.id !== proj.id);
      return [proj, ...rest];
    });
  }, []);

  return {
    roomKey,
    regenerateRoomKey,
    projects,
    primaryProject,
    counts,
    demoRunning,
    startDemo,
    stopDemo,
    toggleDemo,
    confirmProject,
    upsertLocalProject,
    triggerSimulatedWebhookTask,
  };
}
