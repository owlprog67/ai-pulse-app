param(
  [switch]$Demo,
  [switch]$NoOverlay,
  [switch]$Remote,
  [int]$Port = 4789
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$ServerDist = Join-Path $Root "server\dist\index.js"
$DesktopDir = Join-Path $Root "desktop"

if (-not (Test-Path $ServerDist)) {
  Write-Host "[AI Pulse] Сервер ещё не собран. Выполняется сборка..." -ForegroundColor Yellow
  & npm.cmd --prefix (Join-Path $Root "server") run build
  & npm.cmd --prefix (Join-Path $Root "web") run build
  & npm.cmd --prefix $DesktopDir run build
}

$env:AI_PULSE_PORT = "$Port"
if ($Demo) {
  $env:AI_PULSE_DEMO = "1"
}

# Check if server already responds on this port
$serverRunning = $false
try {
  $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
  if ($health.ok) { $serverRunning = $true }
} catch {
  $serverRunning = $false
}

if (-not $serverRunning) {
  Write-Host "[AI Pulse] Запуск AI Pulse Core на порту $Port..." -ForegroundColor Cyan
  Start-Process -FilePath "node" -ArgumentList "`"$ServerDist`"" -WorkingDirectory (Join-Path $Root "server") -WindowStyle Hidden
  Start-Sleep -Seconds 2
} else {
  Write-Host "[AI Pulse] AI Pulse Core уже запущен на порту $Port." -ForegroundColor Green
}

if (-not $NoOverlay) {
  Write-Host "[AI Pulse] Запуск оверлея Windows (Ctrl+Shift+A — скрыть/показать)..." -ForegroundColor Cyan
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  $ElectronExe = Join-Path $DesktopDir "node_modules\electron\dist\electron.exe"
  if (Test-Path $ElectronExe) {
    Start-Process -FilePath $ElectronExe -ArgumentList "`"$DesktopDir`"" -WorkingDirectory $DesktopDir
  } else {
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c npm.cmd --prefix `"$DesktopDir`" run start" -WindowStyle Hidden
  }
}

if ($Remote) {
  $TunnelScript = Join-Path $PSScriptRoot "tunnel-cloudflare.ps1"
  Write-Host "[AI Pulse] Запуск удалённого HTTPS-туннеля..." -ForegroundColor Cyan
  Start-Process -FilePath "powershell.exe" -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$TunnelScript`" -Port $Port" -WindowStyle Hidden
}

Write-Host "[AI Pulse] Готово. Веб-интерфейс и PWA: http://127.0.0.1:$Port" -ForegroundColor Green
