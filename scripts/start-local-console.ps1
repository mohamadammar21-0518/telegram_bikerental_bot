$projectRoot = Split-Path -Parent $PSScriptRoot
$health = $null
try { $health = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/' -UseBasicParsing -TimeoutSec 2 } catch {}
if ($health -and $health.StatusCode -eq 200) {
  Write-Host 'Local console is already running at http://127.0.0.1:8090/'
  exit 0
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node.js is required to start the local console.'
}
$node = (Get-Command node).Source
$process = Start-Process -FilePath $node -ArgumentList 'local-web/server.mjs' -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 1
try {
  $result = Invoke-WebRequest -Uri 'http://127.0.0.1:8090/' -UseBasicParsing -TimeoutSec 5
  if ($result.StatusCode -ne 200) { throw 'Local console did not respond.' }
  Write-Host "Local console running at http://127.0.0.1:8090/ (PID $($process.Id))"
} catch {
  throw 'Could not start the local console. Check that port 8090 is free.'
}
