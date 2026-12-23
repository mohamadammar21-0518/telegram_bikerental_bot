# Motorbike Rental Bot

A single-bike rental system run locally with n8n, Telegram, Google Sheets, Ollama, and Faster Whisper. Partners can record checkouts, returns, expenses, bookings, and ask for status or monthly summaries by text or voice. Natural-language changes are previewed before saving.

## How the workflow runs

The Telegram bridge receives text or transcribes a voice note. Its [conversation handler](telegram-bridge/conversation.mjs) handles common messages with rules and uses Ollama for natural-language interpretation. For a natural-language change, the bot shows a draft that the partner can confirm, correct, or cancel. n8n connects the workflow to Google Sheets.

## Current state

The Telegram and local browser workflows have been tested locally. Month-end settlement and GPS tracking are prepared but are not active. The WhatsApp workflow is an earlier prototype and is not the active channel. This repository does not include credentials, live data, or a hosted deployment.

## Local setup

1. Install Docker, Node.js, Python, and Ollama. Start Docker and create a persistent Docker volume named `motorbike_n8n_data`.
2. Run `docker compose up -d` to start n8n at `http://localhost:5680`.
3. Import the Telegram workflow from `deliverables/` and connect your own Google Sheets and Telegram credentials. Follow [Telegram setup](deliverables/TELEGRAM_SETUP.md) for the sheet, partner IDs, voice service, and workflow configuration.
4. Start the local services using `scripts/start-motorbike-system.ps1` after configuring your own local secrets. The browser console is at `http://127.0.0.1:8090/`.

The laptop must stay on for the local bot to respond. Do not commit bot tokens, OAuth credentials, local secret files, n8n data, or workflow exports containing live credentials. Review exported workflows before importing or sharing them.

## Repository layout

- `telegram-bridge/`: Telegram message handling, natural language, and voice transcription.
- `local-web/`: Local browser console.
- `tracking/`: Experimental GPS tracking service.
- `deliverables/`: Importable n8n workflows and setup notes.
- `scripts/`: Setup, import, verification, and local startup tools.

## Verification

Run `node scripts/test-telegram-conversation.mjs` and `node scripts/test-telegram-settlement.mjs` for local behavior checks. Live checks require your own running n8n, credentials, and Google Sheet.
