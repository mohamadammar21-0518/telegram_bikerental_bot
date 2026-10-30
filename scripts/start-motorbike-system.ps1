$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker is not installed. Start Docker Desktop, then try again.'
}
docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw 'Docker Desktop is not running. Start it, wait for it to be ready, then try again.'
}

$n8nReady = $false
try {
  $health = Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5680/healthz' -TimeoutSec 3
  $n8nReady = $health.StatusCode -eq 200
} catch {}
if (-not $n8nReady) {
  docker compose -f (Join-Path $projectRoot 'docker-compose.yml') up -d
  if ($LASTEXITCODE -ne 0) { throw 'n8n did not start. Check Docker Desktop.' }
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Seconds 2
    try {
      $health = Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5680/healthz' -TimeoutSec 3
      if ($health.StatusCode -eq 200) { $n8nReady = $true; break }
    } catch {}
  }
  if (-not $n8nReady) { throw 'n8n is still starting. Check Docker logs for motorbike-n8n.' }
}

& (Join-Path $PSScriptRoot 'start-telegram-bridge.ps1')
& (Join-Path $PSScriptRoot 'start-local-console.ps1')
Write-Host 'Motorbike bot, n8n, voice service, and local browser console are ready.'
