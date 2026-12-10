# Long-running supervisor for one Pila service (node server or tunnel).
# Started at boot by a Scheduled Task (S4U, session 0). Restarts the process
# if it exits, and writes its output to logs\<name>.log (rotated at 5 MB).
#
# KEEP THIS FILE PURE ASCII: Windows PowerShell 5.1 reads it as ANSI.
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('server', 'tunnel')]
  [string]$Name
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
. (Join-Path $PSScriptRoot 'config.ps1')

$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir "$Name.log"

function Rotate-Log {
  if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) {
    Move-Item $log "$log.1" -Force
  }
}

if ($Name -eq 'server') {
  $exe = $NodeExe
  $arguments = @((Join-Path $root 'darts-overlay\server\server.js'))
} else {
  $exe = $CloudflaredExe
  $arguments = @('tunnel', '--no-autoupdate', '--config', $TunnelConfig, 'run')
}

$env:PORT = $Port
$env:PILA_DATA_DIR = $DataDir
$env:NODE_ENV = 'production'
Set-Location $root

function Write-Log([string]$msg) {
  try { Add-Content $log $msg -ErrorAction Stop } catch { }
}

# From here on, keep going whatever happens: this loop IS the service.
$ErrorActionPreference = 'Continue'
while ($true) {
  try { Rotate-Log } catch { }
  Write-Log "=== $(Get-Date -Format o) starting $Name"
  # cmd /c keeps stdout+stderr as plain text (PowerShell 5.1 wraps native stderr in ErrorRecords).
  $line = '"' + $exe + '" ' + (($arguments | ForEach-Object { '"' + $_ + '"' }) -join ' ')
  cmd.exe /c "$line >> `"$log`" 2>&1"
  Write-Log "=== $(Get-Date -Format o) $Name exited with $LASTEXITCODE; restarting in 10 s"
  Start-Sleep -Seconds 10
}
