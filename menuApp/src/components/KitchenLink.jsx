import { hasFullWorkspace } from '../staffAccess';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { PressableScale } from './PressableScale';
import { COLORS, TYPE } from '../theme/colors';

export function KitchenLink({ order, onClose }) {
  const navigation = useNavigation();
  const { batches, currentUser } = useApp();
  if (!hasFullWorkspace(currentUser?.role)) return null;
  const total = (order.items || []).reduce((n, line) => n + (line.qty || 0), 0);
  const ready =
    order.readyQty ??
    batches.reduce((n, b) => n + (b.reserved?.[order._id] || 0), 0);

  return (
    <PressableScale
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel={`View order ${order.orderNo} in Kitchen, ${ready} of ${total} ready`}
      onPress={() => {
        onClose?.();
        navigation.navigate('Kitchen', { orderId: order._id });
      }}
      containerStyle={styles.wrap}
      style={styles.button}
    >
      <View style={styles.topRow}>
        <Text style={styles.label} numberOfLines={1}>
          View in Kitchen
        </Text>
        <Ionicons name="arrow-forward" size={15} color={COLORS.primaryDark} />
      </View>
      {total > 1 && (
        <Text style={styles.sub} numberOfLines={1}>
          {ready} of {total} ready
        </Text>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
  },
  label: {
    ...TYPE.subhead,
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  sub: {
    ...TYPE.caption,
    fontWeight: '600',
    textAlign: 'center',
    color: COLORS.textSecondary,
    marginTop: 1,
    ...TYPE.tabular,
  },
});
