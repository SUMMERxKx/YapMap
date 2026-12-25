# Profile screens

The public person screen, the incoming-request screen and the Profile tab use Yap's existing
warm surfaces, green actions, system type and rounded components. Prompt answers show as cards
woven between the photos, each with the prompt small above the answer.

## Layout references

Brief reference review, December 10, 2026:

- [Hinge product teardown, pages 9–10](https://assets.nextleap.app/submissions/HingeProductTeardown-253e7cd0-467a-4f3d-b47a-fd2b77c2abbe.pdf):
  profile and editor screenshots show a prominent portrait and separate text/prompt sections.
  Yap uses a vertical story with its existing intro and interests between full-width photos.
- [Public Tinder/Hinge screenshots, appendix page 12](https://static1.squarespace.com/static/5abab4644611a0a67d8bf6d4/t/69b45e7ef13c065f2a13c7da/1773428350420/MTCH_Deck.pdf):
  photo-led identity and distinct profile sections informed the visual hierarchy.
- [Tinder's editing guide](https://www.help.tinder.com/hc/en-us/articles/115003339043-Editing-your-profile):
  a direct edit entry from the profile informed the self-view's Edit and Preview buttons.

Only layout patterns are used. Brand names, artwork, copy, colours and logos from those apps
are not part of Yap's screens.

## Ownership and privacy

`src/components/profile/person-profile.tsx` provides the shared portrait/identity and public
story. The Profile tab's preview uses `asSeenByOthers`, so it hides the surname after its
initial and respects the gender visibility toggle. Empty text and interest sections are
omitted. Without photos, a labelled placeholder keeps the identity and actions usable.

Photos arrive as signed display URLs: the main photo with the person's card, then every photo,
main first, through `usePersonPhotos`. Raw storage paths never become image sources. The person route
still resolves only people in its existing Nearby/chat/incoming store entries, preserving
the existing unavailable-person behavior and backend restrictions. This change does not
alter moderation, block/report handling or request limits. The incoming-request screen shows
the sender with the same `PersonProfile` story; its countdown, **Not now** and **Accept** sit in
the pinned footer so they stay visible while the story scrolls. Answering, expiry and the
safety menu behave as before.

## Checks

Run `npm run test:profiles`, `npm run test:edit-profile`, `npm run test:profile-api`, `npm run typecheck` and `npm run lint`. Rendering regressions
cover photo/text/prompt order, image labels, empty and single-photo profiles, private fields,
self-view navigation, the incoming request's pinned answer controls, unavailable people, and
pending/active-chat request rules. They stub native controls and the network/store boundary;
they do not replace device or database safety tests.

On iPhone SE (320-point width) and Android, check these scenarios with two test accounts:

1. Open a profile from Nearby, then from a chat. Scroll through every photo and confirm
   intro, interests and the live note remain readable. Say hi stays reachable; the safety
   menu still offers report and block. Active chats and pending requests retain their rules.
2. On Profile, open Edit profile and the Settings gear. Return, open Preview, then use
   Back to my profile. Confirm edits appear in both the preview and public screen.
3. Say hi from one account. On the other, scroll the incoming request's profile to the last
   photo: the countdown, Not now and Accept stay pinned. Check answering, letting it expire,
   and report/block from its safety menu.
4. Check no photos, one photo, blank intro, no interests, no prompts, three prompts and no last
   name. There should be no empty cards or stray surname punctuation. Check both shared and
   hidden gender.
5. Increase system text size and use VoiceOver/TalkBack. Every image and action should have
   a useful label, buttons should remain reachable, and chips should wrap without horizontal
   scrolling. Check light and dark appearance; text is on themed solid surfaces, never photos.
6. Reuse the existing moderation/restricted-visibility database tests when testing account
   safety. A restricted person's card/photos must stay hidden; no profile exposes location
   coordinates or distance.
