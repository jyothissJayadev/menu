import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPE } from '../theme/colors';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { PressableScale } from './PressableScale';

export function LavinoLoadingScreen({ error, onRetry, subtitle }) {
  return (
    <View style={styles.container}>
      <Image
        source={require('../../assets/splash-icon.png')}
        style={styles.logo}
        resizeMode="contain"
        accessibilityLabel="Lavino"
      />
      {!!subtitle && <Text style={styles.status}>{subtitle}</Text>}
      {!!error && (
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#340177',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logo: {
    width: 120,
    height: 120,
  },
  status: {
    ...TYPE.subhead,
    color: COLORS.textWhite,
    marginTop: 12,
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
