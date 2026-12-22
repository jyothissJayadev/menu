// src/components/SlideToConfirm.jsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, TYPE } from '../theme/colors';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';

const THRESHOLD = 0.75;
const TRACK_PADDING = 4;
const BORDER_WIDTH = 1;

function triggerDetentHaptic() {
  Haptics.selectionAsync().catch(() => {});
}

function triggerConfirmHaptic() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/**
 * Hold-and-drag left-to-right slider for confirming order status transitions.
 * Runs drag, fill sweep, thumb scale, and directional arrow animations on the UI thread.
 */
export const SlideToConfirm = ({
  label,
  onConfirm,
  color = COLORS.primary,
  icon = 'arrow-forward',
  disabled = false,
  compact = false,
  accessibilityLabel,
}) => {
  const { reducedMotion } = useAccessibilityPrefs();
  const [busy, setBusy] = useState(false);

  const mountedRef = useRef(true);
  const busyRef = useRef(false);
  const disabledRef = useRef(disabled);
  const onConfirmRef = useRef(onConfirm);

  React.useLayoutEffect(() => {
    disabledRef.current = disabled;
    onConfirmRef.current = onConfirm;
  }, [disabled, onConfirm]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const trackHeight = compact ? 46 : 52;
  const innerHeight = trackHeight - BORDER_WIDTH * 2;
  const thumbSize = innerHeight - TRACK_PADDING * 2;
  const thumbWidth = compact ? 44 : 54;
  const radius = trackHeight / 2;
  const innerRadius = innerHeight / 2;
  const thumbRadius = thumbSize / 2;

  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);
  const isDragging = useSharedValue(false);
  const maxTravelSV = useSharedValue(0);
  const trackWidthSV = useSharedValue(0);
  const passedThreshold = useSharedValue(false);
  const arrowNudge = useSharedValue(0);

  useEffect(() => {
    // Only the pending confirmation may release the lock, even if its label changes.
    isDragging.set(false);
    translateX.set(0);
    passedThreshold.set(false);
  }, [label, translateX, passedThreshold, isDragging]);

  useEffect(() => {
    if (reducedMotion || disabled || busy) {
      cancelAnimation(arrowNudge);
      arrowNudge.set(0);
      return;
    }
    arrowNudge.set(
      withRepeat(
        withSequence(
          withTiming(4, {
            duration: 650,
            easing: Easing.inOut(Easing.ease),
            reduceMotion: ReduceMotion.System,
          }),
          withTiming(0, {
            duration: 650,
            easing: Easing.inOut(Easing.ease),
            reduceMotion: ReduceMotion.System,
          })
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(arrowNudge);
  }, [reducedMotion, disabled, busy, arrowNudge]);

  const resetThumb = useCallback(() => {
    isDragging.set(false);
    if (reducedMotion) {
      translateX.set(0);
    } else {
      translateX.set(
        withSpring(0, {
          duration: 280,
          dampingRatio: 0.85,
          reduceMotion: ReduceMotion.System,
        })
      );
    }
    passedThreshold.set(false);
  }, [reducedMotion, translateX, passedThreshold, isDragging]);

  const handleConfirmed = useCallback(async () => {
    if (busyRef.current || disabledRef.current) {
      resetThumb();
      return;
    }
    busyRef.current = true;
    setBusy(true);
    triggerConfirmHaptic();
    try {
      await onConfirmRef.current?.();
    } finally {
      if (mountedRef.current) {
        busyRef.current = false;
        setBusy(false);
        resetThumb();
      }
    }
  }, [resetThumb]);

  const pan = usePanGesture({
    activeOffsetX: 4,
    failOffsetY: [-24, 24],
    enabled: !disabled && !busy,
    onActivate: () => {
      cancelAnimation(translateX);
      isDragging.set(true);
      startX.set(translateX.get());
      passedThreshold.set(false);
    },
    onUpdate: (e) => {
      const maxT = maxTravelSV.get();
      if (maxT <= 0) return;
      const next = Math.max(0, Math.min(maxT, startX.get() + e.translationX));
      translateX.set(next);

      if (next >= maxT * THRESHOLD && !passedThreshold.get()) {
        passedThreshold.set(true);
        scheduleOnRN(triggerDetentHaptic);
      } else if (next < maxT * THRESHOLD && passedThreshold.get()) {
        passedThreshold.set(false);
      }
    },
    onDeactivate: (e) => {
      isDragging.set(false);
      const maxT = maxTravelSV.get();
      if (e.canceled || maxT <= 0) {
        translateX.set(
          withSpring(0, {
            duration: 280,
            dampingRatio: 0.85,
            reduceMotion: ReduceMotion.System,
          })
        );
        return;
      }

      if (translateX.get() >= maxT * THRESHOLD) {
        if (reducedMotion) {
          translateX.set(maxT);
        } else {
          translateX.set(
            withSpring(maxT, {
              duration: 200,
              dampingRatio: 1,
              overshootClamping: true,
              reduceMotion: ReduceMotion.System,
            })
          );
        }
        scheduleOnRN(handleConfirmed);
      } else {
        translateX.set(
          withSpring(0, {
            duration: 280,
            dampingRatio: 0.85,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    },
  });

  const thumbAnimatedStyle = useAnimatedStyle(() => {
    const scale = reducedMotion
      ? 1
      : withTiming(isDragging.get() ? (passedThreshold.get() ? 1.12 : 1.06) : 1, {
          duration: 120,
          reduceMotion: ReduceMotion.System,
        });
    return {
      transform: [{ translateX: translateX.get() }, { scale }],
    };
  });

  const fillAnimatedStyle = useAnimatedStyle(() => {
    const maxT = maxTravelSV.get();
    const w = trackWidthSV.get();
    if (w <= 0 || maxT <= 0) {
      return { opacity: 0, transform: [{ translateX: -300 }] };
    }
    const offset = translateX.get() - maxT;
    return {
      opacity: interpolate(translateX.get(), [0, maxT * 0.25], [0, 0.94], Extrapolation.CLAMP),
      transform: [{ translateX: offset }],
    };
  });

  const labelAnimatedStyle = useAnimatedStyle(() => {
    const maxT = maxTravelSV.get();
    if (maxT <= 0) return { opacity: 1 };
    const progress = translateX.get() / maxT;
    return {
      opacity: interpolate(progress, [0, 0.48], [1, 0], Extrapolation.CLAMP),
      transform: [
        {
          translateX: reducedMotion
            ? 0
            : interpolate(progress, [0, 0.5], [0, 10], Extrapolation.CLAMP),
        },
      ],
    };
  });

  const confirmCueAnimatedStyle = useAnimatedStyle(() => {
    const maxT = maxTravelSV.get();
    if (maxT <= 0) return { opacity: 0 };
    const progress = translateX.get() / maxT;
    return {
      opacity: interpolate(progress, [0.55, THRESHOLD], [0, 1], Extrapolation.CLAMP),
      transform: [
        {
          scale: reducedMotion
            ? 1
            : interpolate(progress, [0.55, THRESHOLD, 1], [0.94, 1, 1.02], Extrapolation.CLAMP),
        },
      ],
    };
  });

  const arrowNudgeStyle = useAnimatedStyle(() => {
    const maxT = maxTravelSV.get();
    const dragShift =
      !reducedMotion && maxT > 0
        ? interpolate(translateX.get(), [0, maxT * 0.4], [0, 8], Extrapolation.CLAMP)
        : 0;
    return {
      transform: [{ translateX: arrowNudge.get() + dragShift }],
    };
  });

  const handleLayout = (e) => {
    const width = e.nativeEvent.layout.width;
    trackWidthSV.set(width);
    maxTravelSV.set(Math.max(0, width - thumbWidth - (TRACK_PADDING + BORDER_WIDTH) * 2));
  };

  return (
    <View style={styles.wrapper}>
      <GestureDetector gesture={pan} touchAction="pan-y" userSelect="none">
        <View
          onLayout={handleLayout}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={accessibilityLabel || label}
          accessibilityState={{ disabled: Boolean(disabled || busy), busy }}
          accessibilityHint={disabled ? undefined : 'Hold and drag right to confirm'}
          style={[
            styles.track,
            {
              height: trackHeight,
              borderRadius: radius,
              borderColor: `${color}35`,
              backgroundColor: `${color}14`,
              opacity: disabled ? 0.55 : 1,
            },
          ]}
        >
          {/* Solid color sweep fill clipped inside track */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.fillSweep,
              {
                height: innerHeight,
                backgroundColor: color,
                borderRadius: innerRadius,
              },
              fillAnimatedStyle,
            ]}
          />

          {/* Resting prompt label + directional animated arrows */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.labelWrap,
              {
                height: innerHeight,
                paddingLeft: thumbWidth + TRACK_PADDING + (compact ? 4 : 8),
                paddingRight: compact ? 12 : 16,
              },
              labelAnimatedStyle,
            ]}
          >
            <Text
              style={[
                styles.labelText,
                compact && styles.labelTextCompact,
                { color },
                Platform.OS === 'web' && styles.noSelect,
              ]}
              numberOfLines={1}
            >
              {busy ? 'Updating…' : label}
            </Text>
            {!busy && (
              <Animated.View style={[styles.arrowsRow, arrowNudgeStyle]}>
                <Ionicons name="chevron-forward" size={compact ? 14 : 15} color={`${color}99`} />
                <Ionicons
                  name="chevron-forward"
                  size={compact ? 14 : 15}
                  color={color}
                  style={styles.secondChevron}
                />
              </Animated.View>
            )}
          </Animated.View>

          {/* Release confirmation cue that fades in past threshold */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.labelWrap,
              {
                height: innerHeight,
                paddingLeft: compact ? 12 : 16,
                paddingRight: thumbWidth + TRACK_PADDING + (compact ? 4 : 8),
              },
              confirmCueAnimatedStyle,
            ]}
          >
            <Ionicons name="checkmark-circle" size={compact ? 15 : 17} color={COLORS.textWhite} />
            <Text
              style={[
                styles.labelText,
                compact && styles.labelTextCompact,
                styles.confirmCueText,
                Platform.OS === 'web' && styles.noSelect,
              ]}
              numberOfLines={1}
            >
              Release to confirm
            </Text>
          </Animated.View>

          {/* Draggable pill thumb with action icon + directional arrow */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                width: thumbWidth,
                height: thumbSize,
                borderRadius: thumbRadius,
                backgroundColor: color,
              },
              thumbAnimatedStyle,
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={COLORS.textWhite} />
            ) : (
              <View style={styles.thumbInner}>
                <Ionicons
                  name={icon}
                  size={compact ? 15 : 17}
                  color={COLORS.textWhite}
                />
                <Ionicons
                  name="arrow-forward"
                  size={compact ? 10 : 11}
                  color="rgba(255,255,255,0.88)"
                />
              </View>
            )}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  track: {
    width: '100%',
    padding: TRACK_PADDING,
    borderWidth: BORDER_WIDTH,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  fillSweep: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  labelWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  labelText: {
    ...TYPE.subhead,
    fontWeight: '700',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  labelTextCompact: {
    ...TYPE.footnote,
    fontWeight: '700',
  },
  confirmCueText: {
    color: COLORS.textWhite,
  },
  arrowsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  secondChevron: {
    marginLeft: -7,
  },
  noSelect: {
    userSelect: 'none',
  },
  thumb: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    shadowColor: '#170E26',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 3,
  },
  thumbInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
});
