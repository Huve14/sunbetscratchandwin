# Sunbet Scratch & Win

A promoter-assisted kiosk with an entry form, three-card selection, touchscreen scratch reveal and Sunbet claim codes. The kiosk resets after 90 seconds. The password-protected admin page at `/admin` shows participation, venue activity, inventory and a CSV export.

## Run locally

1. Install Node.js 22.13+ and run `npm ci`.
2. Copy `.env.example` to `.env.local` and configure the shared project's legacy anon JWT.
3. Run `npm run dev` and open `http://localhost:3000`.

Use `npm run lint` and `npm run build` to check changes. For hosting, set `NEXT_PUBLIC_SITE_URL` to the Sunbet site URL and supply the same two server-only Supabase variables.

## Shared Supabase backend

The migrations in this repository create the private `sunbet_scratch` schema and its single `entries` table in project `hujrxpidoaoduqzhdfzm`. The Sunbet Edge Function, `sunbet-scratch-api`, uses service-role RPCs. Deploy it with JWT verification enabled. The site uses the legacy anon JWT at the Edge Function gateway. Keep the service-role key in Supabase.

Configure `SUNBET_ADMIN_PASSWORD_HASH` as the SHA-256 hex digest of a unique admin password of at least 12 characters. Set `SUNBET_ADMIN_SESSION_SECRET` to a separate high-entropy secret. Set both as Supabase Edge Function secrets.

## Campaign setup

The migration installs a draft with an empty prize and venue list. Supply approved settings in a follow-up migration that replaces `sunbet_scratch.campaign()` and returns the same JSON structure. Add venue names, start and end timestamps, the qualifying purchase amount, consent version, and HTTPS URLs for the competition rules and privacy notice. Add prizes with unique codes and a tier of `gold`, `silver`, or `bronze`. Each prize has a name, description, `isWinner`, `totalQuantity` and `weekendQuantity`. Keep prize codes stable after opening.

Draws happen when a card is selected. A database lock serializes allocations and enforces both total and per-weekend stock. The weekend bucket is the Saturday date of the current Africa/Johannesburg week. Entry, selection, reveal and claim timestamps are recorded on the same row. Promoters verify receipts in person, as in the original kiosk. The form stores a random request ID so a retry of the same submission returns the original play.

Set `inventoryFinal` to true and `status` to `active` with the approved settings in place, then run a controlled kiosk test before opening it to customers.
