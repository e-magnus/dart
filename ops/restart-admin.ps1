# Hard restart of the Pila server, for when the restart flag cannot work
# (e.g. a server process from an older version without the flag watcher). Run elevated:
#
#   Start-Process powershell -Verb RunAs -ArgumentList '-NoExit -ExecutionPolicy Bypass -File C:\Pila\ops\restart-admin.ps1'
#
# Normal restarts do not need this: C:\Pila\ops\restart-server.ps1
#
# KEEP THIS FILE PURE ASCII.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'config.ps1')

$listen = Get-NetTCPConnection -LocalPort ([int]$Port) -State Listen -ErrorAction SilentlyContinue
foreach ($c in $listen) {
  $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
  if ($p -and $p.ProcessName -eq 'node') {
    Write-Host "Stopping node pid $($p.Id) on port $Port (supervisor restarts it in ~10 s)"
    Stop-Process -Id $p.Id -Force
  } elseif ($p) {
    throw "Port $Port is held by $($p.ProcessName) (pid $($p.Id)), not the Pila server. Not touching it."
  }
}
Start-Sleep -Seconds 15
try {
  $r = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/healthz"
  Write-Host "Server OK: $($r.Content.Trim())"
} catch {
  Write-Warning 'Server did not answer yet. See C:\Pila\logs\server.log'
}
