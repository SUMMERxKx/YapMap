// The iPhone Live Activity shown while live: on the Lock Screen and in the Dynamic Island.
//
// The 'widget' function runs inside the widget extension, not the app. It may use only
// @expo/ui/swift-ui views and modifiers and its own props, so it can't read the theme. Its colours
// are the app's live red (palette.live) and its text styles follow the system's.
// Load this file only through live-activity.ts: expo-widgets doesn't exist in Expo Go.

import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, monospacedDigit } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

export type LiveActivityProps = {
  startedAt: number; // the session's start on the phone's clock, in ms
  endsAt: number; // the session's end on the phone's clock, in ms
};

function YapLiveActivity(props: LiveActivityProps, environment: LiveActivityEnvironment) {
  'widget';
  const live = '#DC2626';
  // The Live Beacon's dot and arcs, as the closest system symbol.
  const beacon = 'dot.radiowaves.left.and.right';
  const range = { lower: new Date(props.startedAt), upper: new Date(props.endsAt) };
  // Counts down by itself while Yap is asleep. Once the end time passes the system marks the
  // activity stale, and it reads "Time's up" until Yap removes it.
  const timeLeft = environment.isStale ? (
    <Text modifiers={[font({ textStyle: 'headline' })]}>{"Time's up"}</Text>
  ) : (
    <Text timerInterval={range} countsDown modifiers={[font({ textStyle: 'headline' }), monospacedDigit()]} />
  );

  return {
    banner: (
      <HStack spacing={12}>
        <Image systemName={beacon} color={live} size={28} />
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ textStyle: 'headline' })]}>{"You're live on Yap"}</Text>
          <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
            Visible nearby. Tap to open Yap.
          </Text>
        </VStack>
        <Spacer />
        {timeLeft}
      </HStack>
    ),
    compactLeading: <Image systemName={beacon} color={live} />,
    compactTrailing: (
      <Text timerInterval={range} countsDown modifiers={[monospacedDigit(), foregroundStyle(live)]} />
    ),
    minimal: <Image systemName={beacon} color={live} />,
    expandedLeading: <Image systemName={beacon} color={live} size={28} />,
    expandedCenter: <Text modifiers={[font({ textStyle: 'headline' })]}>{"You're live on Yap"}</Text>,
    expandedTrailing: timeLeft,
    expandedBottom: (
      <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
        Visible nearby. Tap to open Yap.
      </Text>
    ),
  };
}

export default createLiveActivity('YapLive', YapLiveActivity);
