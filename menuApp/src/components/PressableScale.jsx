// src/components/PressableScale.jsx
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Accessible press wrapper enforcing minimum hit slop and optional haptic feedback
 * on completed taps (without press-in scale/hover animations or scroll vibration).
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
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  testID,
}) => {
  const flatStyle = style ? StyleSheet.flatten(style) : null;
  const inheritedFlex =
    flatStyle && flatStyle.flex !== undefined && !containerStyle
      ? { flex: flatStyle.flex }
      : null;

  const fireHaptic = () => {
    if (haptic === 'selection') {
      Haptics.selectionAsync().catch(() => {});
    } else if (haptic === true || haptic === 'light') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  const handlePress = (event) => {
    if (disabled) return;
    fireHaptic();
    onPress?.(event);
  };

  const handleLongPress = (event) => {
    if (disabled) return;
    fireHaptic();
    onLongPress?.(event);
  };

  return (
    <Pressable
      onPress={onPress ? handlePress : undefined}
      onLongPress={onLongPress ? handleLongPress : undefined}
      disabled={disabled}
      hitSlop={hitSlop}
      pressRetentionOffset={16}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, ...accessibilityState }}
      style={[inheritedFlex, containerStyle]}
      testID={testID}
    >
      <View style={style}>{children}</View>
    </Pressable>
  );
};
