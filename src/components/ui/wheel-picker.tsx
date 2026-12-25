// A scroll wheel like the iPhone's alarm and timer pickers, the same on iPhone, Android and the
// web. Five rows show at a time and the middle one, on a soft band, is the choice. Flick or drag
// and it settles on a row, ticking lightly as each row passes the middle. Tapping a row above or
// below moves to it.
//
// Screen readers meet one adjustable control ("Duration, 30 minutes") and swipe up or down to
// move one row. With reduced motion on, rows stay flat and taps or screen reader moves jump
// straight to the row instead of gliding.

import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type AccessibilityActionEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { wheelIndexAt, wheelRowLook, type WheelTuning } from '@/lib/wheel';
import { useTheme } from '@/theme';

import { AppText, MAX_FONT_SCALE } from '@/components/ui/app-text';

export type WheelOption<T> = {
  value: T;
  label: string; // what the row shows, e.g. "30"
  spoken: string; // what a screen reader says, e.g. "30 minutes"
};

type Props<T extends string | number> = {
  label: string; // what the wheel chooses, for screen readers
  options: readonly WheelOption<T>[];
  value: T;
  onChange: (value: T) => void;
  unit?: string; // a fixed word beside the middle row, e.g. "min"
  hint?: string; // for screen readers, e.g. the range on offer
};

export function WheelPicker<T extends string | number>({ label, options, value, onChange, unit, hint }: Props<T>) {
  const { colors, layout, motion, radius, spacing } = useTheme();
  const reduceMotion = useReducedMotion();
  const { fontScale } = useWindowDimensions();

  // Rows grow with the phone's text size, up to the same cap as the text, so big text fits.
  const rowHeight = Math.round(layout.wheelRowHeight * Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE));
  const rowsAround = Math.floor(layout.wheelVisibleRows / 2);
  const count = options.length;
  const selected = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(selected * rowHeight);
  const dragging = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const laidOut = useRef(false);
  // The row the wheel was last sent to, so a choice the wheel made itself doesn't move it again.
  const shown = useRef({ index: selected, rowHeight });

  const scrollToRow = (index: number, animated: boolean) => {
    scrollRef.current?.scrollTo({ x: 0, y: index * rowHeight, animated });
  };

  // The wheel has stopped: line the nearest row up exactly and make it the choice.
  const settle = () => {
    clearTimeout(settleTimer.current);
    const index = wheelIndexAt(offset.value, rowHeight, count);
    shown.current = { index, rowHeight };
    if (Math.abs(offset.value - index * rowHeight) > 0.5) scrollToRow(index, !reduceMotion);
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
  };

  const settleSoon = () => {
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(settle, motion.wheelSettleMs);
  };

  // A new value from outside (a row tap, a screen reader swipe, or the screen loading a saved
  // value) moves the wheel to it, unless a finger is on the wheel. Only a change of row moves
  // it, so an unrelated render never pulls the wheel back in the middle of a glide.
  useEffect(() => {
    if (shown.current.index === selected && shown.current.rowHeight === rowHeight) return;
    shown.current = { index: selected, rowHeight };
    if (dragging.current || !laidOut.current) return;
    if (Math.abs(offset.value - selected * rowHeight) <= 0.5) return;
    scrollToRow(selected, !reduceMotion);
  });

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  // A light tick each time a new row reaches the middle, like the iPhone's wheels.
  useAnimatedReaction(
    () => wheelIndexAt(offset.value, rowHeight, count),
    (index, previous) => {
      if (previous === null || index === previous) return;
      scheduleOnRN(tick);
    },
    [rowHeight, count],
  );

  const step = (by: number) => {
    const option = options[selected + by];
    if (option) onChange(option.value);
  };

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment') step(1);
    if (event.nativeEvent.actionName === 'decrement') step(-1);
  };

  // Phones report when a drag and its glide end. The web only reports scrolling, so there the
  // wheel counts as stopped once it has been still for a moment.
  let onWebScroll: ((event: NativeSyntheticEvent<NativeScrollEvent>) => void) | undefined;
  if (Platform.OS === 'web') {
    onWebScroll = settleSoon;
  }

  const middleTop = rowsAround * rowHeight;
  const tuning: WheelTuning = { tiltDeg: motion.wheelTiltDeg, shrink: motion.wheelShrink, fade: motion.wheelFade };

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      // The aria form also reaches the web, and on phones it is the same accessibility value.
      aria-valuetext={options[selected]?.spoken ?? ''}
      accessibilityHint={hint}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAccessibilityAction}
      style={[
        styles.wheel,
        {
          height: rowHeight * layout.wheelVisibleRows,
          borderRadius: radius.md,
          borderColor: colors.inputBorder,
          backgroundColor: colors.surface,
        },
      ]}>
      <View
        pointerEvents="none"
        style={[
          styles.band,
          {
            top: middleTop,
            height: rowHeight,
            left: spacing.sm,
            right: spacing.sm,
            borderRadius: radius.tile,
            backgroundColor: colors.surfaceMuted,
          },
        ]}
      />
      <Animated.ScrollView
        ref={scrollRef}
        scrollViewOffset={offset}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        overScrollMode="never"
        snapToInterval={rowHeight}
        decelerationRate="fast"
        scrollEventThrottle={16}
        contentOffset={{ x: 0, y: selected * rowHeight }}
        contentContainerStyle={{ paddingVertical: middleTop }}
        onLayout={() => {
          if (laidOut.current) return;
          laidOut.current = true;
          scrollToRow(selected, false);
        }}
        onScrollBeginDrag={() => {
          dragging.current = true;
          clearTimeout(settleTimer.current);
        }}
        onScrollEndDrag={() => {
          dragging.current = false;
          // A glide usually follows and settles the wheel when it ends. If none starts, settle here.
          settleSoon();
        }}
        onMomentumScrollBegin={() => clearTimeout(settleTimer.current)}
        onMomentumScrollEnd={settle}
        onScroll={onWebScroll}>
        {options.map((option, index) => (
          <WheelRow
            key={String(option.value)}
            index={index}
            label={option.label}
            offset={offset}
            rowHeight={rowHeight}
            reduceMotion={reduceMotion}
            tuning={tuning}
            perspective={motion.wheelPerspective}
            besideUnit={Boolean(unit)}
            onPress={() => {
              if (option.value !== value) onChange(option.value);
            }}
          />
        ))}
      </Animated.ScrollView>
      {Boolean(unit) && (
        <View
          pointerEvents="none"
          style={[styles.unit, { top: middleTop, height: rowHeight, paddingLeft: spacing.sm }]}>
          <AppText variant="bodyStrong">{unit}</AppText>
        </View>
      )}
    </View>
  );
}

