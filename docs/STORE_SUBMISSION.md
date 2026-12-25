# Releasing Yap on the App Store and Google Play

Everything needed to build Yap for the stores and fill in their forms, in order. The everyday
flow (the checks, versioning, shipping database changes, rollback) is in [`RELEASING.md`](RELEASING.md). The answers
below match what the app and database do as of November 2026. If the app starts collecting
something new, update this file, `docs/legal/privacy-policy.md` (and its published copy
`site/privacy.html`) and `expo.ios.privacyManifests` in `app.json` together.

## Closed launch: an invite-only beta

Yap launches as an invite-only beta, first for invited testers in Kamloops, BC. Vancouver may
come next. Kamloops is a limit on who is invited, not something the app enforces: there is no
region lock or geofence, so an invited tester can use Yap anywhere. The public pages say the
same: the support home (`site/index.html`), the terms (sections 1 and 6) and the privacy
policy ("Beta testing").

**iPhone: TestFlight.**

- **Internal testing** is for up to 100 App Store Connect users on the team. Builds reach them
  without review. Use it for your own phones.
- **External testing** is for up to 10,000 testers. The first build goes to Beta App Review once
  it is added to an external group, and Apple may review later builds too. Apple needs a beta
  app description, a feedback email (`support@samarxkx.dev`) and beta review information with
  sign-in details for a review account (section 6).
- Invite Kamloops testers **by email** rather than a public link, because anyone with a public
  link can join. If you do use one, set a tester limit and share it only with people you invite.
- Testers send feedback and screenshots from the TestFlight app, and crash reports appear in
  App Store Connect. The privacy policy covers both ("Beta testing").

**Android: Google Play closed testing.**

- Upload the `.aab` to a **closed testing** track (Test and release → Testing → Closed testing).
  Add testers with an email list or a Google Group, then send them the track's opt-in link. Only
  people on the list can join.
- Set the track's countries to **Canada**. That limits where the test is offered on Play, not
  where the app works.
- Google reviews closed testing releases before testers get them. Finish the app content
  declarations first: privacy policy, app access (section 6), ads, content rating and target
  audience (section 5), Data safety (section 4, required on closed tracks too) and the child
  safety standards URL.
- A new personal Play account needs a closed test with at least 12 testers opted in for 14 days
  in a row before it can apply for production. The Kamloops beta can be that test if testers
  stay opted in. Internal testing does not count.

**What the stores review.** Beta App Review and Play's closed track review check the build
against the same rules as a public release: user-generated content safety (report, block,
terms), privacy disclosures, account deletion and working review access. Everything below
applies to the beta as well.

