// src/components/LavinoLoadingScreen.jsx
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, FONTS } from '../theme/colors';

const USE_NATIVE = Platform.OS !== 'web';

export function LavinoLoadingScreen({ error = '', onRetry, subtitle = 'CAKE STUDIO • KITCHEN ATELIER' }) {
  const [entrance] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const [dot1] = useState(() => new Animated.Value(0.3));
  const [dot2] = useState(() => new Animated.Value(0.3));
  const [dot3] = useState(() => new Animated.Value(0.3));

  useEffect(() => {
    const enter = Animated.timing(entrance, {
      toValue: 1,
      duration: 500,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE,
    });
    enter.start();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: USE_NATIVE,
        }),
      ])
    );

    const makeDotLoop = (anim, delay) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, {
            toValue: 1,
            duration: 380,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE,
          }),
          Animated.timing(anim, {
            toValue: 0.3,
            duration: 380,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE,
          }),
          Animated.delay(440 - delay),
        ])
      );

    const d1 = makeDotLoop(dot1, 0);
    const d2 = makeDotLoop(dot2, 180);
    const d3 = makeDotLoop(dot3, 360);

    pulseLoop.start();
    d1.start();
    d2.start();
    d3.start();

    return () => {
      enter.stop();
      pulseLoop.stop();
      d1.stop();
      d2.stop();
      d3.stop();
    };
  }, [entrance, pulse, dot1, dot2, dot3]);

  const cardScale = entrance.interpolate({
    inputRange: [0, 1],
    outputRange: [0.88, 1],
  });

  const ringScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.45],
  });

  const ringOpacity = pulse.interpolate({
    inputRange: [0, 0.3, 1],
    outputRange: [0.5, 0.35, 0],
  });

  return (
    <View style={styles.container} accessibilityLabel="Loading Lavino">
      {/* Subtle layered plum glow */}
      <View style={styles.glowTop} />
      <View style={styles.glowBottom} />

      <Animated.View
        style={[
          styles.centerBlock,
          { opacity: entrance, transform: [{ scale: cardScale }] },
        ]}
      >
        <View style={styles.emblemWrap}>
          {!error && (
            <Animated.View
              style={[
                styles.pulseRing,
                { opacity: ringOpacity, transform: [{ scale: ringScale }] },
              ]}
            />
          )}
          <Image source={require('../../assets/icon.png')} style={styles.logoFrame} accessibilityLabel="Lavino logo" />
        </View>

        <Text style={styles.brandTitle}>LAVINO</Text>
        <Text style={styles.brandSubtitle}>{subtitle}</Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
            {onRetry && (
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={onRetry}
                accessibilityRole="button"
                activeOpacity={0.85}
              >
                <Text style={styles.retryText}>Try Again</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.dotsRow}>
            {[dot1, dot2, dot3].map((anim, idx) => (
              <Animated.View
                key={idx}
                style={[styles.dot, { opacity: anim, transform: [{ scale: anim }] }]}
              />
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
  },
  emblemWrap: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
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
  logoFrame: { width: 92, height: 92 },
  brandTitle: {
    fontFamily: FONTS.display,
    fontSize: 34,
    fontWeight: '700',
    color: COLORS.textWhite,
    letterSpacing: 6,
  },
  brandSubtitle: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primaryBorder,
    letterSpacing: 2.2,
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
    backgroundColor: COLORS.textWhite,
  },
  errorBox: {
    marginTop: 28,
    alignItems: 'center',
    backgroundColor: 'rgba(40, 9, 93, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
    maxWidth: 300,
  },
  errorText: {
    textAlign: 'center',
    color: '#FFE4E6',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 14,
  },
  retryBtn: {
    backgroundColor: COLORS.textWhite,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryText: {
    color: COLORS.primaryDark,
    fontSize: 13,
    fontWeight: '800',
  },
});
