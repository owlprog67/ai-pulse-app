import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  shell,
  Tray,
} from 'electron';

type OverlayPreset = 'top-center' | 'top-right' | 'side-panel';
type OverlayMode = 'island' | 'compact' | 'expanded';

interface PersistedOverlaySettings {
  preset: OverlayPreset;
  mode: OverlayMode;
  opacity: number;
  soundEnabled: boolean;
  autostart: boolean;
  x?: number;
  y?: number;
}

const ISLAND_WIDTH = 264;
const ISLAND_HEIGHT = 40;
const COMPACT_WIDTH = 424;
const COMPACT_HEIGHT = 54;
const EXPANDED_WIDTH = 404;
const EXPANDED_HEIGHT = 584;
const SIDE_PANEL_WIDTH = 404;

const SERVER_PORT = Number(process.env.AI_PULSE_PORT ?? 4789);
const OVERLAY_URL = process.env.AI_PULSE_UI_URL ?? `http://127.0.0.1:${SERVER_PORT}/?mode=overlay`;
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const SETTINGS_PATH = path.join(ROOT_DIR, 'server', 'data', 'overlay-settings.json');
const LOG_PATH = path.join(ROOT_DIR, 'server', 'data', 'desktop.log');

let mainWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let savePosTimer: NodeJS.Timeout | null = null;
let ignoreMoveEventsUntil = 0;

let savedAnchor: {
  leftX: number;
  rightX: number;
  centerX: number;
  topY: number;
  bottomY: number;
  align: 'left' | 'center' | 'right';
} | null = null;

let settings: PersistedOverlaySettings = {
  preset: 'top-center',
  mode: 'expanded',
  opacity: 0.98,
  soundEnabled: true,
  autostart: false,
};

