import React from 'react';
import { Text, View } from 'react-native';
import { COLORS } from '../theme/colors';
import { SlideToConfirm } from './SlideToConfirm';

export function DeliverySlider({ waiting = false, disabled, compact, onConfirm }) {
  return (
    <View style={{ width: '100%', gap: 4 }}>
      <SlideToConfirm
        compact={compact}
        disabled={waiting || disabled}
        label="Slide to Deliver"
        color={waiting ? COLORS.textSecondary : COLORS.accent}
        icon={waiting ? 'time-outline' : 'bag-check'}
        onConfirm={onConfirm}
        accessibilityLabel={waiting ? 'Delivery unavailable until ready' : 'Slide right to mark order delivered'}
      />
      {waiting && <Text style={{ color: COLORS.textSecondary, fontSize: 12, textAlign: 'center' }}>
        Waiting for the kitchen to mark this order ready
      </Text>}
    </View>
  );
}
