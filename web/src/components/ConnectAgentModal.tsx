import { useState } from 'react';
import { Check, Copy, KeyRound, Play, RefreshCw, Server, Terminal, X } from 'lucide-react';

interface ConnectAgentModalProps {
  open: boolean;
  roomKey: string;
  customServerUrl: string;
  customServerToken: string;
  customConnected: boolean;
  onClose: () => void;
  onRegenerateKey: () => void;
  onTriggerTestTask: (agent: string, title: string) => void;
  onConnectCustomServer: (url: string, token: string) => void;
  onDisconnectCustomServer: () => void;
}

type GuideTab = 'claude' | 'cursor' | 'antigravity' | 'server';

export function ConnectAgentModal({
  open,
  roomKey,
  customServerUrl,
  customServerToken,
  customConnected,
  onClose,
  onRegenerateKey,
  onTriggerTestTask,
  onConnectCustomServer,
  onDisconnectCustomServer,
}: ConnectAgentModalProps) {
  const [tab, setTab] = useState<GuideTab>('claude');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState(customServerUrl);
  const [tokenInput, setTokenInput] = useState(customServerToken);

  if (!open) return null;

  const activeEndpoint = customServerUrl ? customServerUrl.replace(/\/+$/, '') : 'http://127.0.0.1:4789';
  const activeAuth = customServerToken || roomKey;

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const claudeSnippet = `curl -X POST "${activeEndpoint}/api/projects/claude-task/stage" \\\n  -H "Authorization: Bearer ${activeAuth}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"projectName":"Рефакторинг модуля","agent":"Claude Code","stageId":"step-1","title":"Сборка и тесты","status":"working","progress":45,"etaSeconds":60,"lastAction":"Проверка типов TypeScript…"}'`;

  const cursorSnippet = `// Отправка статуса из Cursor / Node.js / любого скрипта\nawait fetch("${activeEndpoint}/api/projects/my-script/stage", {\n  method: "POST",\n  headers: {\n    "Authorization": "Bearer ${activeAuth}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify({\n    projectName: "Сборка проекта",\n    agent: "Cursor Agent",\n    stageId: "build",\n    title: "Компиляция бандла",\n    status: "working",\n    progress: 70,\n    etaSeconds: 35,\n    lastAction: "Оптимизация ассетов…",\n  }),\n});`;

  const antigravityGuide = `# 1. Запустите локальный AI Pulse Core на своём ПК (порт 4789)\n#    Он автоматически подхватит все активные чаты Antigravity\n#    и распарсит реальные чекпоинты из ConversationService.\n\n# 2. Вставьте ваш адрес (http://127.0.0.1:4789 или Tailscale URL)\n#    и токен во вкладке «Мой сервер» справа — браузер сразу\n#    переключится на ваши живые задачи Antigravity.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(5, 6, 8, 0.78)', backdropFilter: 'blur(6px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Подключение нейросетей к AI Pulse"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-[20px]"
        style={{
          backgroundColor: '#111216',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          overscrollBehavior: 'contain',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4"
          style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.07)' }}
        >
          <div>
            <h2 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Подключить нейросети
            </h2>
            <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              У вас отдельная изолированная сессия — другие пользователи не видят ваши задачи.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно подключения"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] transition-[background-color] duration-150 hover:bg-[rgba(255,255,255,0.08)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="pulse-scroll flex-1 space-y-5 overflow-y-auto p-5">
          {/* Personal API Key Card */}
          <section
            className="rounded-[14px] p-3.5"
            style={{ backgroundColor: '#0B0C0F', border: '1px solid rgba(255, 255, 255, 0.07)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                <KeyRound size={13.5} strokeWidth={1.9} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                Ваш личный ключ комнаты
              </span>
              <button
                type="button"
                onClick={onRegenerateKey}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11.5px] font-medium transition-[background-color] duration-150 hover:bg-[rgba(255,255,255,0.06)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <RefreshCw size={12} aria-hidden="true" />
                Сменить ключ
              </button>
            </div>

            <div className="mt-2 flex items-center gap-2">
              <code
                className="mono-num min-w-0 flex-1 truncate rounded-[8px] px-3 py-2 text-[12.5px]"
                style={{ backgroundColor: '#15171D', color: 'var(--text-primary)' }}
              >
                {roomKey}
              </code>
              <button
                type="button"
                onClick={() => void copyText('room-key', roomKey)}
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold"
                style={{
                  backgroundColor: copiedId === 'room-key' ? 'var(--status-done-soft)' : 'var(--accent-primary)',
                  color: copiedId === 'room-key' ? 'var(--status-done)' : '#090A0C',
                }}
              >
                {copiedId === 'room-key' ? <Check size={13.5} aria-hidden="true" /> : <Copy size={13.5} aria-hidden="true" />}
                {copiedId === 'room-key' ? 'Скопировано' : 'Копировать'}
              </button>
            </div>
          </section>

          {/* Guide Tabs */}
          <div
            className="grid grid-cols-4 gap-1 rounded-[11px] p-1"
            style={{ backgroundColor: '#0B0C0F', border: '1px solid rgba(255, 255, 255, 0.06)' }}
            role="tablist"
            aria-label="Способы подключения"
          >
            {(
              [
                { id: 'claude', label: 'Claude Code' },
                { id: 'cursor', label: 'Cursor / JS' },
                { id: 'antigravity', label: 'Antigravity' },
                { id: 'server', label: 'Мой сервер' },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className="h-8 cursor-pointer rounded-[8px] text-[12px] font-medium transition-[background-color,color] duration-150"
                  style={{
                    backgroundColor: active ? '#1D2028' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {tab === 'claude' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                  <Terminal size={14} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                  Команда отправки этапа (curl)
                </span>
                <button
                  type="button"
                  onClick={() => void copyText('claude', claudeSnippet)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] px-2.5 text-[11.5px] font-medium hover:bg-[rgba(255,255,255,0.08)]"
                  style={{ backgroundColor: '#191C24', color: copiedId === 'claude' ? 'var(--status-done)' : 'var(--accent-primary)' }}
                >
                  {copiedId === 'claude' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                  {copiedId === 'claude' ? 'Скопировано' : 'Копировать'}
                </button>
              </div>
              <pre
                className="mono-num pulse-scroll overflow-x-auto rounded-[11px] p-3.5 text-[11.5px] leading-relaxed"
                style={{ backgroundColor: '#0B0C0F', border: '1px solid rgba(255, 255, 255, 0.06)', color: 'var(--text-secondary)' }}
              >
                {claudeSnippet}
              </pre>
              <button
                type="button"
                onClick={() => {
                  onTriggerTestTask('Claude Code', 'Рефакторинг модуля авторизации');
                  onClose();
                }}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] text-[13px] font-semibold"
                style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
              >
                <Play size={13} strokeWidth={2.5} aria-hidden="true" />
                Отправить тестовую задачу Claude Code прямо сейчас
              </button>
            </div>
          )}

          {tab === 'cursor' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium" style={{ color: 'var(--text-primary)' }}>
                  JS / Node.js / Cursor Hook
                </span>
                <button
                  type="button"
                  onClick={() => void copyText('cursor', cursorSnippet)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] px-2.5 text-[11.5px] font-medium hover:bg-[rgba(255,255,255,0.08)]"
                  style={{ backgroundColor: '#191C24', color: copiedId === 'cursor' ? 'var(--status-done)' : 'var(--accent-primary)' }}
                >
                  {copiedId === 'cursor' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                  {copiedId === 'cursor' ? 'Скопировано' : 'Копировать'}
                </button>
              </div>
              <pre
                className="mono-num pulse-scroll overflow-x-auto rounded-[11px] p-3.5 text-[11.5px] leading-relaxed"
                style={{ backgroundColor: '#0B0C0F', border: '1px solid rgba(255, 255, 255, 0.06)', color: 'var(--text-secondary)' }}
              >
                {cursorSnippet}
              </pre>
              <button
                type="button"
                onClick={() => {
                  onTriggerTestTask('Cursor Agent', 'Сборка фронтенда и оптимизация');
                  onClose();
                }}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] text-[13px] font-semibold"
                style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
              >
                <Play size={13} strokeWidth={2.5} aria-hidden="true" />
                Проверить с тестовой задачей Cursor
              </button>
            </div>
          )}

          {tab === 'antigravity' && (
            <div className="space-y-3">
              <pre
                className="mono-num pulse-scroll overflow-x-auto rounded-[11px] p-3.5 text-[11.5px] leading-relaxed"
                style={{ backgroundColor: '#0B0C0F', border: '1px solid rgba(255, 255, 255, 0.06)', color: 'var(--text-secondary)' }}
              >
                {antigravityGuide}
              </pre>
              <button
                type="button"
                onClick={() => {
                  onTriggerTestTask('Antigravity · Gemini Pro', 'Интеграция новой дизайн-системы');
                  onClose();
                }}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] text-[13px] font-semibold"
                style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
              >
                <Play size={13} strokeWidth={2.5} aria-hidden="true" />
                Сымитировать задачу Antigravity
              </button>
            </div>
          )}

          {tab === 'server' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (urlInput.trim()) {
                  onConnectCustomServer(urlInput.trim(), tokenInput.trim());
                  onClose();
                }
              }}
              className="space-y-3"
            >
              <div className="flex items-center gap-2 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                <Server size={14} style={{ color: 'var(--accent-primary)' }} aria-hidden="true" />
                <span>Подключите свой локальный или удалённый AI Pulse Core (WebSocket Live)</span>
              </div>

              <div>
                <label htmlFor="custom-srv-url" className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Адрес сервера (например, http://127.0.0.1:4789 или https://ваш-пк.ts.net)
                </label>
                <input
                  id="custom-srv-url"
                  name="serverUrl"
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://my-pc.tailXXXX.ts.net…"
                  className="mono-num mt-1.5 h-10 w-full rounded-[9px] px-3 text-[12.5px]"
                  style={{
                    backgroundColor: '#0B0C0F',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label htmlFor="custom-srv-token" className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Токен доступа
                </label>
                <input
                  id="custom-srv-token"
                  name="serverToken"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Ваш токен из AI Pulse Core…"
                  className="mono-num mt-1.5 h-10 w-full rounded-[9px] px-3 text-[12.5px]"
                  style={{
                    backgroundColor: '#0B0C0F',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="h-10 flex-1 cursor-pointer rounded-[10px] text-[13px] font-semibold"
                  style={{ backgroundColor: 'var(--accent-primary)', color: '#090A0C' }}
                >
                  Подключить свой сервер
                </button>
                {customConnected && (
                  <button
                    type="button"
                    onClick={() => {
                      onDisconnectCustomServer();
                      setUrlInput('');
                      setTokenInput('');
                    }}
                    className="h-10 cursor-pointer rounded-[10px] px-3.5 text-[12.5px] font-medium"
                    style={{ backgroundColor: 'var(--status-error-soft)', color: 'var(--status-error)' }}
                  >
                    Отключить
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
