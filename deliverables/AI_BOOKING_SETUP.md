# Optional local AI booking setup

The WhatsApp workflow now has an AI booking path for messages such as “Ravi wants bike 3 tomorrow at 10”. This runs with a local Ollama model, so there is no per-message AI API charge. It does use the laptop's memory, CPU and electricity. The workflow remains inactive until the other credentials and webhook are configured.

## What it does

- Only numbers in the Partners sheet can use the bot.
- Existing exact commands continue to work without AI.
- Other messages go to the local AI. It only proposes *bookings*; it cannot directly write a confirmed booking, rental, expense or payment.
- A complete proposal is added to the Bookings tab as `Pending confirmation`. The bot replies with the details and an ID.
- The same partner replies `confirm B...` within 30 minutes. The bot checks the bike again and changes the status to `Booked`.
- Missing bike, renter or future start time, unclear return time, or conflicting booking causes a clarification reply instead of a confirmed booking.
- A booking does not check the bike out or record rental income. Use `out` and `in` for actual rentals.

## Prepare the sheet

If you already imported the earlier workbook into Google Sheets, add one new tab named `Bookings` with these headers in row 1, in this exact order:

`ID | Bike | Renter | Start | End | Status | Booked by | Partner phone | Created at | Confirmed at | Message ID | Original message`

The updated workbook template also contains this tab. Do not replace a live sheet with the blank template, because that would erase your existing records.

## Start local AI when ready

From this project folder in PowerShell:

```powershell
docker compose -f docker-compose.yml -f docker-compose.ai.yml up -d ollama
docker compose -f docker-compose.yml -f docker-compose.ai.yml exec ollama ollama pull qwen2.5:1.5b
```

The model download requires internet and disk space. On a slower laptop, replies may take more than 30 seconds; increase the `Ask local AI` node timeout if needed. Once n8n is started in the same Compose project, the workflow can reach `http://ollama:11434/api/chat` on Docker's internal network. Do not publish port 11434 publicly.

## Configure n8n

1. Import or update `Motorbike_Rental_WhatsApp.json` while the workflow is inactive.
2. Select Google Sheets credentials for the three new read nodes and two new write nodes. Use the same Sheet ID as the other Google Sheets nodes.
3. Ensure the `Bookings` tab exists and the headers match exactly.
4. Check the `Ask local AI` node model name matches the model you pulled.
5. Run a test with a partner number: “Book bike 3 for Ravi tomorrow at 10:00.” Check that it creates only `Pending confirmation`.
6. Reply with the ID the bot sent. Check that the same row becomes `Booked` and no rental/income row was created.

The AI can misunderstand dates or names. Always read the bot's proposed details before confirming. Bookings without an end time are treated conservatively as potentially conflicting with other confirmed bookings for that bike.
