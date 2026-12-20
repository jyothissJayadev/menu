import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { PressableScale } from '../components/PressableScale';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export function StaffSignInScreen({ onSignIn }) {
  const insets = useSafeAreaInsets();
  const { reducedMotion } = useAccessibilityPrefs();

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const entrance = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      entrance.set(1);
      return;
    }
    entrance.set(
      withTiming(1, {
        duration: 320,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [reducedMotion, entrance]);

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - entrance.get()) * 16 }],
  }));

  const submit = async () => {
    if (busy) return;
    if (!phone.trim() || !password) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError('Enter your phone number and password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSignIn(phone.trim(), password);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(err.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.page}>
      <View style={[styles.hero, { paddingTop: Math.max(insets.top, 20) + 18 }]}>
        <View style={styles.heroGlowRight} />
        <View style={styles.heroGlowLeft} />

        <View style={styles.heroContent}>
          <Image
            source={require('../../assets/White Folded L on Deep Purple.png')}
            style={styles.logoFrame}
            accessibilityLabel="Lavino logo"
          />
          <Text style={styles.brandTitle}>Lavino</Text>
          <View style={styles.atelierPill}>
            <Text style={styles.atelierPillText}>Staff Atelier Portal</Text>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View style={[styles.sheet, sheetAnimatedStyle]}>
          <ScrollView
            contentContainerStyle={[
              styles.sheetScroll,
              { paddingBottom: Math.max(insets.bottom, 20) + 8 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.sheetInner}>
              <View style={styles.formSection}>
                <Text style={styles.heading}>Welcome back</Text>
                <Text style={styles.subheading}>
                  Sign in with your staff account to manage orders and menu.
                </Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Phone number</Text>
                  <View
                    style={[
                      styles.inputBox,
                      focusedField === 'phone' && styles.inputBoxFocused,
                    ]}
                  >
                    <Ionicons
                      name="call-outline"
                      size={18}
                      color={focusedField === 'phone' ? COLORS.primary : COLORS.textLight}
                    />
                    <TextInput
                      accessibilityLabel="Phone number"
                      style={styles.input}
                      placeholder="Enter staff phone"
                      placeholderTextColor={COLORS.textLight}
                      keyboardType="phone-pad"
                      autoComplete="tel"
                      value={phone}
                      onFocus={() => setFocusedField('phone')}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={(val) => {
                        setPhone(val);
                        if (error) setError('');
                      }}
                      editable={!busy}
                    />
                    {phone.length > 0 && !busy && (
                      <PressableScale
                        onPress={() => setPhone('')}
                        accessibilityLabel="Clear phone number"
                        hitSlop={12}
                      >
                        <Ionicons name="close-circle" size={18} color={COLORS.textLight} />
                      </PressableScale>
                    )}
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Password</Text>
                  <View
                    style={[
                      styles.inputBox,
                      focusedField === 'password' && styles.inputBoxFocused,
                    ]}
                  >
                    <Ionicons
                      name="lock-closed-outline"
                      size={18}
                      color={focusedField === 'password' ? COLORS.primary : COLORS.textLight}
                    />
                    <TextInput
                      accessibilityLabel="Password"
                      style={styles.input}
                      placeholder="Enter password"
                      placeholderTextColor={COLORS.textLight}
                      secureTextEntry={!showPassword}
                      autoComplete="current-password"
                      value={password}
                      onFocus={() => setFocusedField('password')}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={(val) => {
                        setPassword(val);
                        if (error) setError('');
                      }}
                      onSubmitEditing={submit}
                      editable={!busy}
                    />
                    <PressableScale
                      onPress={() => setShowPassword((prev) => !prev)}
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      hitSlop={12}
                    >
                      <Ionicons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={19}
                        color={COLORS.textSecondary}
                      />
                    </PressableScale>
                  </View>
                </View>

                {error ? (
                  <View style={styles.errorBanner} accessibilityRole="alert">
                    <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.bottomSection}>
                <PressableScale
                  style={[styles.button, busy && styles.buttonBusy]}
                  onPress={submit}
                  disabled={busy}
                  haptic="light"
                  accessibilityLabel="Sign In"
                >
                  {busy ? (
                    <ActivityIndicator color={COLORS.textWhite} />
                  ) : (
                    <View style={styles.buttonInner}>
                      <Text style={styles.buttonText}>Sign in</Text>
                      <Ionicons name="arrow-forward" size={18} color={COLORS.textWhite} />
                    </View>
                  )}
                </PressableScale>

                <Text style={styles.footerNote}>Lavino Cake Studio · Cherupuzha</Text>
              </View>
            </View>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: COLORS.primary,
  },
  hero: {
    backgroundColor: COLORS.primary,
    paddingBottom: 32,
    paddingHorizontal: 24,
    alignItems: 'center',
    overflow: 'hidden',
  },
  heroGlowRight: {
    position: 'absolute',
    top: -70,
    right: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: COLORS.accent,
    opacity: 0.3,
  },
  heroGlowLeft: {
    position: 'absolute',
    bottom: -90,
    left: -70,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: COLORS.primaryDark,
    opacity: 0.55,
  },
  heroContent: {
    alignItems: 'center',
  },
  logoFrame: {
    width: 68,
    height: 68,
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 14,
  },
  brandTitle: {
    fontFamily: FONTS.display,
    color: COLORS.textWhite,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  atelierPill: {
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(182, 138, 74, 0.5)',
  },
  atelierPillText: {
    ...TYPE.caption,
    color: COLORS.primaryBorder,
  },
  keyboardWrap: {
    flex: 1,
  },
  sheet: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    ...SHADOWS.lg,
  },
  sheetScroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
  },
  sheetInner: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    justifyContent: 'space-between',
  },
  formSection: {
    paddingBottom: 24,
  },
  heading: {
    fontFamily: FONTS.display,
    fontSize: 26,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  subheading: {
    ...TYPE.subhead,
    marginTop: 6,
    marginBottom: 26,
    color: COLORS.textSecondary,
  },
  fieldGroup: {
    marginBottom: 18,
  },
  label: {
    ...TYPE.footnote,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1.2,
    borderRadius: 16,
    minHeight: 52,
    paddingHorizontal: 14,
    ...SHADOWS.sm,
  },
  inputBoxFocused: {
    borderColor: COLORS.primary,
    ...SHADOWS.md,
  },
  input: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: 12,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 2,
  },
  errorText: {
    flex: 1,
    color: COLORS.danger,
    ...TYPE.caption,
  },
  bottomSection: {
    paddingTop: 12,
  },
  button: {
    backgroundColor: COLORS.primary,
    borderRadius: 27,
    minHeight: 54,
    justifyContent: 'center',
    alignItems: 'center',
    ...SHADOWS.md,
  },
  buttonBusy: {
    opacity: 0.78,
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: {
    color: COLORS.textWhite,
    ...TYPE.headline,
  },
  footerNote: {
    marginTop: 14,
    textAlign: 'center',
    ...TYPE.caption,
    color: COLORS.textLight,
  },
});
