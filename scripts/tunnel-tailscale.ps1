param(
  [int]$Port = 4789,
  [switch]$UseServeHttps
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

$Tailscale = "tailscale"
if (-not (Get-Command tailscale -ErrorAction SilentlyContinue)) {
  $fallback = "C:\Program Files\Tailscale\tailscale.exe"
  if (Test-Path $fallback) {
    $Tailscale = $fallback
  } else {
    Write-Host "[AI Pulse] Tailscale не найден. Установите: winget install --id Tailscale.Tailscale" -ForegroundColor Red
    exit 1
  }
}

$statusRaw = & $Tailscale status --json
$statusJson = $statusRaw | ConvertFrom-Json
if ($statusJson.BackendState -ne "Running") {
  Write-Host "[AI Pulse] Tailscale не подключён (состояние: $($statusJson.BackendState)). Выполните вход в Tailscale." -ForegroundColor Yellow
  exit 1
}

$dnsName = ($statusJson.Self.DNSName).TrimEnd('.')
$tsIp = $statusJson.Self.TailscaleIPs | Where-Object { $_ -match '^\d+\.' } | Select-Object -First 1

$publicUrl = $null
if ($UseServeHttps -and $dnsName) {
  Write-Host "[AI Pulse] Включаем Tailscale Serve (HTTPS) на https://$dnsName ..." -ForegroundColor Cyan
  $serveOut = & $Tailscale serve --bg $Port 2>&1
  if ($LASTEXITCODE -eq 0) {
    $publicUrl = "https://$dnsName"
  } else {
    Write-Host "[AI Pulse] Tailscale Serve (HTTPS) требует включить HTTPS в админке Tailscale. Используем прямой Tailscale IP." -ForegroundColor Yellow
    Write-Host $serveOut
  }
}

if (-not $publicUrl -and $tsIp) {
  $publicUrl = "http://${tsIp}:$Port"
}

if (-not $publicUrl) {
  Write-Host "[AI Pulse] Не удалось определить Tailscale IP." -ForegroundColor Red
  exit 1
}

$body = @{ publicUrl = $publicUrl } | ConvertTo-Json
$pairing = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/pairing/public-url" -Method Post -ContentType "application/json" -Body $body

# Update Scriptable widget automatically with the permanent Tailscale URL & token
$scriptablePath = Join-Path $Root "iphone\scriptable\AIPulseWidget.js"
if (Test-Path $scriptablePath) {
  $js = Get-Content -Path $scriptablePath -Raw -Encoding UTF8
  $js = [regex]::Replace($js, 'const SERVER_URL = .*?;', "const SERVER_URL = (args.widgetParameter && args.widgetParameter.split(`"|`")[0]) || `"$publicUrl`";")
  $js = [regex]::Replace($js, 'const AUTH_TOKEN = .*?;', "const AUTH_TOKEN = (args.widgetParameter && args.widgetParameter.split(`"|`")[1]) || `"$($pairing.token)`";")
  Set-Content -Path $scriptablePath -Value $js -Encoding UTF8 -NoNewline
}

Write-Host ""
Write-Host "======================================================" -ForegroundColor Green
Write-Host "  AI Pulse — Tailscale Remote ACTIVE" -ForegroundColor Green
Write-Host "  Base URL: $publicUrl" -ForegroundColor Green
Write-Host "  PWA URL:  $($pairing.activeUrl)" -ForegroundColor Green
Write-Host "  Token:    $($pairing.token)" -ForegroundColor Green
Write-Host "======================================================" -ForegroundColor Green
