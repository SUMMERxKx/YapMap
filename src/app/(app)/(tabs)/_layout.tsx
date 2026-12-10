import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Animated, useAnimatedValue, type ColorValue } from 'react-native';

import { useStore } from '@/state/store';

import { useTheme } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

type TabIconProps = {
  focused: boolean;
  color: ColorValue;
  size: number;
  filled: IconName; // shown on the selected tab
  outline: IconName; // shown on the other tabs
};

function TabIcon({ focused, color, size, filled, outline }: TabIconProps) {
  let name = outline;
  if (focused) {
    name = filled;
  }
  // The tab bar passes our tint colours from the theme, which are always strings.
  return <Ionicons name={name} size={size} color={color as string} />;
}

/** A quiet signal that people are nearby, without interrupting the current screen. */
function NearbyTabIcon({ focused, color, size }: Pick<TabIconProps, 'focused' | 'color' | 'size'>) {
  const { colors } = useTheme();
  const hasNearby = useStore((state) => state.availability !== null && (state.nearby?.length ?? 0) > 0);
  // Start still until the system preference is known, and follow changes while the app is open.
  const [reduceMotion, setReduceMotion] = useState(true);
  const pulse = useAnimatedValue(1);

  useEffect(() => {
    let active = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      changed = true;
      setReduceMotion(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && !changed) setReduceMotion(enabled);
    }).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!hasNearby || focused || reduceMotion) {
      pulse.setValue(1);
      return;
    }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.55, duration: 1200, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 1200, useNativeDriver: true }),
    ]));
    animation.start();
    return () => {
      animation.stop();
      pulse.setValue(1);
    };
  }, [focused, hasNearby, pulse, reduceMotion]);

  return (
    <Animated.View style={{ opacity: pulse }}>
      <TabIcon focused={focused} color={hasNearby ? colors.greenText : color} size={size} filled="people" outline="people-outline" />
    </Animated.View>
  );
}

// Go live (the button), Nearby (the list), Map (events) and Profile.
export default function TabsLayout() {
  const { colors, size, type } = useTheme();
  return (
    <Tabs
      // A light tick under the finger on every tab change.
      screenListeners={{ tabPress: () => Haptics.selectionAsync() }}
      screenOptions={{
        headerShown: false,
        // Screens slide a little and cross-fade when switching tabs.
        animation: 'shift',
        tabBarActiveTintColor: colors.greenText,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: type.label.fontSize, fontWeight: '600', letterSpacing: 0.1 },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Go live',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} color={color} size={size.iconLarge} filled="radio" outline="radio-outline" />
          ),
        }}
      />
      <Tabs.Screen
        name="nearby"
        options={{
          title: 'Nearby',
          tabBarIcon: ({ color, focused }) => (
            <NearbyTabIcon focused={focused} color={color} size={size.iconLarge} />
          ),
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: 'Map',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} color={color} size={size.iconLarge} filled="map" outline="map-outline" />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} color={color} size={size.iconLarge} filled="person-circle" outline="person-circle-outline" />
          ),
        }}
      />
    </Tabs>
  );
}
