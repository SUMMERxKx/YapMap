# Yap

**The app that gets you off the app.**

Yap is a mobile app for iOS and Android that helps people in the same place, like a café or a campus lounge, have a spontaneous conversation in person. You go live when you're up for a chat, see who nearby is up for one too, say hi, and if they accept, you go and talk.

This is the final project for **COMP 2160 (Section 01), Mobile App Development 1**.

**Team:** Samar Khajuria and Manik Singh

## How it works

1. Create an account or sign in, then set up a short profile.
2. Set your duration (any length from 5 to 60 minutes) and optional note in **Live preferences** during setup or in Settings, then tap the green YAP button to go live.
3. See other people nearby who are live too. Personal location pins and distances are not shown, but being nearby, and meeting details you write, can show you are close.
4. Say hi to one person. They have 5 minutes to accept or decline.
5. If they accept, you both see each other's photo and note, and meet in person.

While you're live you can leave Yap or lock your phone and stay live until you go offline or your
time runs out. Android shows a "You're live on Yap" notification and iPhone shows a Live Activity
with the time left, and someone saying hi raises a notification.

Block and report are always two taps away.

Profiles open as a photo-first story: large rounded portraits, an intro, prompt answers woven
between the photos, interest chips and the optional live note. Scroll to see the remaining
photos. Say hi stays at the bottom and the safety menu is at the top. An incoming request shows the same story, with the countdown,
Not now and Accept pinned at the bottom. Profiles show a first name and, when given, the full last name,
and gender only when shared. They never display a location or distance.

The Profile tab starts with your main photo and name, then your Yap card (a photo, your intro,
your first prompt and interests, marked Ready once the profile is complete). Without prompts the
card suggests adding one. **Edit profile** or the pencil on the
photo opens the profile editor; the gear opens Settings.
**Preview** shows the same story other people see, including your note only while
live. Use its back arrow to return to your profile overview.

Edit profile has a photo grid of up to six photos, the first being your main photo (tap a photo
to make it the main one), an About you list (name, gender, intro), your prompts and your
interests. Each row opens its own editor, and **Preview** shows
the unsaved changes as people nearby will see them. Nothing is saved until **Done**, which checks
the same rules as setup.

