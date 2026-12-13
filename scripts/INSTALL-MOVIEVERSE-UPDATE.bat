@echo off
setlocal
set "PALMA_INSTALL_DIR=%~dp0"
set "PALMA_INSTALL_SELF=%~f0"
echo movieverse @VERSION@ - Windows update
echo Close the app before continuing.
if not exist "%~dp0movieverse.exe" if not exist "%~dp0PALMA VISION.exe" (
  echo ERROR: Copy this BAT and the resources folder into the existing application folder first.
  pause
  exit /b 1
)
powershell.exe -NoProfile -Command "$p=[IO.File]::ReadAllText($env:PALMA_INSTALL_SELF);$marker='#'+'POWERSHELL-BEGIN';$code=$p.Substring($p.IndexOf($marker)+$marker.Length);& ([ScriptBlock]::Create($code))"
set "PALMA_INSTALL_EXIT=%ERRORLEVEL%"
echo.
pause
exit /b %PALMA_INSTALL_EXIT%
#POWERSHELL-BEGIN
$ErrorActionPreference = 'Stop'
try {
  $root = $env:PALMA_INSTALL_DIR
  $target = Join-Path $root 'resources\app.asar'
  $candidate = Join-Path $root 'resources\movieverse-update.asar'
  if (!(Test-Path -LiteralPath $candidate)) {
    throw 'Update archive is missing. Extract the setup ZIP again.'
  }
  $running = Get-Process -Name 'movieverse','PALMA VISION' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and ([IO.Path]::GetDirectoryName($_.Path) -eq $root.TrimEnd('\')) }
  if ($running) { throw 'Close the application completely, then run this BAT again.' }
  if ((Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash.ToLowerInvariant() -ne '@ARCHIVE_SHA256@') { throw 'Update checksum failed. Download the setup ZIP again.' }
  if (!(Test-Path -LiteralPath $target)) { throw 'Existing app.asar was not found.' }
  $backup = Join-Path $root ('resources\app-before-@VERSION@-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N') + '.asar')
  $temporary = Join-Path $root ('resources\movieverse-install-' + [guid]::NewGuid().ToString('N') + '.tmp')
  Copy-Item -LiteralPath $candidate -Destination $temporary
  if ((Get-FileHash -LiteralPath $temporary -Algorithm SHA256).Hash.ToLowerInvariant() -ne '@ARCHIVE_SHA256@') { throw 'Copied update checksum failed.' }
  try { [IO.File]::Replace($temporary, $target, $backup) } finally { if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary } }
  Write-Host 'Installed movieverse @VERSION@ successfully.'
  Write-Host 'Open movieverse and go to Settings, then Updates.'
  Write-Host ('Previous version backup: ' + $backup)
} catch {
  Write-Host ('ERROR: ' + $_.Exception.Message)
  exit 1
}
