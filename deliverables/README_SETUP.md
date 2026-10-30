# Motorbike rental WhatsApp bot

This package contains:

- `Motorbike_Rental_Bot_Template.xlsx` — import this into Google Drive as a Google Sheet.
- `Motorbike_Rental_WhatsApp.json` — inbound WhatsApp command workflow.
- `Motorbike_Rental_Month_End.json` — month-end settlement workflow.
- `Motorbike_Rental_Tracking.json` — partner tracking event webhook.
- `TRACKING_SETUP.md` — configuration, webpage API contract and local test checklist for `take`, `trip`, and `finish`.
- `AI_BOOKING_SETUP.md` — optional local AI and booking confirmation setup.
- `LOCAL_BROWSER_SETUP.md` — working laptop browser console for the basic rental commands while Meta test-number creation is blocked.

The WhatsApp command workflow now requires the private tracking helper for `out`, `rent`, `status`, `take`, `trip` and `finish`. Complete TRACKING_SETUP.md before activating it. The tracking webpage is a separate next step; it has not been published.

## Before activating

1. Import the workbook into Google Sheets.
2. Replace every `YOUR_GOOGLE_SHEET_ID` value in both workflows with the spreadsheet ID from its URL.
3. Select the same Google Sheets credential on every Google Sheets node.
4. Select your WhatsApp Business Cloud credential on the trigger and send-message nodes.
5. In `Partners`, replace the five placeholder names, enter phone numbers in international format without `+`, and check that shares total 100%.
6. Set `Settings!B2` to the service percentage. `10%` is supplied as the starter value.
7. Activate the inbound workflow, then send `status` from one partner's number.
8. Keep the n8n workflow timezone set to `Asia/Kuala_Lumpur` unless the business uses a different timezone.
9. To use casual booking messages, complete `AI_BOOKING_SETUP.md` before activating; the bot needs the local Ollama model and a `Bookings` tab.

## Commands

- `out 3 Ravi`
- `in 3 400`
- `rent 3 Ravi 10:00-14:00 400`
- `expense 3000 repair bike 2`
- `status`
- `summary`
- `take 3` — reserve for a partner ride and get a private tracking link
- `trip 3` — view your ride's estimated distance and time
- `finish 3` — confirm return and end your partner ride
- `Book bike 3 for Ravi tomorrow at 10:00` — AI proposes a booking and returns a confirmation ID
- `confirm B...` — the requesting partner confirms the proposed booking

Commands are case-insensitive. Amounts must be plain numbers; commas are accepted. The workflows reject unknown phone numbers and malformed commands.

## Important deployment check

Google Sheets node fields can be renamed slightly between n8n releases. After importing, open every Google Sheets node once and confirm the document and sheet dropdowns resolve. If n8n shows a red warning on `Update rental`, reselect `row_number` as the matching column. This preserves the exact open rental row instead of updating an older rental for the same bike.

## Built-in safeguards

- Unknown phone numbers are ignored.
- A bike cannot be checked out twice.
- `in` only updates the latest open row for that bike.
- Bike numbers, times, and positive amounts are validated.
- `summary` calculates the current month live from Rentals, Expenses, Partners, Adjustments, and Settings.
- Percentage cells work whether Google returns them as `20%` or `0.2`.
- The command and tracking workflows do not retain execution payloads, including errors/manual runs, to avoid logging private tracking links and location data. Month-end retains its previous troubleshooting settings.

## Month-end workflow

The schedule runs at 00:05 on the first day of each month and settles the complete previous month. This avoids missing rentals entered during the final minutes of the last day. It validates that partner shares total 100%, reads the service percentage and adjustments from the sheet, refuses to write a duplicate settlement for the same month, writes one Monthly Summary row per partner, and messages partners that have a phone number.

Before activation, test both workflows manually on a copy of the sheet.
# Telegram is now the primary chat route. See [TELEGRAM_SETUP.md](TELEGRAM_SETUP.md) for BotFather, the local polling bridge, partner IDs, and month-end credential setup.

