// src/components/StatusBadge.jsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPE } from '../theme/colors';

export const StatusBadge = ({ status = 'pending', size = 'normal', style }) => {
  const config = COLORS.status[status === 'ready' ? 'completed' : status] || COLORS.status.pending;
  const isSmall = size === 'small';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: config.bg,
          borderColor: config.border,
          paddingVertical: isSmall ? 4 : 5,
          paddingHorizontal: isSmall ? 9 : 11,
        },
        style,
      ]}
    >
      <View style={[styles.dot, { backgroundColor: config.text }]} />
      <Text
        style={[
          styles.label,
          {
            color: config.text,
            fontSize: isSmall ? 11 : 12,
          },
        ]}
      >
        {config.label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    alignSelf: 'flex-start',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    ...TYPE.caption,
    fontWeight: '700',
  },
});
