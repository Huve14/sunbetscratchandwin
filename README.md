# Sunbet Scratch & Win

A promoter-assisted kiosk with an entry form, three-card selection, touchscreen scratch reveal and Sunbet claim codes. The kiosk resets after 90 seconds. The password-protected admin page at `/admin` shows participation, venue activity, deposit tiers and a CSV export.

## Run locally

1. Install Node.js 22.13+ and run `npm ci`.
2. Copy `.env.example` to `.env.local` and configure the shared project's legacy anon JWT.
3. Run `npm run dev` and open `http://localhost:3000`.

Use `npm run lint` and `npm run build` to check changes. For hosting, set `NEXT_PUBLIC_SITE_URL` to the Sunbet site URL and supply the same two server-only Supabase variables.

## Shared Supabase backend

The migrations in this repository create the private `sunbet_scratch` schema and its single `entries` table in project `hujrxpidoaoduqzhdfzm`. The Sunbet Edge Function, `sunbet-scratch-api`, uses service-role RPCs. Deploy it with JWT verification enabled. The site uses the legacy anon JWT at the Edge Function gateway. Keep the service-role key in Supabase.

Configure `SUNBET_ADMIN_PASSWORD_HASH` as the SHA-256 hex digest of a unique admin password of at least 12 characters. Set `SUNBET_ADMIN_SESSION_SECRET` to a separate high-entropy secret. Set both as Supabase Edge Function secrets.

## Campaign setup

The campaign starts in draft. Supply approved venues, start and end timestamps, consent version, and the HTTPS privacy-notice URL in `sunbet_scratch.campaign()`. Set `rulesUrl` when campaign-specific rules are available. Set the status to `active` once these details are confirmed. The first venue selected is saved in that kiosk's browser for the activation and reused for each entry.

The promoter verifies each customer's deposit in person. PostgreSQL assigns Bronze for R50–R150.99, Silver for R151–R999.99, and Gold from R1,000. Gold is a Money Machine entry. Every card reveals the same outcome for a given deposit. Entry, selection, reveal and claim timestamps are recorded on the same row. A retry of the same submission returns the original play.

## Kiosk test window

For a timed rehearsal, set the campaign status to `test`, use `Sunbet Kiosk Test` as the sole venue, and provide an explicit start and end time plus a consent version beginning with `kiosk-test-`. The kiosk labels test results and stores those records in Supabase with the test venue and consent version. Use sample details for rehearsals.
