// src/components/ServerStatusBanner.jsx
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { PressableScale } from './PressableScale';

export const ServerStatusBanner = () => {
  const {
    isServerConnected,
    isCheckingConnection,
    serverError,
    internalError,
    checkServerConnection,
    dismissInternalError,
  } = useApp();

  if (isServerConnected !== false && !internalError) {
    return null;
  }

  return (
    <View style={styles.bannerWrapper}>
      {isServerConnected === false && (
        <View style={styles.disconnectedContainer}>
          <View style={styles.contentRow}>
            <View style={styles.iconCircle}>
              <Ionicons name="cloud-offline-outline" size={17} color={COLORS.textWhite} />
            </View>
            <View style={styles.textContainer}>
              <Text style={styles.alertTitle}>Studio server offline</Text>
              <Text style={styles.alertDescription} numberOfLines={2}>
                {serverError || 'Unable to reach the backend service.'}
              </Text>
            </View>

            <PressableScale
              style={styles.retryButton}
              onPress={checkServerConnection}
              disabled={isCheckingConnection}
              haptic="light"
              accessibilityLabel="Retry server connection"
            >
              {isCheckingConnection ? (
                <ActivityIndicator size="small" color={COLORS.danger} />
              ) : (
                <View style={styles.retryInner}>
                  <Ionicons name="refresh-outline" size={14} color={COLORS.danger} />
                  <Text style={styles.retryButtonText}>Retry</Text>
                </View>
              )}
            </PressableScale>
          </View>
        </View>
      )}

      {internalError && (
        <View style={styles.internalErrorContainer}>
          <View style={styles.contentRow}>
            <View style={styles.iconCircle}>
              <Ionicons name="warning-outline" size={17} color={COLORS.textWhite} />
            </View>
            <View style={styles.textContainer}>
              <Text style={styles.alertTitle}>
                Server error {internalError.status ? `(${internalError.status})` : ''}
              </Text>
              <Text style={styles.alertDescription} numberOfLines={2}>
                {internalError.message || 'An unexpected server error occurred.'}
              </Text>
            </View>

            <PressableScale
              style={styles.closeButton}
              onPress={dismissInternalError}
              haptic="light"
              hitSlop={12}
              accessibilityLabel="Dismiss server error"
            >
              <Ionicons name="close" size={18} color={COLORS.textWhite} />
            </PressableScale>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  bannerWrapper: {
    width: '100%',
    paddingHorizontal: 14,
    paddingBottom: 6,
    gap: 6,
  },
  disconnectedContainer: {
    backgroundColor: COLORS.danger,
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    ...SHADOWS.sm,
  },
  internalErrorContainer: {
    backgroundColor: COLORS.warning,
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    ...SHADOWS.sm,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    flex: 1,
  },
  alertTitle: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  alertDescription: {
    ...TYPE.caption,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 1,
  },
  retryButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  retryButtonText: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.danger,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
