export type ProviderId = 'claude' | 'gemini' | 'codex' | 'antigravity' | 'chatgpt' | 'grok';

export interface ProviderPcConnection {
  methodBadge: string;
  pcAppTitle: string;
  pcRequirement: string;
  installCmd: string;
  configTitle: string;
  configDescription: string;
  configFileLabel: string;
  supportsOneClickHook?: boolean;
  buildConfigSnippet: (endpointBase: string, token: string) => string;
  buildPcScript: (endpointBase: string, token: string) => string;
}

export interface ProviderTheme {
  id: ProviderId;
  name: string;
  vendor: string;
  role: string;
  tagline: string;
  defaultModel: string;
  apiKeyLabel: string;
  apiKeyPlaceholder: string;
  apiKeyUrl: string;
  pcConnection: ProviderPcConnection;
  // Color architecture
  canvas: string;
  surface: string;
  elevated: string;
  card: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
  onAccent: string;
  secondaryPillBg: string;
  secondaryPillText: string;
}

export const PROVIDERS: Record<ProviderId, ProviderTheme> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    vendor: 'Anthropic',
    role: 'Claude Code CLI · Хуки на ПК',
    tagline: 'Авто-хуки ~/.claude/settings.json, локальный claude -p на ПК и Messages API',
    defaultModel: 'claude-3-5-sonnet-latest',
    apiKeyLabel: 'Anthropic API Key',
    apiKeyPlaceholder: 'sk-ant-api03-…',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    pcConnection: {
      methodBadge: 'Claude Code Hooks · ~/.claude/settings.json',
      pcAppTitle: 'Claude Code CLI на вашем ПК',
      pcRequirement:
        'Клиент устанавливает Claude Code на ПК. Хук Stop автоматически шлёт завершение задач и ответы в AI Pulse и на телефон.',
      installCmd: 'npm install -g @anthropic-ai/claude-code && claude',
      configTitle: 'Конфиг хука Claude Code (~/.claude/settings.json)',
      configDescription:
        'Добавьте этот блок в ~/.claude/settings.json на ПК — или нажмите «Скачать .ps1 для ПК», чтобы настроить в 1 клик.',
      configFileLabel: '~/.claude/settings.json',
      supportsOneClickHook: true,
      buildConfigSnippet: (base, token) => `{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "curl -sS -X POST \\"${base}/api/projects/claude-pc/stage\\" -H \\"Authorization: Bearer ${token}\\" -H \\"Content-Type: application/json\\" -d '{\\"projectName\\":\\"Claude Code (ПК)\\",\\"agent\\":\\"Claude Code\\",\\"stageId\\":\\"done\\",\\"title\\":\\"Ответ готов\\",\\"status\\":\\"done\\",\\"progress\\":100,\\"lastAction\\":\\"Claude Code завершил задачу на ПК\\"}'"
          }
        ]
      }
    ]
  }
}`,
      buildPcScript: (base, token) => `# AI Pulse — Автонастройка Claude Code на ПК (Windows PowerShell)
$ErrorActionPreference = "Stop"
if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
  Write-Host "Устанавливаю Claude Code CLI..." -ForegroundColor Yellow
  npm install -g @anthropic-ai/claude-code
}
$dir = Join-Path $HOME ".claude"
New-Item -Path $dir -ItemType Directory -Force | Out-Null
$cfgPath = Join-Path $dir "settings.json"
$cfg = if (Test-Path $cfgPath) { Get-Content $cfgPath -Raw | ConvertFrom-Json } else { [PSCustomObject]@{} }
$cmd = 'curl -sS -X POST "${base}/api/projects/claude-pc/stage" -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" -d "{\\"projectName\\":\\"Claude Code (ПК)\\",\\"agent\\":\\"Claude Code\\",\\"stageId\\":\\"done\\",\\"title\\":\\"Ответ готов\\",\\"status\\":\\"done\\",\\"progress\\":100}"'
$cfg | Add-Member -NotePropertyName "hooks" -NotePropertyValue @{ Stop = @(@{ hooks = @(@{ type = "command"; command = $cmd }) }) } -Force
$cfg | ConvertTo-Json -Depth 8 | Set-Content -Path $cfgPath -Encoding UTF8
Write-Host "Готово! Claude Code на ПК подключён к AI Pulse." -ForegroundColor Green
`,
    },
    canvas: '#0E0B0A',
    surface: '#15110F',
    elevated: '#1D1714',
    card: '#161210',
    accent: '#E87042',
    accentSoft: 'rgba(232, 112, 66, 0.16)',
    accentBorder: 'rgba(232, 112, 66, 0.38)',
    onAccent: '#0E0B0A',
    secondaryPillBg: 'rgba(232, 112, 66, 0.12)',
    secondaryPillText: '#F49672',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    vendor: 'Google',
    role: 'Gemini CLI · Google OAuth на ПК',
    tagline: 'Локальный @google/gemini-cli с входом через Google-аккаунт без платного API',
    defaultModel: 'gemini-2.5-flash',
    apiKeyLabel: 'Google AI Studio API Key',
    apiKeyPlaceholder: 'AIzaSy…',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    pcConnection: {
      methodBadge: 'Gemini CLI Wrapper · Google OAuth на ПК',
      pcAppTitle: 'Google Gemini CLI на вашем ПК',
      pcRequirement:
        'Установите официальный @google/gemini-cli на ПК и войдите в Google-аккаунт. AI Pulse подхватывает локальный gemini -p напрямую с ПК.',
      installCmd: 'npm install -g @google/gemini-cli && gemini',
      configTitle: 'Локальная команда-обёртка Gemini на ПК (PowerShell)',
      configDescription:
        'Выполните эту функцию на ПК или скачайте .ps1 — любой запуск `gemini-pulse "задача"` будет рисовать чекпоинты и слать пуш на телефон.',
      configFileLabel: 'gemini-pulse.ps1',
      buildConfigSnippet: (base, token) => `function gemini-pulse([string]$Task) {
  $h = @{ Authorization = "Bearer ${token}"; "Content-Type" = "application/json" }
  Invoke-RestMethod -Method Post "${base}/api/projects/gemini-pc/stage" -Headers $h -Body (@{
    projectName=$Task; agent="Gemini CLI (ПК)"; stageId="run"; title="Запрос в Gemini CLI"; status="working"; progress=45
  } | ConvertTo-Json)
  $out = gemini -p $Task | Out-String
  Invoke-RestMethod -Method Post "${base}/api/projects/gemini-pc/stage" -Headers $h -Body (@{
    projectName=$Task; agent="Gemini CLI (ПК)"; stageId="done"; title="Ответ получен"; status="done"; progress=100; lastAction=$out.Substring(0,[Math]::Min(120,$out.Length))
  } | ConvertTo-Json)
  $out
}`,
      buildPcScript: (base, token) => `# AI Pulse — Автонастройка Google Gemini CLI на ПК
$ErrorActionPreference = "Stop"
if (-not (Get-Command gemini -ErrorAction SilentlyContinue)) {
  Write-Host "Устанавливаю Google Gemini CLI..." -ForegroundColor Green
  npm install -g @google/gemini-cli
}
Write-Host "Войдите в Google-аккаунт в Gemini CLI (или укажите GEMINI_API_KEY)." -ForegroundColor Cyan
Write-Host "Сервер AI Pulse: ${base} | Токен: ${token}" -ForegroundColor Gray
gemini --version
`,
    },
    canvas: '#080D0B',
    surface: '#0E1512',
    elevated: '#141F1A',
    card: '#101814',
    accent: '#10B981',
    accentSoft: 'rgba(16, 185, 129, 0.16)',
    accentBorder: 'rgba(16, 185, 129, 0.38)',
    onAccent: '#05140E',
    secondaryPillBg: 'rgba(16, 185, 129, 0.12)',
    secondaryPillText: '#34D399',
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    vendor: 'OpenAI',
    role: 'Codex CLI · config.toml на ПК',
    tagline: 'Автономный кодинг в терминале ПК с нативным notify-хуком в ~/.codex/config.toml',
    defaultModel: 'gpt-4.1',
    apiKeyLabel: 'OpenAI API Key (Codex)',
    apiKeyPlaceholder: 'sk-proj-…',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    pcConnection: {
      methodBadge: 'Codex CLI Notify · ~/.codex/config.toml',
      pcAppTitle: 'OpenAI Codex CLI на вашем ПК',
      pcRequirement:
        'Клиент ставит официальный @openai/codex на ПК и добавляет строку notify в ~/.codex/config.toml — каждый завершённый прогон Codex сам шлёт уведомление.',
      installCmd: 'npm install -g @openai/codex && codex login',
      configTitle: 'Настройка ~/.codex/config.toml на ПК',
      configDescription:
        'Codex умеет нативно вызывать внешнюю команду при завершении задачи через параметр notify.',
      configFileLabel: '~/.codex/config.toml',
      supportsOneClickHook: true,
      buildConfigSnippet: (base, token) => `# Добавьте в ~/.codex/config.toml на вашем ПК
notify = [
  "curl", "-sS", "-X", "POST",
  "${base}/api/projects/codex-pc/stage",
  "-H", "Authorization: Bearer ${token}",
  "-H", "Content-Type: application/json",
  "-d", "{\\"projectName\\":\\"Codex CLI (ПК)\\",\\"agent\\":\\"OpenAI Codex\\",\\"stageId\\":\\"done\\",\\"title\\":\\"Код готов\\",\\"status\\":\\"done\\",\\"progress\\":100}"
]`,
      buildPcScript: (base, token) => `# AI Pulse — Автонастройка OpenAI Codex CLI на ПК
$ErrorActionPreference = "Stop"
if (-not (Get-Command codex -ErrorAction SilentlyContinue)) {
  Write-Host "Устанавливаю OpenAI Codex CLI..." -ForegroundColor White
  npm install -g @openai/codex
}
$dir = Join-Path $HOME ".codex"
New-Item -Path $dir -ItemType Directory -Force | Out-Null
$cfg = Join-Path $dir "config.toml"
$line = 'notify = ["curl", "-sS", "-X", "POST", "${base}/api/projects/codex-pc/stage", "-H", "Authorization: Bearer ${token}", "-H", "Content-Type: application/json", "-d", "{\\"projectName\\":\\"Codex CLI (ПК)\\",\\"agent\\":\\"Codex\\",\\"stageId\\":\\"done\\",\\"title\\":\\"Задача завершена\\",\\"status\\":\\"done\\",\\"progress\\":100}"]'
Add-Content -Path $cfg -Value ("\`n# AI Pulse Hook\`n" + $line) -Encoding UTF8
Write-Host "Готово! Codex CLI на ПК подключён к AI Pulse." -ForegroundColor Green
`,
    },
    canvas: '#040405',
    surface: '#0A0A0C',
    elevated: '#121317',
    card: '#0C0C0F',
    accent: '#D4D4D8',
    accentSoft: 'rgba(212, 212, 216, 0.12)',
    accentBorder: 'rgba(212, 212, 216, 0.32)',
    onAccent: '#050506',
    secondaryPillBg: 'rgba(255, 255, 255, 0.08)',
    secondaryPillText: '#E4E4E7',
  },
  antigravity: {
    id: 'antigravity',
    name: 'AntiGravity',
    vendor: 'Google DeepMind',
    role: 'Antigravity IDE · Language Server',
    tagline: 'Нативный авто-подхват всех чатов, шагов и ответов прямо с вашего ПК без API-ключей',
    defaultModel: 'pro',
    apiKeyLabel: 'Токен локального сервера AI Pulse Core',
    apiKeyPlaceholder: 'Токен из AI Pulse Core на ПК…',
    apiKeyUrl: '',
    pcConnection: {
      methodBadge: 'Native ConversationService · Авто-подхват ПК',
      pcAppTitle: 'Antigravity IDE + AI Pulse Core на ПК',
      pcRequirement:
        'Запустите Antigravity IDE и локальный AI Pulse Core на ПК — он сам подключается к Language Server, читает все чекпоинты и память чатов без ключей.',
      installCmd: 'cd ai-pulse && npm run start:core',
      configTitle: 'Как подключить ПК с Antigravity к телефону',
      configDescription:
        'Откройте AI Pulse Core на ПК, скопируйте HTTPS-адрес Tailscale (или локальный Wi-Fi IP) и токен доступа в форму ниже.',
      configFileLabel: 'AI Pulse Core (порт 4789)',
      buildConfigSnippet: (base, token) => `# Проверка живого подключения Antigravity Language Server на ПК:
curl -sS "${base}/api/health" -H "Authorization: Bearer ${token}"

# Список всех активных чатов с полной памятью:
curl -sS "${base}/api/chats" -H "Authorization: Bearer ${token}"`,
      buildPcScript: (base, token) => `# AI Pulse — Проверка Antigravity Core на ПК
Invoke-RestMethod "${base}/api/health" -Headers @{ Authorization = "Bearer ${token}" } | ConvertTo-Json
`,
    },
    canvas: '#0A0B0E',
    surface: '#111318',
    elevated: '#181B22',
    card: '#13151B',
    accent: '#F7A600',
    accentSoft: 'rgba(247, 166, 0, 0.16)',
    accentBorder: 'rgba(247, 166, 0, 0.38)',
    onAccent: '#090A0C',
    secondaryPillBg: 'rgba(247, 166, 0, 0.13)',
    secondaryPillText: '#FFB824',
  },
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    vendor: 'OpenAI',
    role: 'ChatGPT Desktop · Web-мост ПК',
    tagline: 'Контрастный бело-чёрный интерфейс для ChatGPT Desktop, chatgpt.com на ПК и GPT-4o API',
    defaultModel: 'gpt-4o-mini',
    apiKeyLabel: 'OpenAI API Key',
    apiKeyPlaceholder: 'sk-proj-…',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    pcConnection: {
      methodBadge: 'ChatGPT Desktop / Browser Bridge (chatgpt.com)',
      pcAppTitle: 'ChatGPT Desktop или chatgpt.com на ПК',
      pcRequirement:
        'Установите приложение ChatGPT на ПК (Windows/macOS) или подключите JS-мост в открытой вкладке chatgpt.com — он отслеживает генерацию и шлёт пуш при завершении ответа.',
      installCmd: 'winget install OpenAI.ChatGPT',
      configTitle: 'Мост для вкладки chatgpt.com на ПК (Console / Tampermonkey)',
      configDescription:
        'Вставьте скрипт в Tampermonkey для chatgpt.com на ПК — как только ChatGPT закончит печатать ответ, телефон получит уведомление.',
      configFileLabel: 'chatgpt-pulse-bridge.user.js',
      buildConfigSnippet: (base, token) => `// Вставьте в Tampermonkey для https://chatgpt.com/*
let wasStreaming = false;
setInterval(() => {
  const streaming = Boolean(document.querySelector('[data-testid="stop-button"]'));
  if (wasStreaming && !streaming) {
    fetch("${base}/api/projects/chatgpt-pc/stage", {
      method: "POST",
      headers: { "Authorization": "Bearer ${token}", "Content-Type": "application/json" },
      body: JSON.stringify({ projectName: document.title || "ChatGPT (ПК)", agent: "ChatGPT", stageId: "done", title: "Ответ готов", status: "done", progress: 100 })
    });
  }
  wasStreaming = streaming;
}, 1200);`,
      buildPcScript: (base, token) => `# AI Pulse — Установка ChatGPT Desktop на ПК
winget install OpenAI.ChatGPT --accept-package-agreements --accept-source-agreements
Write-Host "Для синхронизации вкладки chatgpt.com используйте сервер: ${base} | Токен: ${token}"
`,
    },
    canvas: '#060607',
    surface: '#0E0E10',
    elevated: '#18181B',
    card: '#111114',
    accent: '#FFFFFF',
    accentSoft: 'rgba(255, 255, 255, 0.14)',
    accentBorder: 'rgba(255, 255, 255, 0.34)',
    onAccent: '#060607',
    secondaryPillBg: 'rgba(255, 255, 255, 0.1)',
    secondaryPillText: '#F4F4F5',
  },
  grok: {
    id: 'grok',
    name: 'Grok',
    vendor: 'xAI',
    role: 'Grok 3 · xAI CLI и grok.com на ПК',
    tagline: 'Космическая инфраструктура для локального Grok CLI, grok.com на ПК и xAI API',
    defaultModel: 'grok-3-mini',
    apiKeyLabel: 'xAI Grok API Key',
    apiKeyPlaceholder: 'xai-…',
    apiKeyUrl: 'https://console.x.ai/',
    pcConnection: {
      methodBadge: 'xAI Grok CLI · grok.com Desktop Bridge',
      pcAppTitle: 'Grok CLI / grok.com на вашем ПК',
      pcRequirement:
        'Установите Grok CLI на ПК (или откройте grok.com / x.com/i/grok с мостом) и задайте XAI_API_KEY — задачи и ответы Grok 3 будут синхронизироваться в реальном времени.',
      installCmd: 'npm install -g @vibe-kit/grok-cli && grok',
      configTitle: 'Локальный коннектор xAI Grok на ПК (PowerShell)',
      configDescription:
        'Задайте XAI_API_KEY на ПК или запустите grok-pulse — каждый запрос к Grok 3 создаёт живую карточку чекпоинтов и пушит ответ в телефон.',
      configFileLabel: 'grok-pulse.ps1',
      buildConfigSnippet: (base, token) => `$env:XAI_API_KEY = "xai-ВАШ_КЛЮЧ"
function grok-pulse([string]$Prompt) {
  $h = @{ Authorization = "Bearer ${token}"; "Content-Type" = "application/json" }
  Invoke-RestMethod -Method Post "${base}/api/chat/create" -Headers $h -Body (@{
    provider="grok"; prompt=$Prompt; apiKey=$env:XAI_API_KEY; model="grok-3-mini"
  } | ConvertTo-Json)
}`,
      buildPcScript: (base, token) => `# AI Pulse — Автонастройка xAI Grok на ПК
$ErrorActionPreference = "Stop"
if (-not (Get-Command grok -ErrorAction SilentlyContinue)) {
  Write-Host "Устанавливаю Grok CLI..." -ForegroundColor Cyan
  npm install -g @vibe-kit/grok-cli
}
Write-Host "Grok готов на ПК. Подключение к AI Pulse: ${base} | Токен: ${token}" -ForegroundColor Green
`,
    },
    canvas: '#07090F',
    surface: '#0C101A',
    elevated: '#131A29',
    card: '#0F1420',
    accent: '#38BDF8',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    accentBorder: 'rgba(56, 189, 248, 0.38)',
    onAccent: '#060A12',
    secondaryPillBg: 'rgba(56, 189, 248, 0.13)',
    secondaryPillText: '#7DD3FC',
  },
};

export const PROVIDER_LIST: ProviderTheme[] = [
  PROVIDERS.claude,
  PROVIDERS.gemini,
  PROVIDERS.codex,
  PROVIDERS.antigravity,
  PROVIDERS.chatgpt,
  PROVIDERS.grok,
];

export function getProviderCssVars(theme: ProviderTheme): React.CSSProperties {
  return {
    ['--bg-canvas' as string]: theme.canvas,
    ['--bg-surface' as string]: theme.surface,
    ['--bg-elevated' as string]: theme.elevated,
    ['--card-bg' as string]: theme.card,
    ['--accent-primary' as string]: theme.accent,
    ['--accent-primary-soft' as string]: theme.accentSoft,
    ['--border-focus' as string]: theme.accent,
    ['--status-working' as string]: theme.accent,
    ['--status-working-soft' as string]: theme.accentSoft,
  };
}
