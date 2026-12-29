import { useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Copy,
  Globe,
  LayoutPanelTop,
  Monitor,
  PanelRight,
  Play,
  QrCode,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { OverlayPreset, PairingInfo } from '../types/pulse';

interface SettingsDrawerProps {
  open: boolean;
  isDesktop: boolean;
  preset: OverlayPreset;
  opacity: number;
  soundEnabled: boolean;
  autostart: boolean;
  demoRunning: boolean;
  pairing: PairingInfo | null;
  webPush: {
    supported: boolean;
    subscribed: boolean;
    busy: boolean;
    statusMessage: string | null;
    toggleSubscription: () => Promise<void>;
    sendTestPush: () => Promise<void>;
  };
  onClose: () => void;
  onChangePreset: (preset: OverlayPreset) => void;
  onChangeOpacity: (opacity: number) => void;
  onToggleSound: (enabled: boolean) => void;
  onToggleAutostart: (enabled: boolean) => void;
  onToggleDemo: () => Promise<void>;
  onSavePublicUrl: (url: string | null) => Promise<void>;
}

const PRESETS: Array<{ id: OverlayPreset; title: string; subtitle: string; icon: typeof LayoutPanelTop }> = [
  {
    id: 'top-center',
    title: 'Сверху по центру',
    subtitle: 'Как Dynamic Island на ПК',
    icon: LayoutPanelTop,
  },
  {
    id: 'top-right',
    title: 'Правый верхний угол',
    subtitle: 'Компактная полоска в углу',
    icon: Monitor,
  },
  {
    id: 'side-panel',
    title: 'Боковая панель справа',
    subtitle: 'Развёрнутый терминал справа',
    icon: PanelRight,
  },
];

export function SettingsDrawer({
  open,
  isDesktop,
  preset,
  opacity,
  soundEnabled,
  autostart,
  demoRunning,
  pairing,
  webPush,
  onClose,
  onChangePreset,
  onChangeOpacity,
  onToggleSound,
  onToggleAutostart,
  onToggleDemo,
  onSavePublicUrl,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<'controls' | 'iphone'>('controls');
  const [publicUrlInput, setPublicUrlInput] = useState(pairing?.publicUrl ?? '');
  const [savingUrl, setSavingUrl] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!open) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard denials
    }
  };

  const handleSavePublicUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUrl(true);
    try {
      await onSavePublicUrl(publicUrlInput.trim() || null);
    } finally {
      setSavingUrl(false);
    }
  };

  const sampleCurl = `curl -X POST "${pairing?.scriptableConfig.serverUrl ?? 'http://127.0.0.1:4789'}/api/projects/my-task/stage" \\\n  -H "Authorization: Bearer ${pairing?.token ?? '<TOKEN>'}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"projectName":"Мой проект","agent":"Claude Code","title":"Сборка API","status":"working","progress":45,"etaSeconds":90,"lastAction":"Компиляция маршрутов…"}'`;

  return (
    <div
      className="no-drag fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{
        backgroundColor: '#0B0C0F',
        border: '1px solid rgba(255, 255, 255, 0.09)',
        overscrollBehavior: 'contain',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Настройки AI Pulse и подключение iPhone"
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between px-3.5 py-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('controls')}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium transition-[background-color,color] duration-150"
            style={{
              backgroundColor: tab === 'controls' ? 'var(--bg-elevated)' : 'transparent',
              color: tab === 'controls' ? 'var(--accent-primary)' : 'var(--text-muted)',
              border: tab === 'controls' ? '1px solid var(--border-strong)' : '1px solid transparent',
            }}
          >
            <SlidersHorizontal size={13.5} strokeWidth={1.8} aria-hidden="true" />
            Настройки
          </button>
          <button
            type="button"
            onClick={() => {
              setPublicUrlInput(pairing?.publicUrl ?? '');
              setTab('iphone');
            }}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium transition-[background-color,color] duration-150"
            style={{
              backgroundColor: tab === 'iphone' ? 'var(--bg-elevated)' : 'transparent',
              color: tab === 'iphone' ? 'var(--accent-primary)' : 'var(--text-muted)',
              border: tab === 'iphone' ? '1px solid var(--border-strong)' : '1px solid transparent',
            }}
          >
            <QrCode size={13.5} strokeWidth={1.8} aria-hidden="true" />
            iPhone и QR
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть настройки"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[7px] transition-[background-color] duration-150 hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="pulse-scroll flex-1 space-y-4 overflow-y-auto p-3.5">
        {tab === 'controls' ? (
          <>
            {/* Demo Simulator */}
            <section
              className="rounded-[10px] p-3"
              style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Демо-симулятор
                  </h2>
                  <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    Запускает 3 параллельных проекта с тикающим ETA, сменой этапов и запросом подтверждения.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onToggleDemo()}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[7px] px-3 text-[12px] font-semibold transition-[background-color] duration-150"
                  style={{
                    backgroundColor: demoRunning ? 'var(--status-error-soft)' : 'var(--accent-primary)',
                    color: demoRunning ? 'var(--status-error)' : '#0B0E11',
                  }}
                >
                  {demoRunning ? (
                    <>
                      <Square size={12} strokeWidth={2.3} aria-hidden="true" />
                      Стоп
                    </>
                  ) : (
                    <>
                      <Play size={12} strokeWidth={2.3} aria-hidden="true" />
                      Запустить
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* 3 Desktop Overlay Presets */}
            {isDesktop && (
              <section
                className="rounded-[10px] p-3"
                style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Расположение оверлея на ПК
                  </h2>
                  <span className="mono-num text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                    Ctrl+Shift+A
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {PRESETS.map((item) => {
                    const Icon = item.icon;
                    const active = preset === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangePreset(item.id)}
                        className="flex cursor-pointer items-center gap-2.5 rounded-[8px] px-3 py-2 text-left transition-[background-color,border-color] duration-150 hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: active ? 'var(--accent-primary-soft)' : 'var(--bg-elevated)',
                          border: `1px solid ${active ? 'rgba(247, 166, 0, 0.45)' : 'var(--border-subtle)'}`,
                        }}
                      >
                        <Icon
                          size={16}
                          strokeWidth={1.8}
                          aria-hidden="true"
                          style={{ color: active ? 'var(--accent-primary)' : 'var(--text-muted)' }}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-[12.5px] font-medium"
                            style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                          >
                            {item.title}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {item.subtitle}
                          </div>
                        </div>
                        {active && (
                          <Check size={14} strokeWidth={2.4} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Opacity slider */}
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                  <div className="mb-1.5 flex items-center justify-between text-[12px]">
                    <label htmlFor="overlay-opacity" style={{ color: 'var(--text-secondary)' }}>
                      Прозрачность окна
                    </label>
                    <span className="mono-num font-semibold" style={{ color: 'var(--accent-primary)' }}>
                      {Math.round(opacity * 100)}%
                    </span>
                  </div>
                  <input
                    id="overlay-opacity"
                    type="range"
                    min={0.6}
                    max={1}
                    step={0.02}
                    value={opacity}
                    onChange={(e) => onChangeOpacity(Number(e.target.value))}
                    className="h-1.5 w-full cursor-pointer accent-[#F7A600]"
                  />
                </div>

                {/* Sound + Autostart toggles */}
                <div className="mt-3 space-y-2 pt-3" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                  <button
                    type="button"
                    onClick={() => onToggleSound(!soundEnabled)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[7px] px-2.5 py-2 text-[12px] transition-[background-color] duration-150 hover:bg-[var(--bg-hover)]"
                    style={{ backgroundColor: 'var(--bg-elevated)' }}
                  >
                    <span className="inline-flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                      {soundEnabled ? (
                        <Volume2 size={14} strokeWidth={1.8} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
                      ) : (
                        <VolumeX size={14} strokeWidth={1.8} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                      )}
                      Мягкий звук при завершении и запросе ответа
                    </span>
                    <span
                      className="mono-num text-[11px] font-semibold"
                      style={{ color: soundEnabled ? 'var(--status-done)' : 'var(--text-muted)' }}
                    >
                      {soundEnabled ? 'ВКЛ' : 'ВЫКЛ'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleAutostart(!autostart)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[7px] px-2.5 py-2 text-[12px] transition-[background-color] duration-150 hover:bg-[var(--bg-hover)]"
                    style={{ backgroundColor: 'var(--bg-elevated)' }}
                  >
                    <span style={{ color: 'var(--text-primary)' }}>Автозапуск вместе с Windows</span>
                    <span
                      className="mono-num text-[11px] font-semibold"
                      style={{ color: autostart ? 'var(--status-done)' : 'var(--text-muted)' }}
                    >
                      {autostart ? 'ВКЛ' : 'ВЫКЛ'}
                    </span>
                  </button>
                </div>
              </section>
            )}

            {/* Web Push section (available on PWA / browser) */}
            {!isDesktop && (
              <section
                className="rounded-[10px] p-3"
                style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Web Push для iPhone
                    </h2>
                    <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      Уведомления о завершении, ошибках и запросах подтверждения.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={webPush.busy}
                    onClick={() => void webPush.toggleSubscription()}
                    className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold transition-[background-color] duration-150"
                    style={{
                      backgroundColor: webPush.subscribed ? 'var(--bg-elevated)' : 'var(--accent-primary)',
                      color: webPush.subscribed ? 'var(--text-primary)' : '#0B0E11',
                      border: webPush.subscribed ? '1px solid var(--border-strong)' : 'none',
                    }}
                  >
                    {webPush.subscribed ? (
                      <>
                        <BellOff size={13.5} strokeWidth={1.9} aria-hidden="true" />
                        Отключить
                      </>
                    ) : (
                      <>
                        <Bell size={13.5} strokeWidth={1.9} aria-hidden="true" />
                        Включить
                      </>
                    )}
                  </button>
                </div>
                {webPush.subscribed && (
                  <button
                    type="button"
                    disabled={webPush.busy}
                    onClick={() => void webPush.sendTestPush()}
                    className="mt-2.5 h-8 w-full cursor-pointer rounded-[7px] text-[12px] font-medium transition-[background-color] duration-150 hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Отправить тестовое уведомление
                  </button>
                )}
                {webPush.statusMessage && (
                  <p className="mt-2 text-[11.5px]" style={{ color: 'var(--text-secondary)' }} aria-live="polite">
                    {webPush.statusMessage}
                  </p>
                )}
              </section>
            )}
          </>
        ) : (
          <>
            {/* QR Pairing Card */}
            <section
              className="rounded-[10px] p-3.5"
              style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
            >
              <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                Подключение iPhone по QR-коду
              </h2>
              <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                Отсканируйте камерой iPhone в одной Wi-Fi сети или через Tailscale / Cloudflare Tunnel — токен подставится автоматически.
              </p>

              {pairing ? (
                <div className="mt-3 flex flex-col items-center gap-3">
                  <div
                    className="overflow-hidden rounded-[10px] p-2"
                    style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-strong)' }}
                  >
                    <img
                      src={pairing.qrDataUrl}
                      alt="QR-код подключения AI Pulse для iPhone"
                      width={184}
                      height={184}
                      className="block rounded-[6px]"
                    />
                  </div>

                  <div className="w-full space-y-2 text-[11.5px]">
                    <div
                      className="flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-2"
                      style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)' }}
                    >
                      <span className="mono-num truncate" style={{ color: 'var(--text-secondary)' }}>
                        {pairing.activeUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText('url', pairing.activeUrl)}
                        aria-label="Скопировать ссылку подключения"
                        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[5px] hover:bg-[var(--bg-hover)]"
                        style={{ color: copiedKey === 'url' ? 'var(--status-done)' : 'var(--accent-primary)' }}
                      >
                        {copiedKey === 'url' ? <Check size={14} aria-hidden="true" /> : <Copy size={13.5} aria-hidden="true" />}
                      </button>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-2"
                      style={{ backgroundColor: 'var(--bg-canvas)', border: '1px solid var(--border-subtle)' }}
                    >
                      <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                        Токен:{' '}
                        <code className="mono-num" style={{ color: 'var(--text-primary)' }}>
                          {pairing.token}
                        </code>
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText('token', pairing.token)}
                        aria-label="Скопировать токен авторизации"
                        className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[5px] hover:bg-[var(--bg-hover)]"
                        style={{ color: copiedKey === 'token' ? 'var(--status-done)' : 'var(--accent-primary)' }}
                      >
                        {copiedKey === 'token' ? <Check size={14} aria-hidden="true" /> : <Copy size={13.5} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Загрузка данных сопряжения…
                </p>
              )}
            </section>

            {/* External Tunnel URL (Tailscale / Cloudflare) */}
            <section
              className="rounded-[10px] p-3"
              style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
            >
              <form onSubmit={handleSavePublicUrl} className="space-y-2">
                <label
                  htmlFor="public-tunnel-url"
                  className="flex items-center gap-1.5 text-[12.5px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Globe size={14} strokeWidth={1.8} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
                  Внешний URL (Tailscale / Cloudflare)
                </label>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Оставьте пустым для локального Wi-Fi ({pairing?.lanIp ?? 'LAN'}) или укажите URL туннеля — QR обновится мгновенно.
                </p>
                <div className="flex gap-1.5">
                  <input
                    id="public-tunnel-url"
                    name="publicUrl"
                    type="url"
                    spellCheck={false}
                    autoComplete="off"
                    value={publicUrlInput}
                    onChange={(e) => setPublicUrlInput(e.target.value)}
                    placeholder="https://ai-pulse.your-tailnet.ts.net…"
                    className="h-8 min-w-0 flex-1 rounded-[7px] px-2.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={savingUrl}
                    className="h-8 shrink-0 cursor-pointer rounded-[7px] px-3 text-[12px] font-semibold"
                    style={{ backgroundColor: 'var(--accent-primary)', color: '#0B0E11' }}
                  >
                    {savingUrl ? 'Сохранение…' : 'Применить'}
                  </button>
                </div>
              </form>
            </section>

            {/* Quick Universal API Snippet */}
            <section
              className="rounded-[10px] p-3"
              style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
            >
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Универсальный API (curl)
                </h2>
                <button
                  type="button"
                  onClick={() => void copyText('curl', sampleCurl)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[6px] px-2 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: copiedKey === 'curl' ? 'var(--status-done)' : 'var(--accent-primary)',
                  }}
                >
                  {copiedKey === 'curl' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                  {copiedKey === 'curl' ? 'Скопировано' : 'Копировать'}
                </button>
              </div>
              <pre
                className="mono-num pulse-scroll overflow-x-auto rounded-[7px] p-2.5 text-[10.5px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {sampleCurl}
              </pre>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
