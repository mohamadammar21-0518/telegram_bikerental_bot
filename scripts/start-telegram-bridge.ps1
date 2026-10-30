$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$bridgeReady = $false
try {
  $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8091/health' -TimeoutSec 2
  if ($health.ok) { $bridgeReady = $true }
} catch {}
if (-not (Test-Path (Join-Path $env:LOCALAPPDATA 'MotorbikeRentalBot\telegram-token.txt'))) {
  throw 'Create a bot with @BotFather, then run scripts/configure-telegram.ps1 first.'
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is required.' }
$node = (Get-Command node).Source
$logFolder = Join-Path $env:LOCALAPPDATA 'MotorbikeRentalBot'
$voicePython = Join-Path $logFolder 'voice-env\Scripts\python.exe'
if (-not (Test-Path $voicePython)) { throw 'Voice transcription is not installed. Run scripts/setup-telegram-voice.ps1.' }
$voiceReady = $false
try { $voiceHealth = Invoke-RestMethod -Uri 'http://127.0.0.1:8092/health' -TimeoutSec 2; $voiceReady = [bool]$voiceHealth.ok } catch {}
if (-not $voiceReady) {
  Start-Process -FilePath $voicePython -ArgumentList 'telegram-bridge/voice_server.py' -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logFolder 'voice-output.log') -RedirectStandardError (Join-Path $logFolder 'voice-error.log') | Out-Null
  for ($attempt = 0; $attempt -lt 45; $attempt++) {
    Start-Sleep -Seconds 2
    try { $voiceHealth = Invoke-RestMethod -Uri 'http://127.0.0.1:8092/health' -TimeoutSec 2; if ($voiceHealth.ok) { $voiceReady = $true; break } } catch {}
  }
  if (-not $voiceReady) { throw 'Voice transcription service did not start. Check voice-error.log in LocalAppData\MotorbikeRentalBot.' }
}
$ollamaReady = $false
try {
  $null = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2
  $ollamaReady = $true
} catch {}
if (-not $ollamaReady) {
  $ollama = Get-Command ollama -ErrorAction SilentlyContinue
  if (-not $ollama) { throw 'Ollama is required for conversational messages.' }
  Start-Process -FilePath $ollama.Source -ArgumentList 'serve' -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logFolder 'ollama-output.log') -RedirectStandardError (Join-Path $logFolder 'ollama-error.log') | Out-Null
  for ($attempt = 0; $attempt -lt 15; $attempt++) {
    Start-Sleep -Seconds 2
    try { $null = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2; $ollamaReady = $true; break } catch {}
  }
  if (-not $ollamaReady) { throw 'Ollama did not start. Check the Ollama logs in LocalAppData\MotorbikeRentalBot.' }
}
$modelName = if ($env:MOTORBIKE_AI_MODEL) { $env:MOTORBIKE_AI_MODEL } else { 'gemma3:latest' }
try {
  $preload = @{ model = $modelName; prompt = ''; stream = $false; keep_alive = '8h'; options = @{ num_ctx = 3072 } } | ConvertTo-Json -Compress -Depth 4
  $null = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/generate' -Method Post -ContentType 'application/json' -Body $preload -TimeoutSec 60
} catch {
  Write-Warning "The local AI model '$modelName' could not be warmed. Exact commands may still work, but conversational replies may be delayed or unavailable."
}
if ($bridgeReady) { Write-Host 'Telegram bridge and local AI services are already running.'; exit 0 }
$process = Start-Process -FilePath $node -ArgumentList 'telegram-bridge/bridge.mjs' -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logFolder 'bridge-output.log') -RedirectStandardError (Join-Path $logFolder 'bridge-error.log')
for ($attempt = 0; $attempt -lt 20; $attempt++) {
  Start-Sleep -Seconds 2
  $process.Refresh()
  if ($process.HasExited) { throw "Telegram bridge stopped. See $logFolder\bridge-error.log for the error." }
  try {
    $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8091/health' -TimeoutSec 2
    if ($health.ok) { Write-Host "Telegram bridge running (PID $($process.Id))."; exit 0 }
  } catch {}
}
throw "Telegram bridge is still starting. Check $logFolder\bridge-error.log."
