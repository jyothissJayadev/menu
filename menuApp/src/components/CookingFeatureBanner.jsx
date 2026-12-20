// src/components/CookingFeatureBanner.jsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';

const COOKING_WHISK_GIF = require('../../assets/cooking-whisk.gif');

/**
 * Centered coming-soon state displaying the cooking whisk GIF and message
 * for sections currently under construction (Stock and Order Analytics).
 */
export const CookingFeatureBanner = ({ style }) => {
  return (
    <View style={[styles.container, style]}>
      <View style={styles.card}>
        <View style={styles.gifBox}>
          <Image
            source={COOKING_WHISK_GIF}
            style={styles.gifImg}
            contentFit="contain"
            autoplay
            accessibilityLabel="Cooking animation"
          />
        </View>

        <Text style={styles.title}>Cooking on this feature</Text>
        <Text style={styles.sub}>Will be there soon, hold tight!</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 96,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.surface,
    borderRadius: 26,
    paddingVertical: 28,
    paddingHorizontal: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  gifBox: {
    width: 152,
    height: 152,
    borderRadius: 24,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: '#F5DFAA',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  gifImg: {
    width: 136,
    height: 136,
  },
  title: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  sub: {
    ...TYPE.subhead,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
});
