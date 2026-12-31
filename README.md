# Kya Scene Hai?

Scene is a party invitation app built with Next.js and Postgres. Hosts can manage multiple events, guest lists and RSVP limits. Guests can reply without signing up, then save a personalised image to share or create a phone/password account.

## Run locally

Use Node 24. You need a Postgres database: either Docker for a local one, or a connection string from a hosted provider.

1. Run `npm ci`.
2. Copy `.env.example` to `.env.local`. With Docker, run `docker compose up -d --wait`. Otherwise replace `DATABASE_URL` with your hosted connection string.
3. Run `npm run db:setup` to create the tables. It is safe to repeat.
4. Run `npm run dev -- -H 127.0.0.1` and open http://127.0.0.1:3000/host to create an account.

For a production build use `npm run build` and `npm start`. Stop the dev server before building.

After building, run `npm test`. Tests use the Docker database unless TEST_DATABASE_URL is set, never DATABASE_URL. Each run creates its own schema and drops it afterwards. Set CHROMIUM_PATH if Chromium is outside /usr/bin/chromium, or run `npx playwright install chromium`. Screenshots are saved in test-results.

## Deploy

This setup uses free plans only: Vercel Hobby, which is for personal, non-commercial use, and Neon Free for Postgres. Both have usage limits. Don't add a payment method or upgrade, and check the current limits before a large event.

1. Create a Postgres database, for example on Neon, in Singapore. `vercel.json` runs the app there too. Change both together if you pick another region.
2. Import this repository in Vercel and set `DATABASE_URL` to the pooled connection string.
3. Deploy. The `vercel-build` script creates missing tables before building.

Use a separate database for Vercel preview deployments, or test replies will land in the live guest lists.

## Hosting

Use fictional data. Create a scene and save a private draft with just a title. This browser tab also recovers unpublished edits on refresh when session storage is available. Explicitly save the draft before closing the tab. Published events use Indian Standard Time. The RSVP deadline defaults to the start and calendar entries default to three hours. Anyone with access to the preview and the invitation link can see the venue. A local link only works on the same machine.

To try guest access, open the invitation in a separate browser profile. Refresh the host guest list to see changes. Cancelling replaces the invitation with a notice. Deleting permanently removes the event and its RSVPs.

## Descriptions

Long notes to guests show their first three lines with a **Read more** button, on the invitation and in the host's preview.

## Suits

Hosts switch on **Card teams** on the second page of the scene editor. It's off by default, and everything below applies only when it's on. Switching it off hides the teams but keeps the suits guests picked.

The first time a guest confirms they're going, a deck fans open and they pick one of four aces. The card flips to that suit's joker, then they land on the share screen. The suit becomes their logo in the header, saved with their RSVP and account.

Suits also split each party into four teams. A suit is left out of the deck once it is 2 or more guests ahead of the smallest team, counting only guests who are going. The server checks again when a guest picks, so simultaneous picks can't unbalance the teams. A guest who already has a suit joins that team at their next party if it's open, and picks again if it isn't. Hosts see the teams above the guest list, and guests see theirs on the card they can download and share. That card is only for fun and isn't needed for entry.

Guests who answer Maybe see the cards only once they switch to Going. Anyone who skips, and any host, can pick a suit from the account menu. The card images and suit icons in public/cards are drawn by `node scripts/cards.mjs`. Undercover has its own deck.

## Party games

The joystick on an invitation opens the party's games at `/invite/<id>/games`.
The one on the home page opens `/games`, which goes straight to your current
party's games, or lets you choose when you have more than one.

### Undercover

A secret-mission game for the whole night. The host switches it on in the
editor, on the page with the guest questions. That also switches on card teams
and hides everyone's suit, which becomes their secret team.

1. Guests who are going open the joystick and join.
2. The host opens **Run Undercover** from the party page, fixes any made-up
   names and starts the game whenever they like. Guests in the lobby see how many
   agents are ready, never who, and their phones move on by themselves. For a big screen, cast the phone in **Party view**
   or log in as the host on a TV. Party view shows no secrets.
3. Everyone gets a rank and a secret mission, with 10 minutes to accept it.
   Once, they can ask for a second mission and choose between the two. Both stay
   on hold until then, and the other one goes back. After that, guessing opens. Latecomers can join until gameplay
   ends, with their own 10 minutes. Nobody can accuse them until they've chosen.
4. The host checks claims in person, ends gameplay and runs the reveal with one
   **Next** button on the same page. Every phone follows along.
5. Resetting opens a new lobby. Finished games stay under **Previous games**
   for guests and the host, until the host deletes them.

