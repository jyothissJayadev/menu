// src/components/LavinoLoadingScreen.jsx
import React, { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS, TYPE } from '../theme/colors';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { PressableScale } from './PressableScale';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export function LavinoLoadingScreen({
  error = '',
  onRetry,
  subtitle = 'Cake Studio & Kitchen Atelier',
}) {
  const { reducedMotion } = useAccessibilityPrefs();
  const enterOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const enterScale = useSharedValue(reducedMotion ? 1 : 0.94);
  const pulse = useSharedValue(0);
  const dot1 = useSharedValue(0.35);
  const dot2 = useSharedValue(0.35);
  const dot3 = useSharedValue(0.35);

  useEffect(() => {
    if (reducedMotion) {
      enterOpacity.set(1);
      enterScale.set(1);
      pulse.set(0);
      dot1.set(0.85);
      dot2.set(0.85);
      dot3.set(0.85);
      return;
    }

    enterOpacity.set(withTiming(1, { duration: 320, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    enterScale.set(withTiming(1, { duration: 360, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));

    pulse.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1350, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
          withTiming(0, { duration: 0 })
        ),
        -1,
        false
      )
    );

    const startDot = (sv, delay) => {
      sv.set(
        withDelay(
          delay,
          withRepeat(
            withSequence(
              withTiming(1, { duration: 380, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
              withTiming(0.35, { duration: 380, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
              withDelay(420, withTiming(0.35, { duration: 0 }))
            ),
            -1,
            false
          )
        )
      );
    };

    startDot(dot1, 0);
    startDot(dot2, 180);
    startDot(dot3, 360);
  }, [reducedMotion, enterOpacity, enterScale, pulse, dot1, dot2, dot3]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: enterOpacity.get(),
    transform: [{ scale: enterScale.get() }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: (1 - pulse.get()) * 0.45,
    transform: [{ scale: 1 + pulse.get() * 0.42 }],
  }));

  const dot1Style = useAnimatedStyle(() => ({
    opacity: dot1.get(),
    transform: [{ scale: 0.8 + dot1.get() * 0.3 }],
  }));
  const dot2Style = useAnimatedStyle(() => ({
    opacity: dot2.get(),
    transform: [{ scale: 0.8 + dot2.get() * 0.3 }],
  }));
  const dot3Style = useAnimatedStyle(() => ({
    opacity: dot3.get(),
    transform: [{ scale: 0.8 + dot3.get() * 0.3 }],
  }));

  return (
    <View style={styles.container} accessibilityLabel="Loading Lavino">
      <View style={styles.glowTop} />
      <View style={styles.glowBottom} />

      <Animated.View style={[styles.centerBlock, cardStyle]}>
        <View style={styles.emblemWrap}>
          {!error && !reducedMotion && <Animated.View style={[styles.pulseRing, ringStyle]} />}
          <View style={styles.logoShell}>
            <Image
              source={require('../../assets/White Folded L on Deep Purple.png')}
              style={styles.logoFrame}
              accessibilityLabel="Lavino logo"
            />
          </View>
        </View>

        <Text style={styles.brandTitle}>Lavino</Text>
        <Text style={styles.brandSubtitle}>{subtitle}</Text>

        {error ? (
          <LiquidGlassSurface
            radius={22}
            tone="dark"
            intensity={64}
            style={styles.errorGlass}
            contentStyle={styles.errorBox}
          >
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
            {onRetry && (
              <PressableScale
                onPress={onRetry}
                haptic="light"
                accessibilityLabel="Try again"
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>Try again</Text>
              </PressableScale>
            )}
          </LiquidGlassSurface>
        ) : (
          <View style={styles.dotsRow}>
            {[dot1Style, dot2Style, dot3Style].map((dotStyle, idx) => (
              <Animated.View key={idx} style={[styles.dot, dotStyle]} />
            ))}
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    overflow: 'hidden',
  },
  glowTop: {
    position: 'absolute',
    top: -120,
    right: -100,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: COLORS.accent,
    opacity: 0.25,
  },
  glowBottom: {
    position: 'absolute',
    bottom: -140,
    left: -100,
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: COLORS.primaryDark,
    opacity: 0.65,
  },
  centerBlock: {
    alignItems: 'center',
    width: '100%',
  },
  emblemWrap: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  pulseRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: COLORS.gold,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  logoShell: {
    padding: 3,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: 'rgba(182, 138, 74, 0.5)',
  },
  logoFrame: {
    width: 88,
    height: 88,
    borderRadius: 24,
    overflow: 'hidden',
  },
  brandTitle: {
    fontFamily: FONTS.display,
    fontSize: 34,
    fontWeight: '700',
    color: COLORS.textWhite,
    letterSpacing: 1.5,
  },
  brandSubtitle: {
    ...TYPE.subhead,
    color: COLORS.primaryBorder,
    marginTop: 6,
    textAlign: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 32,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.goldLight,
  },
  errorGlass: {
    marginTop: 24,
    maxWidth: 310,
    width: '100%',
  },
  errorBox: {
    padding: 16,
    alignItems: 'center',
    gap: 12,
  },
  errorText: {
    ...TYPE.subhead,
    color: COLORS.textWhite,
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 44,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
});
