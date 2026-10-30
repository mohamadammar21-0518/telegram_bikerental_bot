[CmdletBinding()]
param(
    [string]$ContainerName = "admiring_morse"
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$dataPath = Join-Path $projectRoot "n8n_data"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupPath = Join-Path $projectRoot "n8n_backup_$timestamp"

Write-Host "Checking Docker and the existing n8n container..."
$runningNames = docker ps --format "{{.Names}}"
if ($LASTEXITCODE -ne 0) {
    throw "Docker is unavailable. Start Docker Desktop and try again."
}
if ($runningNames -notcontains $ContainerName) {
    throw "The container '$ContainerName' is not running. No changes were made."
}

if (Test-Path -LiteralPath $dataPath) {
    $existing = Get-ChildItem -LiteralPath $dataPath -Force
    if ($existing.Count -gt 0) {
        throw "'$dataPath' is not empty. Move or rename it before continuing. No files were overwritten."
    }
} else {
    New-Item -ItemType Directory -Path $dataPath | Out-Null
}

New-Item -ItemType Directory -Path $backupPath | Out-Null

Write-Host "Copying the current n8n data into persistent storage..."
docker cp "${ContainerName}:/home/node/.n8n/." $dataPath
if ($LASTEXITCODE -ne 0) {
    throw "Could not copy n8n data. The existing container is still running and unchanged."
}

Write-Host "Creating a second recovery copy..."
Copy-Item -LiteralPath $dataPath -Destination (Join-Path $backupPath "n8n_data") -Recurse

$requiredFiles = @("database.sqlite", "config")
foreach ($file in $requiredFiles) {
    $candidate = Join-Path $dataPath $file
    if (-not (Test-Path -LiteralPath $candidate)) {
        throw "Backup verification failed: '$file' was not found. Do not replace the old container."
    }
}

$db = Get-Item -LiteralPath (Join-Path $dataPath "database.sqlite")
if ($db.Length -le 0) {
    throw "Backup verification failed: database.sqlite is empty. Do not replace the old container."
}

Write-Host ""
Write-Host "Backup verified. The current container was NOT stopped or changed."
Write-Host "Persistent data: $dataPath"
Write-Host "Recovery copy:   $backupPath"
Write-Host "Database size:   $($db.Length) bytes"

