// src/components/Header.jsx
import React from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, Alert, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { PhoneNotch } from './PhoneNotch';
import { ServerStatusBanner } from './ServerStatusBanner';

export const Header = () => {
  const { signOut } = useApp();

  const handleSignOutPress = () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to sign out?')) {
        signOut();
      }
      return;
    }

    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <View style={styles.headerWrapper}>
      <PhoneNotch />

      <View style={styles.container}>
        <View style={styles.topRow}>
          <View style={styles.brandContainer}>
            <Image source={require('../../assets/icon.png')} style={styles.logoBadge} accessibilityLabel="Lavino logo" />
            <View>
              <Text style={styles.brandName}>Lavino Cake Studio</Text>
              <Text style={styles.brandTagline}>Cherupuzha  •  Kitchen Atelier</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.signOutBtn}
            onPress={handleSignOutPress}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            hitSlop={8}
            activeOpacity={0.75}
          >
            <Ionicons name="log-out-outline" size={18} color={COLORS.primaryDark} />
          </TouchableOpacity>
        </View>
      </View>

      <ServerStatusBanner />
    </View>
  );
};

const styles = StyleSheet.create({
  headerWrapper: {
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  container: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoBadge: { width: 38, height: 38 },
  brandName: {
    fontFamily: FONTS.display,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  brandTagline: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    letterSpacing: 0.3,
    marginTop: 1,
  },
  signOutBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
