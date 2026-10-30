[CmdletBinding()]
param(
    [string]$OldContainerName = "admiring_morse"
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$dataPath = Join-Path $projectRoot "n8n_data"
$composePath = Join-Path $projectRoot "docker-compose.yml"
$volumeName = "motorbike_n8n_data"
$loaderName = "motorbike-n8n-data-loader"

if (-not (Test-Path -LiteralPath (Join-Path $dataPath "database.sqlite"))) {
    throw "The verified n8n backup is missing. Run backup-current-n8n.ps1 first."
}
if (-not (Test-Path -LiteralPath (Join-Path $dataPath "config"))) {
    throw "The encryption configuration is missing. Starting now could make saved credentials unreadable."
}

$existingVolume = docker volume ls --quiet --filter "name=^${volumeName}$"
if ($existingVolume -eq $volumeName) {
    throw "Docker volume '$volumeName' already exists. It was not overwritten. Ask for help checking whether it contains an earlier migration."
}

Write-Host "Creating the Docker-managed data volume..."
docker volume create $volumeName | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "Could not create Docker volume '$volumeName'. The old container is unchanged."
}

$volumeLoaded = $false
try {
    docker create --name $loaderName --mount "source=$volumeName,target=/home/node/.n8n" n8nio/n8n:2.25.7 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not create the temporary data loader." }
    docker cp "$dataPath\." "${loaderName}:/home/node/.n8n"
    if ($LASTEXITCODE -ne 0) { throw "Could not copy the verified backup into the Docker volume." }
    $volumeLoaded = $true
} finally {
    docker rm $loaderName 2>$null | Out-Null
    if (-not $volumeLoaded) {
        docker volume rm $volumeName 2>$null | Out-Null
    }
}

Write-Host "Stopping the old container. It will not be deleted."
docker stop $OldContainerName
if ($LASTEXITCODE -ne 0) {
    throw "The old container could not be stopped. The new container was not started."
}

try {
    Write-Host "Starting persistent n8n from Docker Compose..."
    docker compose -f $composePath up -d
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose did not start successfully."
    }
} catch {
    Write-Warning "New n8n failed to start. Restarting the old container..."
    docker start $OldContainerName | Out-Null
    throw
}

Start-Sleep -Seconds 5
$newStatus = docker inspect motorbike-n8n --format "{{.State.Status}}"
if ($LASTEXITCODE -ne 0 -or $newStatus -ne "running") {
    Write-Warning "New n8n is not running. Attempting rollback to the old container..."
    docker compose -f $composePath down
    docker start $OldContainerName | Out-Null
    throw "Migration did not complete. The old container was restarted."
}

Write-Host ""
Write-Host "Persistent n8n is running at http://localhost:5680"
Write-Host "The old container still exists but is stopped: $OldContainerName"
Write-Host "Confirm your login, workflows, and credentials before removing anything."