This release has no selfie or face verification, and profiles are not verified. The earlier
selfie code is parked on the `future/face-verification` branch and tracked on the backlog (see
[issue 17](https://github.com/SUMMERxKx/YapMap/issues/17)).

## Tech

- React Native with Expo (SDK 57) and TypeScript
- Expo Router for navigation
- Backend: Supabase — Postgres (+PostGIS) with row-level security, database functions for
  every write, Realtime for requests and chat, and private photo storage. The SQL lives in
  `supabase/migrations/`; `supabase/README.md` explains how to change it.

## Run it

```bash
nvm use            # Node 22
npm install
npm start          # scan the QR code with Expo Go on an iPhone or Android phone
```

`npm start` runs `expo start --go`. Plain `npx expo start` would open in development-build mode
(the project includes `expo-dev-client` for EAS development builds), which Expo Go can't load;
press `s` in the terminal to switch, or use `npm start`.

Staying live in the background, the "You're live on Yap" notification and the Live Activity don't
work in Expo Go: there you stay live only while Yap is open, and Go live says "Keep Yap open to
stay visible." Use a development or preview build on a real phone to try them.

Testing against the real backend:
- Start at the Yap mascot and brand screen: **Create account** or **Sign in**.
  Create account asks for email, then a password (8+ characters, with a show/hide control),
  on separate screens. The password step shows the Terms, Community Guidelines and Privacy
  Policy agreement above **Next**. Supabase then emails an 8-digit code to confirm the address.
  The email, password and code screens count 1/3 to 3/3 with Back. After the existing 18+
  consent screen, profile setup counts on its own from 1/7 (a required first name and optional
  last name) to 7/7: name, gender, intro, prompts (optional, up to 3), interests, photos (3 to 6,
  the first is the main photo) and live preferences. After setup, sign in with email and password.
  Emails are sent through the custom SMTP sender configured on the Supabase project.
- Auth and profile-setup fields do not autofocus. Tap a field to open the keyboard; Next and the
  password-step agreement stay above it. The question can scroll on small screens or with large text.
  Check on an iPhone SE and Android with the keyboard open, including validation errors,
  showing/hiding the password, returning to email, and following each agreement link.
- Phone/SMS verification and Apple/Google sign-in are deferred to the backlog; this flow uses email only.
- Forgot your password? "Forgot password" on the sign-in screen emails an 8-digit code,
  then you choose a new password. Accounts created before passwords existed (when sign-in
  was by emailed code only) have no password yet: they use "Forgot password" once to set
  one. A signed-in user can change their password in Settings (the gear on the Profile tab).
- The core loop needs two phones signed in with different emails, close to each other (the
  same room always counts: the server compares squares of about 100 m), both live.

## Supabase dashboard setup (owner, one time)

Password sign-in needs these settings on the hosted Supabase project. The app can't open
email links, so every email shows an 8-digit code (`{{ .Token }}`) instead.

- **Authentication -> Sign In / Providers -> Email**: Email provider enabled (password
  sign-in), **Confirm email** ON, and minimum password length **8**.
- **Authentication -> Emails -> Templates -> Confirm signup**: keeps showing `{{ .Token }}`
  (the 8-digit code that confirms a new account).
- **Authentication -> Emails -> Templates -> Reset password**: show `{{ .Token }}` (an 8-digit
  code) instead of the link, with a subject such as "Reset your Yap password".
- For both templates, paste the body of `supabase/templates/confirmation.html` and
  `recovery.html`: they put the code on its own large line, so it is easy to copy and paste
  into the app's code screen.
- **Magic link** template: no longer used by the app, since sign-in by emailed code alone
  was replaced by email and password.
- **Authentication -> Hooks -> Before User Created**: enabled, type **Postgres**, function
  `public.before_user_created` (from `20261026180208_safety_fixes.sql`). It refuses banned and
  throwaway email addresses and more than 20 sign-ups a day from one IP address. The local stack
  switches it on in `supabase/config.toml`.

Run the live preference storage and session regression tests with
`node --test scripts/live-preferences.test.cjs` after installing dependencies.

## Code tour

- **Technical report:** [`docs/technical-report/yapmap-technical-report.pdf`](docs/technical-report/yapmap-technical-report.pdf) describes the architecture, data model, data flows and every feature in depth.
- **Entry point:** `src/app/_layout.tsx` (Expo Router). It routes people through sign-in, profile
  setup and into the app with guarded stacks.
- **Screens** live in `src/app/` — a file is a route, a `_layout.tsx` is a navigator. The signed-in
  tabs are Go live, Nearby, Map and Profile. Live preferences are saved per account on the device.
  The live screen links to them near the bottom; saving while live updates the current note,
  and duration changes apply to the next session.
  Nearby turns green and gently pulses when people are live nearby, stopping on that tab
  or when nobody is nearby. Reduced motion keeps the indicator still. Nearby alerts never interrupt a screen.
- **State** lives in `src/state/store.ts`: one small store; screens read slices with
  `useStore(selector)` and call its exported actions. `src/state/profile-draft.tsx` holds the
  answers while someone moves through profile setup.
- **Backend** calls go through `src/data/api.ts`, which wraps the Supabase client in
  `src/data/supabase-client.ts`; screens never talk to Supabase directly. `src/data/types.ts` holds
  the data shapes, `src/data/constants.ts` the fixed lists and limits, and
  `src/data/database.types.ts` the types generated from the database.
- **Hooks** for the clock, countdowns, location and the Nearby list are in `src/hooks/`; small pure
  helpers for wording (times, names) are in `src/lib/`.
- **Staying live in the background** is in `src/live/`: the position updates with the Android
  notice, the iPhone Live Activity, the check-in with the server once a minute, and the local
  notifications. The store starts and stops it with the live session.
- **Components** are grouped by purpose in `src/components/` (`ui`, `profile`, `live`, `chat`,
  `safety`, `events`, `account`, `mascot`); colours, spacing and type come from `src/theme`. Feature switches, the
  Supabase project address and the legal and support links are in `src/config/`.
- **Event icons:** `EVENT_CATEGORIES` in `src/data/constants.ts` maps the value stored on each
  event to its Ionicons icon and spoken name; `src/components/events/event-icon.tsx` draws it.
- **App icon, splash and favicon** are all generated from `assets/brand/yap-mark.svg`, the
  Live Beacon mark. After changing the SVG, run `npm run icons` and commit the new images. The
  app draws the same mark with `src/components/brand/yap-logo.tsx`, and `npm run test:brand`
  checks the two match.
- **The Yap cat** (the mascot on empty, waiting and error screens) is drawn in
  `assets/mascot/*.svg`, one file per pose. After changing a drawing, run `npm run mascot` to
  regenerate `src/components/mascot/mascot-art.ts` and commit both; `<Mascot pose="dizzy" />`
  draws it. Pass `mascot="..."` to `EmptyState` to use it there.
- **Press feedback, loading placeholders:** tappable surfaces use `usePressFeedback`
  (`src/components/ui/press-feedback.ts`) so they all shrink and darken the same way, and
  loading lists show `Skeleton` blocks (`src/components/ui/skeleton.tsx`) instead of a spinner.
- **Double taps and odd input:** buttons, rows and cards ignore a second tap while the first
  one's action runs (`useGuardedPress` in the same file); give a `Button` the async function
  itself (`onPress={save}`) so it can wait for it. Typed text goes through `src/lib/clean-text.ts`
  before it is saved, matching the database's check constraints, and picked photos through
  `src/lib/picked-photo.ts`. Deadlines from the server are compared with `serverNow()`
  (`src/lib/server-clock.ts`), so a phone with a wrong clock still counts down correctly.

## Releasing

- **Store builds** are made with EAS Build (`eas.json`: `development`, `preview` and `production`
  profiles). [`docs/STORE_SUBMISSION.md`](docs/STORE_SUBMISSION.md) has the commands, the one-time
  setup (Apple and Google accounts, the Android Google Maps key, publishing the legal pages) and
  the answers for every store form.
- **Identifiers:** `ca.samarxkx.yapmap` for the iOS bundle and the Android package (`app.json`).
- **Legal:** the privacy policy, terms, account-deletion page, child safety standards and the
  moderation process are in [`docs/legal/`](docs/legal/). The public pages are the static site in
  [`site/`](site/), deployed on Vercel. The app links to the published privacy policy and terms at the
  addresses in `src/config/links.ts`; Community guidelines and Acknowledgements are screens
  inside the app (`src/app/guidelines.tsx`, `src/app/acknowledgements.tsx`).
- **Open-source licences:** after adding, removing or updating a dependency, run `npm run licenses`
  and commit `src/data/third-party-licenses.json` (the Acknowledgements list).
- **Moderation:** slurs and abusive words are refused by the database (`private.blocked_words`), and
  reports are reviewed daily as described in [`docs/legal/moderation.md`](docs/legal/moderation.md).

## Checks

```bash
npm run typecheck    # generates the Expo Router route types, then runs TypeScript
npm run lint
npm run test:auth    # stepped auth, verification/reset, optional names and keyboard scaffold
npm run test:profiles # profile rendering, privacy, navigation and request-state regressions
npm run test:background-live # check-ins, the Android notice text, tracking and notifications while live
npm run test:edit-profile # Edit profile, the photo grid and the prompt screens
npm run test:profile-api # how photos and prompts are read and saved
npm run test:theme   # the theme choice in Settings: applying, saving and falling back to System
npm run test:duration # the live duration slider: 5-minute steps from 5 to 60, live readout, screen readers
npx expo-doctor
```

The profile tests render the real screen components with native controls and network/store
boundaries stubbed. See [`docs/PROFILE_SCREENS.md`](docs/PROFILE_SCREENS.md) for the layout
references and the iPhone SE / Android device checks.

With Docker running, the database checks are:

```bash
supabase start && supabase db reset   # every migration from an empty database
supabase test db                      # the pgTAP checks in supabase/tests
npm run db:types:check                # src/data/database.types.ts matches the migrations
```

There are no GitHub Actions. Run all of these yourself before merging a pull request, along with
the iOS and Android bundle builds (`npx expo export`) and the migration file names check
(`npm run db:check-migrations`). `docs/RELEASING.md` lists every check with its command, and
covers branch protection, versioning, EAS builds, shipping database changes and rollback.
