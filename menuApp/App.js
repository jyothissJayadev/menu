import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppProvider } from './src/context/AppContext';
import { ToastProvider, useToast } from './src/context/ToastContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { StaffSignInScreen } from './src/screens/StaffSignInScreen';
import { LavinoLoadingScreen } from './src/components/LavinoLoadingScreen';
import { login, logout, restoreSession } from './src/services/api';

const MIN_STARTUP_DISPLAY_MS = 700;

function AppShell() {
  const { showToast } = useToast();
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
    let active = true;
    let timer;
    const minimumDisplay = new Promise((resolve) => {
      timer = setTimeout(resolve, MIN_STARTUP_DISPLAY_MS);
    });
    Promise.all([restoreSession(onExpired), minimumDisplay]).then(
      ([restored]) => {
        if (active) finishRestore(restored);
      },
      (err) => {
        if (active) showRestoreError(err);
      }
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [onExpired, finishRestore, showRestoreError]);

  const retryRestore = () => {
    setRestoreError('');
    restoreSession(onExpired).then(finishRestore, showRestoreError);
  };

  const signOut = async () => {
    setSession('signingOut');
    try {
      await logout();
      showToast('Signed out');
    } catch (err) {
      console.warn('Staff sign-out:', err.message);
    } finally {
      setSession('signedOut');
    }
  };

  const signIn = async (phone, password) => {
    await login(phone, password, onExpired);
    setSession('signedIn');
    showToast('Signed in successfully');
  };

  const isPurpleHeader = session !== 'signedIn';

  return (
    <>
      <StatusBar style={isPurpleHeader ? 'light' : 'dark'} />
      {session === 'signedIn' ? (
        <AppProvider signOut={signOut}>
          <AppNavigator />
        </AppProvider>
      ) : session === 'signedOut' ? (
        <StaffSignInScreen onSignIn={signIn} />
      ) : (
        <LavinoLoadingScreen
          error={restoreError}
          onRetry={retryRestore}
          subtitle={session === 'signingOut' ? 'Signing out...' : 'Cake Studio & Kitchen Atelier'}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
