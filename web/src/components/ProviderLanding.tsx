import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight } from 'lucide-react';
import { PROVIDER_LIST, PROVIDERS, type ProviderId, type ProviderTheme } from '../config/providers';
import { ProviderGlyph } from './ProviderGlyph';

interface ProviderLandingProps {
  onSelectProvider: (provider: ProviderId) => void;
}

export function ProviderLanding({ onSelectProvider }: ProviderLandingProps) {
  const [hovered, setHovered] = useState<ProviderId | null>(null);
  const [launching, setLaunching] = useState<ProviderId | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const activeAccent = launching
    ? PROVIDERS[launching].accent
    : hovered
      ? PROVIDERS[hovered].accent
      : '#F7A600';

  // Choreographed GSAP entrance: masked headline reveal + blur-dissolve subtitle + staggered cards
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });

      tl.from('.landing-brand', {
        opacity: 0,
        y: -10,
        duration: 0.45,
      })
        .from(
          '.landing-headline-line',
          {
            yPercent: 112,
            opacity: 0,
            duration: 0.78,
            stagger: 0.08,
          },
          '-=0.28'
        )
        .from(
          '.landing-subtitle',
          {
            opacity: 0,
            y: 16,
            filter: 'blur(6px)',
            duration: 0.62,
            clearProps: 'filter',
          },
          '-=0.52'
        )
        .from(
          '.landing-provider-card',
          {
            opacity: 0,
            y: 28,
            scale: 0.96,
            filter: 'blur(6px)',
            duration: 0.64,
            stagger: 0.065,
            ease: 'power3.out',
            clearProps: 'filter,transform',
          },
          '-=0.42'
        )
        .from(
          '.landing-step',
          {
            opacity: 0,
            y: 16,
            duration: 0.5,
            stagger: 0.07,
            ease: 'power2.out',
          },
          '-=0.35'
        );
    }, rootRef);

    return () => ctx.revert();
  }, []);

  // Seamless dissolve-morph transition into chosen provider's workspace
  const handlePick = (provider: ProviderId) => {
    if (launching) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !rootRef.current) {
      onSelectProvider(provider);
      return;
    }

    setLaunching(provider);
    const root = rootRef.current;
    const chosen = root.querySelector(`[data-provider-card="${provider}"]`);
    const others = root.querySelectorAll(`.landing-provider-card:not([data-provider-card="${provider}"])`);
    const chrome = root.querySelectorAll('.landing-hero-copy, .landing-step');

    const tl = gsap.timeline({
      onComplete: () => onSelectProvider(provider),
    });

    tl.to(others, {
      opacity: 0,
      scale: 0.95,
      filter: 'blur(8px)',
      duration: 0.28,
      stagger: 0.02,
      ease: 'power2.inOut',
    })
      .to(
        chrome,
        {
          opacity: 0,
          y: -10,
          filter: 'blur(6px)',
          duration: 0.24,
          ease: 'power2.in',
        },
        0
      );

    if (chosen) {
      tl.to(
        chosen,
        {
          scale: 1.03,
          y: -4,
          duration: 0.2,
          ease: 'power2.out',
        },
        0
      ).to(
        chosen,
        {
          opacity: 0,
          scale: 1.06,
          filter: 'blur(10px)',
          duration: 0.22,
          ease: 'power2.in',
        },
        0.18
      );
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative min-h-dvh w-full overflow-x-clip"
      style={{ backgroundColor: '#07080B', color: 'var(--text-primary)' }}
    >
      {/* Subtle studio ambient aura softly shifting toward hovered provider color */}
      <div
        aria-hidden="true"
        className="ambient-aura pointer-events-none fixed -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full transition-[background] duration-500"
        style={{
          background: `radial-gradient(ellipse at center, ${activeAccent}18 0%, ${activeAccent}06 42%, transparent 72%)`,
          filter: 'blur(40px)',
        }}
      />

      {/* Minimal Institutional Top Bar with Animated Bespoke Logo */}
      <header
        className="landing-brand relative z-10 px-5 py-4"
        style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="h-2 w-2 rounded-full transition-[background-color] duration-300"
              style={{ backgroundColor: activeAccent }}
              aria-hidden="true"
            />
            <div className="leading-tight">
              <span className="block text-[15px] font-bold tracking-[0.07em]" translate="no">
                AI PULSE
              </span>
              <span className="block text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                iOS · Android · Web · Windows
              </span>
            </div>
          </div>

          <span className="hidden text-[12.5px] sm:inline" style={{ color: 'var(--text-muted)' }}>
            Изолированная инфраструктура · Прямой чат и чекпоинты
          </span>
        </div>
      </header>

      {/* Main Selection Canvas */}
      <main className="relative z-10 mx-auto max-w-5xl px-5 pb-16 pt-11 sm:pt-16">
        <div className="landing-hero-copy max-w-2xl">
          <h1
            className="text-[32px] font-bold leading-[1.12] tracking-[-0.025em] sm:text-[44px]"
            style={{ color: 'var(--text-primary)', textWrap: 'balance' }}
          >
            <span className="block overflow-hidden pb-1">
              <span className="landing-headline-line block">Выберите вашу нейросеть</span>
            </span>
          </h1>
          <p className="landing-subtitle mt-3 text-[15px] leading-[1.6]" style={{ color: 'var(--text-secondary)' }}>
            Под каждую модель автоматически разворачивается своя цветовая инфраструктура, подключение по ссылке,
            QR-коду и коду, полоска чекпоинтов этапов и прямой чат для промптов.
          </p>
        </div>

        {/* 5 Architectural Provider Cards with Cursor Spotlight & Morph Selection */}
        <section
          aria-label="Выбор нейросети"
          className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {PROVIDER_LIST.map((p: ProviderTheme) => {
            const isHovered = hovered === p.id;
            const isChatGpt = p.id === 'chatgpt';
            const isCodex = p.id === 'codex';

            return (
              <button
                key={p.id}
                type="button"
                data-provider-card={p.id}
                onClick={() => handlePick(p.id)}
                onMouseEnter={() => setHovered(p.id)}
                onMouseLeave={() => setHovered(null)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                }}
                onFocus={() => setHovered(p.id)}
                onBlur={() => setHovered(null)}
                className="landing-provider-card card-spotlight group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[20px] p-5 text-left transition-[transform,border-color,background-color] duration-200 hover:-translate-y-1"
                style={
                  {
                    backgroundColor: p.card,
                    border: `1px solid ${isHovered ? p.accentBorder : 'rgba(255, 255, 255, 0.08)'}`,
                    minHeight: 208,
                    '--spotlight-color': `${p.accent}1A`,
                  } as React.CSSProperties
                }
              >
                {/* Signature top color rail (glides to full intensity on hover) */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 right-0 left-0 h-[3px] origin-left transition-[opacity,transform] duration-300"
                  style={{
                    backgroundColor: p.accent,
                    opacity: isHovered ? 1 : isCodex ? 0.35 : 0.72,
                    transform: isHovered ? 'scaleX(1)' : 'scaleX(0.96)',
                  }}
                />

                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] transition-[transform] duration-200 group-hover:scale-105"
                      style={{
                        backgroundColor: isChatGpt ? '#FFFFFF' : p.accentSoft,
                        color: isChatGpt ? '#060607' : p.accent,
                        border: isCodex ? '1px solid rgba(255,255,255,0.16)' : 'none',
                      }}
                    >
                      <ProviderGlyph provider={p.id} size={22} color={isChatGpt ? '#060607' : p.accent} />
                    </span>

                    <span
                      className="rounded-[7px] px-2 py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'rgba(255, 255, 255, 0.04)',
                        color: 'var(--text-muted)',
                      }}
                      translate="no"
                    >
                      {p.vendor}
                    </span>
                  </div>

                  <h2
                    className="mt-4 text-[19px] font-bold tracking-[-0.015em]"
                    style={{ color: 'var(--text-primary)' }}
                    translate="no"
                  >
                    {p.name}
                  </h2>
                  <p className="mt-1 text-[12.5px] font-medium" style={{ color: p.secondaryPillText }}>
                    {p.role}
                  </p>
                  <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {p.tagline}
                  </p>
                  <div className="mt-3">
                    <span
                      className="inline-block rounded-[6px] px-2 py-0.5 text-[10.5px] font-medium"
                      style={{
                        backgroundColor: 'rgba(255, 255, 255, 0.045)',
                        color: 'var(--text-secondary)',
                        border: '1px solid rgba(255, 255, 255, 0.07)',
                      }}
                    >
                      ПК: {p.pcConnection.methodBadge.split(' · ')[0]}
                    </span>
                  </div>
                </div>

                {/* Bottom Action Cue */}
                <div
                  className="mt-5 flex items-center justify-between pt-3 text-[13px] font-semibold"
                  style={{ borderTop: '1px solid rgba(255, 255, 255, 0.06)', color: p.accent }}
                >
                  <span>Настроить и открыть</span>
                  <ArrowRight
                    size={15}
                    strokeWidth={2.2}
                    aria-hidden="true"
                    className="transition-[transform] duration-200 group-hover:translate-x-1.5"
                  />
                </div>
              </button>
            );
          })}
        </section>

        {/* Quiet 3-step infrastructure explanation */}
        <section
          aria-label="Как это работает"
          className="mt-14 grid grid-cols-1 gap-6 pt-8 text-[13px] sm:grid-cols-3"
          style={{ borderTop: '1px solid rgba(255, 255, 255, 0.07)' }}
        >
          <div className="landing-step">
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              1. Подключение за минуту
            </div>
            <p className="mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              После выбора модели вы сразу получаете персональную ссылку, QR-код для iPhone/Android, токен и готовую
              команду.
            </p>
          </div>
          <div className="landing-step">
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              2. Промпты и ответы прямо здесь
            </div>
            <p className="mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Создавайте новые чаты или продолжайте существующие — ответы нейросети отображаются прямо внутри
              приложения.
            </p>
          </div>
          <div className="landing-step">
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              3. Чекпоинты и авто-история
            </div>
            <p className="mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Этапы плавно перекатываются по чекпоинтам, а завершённые задачи красиво растворяются и уходят в Историю.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
