# Calendar and profile rollout

Deploy the Railway worker before the Portal. Use one writer and its existing persistent volume, worker credential and Apps Script session endpoint. Keep Discord delivery off during review.

## Verify before enabling

1. Run node scripts/calendar-check.mjs and node scripts/portal-discord-check.mjs. Tests use synthetic users, a temporary volume and a mock channel.
2. Enable PORTAL_DISCORD_LOGIN on the worker only after verifying the production OAuth redirect and Discord application configuration. Confirm a linked Discord user reaches their public player page through /profile. An unlinked account must stay on the account screen. Check the existing Little Helper and Aurora flows separately.
3. Open Commissioner → Events → 2027 Calendar at /commissioner/calendar. Set registration dates together. Check homepage, calendar and export after saving. The nine fixed event destinations and artwork choices are curated. Changing an event window replaces its old detailed export entries with a single window until its milestones are revised. Make schedule changes before sharing exports. Previously imported files do not automatically update. If the worker is unavailable the public views use the bundled schedule.
4. Use a read-only Discord text channel named event-calendar. Allow the bot to view and send, allow members to read, and deny everyone permission to send. Check role overrides. Pin the annual schedule and https://lobo-infinity-portal.vercel.app/calendar. Set EVENT_CALENDAR_CHANNEL_ID on the worker. Keep EVENT_CALENDAR_SEND off until the channel and content are approved. No new channel is created by this code.
5. With EVENT_CALENDAR_SEND=true the worker checks each minute from 9 AM Eastern through the end of the day. Confirmed events with reminders selected get registration open, seven days and one day before registration closes, and play begins. Reminders before registration opens are skipped. A dated custom announcement is independent of status, allowing cancellation notices. Review scheduled copy when postponing. The persistent ledger deduplicates successful sends by event, date and message type. A crash between Discord acceptance and ledger write can require manual duplicate cleanup. Missed days do not backfill.

## Private registry

Run node scripts/registry-reconcile.mjs on the mounted worker. The optional argument is a private JSON file containing an array of source objects. Each has a canonical source label and entries with key and code fields. Use a single source label for copies of the same roster. Do not upload input files to GitHub. The report omits codes and never writes records. Review conflicts and keep tau24 on hold.