function tick() {
  Haptics.selectionAsync();
}

type RowProps = {
  index: number;
  label: string;
  offset: SharedValue<number>;
  rowHeight: number;
  reduceMotion: boolean;
  tuning: WheelTuning;
  perspective: number;
  besideUnit: boolean; // the number sits just left of the middle, with the unit to its right
  onPress: () => void;
};

function WheelRow({ index, label, offset, rowHeight, reduceMotion, tuning, perspective, besideUnit, onPress }: RowProps) {
  const { spacing } = useTheme();
  const look = useAnimatedStyle(() => {
    const { opacity, rotateXDeg, scale } = wheelRowLook(index - offset.value / rowHeight, reduceMotion, tuning);
    return { opacity, transform: [{ perspective }, { rotateX: `${rotateXDeg}deg` }, { scale }] };
  });

  return (
    <Pressable accessible={false} onPress={onPress}>
      <Animated.View style={[styles.row, { height: rowHeight }, look]}>
        <View style={besideUnit ? [styles.besideUnit, { paddingRight: spacing.sm }] : styles.centred}>
          <AppText variant="headline" style={styles.digits}>
            {label}
          </AppText>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wheel: { borderWidth: 1.5, overflow: 'hidden' },
  band: { position: 'absolute' },
  row: { flexDirection: 'row' },
  centred: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  besideUnit: { width: '50%', alignItems: 'flex-end', justifyContent: 'center' },
  digits: { fontVariant: ['tabular-nums'] },
  unit: { position: 'absolute', left: '50%', justifyContent: 'center' },
});
