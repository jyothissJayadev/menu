// src/context/ToastContext.jsx
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS, TYPE } from '../theme/colors';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';

const ToastContext = createContext({
  showToast: () => {},
  hideToast: () => {},
});

const TOAST_META = {
  success: {
    icon: 'checkmark-circle',
    bg: '#0F6F4E',
    border: '#19946A',
    badgeBg: 'rgba(255, 255, 255, 0.18)',
    iconColor: COLORS.textWhite,
    textColor: COLORS.textWhite,
  },
  info: {
    icon: 'information-circle',
    bg: COLORS.primaryDark,
    border: COLORS.accent,
    badgeBg: 'rgba(255, 255, 255, 0.16)',
    iconColor: COLORS.textWhite,
    textColor: COLORS.textWhite,
  },
  warning: {
    icon: 'alert-circle',
    bg: COLORS.warning,
    border: '#D97706',
    badgeBg: 'rgba(255, 255, 255, 0.18)',
    iconColor: COLORS.textWhite,
    textColor: COLORS.textWhite,
  },
  error: {
    icon: 'close-circle',
    bg: COLORS.danger,
    border: '#E04848',
    badgeBg: 'rgba(255, 255, 255, 0.18)',
    iconColor: COLORS.textWhite,
    textColor: COLORS.textWhite,
  },
};

export const ToastProvider = ({ children }) => {
  const insets = useSafeAreaInsets();
  const { reducedMotion } = useAccessibilityPrefs();
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);
  const hideTimerRef = useRef(null);

  const translateY = useSharedValue(-24);
  const opacity = useSharedValue(0);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideToast = useCallback(() => {
    clearTimers();
    if (reducedMotion) {
      opacity.set(0);
      translateY.set(-24);
      setToast(null);
      return;
    }
    opacity.set(withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System }));
    translateY.set(withTiming(-20, { duration: 180, reduceMotion: ReduceMotion.System }));
    hideTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 190);
  }, [clearTimers, opacity, reducedMotion, translateY]);

  const showToast = useCallback(
    (message, options = {}) => {
      if (!message) return;
      const { type = 'success', duration = 2600 } =
        typeof options === 'string' ? { type: options } : options;

      clearTimers();
      setToast({ id: Date.now(), message: String(message), type });

      if (reducedMotion) {
        opacity.set(1);
        translateY.set(0);
      } else {
        translateY.set(-20);
        opacity.set(0);
        opacity.set(withTiming(1, { duration: 180, reduceMotion: ReduceMotion.System }));
        translateY.set(
          withSpring(0, {
            duration: 280,
            dampingRatio: 0.85,
            reduceMotion: ReduceMotion.System,
          })
        );
      }

      timerRef.current = setTimeout(() => {
        hideToast();
      }, duration);
    },
    [clearTimers, hideToast, opacity, reducedMotion, translateY]
  );

  useEffect(() => clearTimers, [clearTimers]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  const meta = toast ? TOAST_META[toast.type] || TOAST_META.success : TOAST_META.success;
  const topOffset = Math.max(insets.top, 12) + 8;

  return (
    <ToastContext.Provider value={{ showToast, hideToast }}>
      <View style={styles.root}>
        {children}

        {toast && (
          <View pointerEvents="box-none" style={[styles.host, { top: topOffset }]}>
            <Animated.View style={[styles.toastWrap, animatedStyle]}>
              <Pressable
                onPress={hideToast}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[
                  styles.toastCard,
                  { backgroundColor: meta.bg, borderColor: meta.border },
                ]}
              >
                <View style={[styles.iconBadge, { backgroundColor: meta.badgeBg }]}>
                  <Ionicons name={meta.icon} size={18} color={meta.iconColor} />
                </View>
                <Text
                  style={[styles.toastText, { color: meta.textColor }]}
                  numberOfLines={2}
                >
                  {toast.message}
                </Text>
                <View style={styles.dismissHint}>
                  <Ionicons name="close" size={15} color="rgba(255, 255, 255, 0.78)" />
                </View>
              </Pressable>
            </Animated.View>
          </View>
        )}
      </View>
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  host: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 9999,
    ...Platform.select({
      android: { elevation: 24 },
    }),
  },
  toastWrap: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.primaryDark,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    width: '100%',
    ...SHADOWS.lg,
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: {
    flex: 1,
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  dismissHint: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
