# Kya Scene Hai?

Scene is a local party invitation app. Hosts can manage multiple events, guest lists and RSVP limits. Guests can reply without signing up, then save a personalised PNG pass or create a phone/password account.

## Run locally

Use Node 24 with built-in SQLite. Run `npm ci`, then `npm run dev -- -H 127.0.0.1`. Open http://127.0.0.1:3000/host to create an account. The sample invitation stays at the root. For a production build use `npm run build` and `npm start`. Stop the dev server before building.

After building, run `npm test`. Set CHROMIUM_PATH if Chromium is outside /usr/bin/chromium. Tests use a separate temporary database and save screenshots in test-results. The sample RSVP cutoff is 16 January 2027 at 8 PM IST. Update the fixture in app/event.ts after the cutoff.

## Hosting

Use fictional data. Create a scene and save a private draft with just a title. This browser tab also recovers unpublished edits on refresh when session storage is available. Explicitly save the draft before closing the tab. Published events use Indian Standard Time. The RSVP deadline defaults to the start and calendar entries default to three hours. Anyone with access to the preview and the invitation link can see the venue. A local link only works on the same machine.

To try guest access, open the invitation in a separate browser profile. Refresh the host guest list to see changes. Cancelling replaces the invitation with a notice. Deleting permanently removes the event and its RSVPs.

## Local data

Records stay in .data/scene.sqlite unless SCENE_DATA overrides that directory. The first run migrates the old guest table to event-specific responses, retaining the original table as original_guests. A guest who clears cookies before registering cannot reclaim a reply by phone alone. Signing in rotates the session, so only the latest login stays active. Session cookies expire after 30 days.

The app accepts Indian mobile numbers. It stores salted scrypt password hashes. Local accounts have no SMS verification. Only a local operator can issue recovery codes. Before public use, migrate SQLite to persistent storage, verify phone ownership, implement recovery and harden abuse limits. Vercel functions cannot persist this SQLite file.

## Independent guest replies

Turn on Add end time to provide an explicit end. Turning it off clears the value. Paste an HTTPS Google Maps link to send guests directly to a pin, or leave it blank for a search using the venue and city.

Copy invite link shares the event URL only. Each friend submits a separate RSVP and can type an optional inviter name. This name is self-reported and visible in the host guest list. Existing two-person passes keep their extra spot until the holder releases it or changes attendance. Friends still need access to the private preview while testing.

## Local host recovery

For the private prototype with exactly one event owner, run `npm run host-code` from the workspace after the app has initialised the database. Open the private file `.data/host-recovery.txt` and paste the code into **Forgot password?** on the host page. Keep that file out of version control and shared archives. It expires after an hour. A new code or successful login invalidates it. Resetting the password also invalidates earlier sessions. Use a verified recovery channel before deploying publicly.