The how-to-play video is in `public/undercover`, at 720p for phones (under
**Rules**) and 1080p for the host's screen (in party view before the game, and
in the controls). To replace it, keep the same file names
and raise `VERSION` in `app/undercover/Film.tsx`, because devices keep a copy.

How it works:

- The cards in `public/undercover` come from the crayon edition of the
  Undercover UI kit, saved as pictures so they need no font. `kit.tsx` has its suits and
  icons, and `undercover.css` its colours, buttons and rows.
- `app/undercover/game.ts` holds the rules and decides what each person may
  see. `score.ts` does the scoring, awards and reveal script. `rules.ts` has
  the settings.
- The server works out the stage from saved times, so there are no background
  jobs. Pages ask for updates every few seconds.
- Activity shows in the ticker 30 to 90 seconds late, so nobody can match it to
  someone's phone. Host messages show straight away.
- The host can't play, because the host page shows every secret.
- No new environment variables. `npm run db:setup` adds the tables.

`npx playwright test undercover` plays a whole game with 25 made-up guests in a
throwaway schema and saves screenshots to `test-results/`.

## Party playlist

Hosts switch on **Party playlist** on the second page of the scene editor. Only guests who are going can see it, and each can add up to 5 songs. If they change their reply, the playlist closes to them and their songs stay. Hosts can add, remove and play all of them. Songs play in YouTube's own player, so ads may appear. Only the host sees who added what.

Searching needs a free YouTube key. Without one, guests can still paste YouTube or YouTube Music links.

1. In the Google Cloud console, create a project and enable **YouTube Data API v3**. No billing account is needed.
2. Create an API key and restrict it to YouTube Data API v3.
3. Add it in Vercel as the environment variable `YOUTUBE_API_KEY`, then redeploy. Never commit it.

Google allows 100 free searches a day per project. To make them last, results are shared between guests for a day, and each guest gets 10 new searches a day. When they run out, pasting links still works.

## Guest questions

The scene editor has two pages: details, then guest questions. Hosts can switch on food preference, drinks, dietary restrictions, a song suggestion and a message for the host. Food and drinks use the host's own options, up to 12 each. Guests pick one food option and any number of drinks. All answers are optional and only the host sees them, in the guest list. Guests who can't make it are only offered the message. Switching a question off hides it from new replies and keeps answers already given.

## Swiggy address

Hosts can paste a shared address link from Swiggy. Guests then see an **Open address in Swiggy** button on the invitation. Links on swiggy.com and swiggy.onelink.me are accepted. Extend isSwiggyLink in app/event.ts if Swiggy uses another domain. Anyone with the invitation link can open it.

## Posters

Hosts can upload a poster while creating or editing a scene. It replaces the default artwork on the invitation, sharing card and dashboard. The browser shrinks it to a JPEG under 1 MB, which also strips photo metadata such as location. Posters are stored in Postgres, so they count towards the database's storage limit. Deleting a scene or replacing its poster deletes the old file. Run `npm run db:setup` after updating an existing local database.

## Data

Records live in the Postgres database at DATABASE_URL. Replies saved by earlier versions in .data/scene.sqlite are not imported. A guest who clears cookies before registering cannot reclaim a reply by phone alone. Signing in joins the session that is already open, so a host can use a phone and a TV together. Logging out ends it on every device. Session cookies expire after 30 days.

The app accepts Indian mobile numbers. It stores salted scrypt password hashes and limits login attempts per number. Accounts have no SMS verification. Only an operator with database access can issue recovery codes. SMS verification is left out because it needs a paid service, so treat phone numbers as self-reported. Automated RSVPs are not limited, so share invitation links only with people you trust.

## Independent guest replies

Turn on Add end time to provide an explicit end. Turning it off clears the value. Paste an HTTPS Google Maps link to send guests directly to a pin, or leave it blank for a search using the venue and city.

Copy invite link shares the event URL only. Each friend submits a separate RSVP and can type an optional inviter name. This name is self-reported and visible in the host guest list. Existing two-person RSVPs keep their extra spot until the holder releases it or changes attendance. Friends still need access to the private preview while testing.

## Host recovery

Run `npm run host-code` with DATABASE_URL set in `.env.local`. If there is more than one event owner, add their number: `npm run host-code -- 9876543210`. Confirm who is asking first, because the code gives full access to that account. Open the private file `.data/host-recovery.txt` and paste the code into **Forgot password?** on the host page. Keep that file out of version control and shared archives. It expires after an hour. A new code or successful login invalidates it. Resetting the password also invalidates earlier sessions. Use a verified recovery channel before deploying publicly.