function logLine(msg: string): void {
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${msg}\n`, 'utf-8');
  } catch {
    // Ignore log errors
  }
}

function publicSettings() {
  return {
    preset: settings.preset,
    mode: settings.mode,
    opacity: settings.opacity,
    soundEnabled: settings.soundEnabled,
    autostart: settings.autostart,
  };
}

function loadSettings(): void {
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8')) as Partial<PersistedOverlaySettings>;
      settings = {
        preset: parsed.preset ?? 'top-center',
        mode: parsed.mode ?? 'expanded',
        opacity: typeof parsed.opacity === 'number' ? Math.max(0.6, Math.min(1, parsed.opacity)) : 0.98,
        soundEnabled: parsed.soundEnabled ?? true,
        autostart: checkAutostartExists(),
        x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? Math.round(parsed.x) : undefined,
        y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? Math.round(parsed.y) : undefined,
      };
      return;
    }
  } catch {
    // Fallback to defaults
  }
  settings.autostart = checkAutostartExists();
}

function saveSettings(): void {
  try {
    fs.mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true });
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2), 'utf-8');
  } catch {
    // Ignore transient write errors
  }
}

function getStartupShortcutPath(): string {
  const appData = process.env.APPDATA ?? path.join(app.getPath('home'), 'AppData', 'Roaming');
  return path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'AI Pulse.lnk');
}

function checkAutostartExists(): boolean {
  try {
    return fs.existsSync(getStartupShortcutPath());
  } catch {
    return false;
  }
}

function setWindowsAutostart(enabled: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const scriptPath = path.join(ROOT_DIR, 'scripts', 'register-autostart.ps1');
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath];
    if (!enabled) args.push('-Remove');

    execFile('powershell.exe', args, () => {
      const actual = checkAutostartExists();
      settings.autostart = actual;
      saveSettings();
      resolve(actual);
    });
  });
}

function clampToWorkArea(rect: Electron.Rectangle): Electron.Rectangle {
  const display = screen.getDisplayMatching(rect);
  const wa = display.workArea;
  const margin = 8;
  const w = Math.min(rect.width, wa.width - margin * 2);
  const h = Math.min(rect.height, wa.height - margin * 2);
  const x = Math.round(Math.max(wa.x + margin, Math.min(rect.x, wa.x + wa.width - w - margin)));
  const y = Math.round(Math.max(wa.y + margin, Math.min(rect.y, wa.y + wa.height - h - margin)));
  return { x, y, width: Math.round(w), height: Math.round(h) };
}

function computePresetBounds(preset: OverlayPreset, mode: OverlayMode): Electron.Rectangle {
  const display = mainWin ? screen.getDisplayMatching(mainWin.getBounds()) : screen.getPrimaryDisplay();
  const wa = display.workArea;

  if (mode === 'island') {
    const w = Math.min(ISLAND_WIDTH, wa.width - 24);
    const h = ISLAND_HEIGHT;
    if (preset === 'top-center') {
      return { x: Math.round(wa.x + (wa.width - w) / 2), y: wa.y + 10, width: w, height: h };
    }
    return { x: Math.round(wa.x + wa.width - w - 16), y: wa.y + 12, width: w, height: h };
  }

  if (mode === 'compact') {
    const w = Math.min(COMPACT_WIDTH, wa.width - 24);
    const h = COMPACT_HEIGHT;
    if (preset === 'top-center') {
      return { x: Math.round(wa.x + (wa.width - w) / 2), y: wa.y + 10, width: w, height: h };
    }
    return { x: Math.round(wa.x + wa.width - w - 16), y: wa.y + 12, width: w, height: h };
  }

  if (preset === 'side-panel') {
    const w = Math.min(SIDE_PANEL_WIDTH, wa.width - 24);
    const h = wa.height - 24;
    return { x: Math.round(wa.x + wa.width - w - 12), y: wa.y + 12, width: w, height: h };
  }

  const w = Math.min(EXPANDED_WIDTH, wa.width - 24);
  const h = Math.min(EXPANDED_HEIGHT, wa.height - 28);
  if (preset === 'top-center') {
    return { x: Math.round(wa.x + (wa.width - w) / 2), y: wa.y + 10, width: w, height: h };
  }
  return { x: Math.round(wa.x + wa.width - w - 16), y: wa.y + 12, width: w, height: h };
}

/**
 * Resizes and positions the window reliably without ever toggling setResizable()
 * (toggling setResizable on Windows causes DWM to paint a classic white titlebar).
 */
function setWindowBoundsSafely(bounds: Electron.Rectangle): void {
  if (!mainWin || mainWin.isDestroyed()) return;
  const clamped = clampToWorkArea(bounds);
  ignoreMoveEventsUntil = Date.now() + 350;
  mainWin.setMinimumSize(1, 1);
  mainWin.setMaximumSize(4000, 4000);
  mainWin.setBounds(clamped, false);
  mainWin.setMinimumSize(clamped.width, clamped.height);
  mainWin.setMaximumSize(clamped.width, clamped.height);
  settings.x = clamped.x;
  settings.y = clamped.y;
  saveSettings();
  logLine(`setBounds mode=${settings.mode} rect=${clamped.x},${clamped.y} ${clamped.width}x${clamped.height}`);
}

function getDimensionsForMode(mode: OverlayMode, wa: Electron.Rectangle): { width: number; height: number } {
  if (mode === 'island') {
    return { width: Math.min(ISLAND_WIDTH, wa.width - 24), height: ISLAND_HEIGHT };
  }
  if (mode === 'compact') {
    return { width: Math.min(COMPACT_WIDTH, wa.width - 24), height: COMPACT_HEIGHT };
  }
  if (settings.preset === 'side-panel') {
    return { width: Math.min(SIDE_PANEL_WIDTH, wa.width - 24), height: wa.height - 24 };
  }
  return { width: Math.min(EXPANDED_WIDTH, wa.width - 24), height: Math.min(EXPANDED_HEIGHT, wa.height - 28) };
}

/**
 * Transitions smoothly between all 3 modes (island -> compact -> expanded -> island)
 * strictly IN PLACE around the anchor where the user placed the window.
 */
function toggleModeInPlace(nextMode: OverlayMode): void {
  if (!mainWin || mainWin.isDestroyed()) return;
  const current = mainWin.getBounds();
  const display = screen.getDisplayMatching(current);
  const wa = display.workArea;

  if (!savedAnchor) {
    const cx = current.x + current.width / 2;
    const align: 'left' | 'center' | 'right' =
      cx >= wa.x + wa.width * 0.65 ? 'right' : cx <= wa.x + wa.width * 0.35 ? 'left' : 'center';
    savedAnchor = {
      leftX: current.x,
      rightX: current.x + current.width,
      centerX: Math.round(cx),
      topY: current.y,
      bottomY: current.y + current.height,
      align,
    };
  }

  const { width: targetW, height: targetH } = getDimensionsForMode(nextMode, wa);

  let nextX: number;
  if (savedAnchor.align === 'right') {
    nextX = savedAnchor.rightX - targetW;
  } else if (savedAnchor.align === 'left') {
    nextX = savedAnchor.leftX;
  } else {
    nextX = Math.round(savedAnchor.centerX - targetW / 2);
  }

  let nextY = savedAnchor.topY;
  if (nextY + targetH > wa.y + wa.height - 8) {
    nextY = savedAnchor.bottomY - targetH;
  }

  settings.mode = nextMode;
  setWindowBoundsSafely({ x: nextX, y: nextY, width: targetW, height: targetH });
  broadcastSettings();
}

function applyPresetExplicitly(nextPreset: OverlayPreset): void {
  settings.preset = nextPreset;
  if (nextPreset === 'side-panel') {
    settings.mode = 'expanded';
  }
  savedAnchor = null;
  const bounds = computePresetBounds(settings.preset, settings.mode);
  setWindowBoundsSafely(bounds);
  broadcastSettings();
}

function broadcastSettings(): void {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('overlay:settings-changed', publicSettings());
  }
  rebuildTrayMenu();
}

function createTrayIcon(): Electron.NativeImage {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#111215"/><circle cx="16" cy="16" r="6" fill="#F7A600"/></svg>`;
  const img = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
  return img.resize({ width: 16, height: 16 });
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: mainWin?.isVisible() ? 'Скрыть оверлей (Ctrl+Shift+A)' : 'Показать оверлей (Ctrl+Shift+A)',
      click: () => toggleOverlayVisibility(),
    },
    { type: 'separator' },
    {
      label: 'Режим: Dynamic Island',
      type: 'radio',
      checked: settings.mode === 'island',
      click: () => toggleModeInPlace('island'),
    },
    {
      label: 'Режим: Компактная полоска',
      type: 'radio',
      checked: settings.mode === 'compact',
      click: () => toggleModeInPlace('compact'),
    },
    {
      label: 'Режим: Большая панель',
      type: 'radio',
      checked: settings.mode === 'expanded',
      click: () => toggleModeInPlace('expanded'),
    },
    { type: 'separator' },
    {
      label: 'Поставить сверху по центру',
      click: () => applyPresetExplicitly('top-center'),
    },
    {
      label: 'Поставить в правый верхний угол',
      click: () => applyPresetExplicitly('top-right'),
    },
    {
      label: 'Боковая панель справа',
      click: () => applyPresetExplicitly('side-panel'),
    },
    { type: 'separator' },
    {
      label: 'Открыть веб-версию в браузере',
      click: () => void shell.openExternal(`http://127.0.0.1:${SERVER_PORT}`),
    },
    { type: 'separator' },
    {
      label: 'Выйти из AI Pulse',
      click: () => app.quit(),
    },
  ]);
  tray.setContextMenu(menu);
}

