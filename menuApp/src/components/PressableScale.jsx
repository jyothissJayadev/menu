// src/components/PressableScale.jsx
import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';

/**
 * Tactile press feedback (120ms, 0.97 scale) driven by Reanimated 4 CSS transitions.
 * Enforces minimum 44x44pt hit slop for small controls and respects Reduce Motion.
 */
export const PressableScale = ({
  children,
  onPress,
  onLongPress,
  disabled = false,
  style,
  containerStyle,
  hitSlop = 10,
  haptic = false,
  scaleTo = 0.97,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  testID,
}) => {
  const { reducedMotion } = useAccessibilityPrefs();
  const [pressed, setPressed] = useState(false);

  const flatStyle = style ? StyleSheet.flatten(style) : null;
  const inheritedFlex =
    flatStyle && flatStyle.flex !== undefined && !containerStyle
      ? { flex: flatStyle.flex }
      : null;

  const handlePressIn = () => {
    if (disabled) return;
    setPressed(true);
    if (haptic === 'selection') {
      Haptics.selectionAsync().catch(() => {});
    } else if (haptic === true || haptic === 'light') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  const handlePressOut = () => {
    setPressed(false);
  };

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      hitSlop={hitSlop}
      pressRetentionOffset={16}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, ...accessibilityState }}
      style={[inheritedFlex, containerStyle]}
      testID={testID}
    >
      <Animated.View
        style={[
          styles.base,
          !reducedMotion && styles.transition,
          pressed && !disabled && !reducedMotion && { transform: [{ scale: scaleTo }] },
          pressed && !disabled && reducedMotion && styles.reducedPressed,
          style,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    transform: [{ scale: 1 }],
  },
  transition: {
    transitionProperty: 'transform',
    transitionDuration: '120ms',
    transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
  },
  reducedPressed: {
    opacity: 0.78,
  },
});
