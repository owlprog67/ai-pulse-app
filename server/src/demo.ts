import type { PulseStore } from './store.js';

export class DemoSimulator {
  private timer: NodeJS.Timeout | null = null;
  private tickCount = 0;
  private waitingConfirmed = false;

  constructor(private store: PulseStore) {}

  public start(): void {
    if (this.timer) return;
    this.tickCount = 0;
    this.waitingConfirmed = false;
    this.store.setDemoRunning(true);
    this.seedInitialProjects();

    this.timer = setInterval(() => {
      this.tick();
    }, 1000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.store.setDemoRunning(false);
    this.store.deleteBySource('demo');
  }

  public markConfirmed(projectId: string): void {
    if (projectId === 'demo-api-refactor') {
      this.waitingConfirmed = true;
    }
  }

  private seedInitialProjects(): void {
    const now = Date.now();

    // Project 1: Active 3D / Video pipeline with ticking ETA
    this.store.upsertProject('demo-3d-render', {
      name: 'Рендер промо Bybit Card',
      agent: 'Blender + Cycles Agent',
      source: 'demo',
      status: 'working',
      etaSeconds: 138,
      workspacePath: 'C:\\Users\\diman\\Desktop\\виджет',
      lastAction: 'Рендер кадра 142/240 · OptiX Denoiser (0.42 с/кадр)',
      stages: [
        {
          id: 'r-1',
          title: 'Сбор 3D-ассетов и текстур PBR',
          status: 'done',
          progress: 100,
          startedAt: now - 165000,
          finishedAt: now - 110000,
          durationMs: 55000,
        },
        {
          id: 'r-2',
          title: 'Студийный свет и анимация камеры',
          status: 'done',
          progress: 100,
          startedAt: now - 110000,
          finishedAt: now - 48000,
          durationMs: 62000,
        },
        {
          id: 'r-3',
          title: 'Рендеринг секвенции 240 кадров',
          status: 'working',
          progress: 58,
          startedAt: now - 48000,
          etaSeconds: 46,
          note: 'Рендер кадра 142/240 · OptiX Denoiser',
        },
        {
          id: 'r-4',
          title: 'Композитинг и цветокоррекция ACES',
          status: 'pending',
          progress: 0,
        },
        {
          id: 'r-5',
          title: 'Экспорт мастер-файла 4K H.265',
          status: 'pending',
          progress: 0,
        },
      ],
    });

    // Project 2: Coding agent that quickly transitions to waiting_for_user
    this.store.upsertProject('demo-api-refactor', {
      name: 'Миграция платёжного шлюза v3',
      agent: 'Claude Code',
      source: 'demo',
      status: 'working',
      etaSeconds: 74,
      workspacePath: 'C:\\Users\\diman\\Desktop\\виджет',
      lastAction: 'Проверка схемы webhook-подписей HMAC-SHA256…',
      stages: [
        {
          id: 'a-1',
          title: 'Анализ текущих эндпоинтов и типов',
          status: 'done',
          progress: 100,
          startedAt: now - 92000,
          finishedAt: now - 54000,
          durationMs: 38000,
        },
        {
          id: 'a-2',
          title: 'Генерация SQL-миграции и контрактов',
          status: 'working',
          progress: 72,
          startedAt: now - 54000,
          etaSeconds: 22,
          note: 'Подготовка индекса идемпотентности',
        },
        {
          id: 'a-3',
          title: 'Интеграционные тесты и проверка отката',
          status: 'pending',
          progress: 0,
        },
      ],
    });

    // Project 3: Completed project shown collapsed below active ones
    this.store.upsertProject('demo-design-tokens', {
      name: 'Сборка дизайн-токенов терминала',
      agent: 'Antigravity',
      source: 'demo',
      status: 'done',
      progress: 100,
      workspacePath: 'C:\\Users\\diman\\Desktop\\виджет',
      lastAction: 'Экспортировано 64 токена CSS + SwiftUI без предупреждений',
      stages: [
        {
          id: 'd-1',
          title: 'Аудит контрастности WCAG AA',
          status: 'done',
          progress: 100,
          startedAt: now - 260000,
          finishedAt: now - 190000,
          durationMs: 70000,
        },
        {
          id: 'd-2',
          title: 'Генерация палитры и типографики',
          status: 'done',
          progress: 100,
          startedAt: now - 190000,
          finishedAt: now - 125000,
          durationMs: 65000,
        },
        {
          id: 'd-3',
          title: 'Валидация и сборка бандла',
          status: 'done',
          progress: 100,
          startedAt: now - 125000,
          finishedAt: now - 82000,
          durationMs: 43000,
        },
      ],
    });
  }

  private tick(): void {
    this.tickCount += 1;

    // Advance Project 1 (demo-3d-render)
    const renderProj = this.store.getProject('demo-3d-render');
    if (renderProj && renderProj.status === 'working') {
      const idx = renderProj.currentStageIndex;
      const stage = renderProj.stages[idx];
      if (stage) {
        const nextProgress = Math.min(100, stage.progress + 3);
        const frameNum = Math.min(240, Math.round((nextProgress / 100) * 240));
        const actionByStage: Record<string, string> = {
          'r-3': `Рендер кадра ${frameNum}/240 · OptiX Denoiser (0.41 с/кадр)`,
          'r-4': `Сведение слоёв Cryptomatte + LUT Rec.709 (${nextProgress}%)`,
          'r-5': `Кодирование NVENC 4K 60fps · битрейт 42 Mbps (${nextProgress}%)`,
        };

        if (nextProgress >= 100) {
          this.store.updateStage('demo-3d-render', {
            stageId: stage.id,
            status: 'done',
            progress: 100,
            lastAction: `Этап «${stage.title}» завершён`,
          });

          const nextStage = renderProj.stages[idx + 1];
          if (nextStage) {
            this.store.updateStage('demo-3d-render', {
              stageId: nextStage.id,
              status: 'working',
              progress: 4,
              etaSeconds: 32,
              lastAction: actionByStage[nextStage.id] ?? `Запуск этапа «${nextStage.title}»`,
            });
          } else {
            this.store.upsertProject('demo-3d-render', {
              status: 'done',
              progress: 100,
              lastAction: 'Мастер-ролик 4K сохранён · все 5 этапов выполнены',
            });
          }
        } else {
          const remainingStageSec = Math.max(2, Math.round(((100 - nextProgress) / 3) * 1));
          const tailStages = renderProj.stages.slice(idx + 1).length;
          this.store.updateStage('demo-3d-render', {
            stageId: stage.id,
            status: 'working',
            progress: nextProgress,
            etaSeconds: remainingStageSec + tailStages * 32,
            note: actionByStage[stage.id],
            lastAction: actionByStage[stage.id] ?? stage.title,
          });
        }
      }
    }

    // Advance Project 2 (demo-api-refactor) -> enters waiting_for_user at tick 5
    const apiProj = this.store.getProject('demo-api-refactor');
    if (apiProj) {
      if (this.tickCount === 5 && apiProj.status === 'working' && !this.waitingConfirmed) {
        this.store.updateStage('demo-api-refactor', {
          stageId: 'a-2',
          status: 'waiting_for_user',
          progress: 86,
          etaSeconds: 45,
          projectStatus: 'waiting_for_user',
          needsConfirmationPrompt: 'Применить миграцию индексов в staging-базе перед запуском тестов?',
          lastAction: 'Ожидает подтверждения: применить миграцию 20261229_payments.sql',
        });
      } else if (this.waitingConfirmed && apiProj.status === 'working') {
        const st = apiProj.stages[apiProj.currentStageIndex];
        if (st) {
          const nextProg = Math.min(100, st.progress + 7);
          if (nextProg >= 100) {
            this.store.updateStage('demo-api-refactor', {
              stageId: st.id,
              status: 'done',
              progress: 100,
            });
            const nextSt = apiProj.stages[apiProj.currentStageIndex + 1];
            if (nextSt) {
              this.store.updateStage('demo-api-refactor', {
                stageId: nextSt.id,
                status: 'working',
                progress: 10,
                etaSeconds: 18,
                lastAction: 'Запуск 24 интеграционных тестов платёжного контура…',
              });
            } else {
              this.store.upsertProject('demo-api-refactor', {
                status: 'done',
                progress: 100,
                lastAction: '24/24 тестов пройдено · миграция подтверждена',
              });
            }
          } else {
            this.store.updateStage('demo-api-refactor', {
              stageId: st.id,
              status: 'working',
              progress: nextProg,
              etaSeconds: Math.max(2, Math.round((100 - nextProg) / 7)),
              lastAction:
                st.id === 'a-3'
                  ? `Прогон автотестов: ${Math.min(24, Math.round((nextProg / 100) * 24))}/24 пройдено`
                  : `Завершение миграции схемы (${nextProg}%)`,
            });
          }
        }
      }
    }

    // Cycle demo smoothly after everything completes
    const p1 = this.store.getProject('demo-3d-render');
    const p2 = this.store.getProject('demo-api-refactor');
    if (p1?.status === 'done' && p2?.status === 'done' && this.tickCount > 90) {
      this.tickCount = 0;
      this.waitingConfirmed = false;
      this.seedInitialProjects();
    }
  }
}
