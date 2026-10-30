# Local browser test while WhatsApp setup is blocked

The local console is available on this laptop at http://127.0.0.1:8090/ when its Node server is running. It sends commands to the published n8n workflow **Motorbike Rental - Local Browser Commands**. That workflow uses the existing Google Sheet and Google Sheets credential. It does not send WhatsApp messages.

The Google Sheet is shared with the Google account used by n8n, and `status` and `summary` have been verified against the real Sheet. Write commands were verified on a separate **Motorbike Rental Bot - Test Copy** spreadsheet. The test-copy workflow is now inactive.

## Start after a reboot

1. Start Docker Desktop and wait for `motorbike-n8n` to be running.
2. In PowerShell, from this project folder, run `./scripts/start-local-console.ps1`.
3. Open http://127.0.0.1:8090/ on the laptop.
4. Enter a partner phone number exactly as listed in the `Partners` sheet, with country code. Try `status` and `summary` first.

The browser remembers the phone number locally. The service listens only on `127.0.0.1`, so phones on the network cannot connect to it. The phone field is an identity lookup, not secure authentication. Do not expose the page or the n8n webhook to the internet.

## Commands

`out 3 Ravi`, `in 3 400`, `rent 3 Ravi 10:00-14:00 400`, `expense 50 repair bike 2`, `status`, `summary`.

The write commands change the **real** Rentals or Expenses tabs. Use a spare bike number or a copy of the Sheet for practice. The local workflow deliberately excludes tracking and AI booking commands because their local helper services are not running.

## Current limitations

- The Meta app cannot claim a free WhatsApp test number yet, so the original WhatsApp workflow remains inactive.
- If the page says n8n did not finish, check the latest execution in the local workflow. A `Forbidden` error in `Read partners` means the Sheets credential or spreadsheet access needs attention.
- The laptop and Docker must remain on for local use. Month-end settlement and phone tracking are not activated by this test console.
