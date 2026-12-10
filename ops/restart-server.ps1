# Restart the Pila node server (no admin needed).
# Creates C:\Pila\data\restart.flag; the server sees it within ~3 s, saves state
# and exits, and the supervisor (run-service.ps1) starts it again ~10 s later.
#
# Not usually needed: the server restarts itself when its code
# (darts-overlay\server\*.js, darts-overlay\shared\*.js) changes.
# Client files (control\, overlay\) are served from disk and need no restart.
#
# KEEP THIS FILE PURE ASCII.
. (Join-Path $PSScriptRoot 'config.ps1')
New-Item -ItemType Directory -Force $DataDir | Out-Null
New-Item -ItemType File -Force (Join-Path $DataDir 'restart.flag') | Out-Null
Write-Host 'Restart requested. The server restarts within ~15 s. Log: C:\Pila\logs\server.log'
