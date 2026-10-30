# Partner ride tracking extension

## Implemented

- `take 3`: authorized partner reserves Bike 3 and receives a private 12-hour tracking link.
- `trip 3`: the same partner gets ride state, estimated kilometres, time and tracking gaps.
- `finish 3`: that partner confirms return and closes the session. Repeated finishes are safe.
- Existing `status` includes partner rides. `out` and `rent` check partner reservations.
- Paid rentals and partner rides remain separate: taking a bike does not create income.
- A new Tracking Events workflow accepts browser consent, GPS batches, status and finish requests.
- Tracking state is stored in a dedicated SQLite volume, not workflow static data or Google Sheets.

This delivers the n8n/backend side. The phone webpage is not built or published yet. The generated link will work after that page is implemented and its real URL configured. All workflows must remain inactive until credentials and endpoints are configured and real phone tests pass.

## Local configuration

1. Use the existing WhatsApp Commands workflow and import Motorbike_Rental_Tracking.json as its companion. Do not append the command JSON onto an occupied editor canvas: use a record-preserving import or a blank workflow.
2. Create a private `.env` in the project root using tracking/.env.example as the field reference. Generate a random TRACKING_SECRET of at least 32 characters. Put the eventual HTTPS webpage URL in TRACKING_PAGE_URL. Do not commit or share this file.
3. Start the helper and n8n using `docker compose -f docker-compose.yml -f docker-compose.tracking.yml up -d --build`. This also sets production execution concurrency to 1, serializing the sheet availability check and rental write within this n8n instance. The helper itself has no published host port.
4. In n8n create one HTTP Header Auth credential: header name `X-Tracking-Key`, value equal to TRACKING_SECRET. Select it on Tracking session service, Check partner ride, and Validate and store tracking event. Do not put this key into the browser, page source, or URL.
5. Keep the existing Google Sheets and WhatsApp credential configuration. All Sheets read nodes in the command workflow return an empty placeholder when the sheet is empty, so downstream logic can still run. Reads execute once to prevent multiplying whole-sheet scans by incoming row counts.
6. Set the Tracking event webhook's Allowed Origins to the actual page origin (for example `https://your-project.pages.dev`). Configure public HTTPS for n8n, including its WEBHOOK_URL, before remote phone testing. Localhost on a phone means the phone, not this laptop.
7. Browser calls go to the public n8n production path `/webhook/bike-tracking`. Verify OPTIONS preflight permits `Content-Type` and `X-Ride-Token` through the chosen proxy. Do not expose the internal helper directly.
8. Publish/activate only after completing test-sheet checks and a physical phone ride test. Keep manual executions off during use: the production concurrency limit does not serialize manual tests or other n8n instances.

## Browser contract (for the next webpage step)

Read the token from the URL fragment (`#token=...`), remove it from the visible address using history.replaceState after retaining it in session storage, and never send it to analytics. Use `Referrer-Policy: no-referrer`. A token grants access to one ride; anyone holding that link can operate that ride until expiry. It is not a separate identity check.

POST JSON to the tracking webhook with `X-Ride-Token: <token>`.

Requests:

```json
{"action":"status"}
{"action":"consent","consent":true}
{"action":"points","seq":0,"points":[{"lat":3.1,"lon":101.6,"accuracy":8,"ts":1800000000}]}
{"action":"finish"}
```

`ts` is Unix seconds, not JavaScript milliseconds. Sample approximately every 5 seconds, send batches about every 15–30 seconds, maximum 60 points per batch. Start with seq 0, then increment only after the previous batch is acknowledged. Retrying the same sequence cannot add distance twice. Persist pending batches and the sequence until acknowledged; use status.lastSeq to recover after reopening. Only one sending tab should operate a ride. Keep retry backoff bounded and show unsent data to the user.

Request consent only after a clear user action. Obtain browser GPS permission before sending the consent action. If permission is refused, offer `finish BIKE` in WhatsApp to release the reservation. Flush the pending batch before finish and stop the geolocation watcher when finished. Missing GPS periods are gaps, not fabricated distance. Never claim tracking continues reliably when the screen is locked.

Responses include rideId, bike, state, distanceKm, startedAt, finishedAt, lastFixAt, stale, gaps, estimated, lastSeq, rideSeconds and reservedSeconds. Distances are estimates. This version retains only the last accepted fix and aggregate distance, not full route history. It does not provide a route map.

Expected errors: 400 malformed GPS/body, 401 invalid link, 403 missing consent, 409 missing batch, 410 expired link. Internal service failures stop the workflow; the webpage must treat non-JSON/5xx/timeouts as retryable failures, never successful saves. Configure rate limits and body size limits at the public proxy before production.

Finishing on the page returns the saved summary on that page. `trip BIKE` or `finish BIKE` retrieves it through WhatsApp. The browser endpoint deliberately does not send unsolicited WhatsApp messages or expose partner phone numbers.

## Detection and correctness boundaries

- Ride start: GPS-derived speed of at least 10 km/h sustained for 15 seconds. This is a configurable heuristic, not proof of riding. It may miss slow rides or confuse other transport. Points immediately before confirmation contribute to the start distance.
- Reject fixes with accuracy worse than 35 m. Reject jumps implying over 160 km/h. Ignore small movements inside an accuracy-based noise threshold.
- Gaps over 60 seconds break the distance segment; do not connect the missing route with a straight line. Display the estimate as incomplete.
- Stops do not finish the ride. Only explicit finish does. No GPS signal is not evidence of return.
- Links expire after 12 hours. Expired rides still block the bike until their owner acknowledges return with finish. Long rides need a new session after return; this version does not refresh expired links.
- State survives helper/n8n restarts. Back up the tracking volume together with TRACKING_SECRET; changing the secret invalidates existing links.
- SQLite transactions prevent competing partner reservations. Serial production executions avoid check/write races with Sheets within this instance. Direct edits to Sheets or another automation can bypass that protection; a shared transactional rental database is needed before supporting multiple writers.
- WhatsApp message IDs deduplicate partner commands for 7 days. The original financial commands are not yet protected against every webhook retry; do not treat this draft as production accounting until that is addressed.
- No GPS-based billing, theft detection, full path reconstruction, automatic trip-end detection or background mobile tracking is claimed.
- Session records are retained locally until an explicit retention/backup policy is configured. Raw location history is not stored. n8n execution payload retention is disabled for both tracking-related workflows to avoid keeping private links and GPS data in logs.

## Verification checklist

Automated tests cover durable restart state, distance calculation, duplicate batches, invalid tokens, consent, expiry, wrong-partner finish, rental conflicts, simultaneous takes, GPS jitter, sequence errors, missing-signal gaps, and repeated finish.

Before live use, test with a copy of Sheets: empty sheets; take/finish; out while a partner ride is open; take while a rental is open; status; normal out/in; expense; summary; unauthorized sender; stale signal; airplane mode; permission refusal; screen lock; webhook retries; server restart. Compare estimated distance with an odometer. Confirm the real browser preflight and HTTPS deployment.
