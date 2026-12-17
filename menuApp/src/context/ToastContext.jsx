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
    iconColor: COLORS.success,
    badgeBg: COLORS.successLight,
    accentBorder: COLORS.successBorder,
  },
  info: {
    icon: 'information-circle',
    iconColor: COLORS.primary,
    badgeBg: COLORS.primaryLight,
    accentBorder: COLORS.primaryBorder,
  },
  warning: {
    icon: 'alert-circle',
    iconColor: COLORS.warning,
    badgeBg: COLORS.warningLight,
    accentBorder: '#F5DFAA',
  },
  error: {
    icon: 'close-circle',
    iconColor: COLORS.danger,
    badgeBg: COLORS.dangerLight,
    accentBorder: COLORS.dangerBorder,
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
                style={[styles.toastCard, { borderColor: meta.accentBorder }]}
              >
                <View style={[styles.iconBadge, { backgroundColor: meta.badgeBg }]}>
                  <Ionicons name={meta.icon} size={18} color={meta.iconColor} />
                </View>
                <Text style={styles.toastText} numberOfLines={2}>
                  {toast.message}
                </Text>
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
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    width: '100%',
    ...SHADOWS.lg,
  },
  iconBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: {
    flex: 1,
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
