// Page scaffold: safe areas, padding, keyboard avoidance, an optional pinned footer and backdrop.

import { createContext, useCallback, useRef, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

type FieldView = ComponentRef<typeof View>;
export const KeyboardFieldContext = createContext<((field: FieldView | null) => void) | null>(null);

type Props = {
  children: ReactNode;
  scroll?: boolean;
  header?: ReactNode; // pinned to the top, above the scrolling content (e.g. Edit profile's top bar)
  footer?: ReactNode; // pinned to the bottom, above the home indicator
  backdrop?: ReactNode; // decorative layer behind everything (e.g. <GlassBackdrop />)
  edges?: Edge[];
  surface?: 'background' | 'surface';
  compact?: boolean; // short auth forms reserve room for the field and footer when typing
};

export function Screen({
  children,
  scroll,
  header,
  footer,
  backdrop,
  edges = ['top', 'bottom'],
  surface = 'background',
  compact = false,
}: Props) {
  const { colors, layout, spacing } = useTheme();
  const scrollView = useRef<ComponentRef<typeof ScrollView>>(null);
  const focusedField = useRef<FieldView | null>(null);
  const scrollOffset = useRef(0);
  // Measure the whole field, including its label and error, against the viewport left by
  // the keyboard and footer. This also runs when the keyboard changes the viewport size.
  const revealField = useCallback(
    (field: FieldView | null) => {
      focusedField.current = field;
      if (!compact || !field) return;
      field.measureInWindow((_x, y, _width, height) => {
        scrollView.current?.measureInWindow((_sx, top, _sw, viewportHeight) => {
          if (focusedField.current !== field || viewportHeight <= 0) return;
          const bottom = top + viewportHeight;
          let delta = 0;
          if (y + height > bottom) delta = y + height - bottom + spacing.sm;
          else if (y < top) delta = y - top - spacing.sm;
          if (delta !== 0)
            scrollView.current?.scrollTo({ y: Math.max(0, scrollOffset.current + delta), animated: true });
        });
      });
    },
    [compact, spacing.sm],
  );

  // The same edges on every screen: the side padding lines content up with the top bar,
  // and the bottom padding is smaller when a pinned footer follows.
  let paddingBottom: number = spacing.xxl;
  if (footer) {
    paddingBottom = spacing.sm;
  }
  const contentStyle = {
    paddingHorizontal: layout.screenPadding,
    paddingTop: compact ? spacing.sm : spacing.lg,
    paddingBottom,
    gap: compact ? spacing.sm : layout.stackGap,
  };

  let body;
  if (scroll) {
    body = (
      <ScrollView
        ref={scrollView}
        style={compact ? styles.flex : undefined}
        onLayout={compact ? () => revealField(focusedField.current) : undefined}
        onScroll={
          compact
            ? (event) => {
                scrollOffset.current = event.nativeEvent.contentOffset.y;
              }
            : undefined
        }
        scrollEventThrottle={16}
        contentContainerStyle={[contentStyle, styles.grow]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {children}
      </ScrollView>
    );
  } else {
    body = <View style={[contentStyle, styles.flex]}>{children}</View>;
  }

  let keyboardBehavior: 'padding' | 'height' | undefined;
  if (Platform.OS === 'ios') {
    keyboardBehavior = 'padding';
  } else if (Platform.OS === 'android' && compact) {
    keyboardBehavior = 'height';
  }

  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: colors[surface] }]}>
      {backdrop}
      {header}
      <KeyboardAvoidingView style={styles.flex} behavior={keyboardBehavior}>
        <KeyboardFieldContext.Provider value={compact ? revealField : null}>
          {body}
          {Boolean(footer) && (
            <View
              style={{
                paddingHorizontal: layout.screenPadding,
                paddingTop: compact ? spacing.sm : spacing.md,
                paddingBottom: compact ? spacing.sm : spacing.lg,
                gap: spacing.sm,
              }}
            >
              {footer}
            </View>
          )}
        </KeyboardFieldContext.Provider>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 }, grow: { flexGrow: 1 } });
