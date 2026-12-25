// The iPhone Live Activity shown while live: on the Lock Screen and in the Dynamic Island.
//
// The 'widget' function runs inside the widget extension, not the app. It may use only
// @expo/ui/swift-ui views and modifiers and its own props, so it can't read the theme. Its colours
// are the app's live red (palette.live) and its text styles follow the system's.
// Load this file only through live-activity.ts: expo-widgets doesn't exist in Expo Go.

import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, frame, monospacedDigit, renderingMode, resizable } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

export type LiveActivityProps = {
  startedAt: number; // the session's start on the phone's clock, in ms
  endsAt: number; // the session's end on the phone's clock, in ms
  beacon: string; // the Live Beacon image file in the directory Yap shares with its widgets
};

function YapLiveActivity(props: LiveActivityProps, environment: LiveActivityEnvironment) {
  'widget';
  // iOS marks the activity stale when Yap hasn't checked in for 5 minutes, or the time has run
  // out, without Yap removing it (live-activity.ts). By then the server has ended the session or
  // is about to. So a stale activity is grey, and no longer says the person is live.
  const stale = environment.isStale === true;
  const range = { lower: new Date(props.startedAt), upper: new Date(props.endsAt) };
  const quiet = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
  const colour = stale ? quiet : foregroundStyle('#DC2626');
  // The Live Beacon: the mark's shape from the image, filled with the live red or the grey.
  const beacon = (
    <Image uiImage={props.beacon} modifiers={[resizable(), renderingMode('template'), frame({ width: 28, height: 28 }), colour]} />
  );
  const smallBeacon = (
    <Image uiImage={props.beacon} modifiers={[resizable(), renderingMode('template'), frame({ width: 20, height: 20 }), colour]} />
  );
  const title = (
    <Text modifiers={stale ? [font({ textStyle: 'headline' }), quiet] : [font({ textStyle: 'headline' })]}>
      {stale ? 'You may not be live' : "You're live on Yap"}
    </Text>
  );
  const detail = (
    <Text modifiers={[font({ textStyle: 'subheadline' }), quiet]}>
      {stale ? 'Tap to open Yap and check.' : 'Visible nearby. Tap to open Yap.'}
    </Text>
  );
  // Counts down by itself while Yap is asleep. A stale activity shows no time left.
  const timeLeft = stale ? null : (
    <Text timerInterval={range} countsDown modifiers={[font({ textStyle: 'headline' }), monospacedDigit()]} />
  );

  return {
    banner: (
      <HStack spacing={12}>
        {beacon}
        <VStack alignment="leading" spacing={2}>
          {title}
          {detail}
        </VStack>
        <Spacer />
        {timeLeft}
      </HStack>
    ),
    compactLeading: smallBeacon,
    compactTrailing: stale ? null : (
      <Text timerInterval={range} countsDown modifiers={[monospacedDigit(), foregroundStyle('#DC2626')]} />
    ),
    minimal: smallBeacon,
    expandedLeading: beacon,
    expandedCenter: title,
    expandedTrailing: timeLeft,
    expandedBottom: detail,
  };
}

export default createLiveActivity('YapLive', YapLiveActivity);
