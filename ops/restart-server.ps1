# Restart the Pila node server after a code change (no admin needed).
# Stops the node process; the supervisor in run-service.ps1 starts it again in ~10 s.
# Game state is saved to C:\Pila\data\rooms.json and survives the restart.
#
# KEEP THIS FILE PURE ASCII.
$procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like '*C:\Pila\darts-overlay\server\server.js*' }
if (-not $procs) { Write-Host 'Pila server is not running.'; return }
foreach ($p in $procs) {
  Stop-Process -Id $p.ProcessId -Force
  Write-Host "Stopped pid $($p.ProcessId); supervisor restarts it in ~10 s."
}
