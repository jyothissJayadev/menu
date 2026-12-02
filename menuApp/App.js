import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from './src/context/AppContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { StaffSignInScreen } from './src/screens/StaffSignInScreen';
import { login, logout, restoreSession } from './src/services/api';
import { COLORS } from './src/theme/colors';

export default function App() {
  const [session, setSession] = useState('restoring');
  const [restoreError, setRestoreError] = useState('');
  const onExpired = useCallback(() => setSession('signedOut'), []);

  const finishRestore = useCallback((restored) => {
    setSession(restored ? 'signedIn' : 'signedOut');
  }, []);
  const showRestoreError = useCallback((err) => {
    setRestoreError(err.message || 'Could not restore your session.');
  }, []);

  useEffect(() => {
    restoreSession(onExpired).then(finishRestore, showRestoreError);
  }, [onExpired, finishRestore, showRestoreError]);

  const retryRestore = () => {
    setRestoreError('');
    restoreSession(onExpired).then(finishRestore, showRestoreError);
  };

  const signOut = async () => {
    setSession('signingOut');
    try {
      await logout();
    } catch (err) {
      console.warn('Staff sign-out:', err.message);
    } finally {
      setSession('signedOut');
    }
  };

  const signIn = async (phone, password) => {
    await login(phone, password, onExpired);
    setSession('signedIn');
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {session === 'signedIn' ? (
        <AppProvider signOut={signOut}>
          <AppNavigator />
        </AppProvider>
      ) : session === 'signedOut' ? (
        <StaffSignInScreen onSignIn={signIn} />
      ) : (
        <View style={styles.sessionStatus}>
          {restoreError ? (
            <>
              <Text accessibilityRole="alert" style={styles.error}>{restoreError}</Text>
              <Button title="Retry" onPress={retryRestore} />
            </>
          ) : <ActivityIndicator size="large" color={COLORS.primary} accessibilityLabel="Checking staff session" />}
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  sessionStatus: {
    flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: COLORS.background,
  },
  error: { textAlign: 'center', color: COLORS.danger, marginBottom: 12 },
});
