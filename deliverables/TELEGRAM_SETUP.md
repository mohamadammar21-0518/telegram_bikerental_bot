# Motorbike rental Telegram setup

The primary command workflow is **Motorbike Rental - Telegram Commands** in n8n. It is published and uses the real Google Sheet. Telegram messages reach it through a small local polling bridge, so no public URL or business verification is needed for local use. The bridge and Docker must stay running on the laptop.

## One-time setup

1. Install Telegram on your phone and sign in. Open the verified [@BotFather](https://t.me/BotFather) chat, send `/newbot`, and follow its prompts. Choose a username ending in `bot`. Keep the token private.
2. Open PowerShell in this project folder. Run `./scripts/configure-telegram.ps1` and paste the BotFather token when asked. The input is hidden. The token is stored under your Windows LocalAppData, outside the OneDrive project folder.
3. Confirm Docker and `motorbike-n8n` are running. Run `./scripts/start-telegram-bridge.ps1`. The bridge checks the token with Telegram, clears any previous bot webhook without deleting pending messages, and starts polling. Check `http://127.0.0.1:8091/health` if needed.
   After a laptop restart, start Docker Desktop and run `./scripts/start-motorbike-system.ps1` to start n8n, Telegram, voice transcription, and the optional local browser console together. The script also loads the local AI model before confirming the bot is ready.
4. Share [the bot link](https://t.me/motorbike_rental_ammar_bot) with each partner. They open it in Telegram on their own phone, tap **Start**, and send you the numeric Telegram ID from the welcome message. In the [Partners sheet](https://docs.google.com/spreadsheets/d/1gREsWb-UlZZkBHExntlbiuIvvKBjMsEj2zKzfjW0KkM/edit#gid=1358908442), put each number in **Telegram ID** beside the correct name. A person whose ID is not listed cannot use the rental commands. Each partner chats privately with the same bot; no extra bot or app installation is needed beyond Telegram.
5. Send `status` to the bot. Then try `out 3 Ravi` and `in 3 400` only when you intend to create real rental records. For a non-writing check, use `status` or `summary`.

Send `/help` for a readable menu with examples. The Telegram command menu also offers `/start`, `/help`, `/status`, and `/summary`. Other commands can be typed normally: `out RENTER`, `in AMOUNT`, `rent RENTER HH:MM-HH:MM AMOUNT`, and `expense AMOUNT REASON`. A leading slash works, such as `/status`. Money is shown in RM and times use Malaysia time.

The business has one motorbike, stored internally as bike ID `3` to preserve the existing rental history. Partners do not type a bike number. The local conversational bot accepts messages such as `Ravi took the bike`, `the bike came back and paid 400`, or `spent RM50 on repair`. It remembers the conversation for two hours, asks for missing details, and shows a preview. Reply `yes`, `save this`, `go ahead`, or a similar clear confirmation to save; `cancel` discards the pending request. Short exact commands also work: `out Ravi`, `in 400`, `rent Ravi 10:00-14:00 400`, and `book Ravi tomorrow at 10:00-14:00`. Common clear phrases are handled immediately. Ambiguous messages and corrections use local Ollama `gemma3:latest`; those replies can take longer on CPU. The laptop, Ollama, bridge, Docker and n8n must be running. Historical rentals and expenses still use the exact workflow or direct sheet editing because the conversational path records those events for the current day.

Bookings may use a future or past start time. A past booking is stored as booking history after the normal preview and `yes` confirmation. Current open-rental availability blocks future bookings, while historical booking entries are allowed because they do not check out the motorbike or record rental income.

Partners can also send Telegram voice notes up to 60 seconds. The bridge checks authorization before downloading, transcribes locally with Faster Whisper `small` in CPU int8 mode, deletes the temporary audio file, and shows the recognized text before the normal preview. The speech model stays loaded in a private localhost service for faster replies and uses rental vocabulary. Voice recognition can mistake names; check the preview and correct the renter before saving. Run `./scripts/setup-telegram-voice.ps1` once on a new computer before starting the bridge.

## Free booking commands

The published workflow also supports `book bike 3 for Ravi tomorrow at 10:00-14:00`, `book 3 Ravi 2026-11-01 10:00-14:00`, and `Ravi booked bike 3 tomorrow at 10:00-14:00`. It uses explicit phrase rules, not an AI model. Missing details return a helpful example. The bot saves a pending draft and asks for `confirm BOOKING_ID`; only the requester can confirm it, within 30 minutes. Confirmed overlapping bookings are blocked. Overnight ranges such as `22:00-02:00` end the next day. A booking does not check out the bike or record a payment.

## Month-end messages

The workflow **Motorbike Rental - Telegram Month End Settlement** is imported but inactive. It writes the previous month's settlement and sends each partner a Telegram message on the first day of the month at 00:05 Malaysia time. Before publishing it, add the same BotFather token as an n8n **Telegram API** credential, select that credential in its **Message partner on Telegram** node, and confirm all five Telegram IDs are filled in the Partners sheet. The existing WhatsApp month-end workflow remains inactive.

## Optional AI, booking, and ride tracking

**Motorbike Rental - Telegram AI and Tracking (optional)** is imported but inactive. Its 39-node flow keeps the earlier AI booking and ride commands, but those branches still depend on the local AI and tracking services. The published 31-node workflow includes the tested rental and free booking commands. Do not publish the optional flow until those services are configured and tested; it has a separate webhook path and would also need a bridge endpoint change.

## Local operation and security

The bridge polls Telegram with `getUpdates` and sends replies with `sendMessage`. It handles one update at a time and saves progress under Windows LocalAppData. If the laptop is off, Telegram keeps pending updates for up to 24 hours. Keep one bridge instance running for this bot. The bridge exposes only a localhost health endpoint; the command webhook requires a random local secret. Keep the BotFather token private. To revoke it, use BotFather's token controls, then run `configure-telegram.ps1` again with the replacement token and restart the bridge.

The local browser page at `http://127.0.0.1:8090/` remains available. WhatsApp workflows remain inactive while Meta's account restriction is unresolved.

The Telegram bridge and local browser console reject commands that name any bike other than internal bike `3`. This prevents an old or mistyped bike number from creating a rental that would be hidden from the single-bike status and summary.

If the Google OAuth consent screen remains **External / Testing**, Google refresh tokens for Sheets access expire after seven days. When Sheets requests start failing, reconnect the Google Sheets credential in n8n. For longer local use, review the OAuth publishing status in Google Cloud; see [Google's OAuth token guidance](https://developers.google.com/identity/protocols/oauth2).

If n8n times out or the bridge restarts during a command, the bot asks you to check the sheet before retrying. It avoids automatically repeating a potentially completed payment or expense. This protects against automatic replay; it does not guarantee that every interrupted command completed. A blocked Telegram recipient is skipped so other partners can continue. Startup logs are stored in `%LOCALAPPDATA%\MotorbikeRentalBot\bridge-error.log` and `bridge-output.log`.

Month-end calculation can resume missing partner rows after a partial write. It does not resend messages for already-written rows, so a notification failure still requires review before manually resending it.
