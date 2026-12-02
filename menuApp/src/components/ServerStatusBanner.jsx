// src/components/ServerStatusBanner.jsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';

export const ServerStatusBanner = () => {
  const {
    isServerConnected,
    isCheckingConnection,
    serverError,
    internalError,
    checkServerConnection,
    dismissInternalError,
  } = useApp();

  // If connected and no internal error, render nothing
  if (isServerConnected !== false && !internalError) {
    return null;
  }

  return (
    <View style={styles.bannerWrapper}>
      {/* 1. Server Disconnected Alert */}
      {isServerConnected === false && (
        <View style={styles.disconnectedContainer}>
          <View style={styles.contentRow}>
            <View style={styles.iconCircle}>
              <Ionicons name="cloud-offline-outline" size={18} color="#FFFFFF" />
            </View>
            <View style={styles.textContainer}>
              <Text style={styles.alertTitle}>Server Not Connected</Text>
              <Text style={styles.alertDescription} numberOfLines={2}>
                {serverError || 'Unable to communicate with the server. Please check your connection or backend status.'}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.retryButton}
              onPress={checkServerConnection}
              disabled={isCheckingConnection}
              activeOpacity={0.8}
            >
              {isCheckingConnection ? (
                <ActivityIndicator size="small" color="#DC2626" />
              ) : (
                <View style={styles.retryInner}>
                  <Ionicons name="refresh-outline" size={14} color="#DC2626" />
                  <Text style={styles.retryButtonText}>Retry</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* 2. Internal Server Error Alert */}
      {internalError && (
        <View style={styles.internalErrorContainer}>
          <View style={styles.contentRow}>
            <View style={styles.internalIconCircle}>
              <Ionicons name="warning-outline" size={18} color="#FFFFFF" />
            </View>
            <View style={styles.textContainer}>
              <Text style={styles.internalAlertTitle}>
                Internal Server Error {internalError.status ? `(${internalError.status})` : ''}
              </Text>
              <Text style={styles.alertDescription} numberOfLines={2}>
                {internalError.message || 'An unexpected error occurred on the server.'}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeButton}
              onPress={dismissInternalError}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  bannerWrapper: {
    width: '100%',
    zIndex: 999,
  },
  disconnectedContainer: {
    backgroundColor: '#DC2626',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#B91C1C',
    ...SHADOWS.md,
  },
  internalErrorContainer: {
    backgroundColor: '#D97706',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#B45309',
    ...SHADOWS.md,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  internalIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  textContainer: {
    flex: 1,
    marginRight: 8,
  },
  alertTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.2,
  },
  internalAlertTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.2,
  },
  alertDescription: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  retryButton: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    ...SHADOWS.sm,
  },
  retryInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  retryButtonText: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 11,
  },
  closeButton: {
    padding: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
});
