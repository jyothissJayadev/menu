// src/components/LiquidFilterSheet.jsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, TYPE } from '../theme/colors';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { PressableScale } from './PressableScale';

function project(velocity, decelerationRate = 0.998) {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot, dimension, constant = 0.55) {
  'worklet';
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

function triggerLightHaptic() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/**
 * Draggable Liquid Glass bottom sheet with Reanimated UI-thread spring detents,
 * Gesture Handler v3 pan physics, momentum projection, and reduced-motion support.
 */
export const LiquidFilterSheet = ({
  visible,
  onClose,
  title,
  subtitle,
  maxHeightRatio = 0.82,
  headerRight = null,
  footer = null,
  children,
}) => {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { reducedMotion } = useAccessibilityPrefs();
  const sheetHeight = Math.round(windowHeight * maxHeightRatio);

  const [closing, setClosing] = useState(false);
  const [previousVisible, setPreviousVisible] = useState(visible);
  if (previousVisible !== visible) {
    setPreviousVisible(visible);
    setClosing(!visible && !reducedMotion);
  }
  const mounted = visible || (closing && !reducedMotion);
  const wasVisibleRef = useRef(visible);
  const translateY = useSharedValue(visible ? 0 : sheetHeight);
  const contextY = useSharedValue(0);

  const finishClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  const dismissAnimated = useCallback(() => {
    if (reducedMotion) {
      translateY.set(sheetHeight);
      finishClose();
      return;
    }
    translateY.set(
      withSpring(
        sheetHeight,
        {
          duration: 280,
          dampingRatio: 1,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        },
        (finished) => {
          if (finished) {
            scheduleOnRN(finishClose);
          }
        }
      )
    );
  }, [finishClose, reducedMotion, sheetHeight, translateY]);

  useEffect(() => {
    const wasVisible = wasVisibleRef.current;
    wasVisibleRef.current = visible;

    if (visible && !wasVisible) {
      if (reducedMotion) {
        translateY.set(0);
      } else {
        translateY.set(sheetHeight);
        translateY.set(
          withSpring(0, {
            duration: 320,
            dampingRatio: 0.84,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    } else if (!visible && wasVisible) {
      if (reducedMotion) {
        translateY.set(sheetHeight);
      } else {
        translateY.set(
          withTiming(
            sheetHeight,
            { duration: 220, reduceMotion: ReduceMotion.System },
            (finished) => {
              if (finished) {
                scheduleOnRN(setClosing, false);
              }
            }
          )
        );
      }
    }
  }, [visible, reducedMotion, sheetHeight, translateY]);

  const pan = usePanGesture({
    activeOffsetY: [-10, 10],
    onActivate: () => {
      cancelAnimation(translateY);
      contextY.set(translateY.get());
    },
    onUpdate: (e) => {
      const next = contextY.get() + e.translationY;
      translateY.set(next >= 0 ? next : rubberband(next, sheetHeight));
    },
    onDeactivate: (e) => {
      if (e.canceled) {
        translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.85 }));
        return;
      }
      const projected = translateY.get() + project(e.velocityY);
      if (projected > sheetHeight * 0.36) {
        scheduleOnRN(triggerLightHaptic);
        translateY.set(
          withSpring(
            sheetHeight,
            {
              duration: 300,
              dampingRatio: 1,
              velocity: e.velocityY,
              overshootClamping: true,
              reduceMotion: ReduceMotion.System,
            },
            (finished) => {
              if (finished) {
                scheduleOnRN(finishClose);
              }
            }
          )
        );
      } else {
        scheduleOnRN(triggerLightHaptic);
        translateY.set(
          withSpring(0, {
            duration: 300,
            dampingRatio: 0.8,
            velocity: e.velocityY,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    },
  });

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, sheetHeight], [1, 0], Extrapolation.CLAMP),
  }));

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={dismissAnimated}
    >
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[styles.backdrop, backdropAnimatedStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={dismissAnimated}
            accessibilityLabel="Dismiss sheet"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheetWrap,
            { maxHeight: sheetHeight },
            sheetAnimatedStyle,
          ]}
        >
          <LiquidGlassSurface
            radius={28}
            intensity={82}
            tone="light"
            modalSurface
            blurTarget={null}
            style={styles.glassOuter}
            contentStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}
          >
            <GestureDetector gesture={pan}>
              <View style={styles.dragZone}>
                <View style={styles.grabber} />
                <View style={styles.headerRow}>
                  <View style={styles.headerTextWrap}>
                    <Text style={styles.title} numberOfLines={1}>
                      {title}
                    </Text>
                    {subtitle ? (
                      <Text style={styles.subtitle} numberOfLines={1}>
                        {subtitle}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.headerActions}>
                    {headerRight}
                    <PressableScale
                      onPress={dismissAnimated}
                      haptic="light"
                      accessibilityLabel="Close sheet"
                      style={styles.closeBtn}
                    >
                      <Ionicons name="close" size={18} color={COLORS.textPrimary} />
                    </PressableScale>
                  </View>
                </View>
              </View>
            </GestureDetector>

            <View style={styles.body}>{children}</View>

            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </LiquidGlassSurface>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.glass.scrim,
  },
  sheetWrap: {
    width: '100%',
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  glassOuter: {
    width: '100%',
    maxHeight: '100%',
    flexShrink: 1,
  },
  dragZone: {
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.glass.outerBorderLight,
  },
  grabber: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(23, 14, 38, 0.22)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    ...TYPE.title3,
    color: COLORS.textPrimary,
  },
  subtitle: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(23, 14, 38, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 14,
    flexShrink: 1,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
});
