# Registers the Pila Scheduled Tasks on KUBBUR. Run ONCE, elevated:
#
#   powershell -ExecutionPolicy Bypass -File C:\Pila\ops\install-tasks.ps1
#
# Tasks (S4U as the current user, so they run without anyone logged in):
#   Pila Server   node server on 127.0.0.1:8795, at boot, restarts itself
#   Pila Tunnel   Cloudflare tunnel 'pila' -> pila.eldhugi.is, at boot
#
# Both are started right away as well. Logs are in C:\Pila\logs.
# Re-running replaces the tasks. Remove with:  install-tasks.ps1 -Uninstall
#
# KEEP THIS FILE PURE ASCII: Windows PowerShell 5.1 reads it as ANSI.
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$names = 'Pila Server', 'Pila Tunnel'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Run this script from an elevated PowerShell (Run as administrator).' }

if ($Uninstall) {
  foreach ($n in $names) {
    if (Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue) {
      Stop-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue
      Unregister-ScheduledTask -TaskName $n -Confirm:$false
      Write-Host "Removed '$n'."
    }
  }
  return
}

. (Join-Path $PSScriptRoot 'config.ps1')
foreach ($f in $NodeExe, $CloudflaredExe, $TunnelConfig, (Join-Path $root 'darts-overlay\server\server.js'), (Join-Path $root 'node_modules\ws')) {
  if (-not (Test-Path $f)) { throw "Missing $f" }
}
New-Item -ItemType Directory -Force $DataDir | Out-Null

$busy = Get-NetTCPConnection -LocalPort ([int]$Port) -State Listen -ErrorAction SilentlyContinue
if ($busy) { Write-Warning "Port $Port is already in use (pid $($busy[0].OwningProcess))." }

$user = "$env:USERDOMAIN\$env:USERNAME"
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited

function New-PsAction([string]$extra) {
  New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $root `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'run-service.ps1')`" $extra"
}

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -DontStopOnIdleEnd -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

$bootServer = New-ScheduledTaskTrigger -AtStartup; $bootServer.Delay = 'PT1M'
$bootTunnel = New-ScheduledTaskTrigger -AtStartup; $bootTunnel.Delay = 'PT2M'

Register-ScheduledTask -TaskName 'Pila Server' -Principal $principal -Settings $settings `
  -Trigger $bootServer -Action (New-PsAction '-Name server') `
  -Description "Pila (pila.eldhugi.is) node server on 127.0.0.1:$Port. Log: $root\logs\server.log" -Force | Out-Null

Register-ScheduledTask -TaskName 'Pila Tunnel' -Principal $principal -Settings $settings `
  -Trigger $bootTunnel -Action (New-PsAction '-Name tunnel') `
  -Description "Cloudflare tunnel 'pila' -> pila.eldhugi.is. Log: $root\logs\tunnel.log" -Force | Out-Null

Start-ScheduledTask -TaskName 'Pila Server'
Start-ScheduledTask -TaskName 'Pila Tunnel'
Write-Host 'Registered and started: Pila Server, Pila Tunnel. Logs in C:\Pila\logs.'
