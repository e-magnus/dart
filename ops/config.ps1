# Shared settings for the Pila ops scripts on KUBBUR. No secrets here.
# KEEP THIS FILE PURE ASCII: Windows PowerShell 5.1 reads it as ANSI.
$Port = '8795'                      # 8787 Motakerfi, 8790 Korfugogn
$NodeExe = 'C:\Program Files\nodejs\node.exe'
$CloudflaredExe = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
$TunnelConfig = Join-Path $env:USERPROFILE '.cloudflared\pila.yml'
$DataDir = 'C:\Pila\data'           # rooms.json (game state), not in git
