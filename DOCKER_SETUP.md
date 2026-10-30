# Persistent local n8n setup

Your current container is `admiring_morse`, running n8n `2.25.7` on:

`http://localhost:5680`

It currently has no mounted storage. The files in this folder migrate it to a persistent Docker Compose installation without deleting the old container.

## Files

- `docker-compose.yml` pins the current n8n version and stores live data in the Docker-managed volume `motorbike_n8n_data`.
- `scripts/backup-current-n8n.ps1` copies and verifies the current database and encryption configuration.
- `scripts/start-persistent-n8n.ps1` stops the old container, starts the Compose service, and attempts rollback if startup fails.
- `.gitignore` prevents credentials and the n8n database from being committed accidentally.

## Run later, one step at a time

Open PowerShell in this project folder.

### 1. Copy and verify the current data

```powershell
.\scripts\backup-current-n8n.ps1
```

This does not stop or change the current container.

### 2. Start the persistent installation

Only continue after step 1 says `Backup verified`.

```powershell
.\scripts\start-persistent-n8n.ps1
```

Then open `http://localhost:5680` and confirm:

1. Your existing login works.
2. Your workflows are visible.
3. Existing credentials do not show decryption errors.

The old container is deliberately retained in a stopped state for recovery. The `n8n_data` folder and timestamped backup are recovery copies; n8n does not run its database from the OneDrive-synced project folder.

## Public WhatsApp webhooks

This configuration remains local-only. WhatsApp Cloud API cannot call `localhost`; it will eventually need a public HTTPS URL through a tunnel or a domain with a reverse proxy. Do not expose port 5680 directly to the internet.

When that address is available, add these variables to the Compose environment and restart the service:

```yaml
WEBHOOK_URL: https://your-public-host/
N8N_EDITOR_BASE_URL: https://your-public-host/
N8N_HOST: your-public-host
N8N_PROTOCOL: https
```

Keep the trailing slash on `WEBHOOK_URL`.

## Updating n8n later

Do not use the floating `latest` image for an important workflow. Change the version in `docker-compose.yml`, back up the `motorbike_n8n_data` Docker volume, pull the image, and then recreate the service. This makes upgrades deliberate and recoverable.
