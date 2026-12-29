param(
  [int]$Port = 4789
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$LocalExe = Join-Path $Root "bin\cloudflared.exe"

if (Test-Path $LocalExe) {
  $Cloudflared = $LocalExe
} elseif (Get-Command cloudflared -ErrorAction SilentlyContinue) {
  $Cloudflared = "cloudflared"
} else {
  Write-Host "[AI Pulse] Утилита cloudflared не найдена." -ForegroundColor Red
  exit 1
}

Write-Host "[AI Pulse] Запуск удалённого Cloudflare HTTPS Tunnel для http://127.0.0.1:$Port ..." -ForegroundColor Cyan

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $Cloudflared
$psi.Arguments = "tunnel --url http://127.0.0.1:$Port --no-autoupdate"
$psi.RedirectStandardError = $true
$psi.RedirectStandardOutput = $true
$psi.UseShellExecute = $false

$proc = [System.Diagnostics.Process]::Start($psi)
$urlRegistered = $false

try {
  while (-not $proc.HasExited) {
    $line = $proc.StandardError.ReadLine()
    if ($null -eq $line) { break }
    Write-Host $line
    if (-not $urlRegistered -and $line -match "(https://[a-zA-Z0-9-]+\.trycloudflare\.com)") {
      $publicUrl = $Matches[1]
      $urlRegistered = $true
      try {
        $body = @{ publicUrl = $publicUrl } | ConvertTo-Json
        $pairing = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/pairing/public-url" -Method Post -ContentType "application/json" -Body $body
        # Also update Scriptable widget default SERVER_URL & AUTH_TOKEN automatically
        $scriptablePath = Join-Path $Root "iphone\scriptable\AIPulseWidget.js"
        if (Test-Path $scriptablePath) {
          $js = Get-Content -Path $scriptablePath -Raw -Encoding UTF8
          $js = [regex]::Replace($js, 'const SERVER_URL = .*?;', "const SERVER_URL = (args.widgetParameter && args.widgetParameter.split(`"|`")[0]) || `"$publicUrl`";")
          $js = [regex]::Replace($js, 'const AUTH_TOKEN = .*?;', "const AUTH_TOKEN = (args.widgetParameter && args.widgetParameter.split(`"|`")[1]) || `"$($pairing.token)`";")
          Set-Content -Path $scriptablePath -Value $js -Encoding UTF8 -NoNewline
        }
        Write-Host ""
        Write-Host "======================================================" -ForegroundColor Green
        Write-Host "  AI Pulse Remote HTTPS ACTIVE!" -ForegroundColor Green
        Write-Host "  URL: $($pairing.activeUrl)" -ForegroundColor Green
        Write-Host "======================================================" -ForegroundColor Green
        Write-Host ""
      } catch {
        Write-Host "[AI Pulse] Не удалось обновить URL на сервере: $_" -ForegroundColor Yellow
      }
    }
  }
} finally {
  if (-not $proc.HasExited) {
    $proc.Kill()
  }
}
