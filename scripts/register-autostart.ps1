param(
  [switch]$Remove
)

$ErrorActionPreference = "Stop"
$StartupDir = [Environment]::GetFolderPath("Startup")
$ShortcutPath = Join-Path $StartupDir "AI Pulse.lnk"
$StartScript = Join-Path $PSScriptRoot "start-all.ps1"

if ($Remove) {
  if (Test-Path $ShortcutPath) {
    Remove-Item -Path $ShortcutPath -Force
    Write-Host "[AI Pulse] Автозапуск Windows отключён." -ForegroundColor Yellow
  } else {
    Write-Host "[AI Pulse] Ярлык автозапуска не найден." -ForegroundColor Gray
  }
  exit 0
}

$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = "powershell.exe"
$Shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$StartScript`""
$Shortcut.WorkingDirectory = Split-Path -Parent $PSScriptRoot
$Shortcut.Description = "AI Pulse — оверлей мониторинга нейросетей"
$Shortcut.WindowStyle = 7
$Shortcut.Save()

Write-Host "[AI Pulse] Автозапуск Windows включён: $ShortcutPath" -ForegroundColor Green