**Tester invitations.** Say that Yap is an invite-only beta for adults 18 and over, link the
terms (https://yap.samarxkx.dev/terms) and privacy policy (https://yap.samarxkx.dev/privacy),
and explain how to send feedback (TestFlight, or `support@samarxkx.dev`). Also tell testers that
the TestFlight and Google Play tester lists are kept by Apple and Google, separate from Yap, so
deleting their Yap account does not take them off. To be removed, they email
`support@samarxkx.dev` or tell us when they leave the beta, and we remove them within 30 days.
Never promise verified profiles or a selfie check.

## 0. One-time setup

1. **Developer accounts.** Apple Developer Program (USD 99/year, https://developer.apple.com/programs/)
   and a Google Play Console account (USD 25 once, https://play.google.com/console/signup).
   A new *personal* Play account must run a **closed test with at least 12 testers for 14 days**
   before it can publish to production, so start that early.
2. **App identifiers.** `app.json` uses `ca.samarxkx.yapmap` as the iOS bundle identifier and the
   Android package. Change both before the first upload if you want something else; after an
   upload they can never change.
3. **Publish the support and legal site** from `site/` (deploy steps in `site/README.md`;
   policy sources in `docs/legal/`):

   | Page | Address |
   | --- | --- |
   | Support home | https://yap.samarxkx.dev |
   | Community guidelines | https://yap.samarxkx.dev/guidelines |
   | Child safety standards | https://yap.samarxkx.dev/child-safety |
   | `privacy-policy.md` | https://yap.samarxkx.dev/privacy |
   | `terms-of-service.md` | https://yap.samarxkx.dev/terms |
   | `delete-account.md` | https://yap.samarxkx.dev/delete-account |

   Keep the Markdown sources and published HTML identical when updating a policy. Verify
   every public URL after deployment. If the origin changes, change `src/config/links.ts` too.
   Enter the child safety standards URL in Play Console when completing its certification.
4. **Support email.** The app, the policies and the store listings use `support@samarxkx.dev`
   (`SUPPORT_EMAIL` in `src/config/links.ts`). Make sure that mailbox receives mail; reports of
   abuse that arrive there must be handled within 24 hours (`docs/legal/moderation.md`).
5. **Database migrations.** The hosted project must have every migration in
   `supabase/migrations/` (`supabase/README.md`, step 4), including
   `20261022100308_content_moderation.sql` (the word filter and `private.suspend_user` the
   stores ask for) and `20261022103744_break_it_hardening.sql` (the text rules and daily
   limits). `20261026180208_safety_fixes.sql` also needs the Before
   User Created auth hook switched on in the dashboard (README, "Supabase dashboard setup").
   Check again before each release: after `supabase link`,
   `supabase migration list` shows the same versions in the Local and Remote columns.
6. **EAS (Expo's build service).** Builds run in Expo's cloud with your Expo account:

   ```bash
   npm install -g eas-cli
   eas login
   eas init            # links the project; commit the projectId it adds to app.json
   ```

7. **Google Maps key for Android.** The Android map is Google Maps and needs an API key; a
   build without one crashes when the Map tab opens, so `app.config.ts` refuses to start an
   Android cloud build without it. iOS uses Apple Maps and needs nothing.
   1. In Google Cloud Console, create a project, enable **Maps SDK for Android**, and create an
      API key.
   2. Restrict it to Android apps: package `ca.samarxkx.yapmap`, with the SHA-1 fingerprints of
      the upload key (`eas credentials -p android`) and, after the first Play upload, the
      **App signing key** from Play Console → Test and release → App integrity.
   3. Give it to EAS for every build profile:

      ```bash
      eas env:create --name GOOGLE_MAPS_ANDROID_API_KEY --value <key> \
        --environment production --environment preview --environment development --visibility sensitive
      ```

## 1. Build and upload

`eas.json` has three profiles:

| Profile | For | Notes |
| --- | --- | --- |
| `development` | Running the app from your computer with `npx expo start` on a real build | Includes the developer menu (expo-dev-client). The iOS build runs in the Simulator |
| `preview` | Testing a release build on your own phones | Installed directly: an `.apk` on Android, an ad hoc build on registered iPhones |
| `production` | The stores | Build numbers go up by themselves |

```bash
eas build --profile production --platform ios
eas submit --platform ios            # uploads the latest build to App Store Connect

eas build --profile production --platform android
eas submit --platform android        # after the first upload (see below)
```

- **Version numbers.** `version` in `app.json` (now `1.0.0`) is what people see; raise it for each
  release. The build numbers (`ios.buildNumber`, `android.versionCode`) are kept by EAS
  (`"appVersionSource": "remote"`) and raised by every production build, so never set them
  in `app.json`.
- **Runtime version.** `runtimeVersion` follows the app version, ready for over-the-air updates
  with EAS Update later (`npx expo install expo-updates`, then `eas update:configure`).
- **First Android upload.** Google needs the very first build uploaded by hand: download the
  `.aab` from the EAS build page and upload it in Play Console → Test and release → Testing →
  Internal testing. After that, `eas submit` works (it needs a Google service account key; EAS
  explains the steps when you run it).
- **Export compliance (iOS).** `ios.config.usesNonExemptEncryption` is `false` (Yap only uses
  the standard HTTPS built into iOS), so App Store Connect won't ask about encryption.

## 2. Store listing

Verification is not part of this release. Do not say in the listing, the screenshots or the review
notes that profiles are verified or that people have passed a selfie or face check. The earlier
selfie code is parked on the `future/face-verification` branch.

| Field | Apple | Google | Draft |
| --- | --- | --- | --- |
| App name | 30 chars | 30 chars | `Yap: Meet People Nearby` (plain "Yap" is probably taken) |
| Subtitle / short description | 30 chars | 80 chars | `Say hi to people near you` / `See who nearby is up for a chat, say hi, and meet in person.` |
| Promotional text | 170 chars | – | `Go live when you're up for a chat. See who nearby is too, say hi, and go talk in person. No distances and no personal location pins.` |
| Description | 4000 chars | 4000 chars | From the README's first paragraphs and "How it works" |
| Keywords | 100 chars | – | `meet,nearby,chat,friends,people,campus,cafe,events,social,talk` |
| Category | Social Networking | Social | |
| Support URL | required | – | https://yap.samarxkx.dev (a page with the support email) |
| Marketing URL | optional | – | https://yap.samarxkx.dev |
| Privacy policy URL | required | required | https://yap.samarxkx.dev/privacy |
| Contact email | – | required | support@samarxkx.dev |

**Screenshots** (portrait, from the iOS Simulator or a phone, without personal data):

- **iPhone:** the 6.9-inch size, 1320 × 2868 or 1290 × 2796 pixels, 3 to 10 of them. Smaller
  iPhones reuse these. No iPad screenshots: `supportsTablet` is `false`, so on an iPad Yap runs
  as an iPhone app.
- **Google Play:** 2 to 8 phone screenshots, 9:16, at least 1080 × 1920 pixels; a **feature
  graphic** of 1024 × 500 pixels; and a **512 × 512** app icon (a resized copy of
  `assets/images/icon.png`, which is 1024 × 1024).

Good screens to show: Go live, Nearby with a person, the say-hi request, a chat, the map with
events, and the safety menu.

## 3. Apple: App Privacy

App Store Connect → the app → App Privacy. **Does this app collect data?** Yes. Every type
below is **used for App Functionality** only and **used for tracking: no**. Every type is
**linked to the user's identity: yes**, except the two Diagnostics types, which are **linked: no**.

| Category | Data type | What it is in Yap |
| --- | --- | --- |
| Contact Info | **Email Address** | Sign-in |
| Contact Info | **Name** | First and last name on the profile |
| Location | **Precise Location** | The phone's position while live (also with Yap in the background) or on the map, stored only as a square of about 100 m (the live session deleted when you get off; only the last known square kept, to check the next one) |
| User Content | **Photos or Videos** | Profile photos |
| User Content | **Emails or Text Messages** | Chat and group messages |
| User Content | **Other User Content** | Intro, interests, prompt answers, live note, events, reports |
| Identifiers | **User ID** | The account id |
| Other Data | **Other Data Types** | Gender (and whether it is shown), the 18+ confirmation, and the hashed sign-up IP address and hosting request logs, used only for security, sign-up limits and fixing problems |
| Diagnostics | **Crash Data** | Crash reports Apple passes on from users who share them with developers, and TestFlight crash feedback (not linked) |
| Diagnostics | **Performance Data** | Performance data (such as launch time and hangs) Apple passes on, with device model and OS version (not linked) |

Not collected: Health, Financial, Contacts, Browsing or Search History, Purchases, Usage Data,
Sensitive Info (there are no selfies, face checks or verification in this release), Device ID and
advertising data. **Tracking: no.** Apart from Diagnostics, these match `NSPrivacyCollectedDataTypes`
in `app.json`; Diagnostics comes from Apple, not from code in the app, so the manifest does not list it.
The manifest also declares the "required reason" APIs that React Native and Expo use (UserDefaults, file
timestamps, disk space, system boot time).

**Diagnostics and identifiers on iPhone.** These answers hold for iOS only. Diagnostics is
declared because Apple shares crash reports and performance data with us, and TestFlight
feedback reaches us, as the privacy policy says; Yap does not tie them to an account, so they are
not linked. Device ID and Usage Data stay not collected only because the iOS build has no
third-party code that collects device identifiers, usage or diagnostics of its own. The map is
Apple Maps: `react-native-maps` adds Google Maps on iOS only when its Google pods are installed,
and Yap's config passes only `androidGoogleMapsApiKey`, not `iosGoogleMapsApiKey`.
The installed plugin adds `react-native-maps/Google` only for an iOS Google key; the podspec's
default is `Maps` (MapKit), and the app's `MapView` has no Google provider override.
There is no committed `Podfile.lock`: confirm the production build still excludes `GoogleMaps`
and `react-native-maps/Google` before submitting these labels. No Android Maps SDK rows belong
on the iOS label for this configuration. Do not copy these answers to Play, where Google's Maps SDK
collects diagnostics and an identifier (section 4). Recheck both whenever an SDK is added.
Apple asks for IP addresses to be declared by how they are used, and App Functionality includes
security and fraud prevention, so the IP-based records sit under Other Data Types above.
Source: https://developer.apple.com/app-store/app-privacy-details/

## 4. Google Play: Data safety

Play Console → Policy and programs → App content → Data safety.

- **Does your app collect or share any of the required user data types?** Yes.
- **Is all of the user data collected by your app encrypted in transit?** Yes.
- **Do you provide a way for users to request that their data is deleted?** Yes. Delete-account
  URL: https://yap.samarxkx.dev/delete-account
- **Shared with third parties:** yes, for the Google Maps rows below. On Android the map is
  Google's Maps SDK, which sends that data to Google, and Google uses it to improve its own
  services. That goes beyond processing on our instructions, so the service provider exception
  does not cover it. Supabase and Resend process data for us as service providers, which Google
  does not count as sharing.

### Version and provider audit (30 November 2026)

- `package.json` and `package-lock.json` resolve **react-native-maps 1.29.11**.
- That package's `android/build.gradle` requests
  **`com.google.android.gms:play-services-maps:19.1.0`**, using the
  `googlePlayServicesMapsVersion` override if present. No override exists in this repo.
  `app.config.ts` installs the Android Maps key through the package's Expo plugin.
- Native `android/` and `ios/` projects are generated and ignored. There is no committed Gradle
  dependency report or native lockfile. **19.1.0 is the configured native dependency, not a
  verified production artifact resolution**: Gradle can select a newer transitive dependency.
  In the generated production Android project, run
  `./gradlew :app:dependencyInsight --dependency play-services-maps --configuration releaseRuntimeClasspath`
  and retain the selected version with the release evidence. Use the matching variant if the
  build has flavors. This is a release verification step, not a reason to answer “no collection”.
- Google's disclosure page describes only its latest SDK, not a versioned guarantee for 19.1.0.
  The SDK rows below account for the documented collection; compare them with the selected
  release dependency and its version-specific guidance before submitting or changing SDKs.
- iOS uses Apple Maps, as audited in section 3; Android SDK telemetry does not apply to iOS.

### Answers by data type

All rows below are **collected: Yes** and **processed ephemerally: No**. Yap retains server
records, and Google's documented usage measurement/service improvement is not limited to
servicing a request in memory. Do not claim ephemeral treatment merely because Yap cannot
read Google's records or because its own records expire quickly.

Enter each Play data type once, combining all uses: “Shared: Yes” wins if any use shares it,
and “Required” wins if any collection of that type is required. Purposes below apply to
collection; for shared SDK telemetry, also select Analytics as the sharing purpose. For map-area
requests in the Precise location row, select App functionality as the sharing purpose.

| Category / type | Source and data | Required or optional | Shared | Collection purposes |
| --- | --- | --- | --- | --- |
| Location / Precise location | Yap: phone position while live (including in the background) and while using the map, stored as a roughly 100 m square; event coordinates | Optional: user chooses location features or creates an event | Yes: Google receives the map area, which can reflect the user’s location; expected nearby/event disclosure uses the user-initiated exception | App functionality |
| Personal info / Name | Yap: profile name | Required for profile | No: expected profile display uses the user-initiated exception | App functionality, Account management |
| Personal info / Email address | Yap: sign-in, hashed bans and tester invitations | Required for account | No: service providers and expected tester invitations | Account management, Fraud prevention, security, and compliance |
| Personal info / User IDs | Yap: account ID | Required | No: service providers and expected user interactions | App functionality, Account management |
| Personal info / Other info | Yap: gender choice and 18+ confirmation | Required: “prefer not” is a gender choice; 18+ cannot be skipped | No: expected profile display uses the user-initiated exception | App functionality |
| Photos and videos / Photos | Yap: profile photos | Required for profile | No: expected profile display uses the user-initiated exception | App functionality |
| Messages / Other in-app messages | Yap: direct and event group messages | Optional: user chooses to message | No: expected recipients use the user-initiated exception | App functionality, Fraud prevention, security, and compliance (reported messages) |
| App activity / Other user-generated content | Yap: intro, interests, prompt answers, notes, event text and reports | Required: intro and interests complete a profile; prompt answers/notes/events/reports are optional | No: expected publication or reporting uses the user-initiated exception | App functionality, Fraud prevention, security, and compliance |
| App activity / Other actions | Yap: say-hi responses, event memberships, blocks and live-session timing | Optional: user chooses these actions | No: expected interactions and service providers | App functionality, Fraud prevention, security, and compliance |
| App activity / App interactions | Google Maps: camera interactions including panning/zooming | Required: no SDK telemetry opt-out | Yes: Google | Analytics |
| App info and performance / Crash logs | Google Maps: SDK crash stack traces and abnormal termination metrics | Required: automatic when a crash occurs; no SDK telemetry opt-out | Yes: Google | Analytics |
| App info and performance / Diagnostics | Google Maps: device/OS/model, SDK/build and request metadata, including library usage attribution | Required: automatic; no SDK telemetry opt-out | Yes: Google | Analytics |
| Device or other IDs / Device or other IDs | Yap: IP in hosting logs and hashed at sign-up; Google Maps: IP and pseudonymous SDK identifier | Required: server logging and automatic SDK collection | Yes: Google for SDK data; Yap's hosting provider is a service provider | Analytics (Google usage measurement and Yap troubleshooting), Fraud prevention, security, and compliance (Yap) |

**Why the Maps rows are required and shared.** `src/app/(app)/(tabs)/map.tsx` mounts `MapView`
even when location permission is denied, enables the location dot when available and calls
`animateToRegion` (the native camera APIs). Collection is conditional on SDK use or a crash,
but there is no telemetry opt-out while using the map. Skipping the Map tab or denying location
is not a telemetry control. Google uses the SDK data for its own service improvement, so these
transfers do not fit processing solely on Yap's instructions. Do not treat the pseudonymous
SDK identifier as anonymous or as an advertising ID.

**Why Yap's other rows say not shared.** This is a Play form classification, not a claim that
nobody else sees data: profiles, notes, events and messages reach the people described in the
privacy policy. Those expected, user-initiated transfers and processing by Supabase/Resend
under Yap's instructions use Play's sharing exceptions. They do not exempt Google's automatic
SDK telemetry. Reassess if a provider starts using Yap data for its own purposes.

**IP and location classification.** IP collection is included under Device or other IDs for
security and SDK usage measurement. Play requires Approximate location when IP is used to
infer location; neither Yap's security code nor Google's cited SDK disclosure states that use,
so do not infer an additional Approximate location answer solely from IP transmission.
The camera viewport/map area can reflect the user's position and goes to the map provider to
render maps; the SDK telemetry page is not a guarantee that map requests contain no location.
The matrix conservatively includes those location-reflecting map requests as shared Precise
location for App functionality, separately from Google's documented telemetry. Do not claim
that denying location stops the non-location SDK rows.

**Deletion.** The in-app account deletion and web request remove Yap's records subject to the
policy's safety/backups exceptions. They do not promise deletion of Google's independent SDK
records. Google's privacy policy governs those records; there is no SDK deletion control in Yap.

Sources checked 30 November 2026: Google's
[Maps SDK disclosure](https://developers.google.com/maps/documentation/android-sdk/play-data-disclosure)
(page updated 9 November 2026) and Play's
[Data safety definitions and exceptions](https://support.google.com/googleplay/android-developer/answer/10787469).
Recheck the answers across all versions still distributed on Play, not just the newest build.

Not collected: financial info, health, contacts, calendar, audio, files, web browsing and the
advertising ID.

### Foreground service declaration

Play Console asks for this because the app's manifest has `FOREGROUND_SERVICE_LOCATION`: Policy
and programs → App content → Foreground service permissions.

- Type: **Location**.
- Description: "While someone chooses to be live on Yap (5 to 60 minutes, picked by them), Yap
  keeps their approximate area up to date so people nearby can find them as they walk around.
  The service starts only when the user taps YAP to go live, shows an ongoing notification with
  the end time, and stops when they go offline, their time runs out, or they swipe Yap away."
- Video: a short screen recording of going live, leaving the app, the "You're live on Yap"
  notification showing, and the notification going away on Go offline. Record it on a preview
  build (background live does not run in Expo Go).

Tapping the notification reopens Yap on the screen it was left on. It does not open Go live.
Yap does not use the background location permission, so Play's separate location permissions
declaration does not apply.

## 5. Content rating and audience

**Apple age rating** (App Store Connect → App Information → Age Rating):

- Violence, sexual content, profanity, horror, drugs, alcohol, gambling, contests, medical:
  **None**.
- **User-generated content: Yes. Messaging and chat: Yes.** (Apple then asks about moderation:
  reports, blocking and a filter exist; see `docs/legal/moderation.md`.)
- Unrestricted web access: **No**. Advertising: **No**. Parental controls / age assurance: No.
- Choose the **18+** rating: Yap is for adults only and the app asks people to confirm they are
  18 or older.

**Google Play** (App content):

- **Content rating** (IARC questionnaire), category **Social networking / communication**:
  violence, sexuality, language, controlled substances, gambling: **No**. **Users can interact
  or exchange content: Yes. Shares the user's location with other users: Yes** (people nearby
  learn that you are close, though never where exactly; answer Yes to be safe). Digital
  purchases: No.
- **Target audience:** **18 and over** only. Not designed for children.
- **Ads:** No ads. **News app:** No. **Government app:** No. **Financial features:** None.
  **Health:** No.
- **Permissions:** location is "While using the app" only. There is no background location
  permission (`ACCESS_BACKGROUND_LOCATION` is blocked and iOS never asks for "Always"). While
  live, the app keeps receiving location in the background through a location foreground service
  on Android (see "Foreground service declaration" above) and the iOS `location` background
  mode, both started from the screen when the user taps YAP. The iOS
  purpose text is the `expo-location` string in `app.json`, inherited by `app.config.ts`. Android
  supplies its own system permission text; the app's location explanation in Live preferences
  says the same: no personal location pins or distance are shown, while nearby presence and
  user-written meeting information can reveal that someone is close by. Notifications are asked
  for once, on the first go-live, and are local only (no push). Photos
  come through the system photo picker, so there are no photo or video permissions to declare.

## 6. Access for app review

Review access works from **any location**. Location permission is requested exactly as for
real users: allow it when the prompt appears (a denied permission shows the same Settings
notice real users get). After that the phone's position is not sent to Yap for the review
accounts. While one is live, location updates still run on the phone, because they are what keeps
Yap running in the background, so the reviewer sees the phone's location indicator (and the
"You're live on Yap" notification on Android) like everyone else.
Two signed-in app instances are needed for the person-to-person flow; they can be on separate
phones or emulators anywhere. No GPS spoofing, nearby real users, email code, payment, or
developer menu is needed. An internet connection is required.

Each store gets **its own pair** of accounts, so one store's review, deletion test or password
mistake never breaks the other's:

| Store | Instance A | Instance B |
| --- | --- | --- |
| Apple | `review1@samarxkx.dev` (**Review One D.**), `YAP_REVIEW_PASSWORD_1` | `review2@samarxkx.dev` (**Review Two D.**), `YAP_REVIEW_PASSWORD_2` |
| Google Play | `review3@samarxkx.dev` (**Review Three D.**), `YAP_REVIEW_PASSWORD_3` | `review4@samarxkx.dev` (**Review Four D.**), `YAP_REVIEW_PASSWORD_4` |

### Prepare the stable accounts (release operator)

1. Apply `20261202000000_review_access.sql` to the **same backend the submitted build uses**.
   Deploy the migration before this app version. It creates no credentials and enrols nobody.
2. In a trusted local shell, supply `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and
   `YAP_REVIEW_PASSWORD_1` to `YAP_REVIEW_PASSWORD_4` through your secret manager/environment.
   Use four stable passwords of at least 16 characters. Never put their values in source
   control, command arguments, logs, screenshots, or this document. Run from the repository root:

   ```bash
   node scripts/seed-review-accounts.mjs
   ```

   The script creates and email-confirms the four accounts in the table above with reserved
   IDs, enrols only those identities, and fills new profiles with clearly labelled
   demonstration text and Yap artwork. It verifies password sign-in and review location for
   each without printing passwords. Keep control of the four inboxes; reviewers do not need
   inbox access or an OTP. The script can be rerun with the same environment to recreate a
   deleted account or restore a changed password. It refuses to convert an existing ordinary
   profile; it does not clear reports, blocks, limits, or suspensions.
3. Each pair shares a **virtual demonstration place at 49.2827, -123.1207 (Vancouver)**, and
   each pair is its own isolated space: the Apple pair and the Google pair cannot see or
   affect each other. A server-owned membership table, not client email or metadata, enables
   the facility. The app discloses it in a “Store review demonstration” notice. The app asks
   for location permission as it does for everyone, then uses the demonstration place instead
   of the phone's position, and its check-ins while live carry no position; the server also
   resolves live/map coordinates to that point before running the normal safety checks. Event
   pins are still the places chosen on the map. A
   review pair cannot see, contact, join events with, sign photos of, or report ordinary users
   or the other store's pair, in either direction. Ordinary users retain their real-location
   checks. There are no automatic chat partners, fake responses, perpetual live sessions,
   rate-limit exemptions, or safety exemptions: consent, expiry, blocking, reporting,
   moderation, and event distance checks work normally.
4. Before **each submission**, run the complete reviewer path below in the submitted release
   build on both platforms with that store's pair, with the instances in different places.
   Confirm the permission prompt, both notices, artwork, incoming requests, direct and group
   messages, reports, block/unblock, and event discovery/joining. Start with no active chats,
   no blocks between the pair, and neither account restricted. Delete demonstration events
   using the host's normal controls. Keep credentials valid throughout review; monitor the
   accounts and support inbox. If a supplied account was deleted or its password changed
   anyway, rerun the seed with the same passwords and verify sign-in again.
   Safety restrictions must go through normal moderation, not a review-only reset. Allow normal
   limits to expire (5 requests/10 minutes, 5 event posts/24 hours, 12 Nearby and 20 map lookups
   per minute). Do not repeatedly post/delete events to reset a limit: deleted posts still count.

### Reviewer path (both stores)

The steps use the Apple pair's names; the Google pair is the same with Review Three (A) and
Review Four (B).

1. Sign in as the first account of your store's pair in instance A and the second in instance
   B, using the supplied passwords. Both open with complete demonstration profiles. Confirm the
   **Store review demonstration** notice. Do not change the supplied accounts' passwords.
2. On **each** instance optionally set a demonstration meeting note and duration in
   **Profile → Settings → Live preferences**, then tap YAP to go live. Allow location when the system asks. The
   first time, Yap also explains and asks for notifications; going live works whatever the answer. Open **Nearby**; each
   sees the other despite being physically apart. Pull to refresh if needed. Sessions expire
   normally; go live again if they expire. While live you can leave Yap or lock the phone: Yap
   stays live, iPhone shows the location indicator and a Live Activity with the time left, and
   Android shows a "You're live on Yap" notification. Swiping Yap away ends that on Android at
   once; on either phone the session then ends on the server about 5 minutes later.
3. On A open **Review Two D.**, inspect the profile/photos and **Say hi**. On B accept the
   incoming request within five minutes. Exchange messages; tap the partner's name to inspect
   their profile. Test the safety menu's **Report** with “Review demonstration” in the details.
   End the chat using **End → We met** (a simulated meeting, not a claim of real co-location).
   You can also test decline, cancellation, and ending without meeting on later requests.
4. On A open **Map**; it centres on the disclosed Vancouver demonstration place, without a
   personal GPS pin. Create a fresh event at the map centre (long-press or use the create
   button), choose a category, title “Store review demonstration”, and a start time now or
   within seven days. On B reopen Map to refresh, open that event pin, and **Join**. Exchange
   group messages; use their menus to report a message or event with demonstration details.
   Leave on B, and delete the event on A using the host's delete control. Event joining still
   requires the virtual position to be within 5 km of the chosen event pin: keep the pin at
   the map centre. A deliberately distant event is refused, just as for ordinary accounts.
5. After testing chat/events, use the partner's safety menu to **Block**. They disappear and
   contact ends. Open **Profile → Settings → Blocked people**, unblock, and go live again
   on both instances before repeating the person-to-person flow.
6. Profile editing, photos, tutorial, legal links and sign-out use their normal screens. To
   test **Profile → Settings → Delete account**, sign up a fresh account of your own (any email
   address you can receive the sign-up code at), then delete that one: type the displayed first
   name, then **Delete my account**. Deletion is real and immediately ends that account's
   access. Do not delete the supplied accounts. Contact `support@samarxkx.dev` if a supplied
   account needs reprovisioning.

### What to paste into Apple

App Store Connect → App Review Information (and TestFlight → Test Information → Beta App
Review Information for external beta review): select **Sign-in required**, put
`review1@samarxkx.dev` and the value of `YAP_REVIEW_PASSWORD_1` in the sign-in fields. Paste
this into **Notes**, replacing the single password marker with the value of
`YAP_REVIEW_PASSWORD_2` **in App Store Connect only**. Never give Apple the Google pair:

> Second account: review2@samarxkx.dev — password: [SECOND_ACCOUNT_PASSWORD].
> Both accounts are confirmed and require no email code or payment. Please do not change their
> passwords. Use two app instances (phones or emulators), anywhere in the world; they do not
> need to be co-located. Allow location when asked; these explicitly labelled demonstration
> accounts then use a virtual place in Vancouver (49.2827, -123.1207) instead of the phone's
> position, isolated from real users. Only their location input is substituted; all normal
> safety, consent, expiry, moderation and rate limits apply.
> While live, you can leave Yap or lock the phone. Yap stays live in the background with the
> blue location indicator and a Live Activity showing the time left. Yap uses the location
> background mode only while the user is live, with "While using the app" permission. It is
> never used otherwise. For these demonstration accounts the phone's location is not sent to
> Yap. Notifications are asked for on the first go-live and are optional.
> On both instances tap YAP to go live, then Nearby. On the first, open Review Two
> D. → Say hi; accept on the second and exchange chat messages. End → We met simulates a
> meeting. On the first, open Map and create an event at its initial Vancouver centre; on the
> second reopen Map, open its pin, Join and exchange group messages. Leave/delete the event
> afterwards. The profile/chat safety menu has Report and Block; use “Review demonstration”
> in reports. Unblock via Profile → Settings → Blocked people. Profile editing and all other
> features use their normal controls. To test Delete account (Profile → Settings), sign up a
> fresh account of your own and delete that one; please do not delete the supplied accounts.
> Contact support@samarxkx.dev for reprovisioning or access help.

### What to paste into Google Play

Play Console → App content → **App access** → **All or some functionality is restricted**.
Add an instruction for each account, titled “Yap review instance A” / “Yap review instance B”.
Use `review3@samarxkx.dev` / `review4@samarxkx.dev` in the username fields and the corresponding
`YAP_REVIEW_PASSWORD_3` / `YAP_REVIEW_PASSWORD_4` values in the password fields. Never give
Google the Apple pair. Indicate that no other sign-in information is required. Paste this into
each instruction's additional access instructions field (all access details are in English):

> Two app instances, anywhere; no OTP or payment. Allow location when asked; labelled demo accounts then use virtual Vancouver, isolated from real users; normal safety rules apply. Do not change passwords. Both: YAP → Nearby. A: Review Four → Say hi. B: accept; chat. A: Map → create event at centre. B: reopen Map → pin → Join; group chat. Menus: Report/Block. Settings: Blocked people → unblock. Delete account: sign up your own fresh account and delete it, not these. Help: support@samarxkx.dev.

## 7. Account deletion

- **Apple** (guideline 5.1.1(v)): Profile → Settings → **Delete account**, which lists what is
  deleted; type your first name to confirm, then **Delete my account**. This deletes the account
  and its data inside the app. An account still in profile setup can delete from the first
  setup screen (steps in `docs/legal/delete-account.md`).
- **Google**: the same in-app deletion, plus the web page https://yap.samarxkx.dev/delete-account
  for people who no longer have the app (Data safety asks for it).

## 8. Other checks before you submit

- Sign in with Apple is **not** required: Yap only has email and password sign-in. If Google
  sign-in is ever switched on (`socialSignIn` in `src/config/features.ts`), Sign in with Apple
  must be offered on iOS too (guideline 4.8).
- Permission prompts (in `app.json`): location while using the app (kept running in the
  background only while live), notifications (asked once on the first go-live) and the photo
  library. There is no "Always" location, no camera and no microphone.
- Background live, the notifications and the Live Activity don't run in Expo Go. Check them on a
  development or preview build on a real iPhone and a real Android phone before submitting: the
  notice or Live Activity while live, a say-hi notification, "Your live time is up.", swiping
  Yap away, and that nothing keeps running after Go offline.
- Acknowledgements (Settings → Acknowledgements) list every open-source package the app ships.
  After adding, removing or updating a dependency, run `npm run licenses` (it exports both
  bundles, so it takes a few minutes) and commit `src/data/third-party-licenses.json`. The
  checks in `docs/RELEASING.md` don't verify this file, because the list records versions and
  every dependency update would fail; `npm run licenses -- --check` before a release shows whether
  it is current.
- Test the production build on a real Android phone (the map) and a real iPhone before
  submitting: `eas build --profile preview`.
