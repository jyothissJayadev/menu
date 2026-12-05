import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';

const USE_NATIVE = Platform.OS !== 'web';

export function StaffSignInScreen({ onSignIn }) {
  const insets = useSafeAreaInsets();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [entrance] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(entrance, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE,
    }).start();
  }, [entrance]);

  const submit = async () => {
    if (busy) return;
    if (!phone.trim() || !password) {
      setError('Enter your phone number and password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSignIn(phone.trim(), password);
    } catch (err) {
      setError(err.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  const sheetTranslateY = entrance.interpolate({
    inputRange: [0, 1],
    outputRange: [22, 0],
  });

  return (
    <View style={styles.page}>
      {/* Luxury Deep Purple Hero Band */}
      <View style={[styles.hero, { paddingTop: Math.max(insets.top, 20) + 18 }]}>
        <View style={styles.heroGlowRight} />
        <View style={styles.heroGlowLeft} />

        <View style={styles.heroContent}>
          <Image source={require('../../assets/icon.png')} style={styles.logoFrame} accessibilityLabel="Lavino logo" />
          <Text style={styles.brandTitle}>Lavino</Text>
          <View style={styles.atelierPill}>
            <Text style={styles.atelierPillText}>STAFF ATELIER PORTAL</Text>
          </View>
        </View>
      </View>

      {/* Rising Alabaster Sheet with Form Top & Login Button Bottom */}
      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Animated.View
          style={[
            styles.sheet,
            {
              opacity: entrance,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          <ScrollView
            contentContainerStyle={[
              styles.sheetScroll,
              { paddingBottom: Math.max(insets.bottom, 20) + 8 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.sheetInner}>
              {/* Upper Form Fields */}
              <View style={styles.formSection}>
                <Text style={styles.heading}>Welcome back</Text>
                <Text style={styles.subheading}>
                  Sign in with your staff account to manage orders and menu.
                </Text>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>PHONE NUMBER</Text>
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
                      <TouchableOpacity
                        onPress={() => setPhone('')}
                        accessibilityLabel="Clear phone number"
                        hitSlop={8}
                      >
                        <Ionicons name="close-circle" size={18} color={COLORS.textLight} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>PASSWORD</Text>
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
                    <TouchableOpacity
                      onPress={() => setShowPassword((prev) => !prev)}
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      hitSlop={8}
                    >
                      <Ionicons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={19}
                        color={COLORS.textSecondary}
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                {error ? (
                  <View style={styles.errorBanner} accessibilityRole="alert">
                    <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}
              </View>

              {/* Bottom-Pinned Login Action */}
              <View style={styles.bottomSection}>
                <TouchableOpacity
                  style={[styles.button, busy && styles.buttonBusy]}
                  onPress={submit}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Sign In"
                  activeOpacity={0.86}
                >
                  {busy ? (
                    <ActivityIndicator color={COLORS.textWhite} />
                  ) : (
                    <View style={styles.buttonInner}>
                      <Text style={styles.buttonText}>Sign In</Text>
                      <Ionicons name="arrow-forward" size={18} color={COLORS.textWhite} />
                    </View>
                  )}
                </TouchableOpacity>

                <Text style={styles.footerNote}>Lavino Cake Studio • Cherupuzha</Text>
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
    paddingBottom: 34,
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
  logoFrame: { width: 68, height: 68, marginBottom: 14 },
  brandTitle: {
    fontFamily: FONTS.display,
    color: COLORS.textWhite,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: 3,
  },
  atelierPill: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(182, 138, 74, 0.45)',
  },
  atelierPillText: {
    color: COLORS.primaryBorder,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.8,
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
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  subheading: {
    marginTop: 6,
    marginBottom: 26,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  fieldGroup: {
    marginBottom: 18,
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 8,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1.2,
    borderRadius: 14,
    minHeight: 52,
    paddingHorizontal: 14,
    ...SHADOWS.sm,
  },
  inputBoxFocused: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.surface,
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
    borderColor: '#F5B8B8',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 2,
  },
  errorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  bottomSection: {
    paddingTop: 12,
  },
  button: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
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
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  footerNote: {
    marginTop: 14,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textLight,
    letterSpacing: 0.4,
  },
});