function toggleOverlayVisibility(): void {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.isVisible()) {
    mainWin.hide();
  } else {
    mainWin.show();
    mainWin.setAlwaysOnTop(true, 'screen-saver');
    mainWin.moveTop();
  }
  rebuildTrayMenu();
}

function focusAntigravityWindow(taskTitle?: string): Promise<{ ok: boolean; label: string }> {
  return new Promise((resolve) => {
    const safeTitle = (taskTitle ?? '').replace(/'/g, "''").slice(0, 40);
    const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
}
"@
$procs = Get-Process -Name "Antigravity" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }
if (-not $procs) {
  $procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -match "Antigravity" }
}
$target = $null
if ($procs) {
  $needle = '${safeTitle}'
  if ($needle.Length -gt 3) {
    $target = $procs | Where-Object { $_.MainWindowTitle -like "*$needle*" } | Select-Object -First 1
  }
  if (-not $target) {
    $target = $procs | Select-Object -First 1
  }
}
if ($target) {
  $hwnd = $target.MainWindowHandle
  if ([WinFocus]::IsIconic($hwnd)) { [WinFocus]::ShowWindow($hwnd, 9) | Out-Null }
  $fg = [WinFocus]::GetForegroundWindow()
  $dummy = 0
  $fgThread = [WinFocus]::GetWindowThreadProcessId($fg, [ref]$dummy)
  $curThread = [WinFocus]::GetCurrentThreadId()
  if ($fgThread -ne $curThread) { [WinFocus]::AttachThreadInput($curThread, $fgThread, $true) | Out-Null }
  [WinFocus]::BringWindowToTop($hwnd) | Out-Null
  [WinFocus]::SetForegroundWindow($hwnd) | Out-Null
  if ($fgThread -ne $curThread) { [WinFocus]::AttachThreadInput($curThread, $fgThread, $false) | Out-Null }
  Write-Output "FOCUSED"
} else {
  Write-Output "NOT_FOUND"
}
`;
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], (err, stdout) => {
      if (!err && stdout.includes('FOCUSED')) {
        resolve({ ok: true, label: 'Открыто' });
        return;
      }
      const exePath = path.join(
        process.env.LOCALAPPDATA ?? '',
        'Programs',
        'antigravity',
        'Antigravity.exe'
      );
      if (fs.existsSync(exePath)) {
        void shell.openPath(exePath);
        resolve({ ok: true, label: 'Запуск Antigravity' });
      } else {
        resolve({ ok: false, label: 'Окно не найдено' });
      }
    });
  });
}

function createWindow(): void {
  const presetBounds = computePresetBounds(settings.preset, settings.mode);
  const initialBounds =
    typeof settings.x === 'number' && typeof settings.y === 'number'
      ? clampToWorkArea({
          x: settings.x,
          y: settings.y,
          width: presetBounds.width,
          height: presetBounds.height,
        })
      : presetBounds;

  // Solid matte obsidian frameless window with native Windows 11 rounded corners:
  // Eliminates 100% of transparent DWM white-titlebar flashes and click/resize glitches.
  mainWin = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    minWidth: initialBounds.width,
    minHeight: initialBounds.height,
    maxWidth: initialBounds.width,
    maxHeight: initialBounds.height,
    title: '',
    frame: false,
    transparent: false,
    backgroundColor: '#0B0C0F',
    roundedCorners: true,
    autoHideMenuBar: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    movable: true,
    hasShadow: true,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWin.on('page-title-updated', (e) => {
    e.preventDefault();
  });

  mainWin.removeMenu();
  mainWin.setMenuBarVisibility(false);
  mainWin.setAlwaysOnTop(true, 'screen-saver');
  mainWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWin.setOpacity(settings.opacity);

  mainWin.on('moved', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (Date.now() < ignoreMoveEventsUntil) return;
    // User manually dragged the overlay -> reset anchor to this new spot
    savedAnchor = null;
    if (savePosTimer) clearTimeout(savePosTimer);
    savePosTimer = setTimeout(() => {
      if (!mainWin || mainWin.isDestroyed()) return;
      const b = mainWin.getBounds();
      settings.x = b.x;
      settings.y = b.y;
      saveSettings();
    }, 250);
  });

  mainWin.on('closed', () => {
    logLine('mainWin closed');
    mainWin = null;
  });

  const revealWindow = () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (!mainWin.isVisible()) {
      mainWin.show();
    }
    mainWin.setAlwaysOnTop(true, 'screen-saver');
    mainWin.moveTop();
    broadcastSettings();
    logLine(`window revealed rect=${JSON.stringify(mainWin.getBounds())}`);
  };

  mainWin.once('ready-to-show', revealWindow);
  mainWin.webContents.once('did-finish-load', () => {
    setTimeout(async () => {
      revealWindow();
      try {
        const len = await mainWin?.webContents.executeJavaScript(
          'document.getElementById("root") ? document.getElementById("root").innerHTML.length : -1'
        );
        logLine(`DOM_MOUNTED rootHtmlLen=${len}`);
      } catch (err) {
        logLine(`DOM_CHECK_ERR=${String(err)}`);
      }
    }, 350);
  });
  mainWin.webContents.on('did-fail-load', (_e, code, desc) => {
    logLine(`did-fail-load ${code}: ${desc}`);
  });
  mainWin.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    logLine(`console[L${level}] ${message} (${sourceId}:${line})`);
  });
  mainWin.webContents.on('render-process-gone', (_e, details) => {
    logLine(`render-process-gone: ${JSON.stringify(details)}`);
  });

  const loadWithRetry = async (attempt = 0) => {
    if (!mainWin || mainWin.isDestroyed()) return;
    try {
      await mainWin.webContents.session.clearCache();
      await mainWin.webContents.session.clearStorageData({
        storages: ['cachestorage', 'serviceworkers'],
      });
      const sep = OVERLAY_URL.includes('?') ? '&' : '?';
      await mainWin.loadURL(`${OVERLAY_URL}${sep}_v=${Date.now()}`);
    } catch (err) {
      logLine(`loadURL attempt ${attempt} failed: ${String(err)}`);
      if (attempt < 20) {
        setTimeout(() => void loadWithRetry(attempt + 1), 600);
      }
    }
  };
  void loadWithRetry();
}

function registerIpc(): void {
  ipcMain.handle('overlay:get-settings', () => publicSettings());

  ipcMain.handle('overlay:set-mode', (_ev, mode: OverlayMode) => {
    toggleModeInPlace(mode);
  });

  ipcMain.handle('overlay:set-preset', (_ev, preset: OverlayPreset) => {
    applyPresetExplicitly(preset);
  });

  ipcMain.handle('overlay:set-opacity', (_ev, opacity: number) => {
    settings.opacity = Math.max(0.6, Math.min(1, Number(opacity) || 0.98));
    mainWin?.setOpacity(settings.opacity);
    saveSettings();
    broadcastSettings();
  });

  ipcMain.handle('overlay:set-sound', (_ev, enabled: boolean) => {
    settings.soundEnabled = Boolean(enabled);
    saveSettings();
    broadcastSettings();
  });

  ipcMain.handle('overlay:set-autostart', async (_ev, enabled: boolean) => {
    const actual = await setWindowsAutostart(Boolean(enabled));
    broadcastSettings();
    return actual;
  });

  ipcMain.handle('overlay:toggle-visible', () => {
    toggleOverlayVisibility();
  });

  ipcMain.handle(
    'overlay:notify',
    (_ev, payload: { title: string; body: string; sound?: boolean; urgency?: string }) => {
      if (!Notification.isSupported()) return;
      const n = new Notification({
        title: payload.title,
        body: payload.body,
        silent: !payload.sound,
      });
      n.on('click', () => {
        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.show();
          if (settings.mode !== 'expanded') {
            toggleModeInPlace('expanded');
          }
        }
      });
      n.show();
    }
  );

  ipcMain.handle(
    'overlay:focus-project',
    async (_ev, payload: { workspacePath?: string; deepLink?: string; name?: string }) => {
      if (payload.deepLink?.startsWith('conversation://')) {
        return await focusAntigravityWindow(payload.name);
      }
      if (payload.deepLink && /^https?:\/\//i.test(payload.deepLink)) {
        await shell.openExternal(payload.deepLink);
        return { ok: true, label: 'Открыто в браузере' };
      }
      if (payload.workspacePath && fs.existsSync(payload.workspacePath)) {
        const err = await shell.openPath(payload.workspacePath);
        return { ok: !err, label: err ? 'Не удалось открыть' : 'Папка открыта' };
      }
      return await focusAntigravityWindow(payload.name);
    }
  );
}

app.setAppUserModelId('com.aipulse.overlay');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWin) {
      if (!mainWin.isVisible()) mainWin.show();
      mainWin.setAlwaysOnTop(true, 'screen-saver');
      mainWin.focus();
    }
  });

  app.whenReady().then(() => {
    logLine('app ready');
    Menu.setApplicationMenu(null);
    loadSettings();
    registerIpc();
    createWindow();

    tray = new Tray(createTrayIcon());
    tray.setToolTip('AI Pulse');
    tray.on('click', () => toggleOverlayVisibility());
    rebuildTrayMenu();

    globalShortcut.register('CommandOrControl+Shift+A', () => {
      toggleOverlayVisibility();
    });
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
