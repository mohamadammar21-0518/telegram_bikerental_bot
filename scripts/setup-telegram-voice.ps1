$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'MotorbikeRentalBot'
$venv = Join-Path $folder 'voice-env'
New-Item -ItemType Directory -Path $folder -Force | Out-Null
if (-not (Test-Path (Join-Path $venv 'Scripts\python.exe'))) {
  python -m venv $venv
}
$python = Join-Path $venv 'Scripts\python.exe'
& $python -m pip install --disable-pip-version-check --upgrade pip
& $python -m pip install --disable-pip-version-check 'faster-whisper>=1.1,<2' 'av<19'
& $python -c "import faster_whisper; print('faster-whisper import OK')"
Write-Host 'Telegram voice transcription environment is ready.'
