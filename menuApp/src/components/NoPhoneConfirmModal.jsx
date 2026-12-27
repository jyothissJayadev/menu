// src/components/NoPhoneConfirmModal.jsx
import React, { useEffect } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Confirmation dialog styled in Lavino Cake Studio's royal-plum and champagne-gold
 * theme for proceeding with a staff order without customer name and/or phone number.
 */
export function NoPhoneConfirmModal({
  visible,
  customerName,
  missingName = false,
  missingPhone = true,
  itemCount = 0,
  totalLabel = '',
  pickupLabel = '',
  isEditing = false,
  hasPendingCredit = false,
  onAddDetails,
  onProceed,
}) {
  const reducedMotion = useReducedMotion();
  const backdropOpacity = useSharedValue(0);
  const cardProgress = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      backdropOpacity.set(0);
      cardProgress.set(0);
      return;
    }

    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }

    backdropOpacity.set(
      withTiming(1, {
        duration: reducedMotion ? 120 : 180,
        easing: EASE_OUT,
      })
    );
    cardProgress.set(
      reducedMotion
        ? 1
        : withTiming(1, {
            duration: 240,
            easing: EASE_OUT,
          })
    );
  }, [visible, reducedMotion, backdropOpacity, cardProgress]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const cardStyle = useAnimatedStyle(() => {
    const p = cardProgress.get();
    if (reducedMotion) {
      return { opacity: p };
    }
    return {
      opacity: p,
      transform: [
        { translateY: (1 - p) * 14 },
        { scale: 0.95 + p * 0.05 },
      ],
    };
  });

  const handleProceed = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onProceed?.();
  };

  const handleAddDetails = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    onAddDetails?.();
  };

  const missingBoth = missingName && missingPhone;
  const displayName = customerName?.trim() || 'Walk-in customer';
  const cakeLabel = `${itemCount} ${itemCount === 1 ? 'cake' : 'cakes'}`;

  const iconName = missingBoth || missingName ? 'person-outline' : 'call-outline';
  const title = missingBoth
    ? isEditing
      ? 'Save without customer details?'
      : 'Place order without customer details?'
    : missingPhone
    ? 'Proceed without a phone number?'
    : 'Proceed without a customer name?';
  const subtitle = missingBoth
    ? 'This order will be saved as a walk-in customer without updates or pickup reminders.'
    : missingPhone
    ? "Order updates and pickup reminders won't reach this customer unless a number is added."
    : 'This order will be saved under "Customer" until a name is added.';
  const proceedLabel = missingBoth
    ? isEditing
      ? 'Save without details'
      : 'Proceed anyway'
    : missingPhone
    ? isEditing
      ? 'Save without phone'
      : 'Proceed without phone'
    : isEditing
    ? 'Save without name'
    : 'Proceed without name';
  const addLabel = missingBoth
    ? 'Add details'
    : missingPhone
    ? 'Add phone number'
    : 'Add customer name';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleAddDetails}
    >
      <View style={styles.root} accessibilityViewIsModal>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleAddDetails}
            accessibilityRole="button"
            accessibilityLabel={`Dismiss confirmation and ${addLabel.toLowerCase()}`}
          />
        </Animated.View>

        <Animated.View style={[styles.cardWrap, cardStyle]} pointerEvents="box-none">
          <View style={styles.card}>
            {/* Subtle champagne-gold crown rule matching studio branding */}
            <View style={styles.goldRule} />

            <View style={styles.body}>
              {/* Royal plum emblem */}
              <View style={styles.emblemOuter}>
                <View style={styles.emblemInner}>
                  <Ionicons name={iconName} size={26} color={COLORS.primary} />
                  <View style={styles.slashBadge}>
                    <Ionicons name="close" size={11} color={COLORS.textWhite} />
                  </View>
                </View>
              </View>

              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>

              {/* Quiet order receipt summary */}
              <View style={styles.summaryCard}>
                <View style={styles.summaryTopRow}>
                  <View style={styles.customerBlock}>
                    <Ionicons name="person-outline" size={14} color={COLORS.primary} />
                    <Text style={styles.summaryCustomer} numberOfLines={1}>
                      {displayName}
                    </Text>
                  </View>
                  {pickupLabel ? (
                    <View style={styles.pickupChip}>
                      <Text style={styles.pickupChipText} numberOfLines={1}>
                        {pickupLabel}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryBottomRow}>
                  <Text style={styles.summaryMeta}>{cakeLabel}</Text>
                  {totalLabel ? (
                    <Text style={styles.summaryTotal}>{totalLabel}</Text>
                  ) : null}
                </View>
              </View>

              {hasPendingCredit ? (
                <View style={styles.creditNote}>
                  <Ionicons name="information-circle-outline" size={15} color={COLORS.warning} />
                  <Text style={styles.creditNoteText}>
                    A balance is still due on this takeaway order. You&apos;ll confirm delivery on credit next.
                  </Text>
                </View>
              ) : null}

              {/* Action buttons */}
              <View style={styles.actions}>
                <Pressable
                  onPress={handleAddDetails}
                  pressRetentionOffset={16}
                  accessibilityRole="button"
                  accessibilityLabel={addLabel}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && styles.primaryBtnPressed,
                  ]}
                >
                  <Ionicons name={iconName} size={15} color={COLORS.textWhite} />
                  <Text style={styles.primaryBtnText}>{addLabel}</Text>
                </Pressable>

                <Pressable
                  onPress={handleProceed}
                  pressRetentionOffset={16}
                  accessibilityRole="button"
                  accessibilityLabel={proceedLabel}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    pressed && styles.secondaryBtnPressed,
                  ]}
                >
                  <Text style={styles.secondaryBtnText}>{proceedLabel}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(23, 14, 38, 0.56)',
  },
  cardWrap: {
    width: '100%',
    maxWidth: 380,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    overflow: 'hidden',
    ...SHADOWS.lg,
  },
  goldRule: {
    height: 3,
    backgroundColor: COLORS.gold,
    opacity: 0.85,
  },
  body: {
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 22,
    alignItems: 'center',
  },
  emblemOuter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emblemInner: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  slashBadge: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.gold,
    borderWidth: 1.5,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: FONTS.display,
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
    letterSpacing: -0.2,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: FONTS.sans,
    fontSize: 13.5,
    lineHeight: 19.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    maxWidth: 310,
    marginBottom: 18,
  },
  summaryCard: {
    width: '100%',
    backgroundColor: COLORS.primarySoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  customerBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  summaryCustomer: {
    fontFamily: FONTS.sans,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  pickupChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    maxWidth: 150,
  },
  pickupChipText: {
    fontFamily: FONTS.sans,
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.primaryBorderStrong,
    opacity: 0.6,
    marginVertical: 10,
  },
  summaryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryMeta: {
    fontFamily: FONTS.sans,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  summaryTotal: {
    fontFamily: FONTS.sans,
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  creditNote: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.goldLight,
    borderWidth: 1,
    borderColor: '#EAD7B7',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 16,
  },
  creditNoteText: {
    flex: 1,
    fontFamily: FONTS.sans,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    color: COLORS.warning,
  },
  actions: {
    width: '100%',
    gap: 9,
  },
  primaryBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: COLORS.primary,
    borderWidth: 1,
    borderColor: COLORS.primaryDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 20,
    ...SHADOWS.md,
  },
  primaryBtnPressed: {
    backgroundColor: COLORS.primaryDark,
    transform: [{ scale: 0.98 }],
  },
  primaryBtnText: {
    fontFamily: FONTS.sans,
    fontSize: 14.5,
    fontWeight: '700',
    color: COLORS.textWhite,
    letterSpacing: 0.1,
  },
  secondaryBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 20,
  },
  secondaryBtnPressed: {
    backgroundColor: COLORS.primaryLight,
    transform: [{ scale: 0.98 }],
  },
  secondaryBtnText: {
    fontFamily: FONTS.sans,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
});
