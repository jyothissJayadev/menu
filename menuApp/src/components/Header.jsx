// src/components/Header.jsx
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ServerStatusBanner } from './ServerStatusBanner';

/**
 * Top safe-area spacer and server status alerts (top bar removed).
 */
export const Header = () => {
  const insets = useSafeAreaInsets();
  const topPad = Math.max(insets.top, 10);

  return (
    <View style={[styles.wrapper, { paddingTop: topPad }]}>
      <ServerStatusBanner />
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    zIndex: 30,
    backgroundColor: 'transparent',
  },
});
