import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';

export function StaffSignInScreen({ onSignIn }) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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

  return (
    <View style={styles.page}>
      <View style={styles.form}>
        <View style={styles.brandMark}>
          <Ionicons name="gift-outline" size={22} color={COLORS.textWhite} />
        </View>
        <Text style={styles.title}>Lavino Cake Studio</Text>
        <Text style={styles.subtitle}>Staff Atelier Sign-In</Text>

        <Text style={styles.label}>Phone Number</Text>
        <TextInput
          accessibilityLabel="Phone number"
          style={styles.input}
          placeholder="Enter staff phone"
          placeholderTextColor={COLORS.textLight}
          keyboardType="phone-pad"
          autoComplete="tel"
          value={phone}
          onChangeText={setPhone}
          editable={!busy}
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          accessibilityLabel="Password"
          style={styles.input}
          placeholder="Enter password"
          placeholderTextColor={COLORS.textLight}
          secureTextEntry
          autoComplete="current-password"
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
          editable={!busy}
        />

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

        <TouchableOpacity
          style={styles.button}
          onPress={submit}
          disabled={busy}
          accessibilityRole="button"
          activeOpacity={0.85}
        >
          {busy ? (
            <ActivityIndicator color={COLORS.textWhite} />
          ) : (
            <Text style={styles.buttonText}>Sign In</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: COLORS.background,
  },
  form: {
    width: '100%',
    maxWidth: 400,
    padding: 28,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.md,
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    ...SHADOWS.sm,
  },
  title: {
    fontFamily: FONTS.display,
    color: COLORS.textPrimary,
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
    marginTop: 4,
    marginBottom: 24,
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  input: {
    color: COLORS.textPrimary,
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    fontSize: 14,
    fontWeight: '500',
    marginBottom: 16,
  },
  error: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 14,
  },
  button: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
    ...SHADOWS.sm,
  },
  buttonText: {
    color: COLORS.textWhite,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
