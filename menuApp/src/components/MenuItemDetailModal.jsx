// src/components/MenuItemDetailModal.jsx
import React, { useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { resolveMediaUrl } from '../services/api';
import { PressableScale } from './PressableScale';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export const MenuItemDetailModal = ({
  item,
  visible,
  onClose,
  onEdit,
  onOpenMaskedPhotos,
}) => {
  const { categories, stock } = useApp();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { reducedMotion } = useAccessibilityPrefs();
  const isWide = width >= 640;

  const hasVariants = Boolean(item && Array.isArray(item.variants) && item.variants.length > 0);
  const [selectedWeight, setSelectedWeight] = useState(null);
  const [imageFailed, setImageFailed] = useState(false);

  const progress = useSharedValue(0);

  useEffect(() => {
    if (!visible || !item) return;
    setImageFailed(false);
    if (Array.isArray(item.variants) && item.variants.length > 0) {
      const liveVariant = item.variants.find((v) => stock(item._id, v.weight) > 0);
      setSelectedWeight((liveVariant || item.variants[0]).weight);
    } else {
      setSelectedWeight(null);
    }
  }, [visible, item?._id]);

  useEffect(() => {
    if (!visible) {
      progress.set(0);
      return;
    }
    if (reducedMotion) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(
      isWide
        ? withTiming(1, { duration: 200, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
        : withSpring(1, { duration: 300, dampingRatio: 0.88, reduceMotion: ReduceMotion.System })
    );
  }, [visible, isWide, reducedMotion, progress]);

  const cardAnimatedStyle = useAnimatedStyle(() => {
    const p = progress.get();
    if (reducedMotion) {
      return { opacity: p };
    }
    if (isWide) {
      return {
        opacity: p,
        transform: [{ scale: 0.96 + 0.04 * p }],
      };
    }
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * 28 }],
    };
  });

  if (!visible || !item) return null;

  const currentVariant = hasVariants
    ? item.variants.find((v) => v.weight === selectedWeight) || item.variants[0]
    : null;

  const hasSingleOffer = !hasVariants && Boolean(item.offer) && Boolean(item.offerPrice);
  const currentPrice = currentVariant
    ? Number(currentVariant.offerPrice || currentVariant.price)
    : Number(hasSingleOffer ? item.offerPrice : item.price);
  const originalPrice = hasSingleOffer ? Number(item.price) : null;

  const activeStock = currentVariant
    ? stock(item._id, currentVariant.weight)
    : stock(item._id);

  const categoryObj = categories.find((c) => String(c._id) === String(item.categoryId));
  const categoryName = categoryObj ? categoryObj.name : 'Cake Special';

  const imageUri = resolveMediaUrl(item.image || item.imageUrls?.[0]);
  const showPhoto = Boolean(imageUri) && !imageFailed;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, isWide && styles.overlayWide]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close cake details"
        />

        <Animated.View
          style={[
            styles.card,
            isWide ? styles.cardWide : styles.cardSheet,
            cardAnimatedStyle,
          ]}
        >
          {/* Floating Close Button */}
          <PressableScale
            onPress={onClose}
            haptic="selection"
            containerStyle={styles.closeBtnContainer}
            style={styles.closeBtn}
            accessibilityLabel="Close cake details"
          >
            <Ionicons name="close" size={18} color={COLORS.textPrimary} />
          </PressableScale>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* Cake Hero Photo */}
            <View style={[styles.heroBox, isWide && styles.heroBoxWide]}>
              {showPhoto ? (
                <Image
                  source={{ uri: imageUri }}
                  style={styles.heroImage}
                  resizeMode="contain"
                  onError={() => setImageFailed(true)}
                />
              ) : (
                <View style={styles.heroFallback}>
                  <View style={styles.heroFallbackIcon}>
                    <Ionicons name="gift-outline" size={34} color={COLORS.primary} />
                  </View>
                  <Text style={styles.heroFallbackText}>{item.name}</Text>
                </View>
              )}

              <View style={styles.heroBadgesRow} pointerEvents="none">
                <View style={styles.categoryPill}>
                  <Text style={styles.categoryPillText}>{categoryName}</Text>
                </View>
                {hasSingleOffer ? (
                  <View style={styles.specialPricePill}>
                    <Text style={styles.specialPricePillText}>Special price</Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* Body Details */}
            <View style={styles.body}>
              <View>
                <Text style={styles.title}>{item.name}</Text>

                <View style={styles.priceRow}>
                  <Text style={styles.price}>₹{currentPrice}</Text>
                  {originalPrice ? (
                    <Text style={styles.originalPrice}>₹{originalPrice}</Text>
                  ) : null}
                </View>
              </View>

              {/* Live Kitchen Status (mirrors webMenu PickupStatus) */}
              {activeStock > 0 ? (
                <View style={styles.liveRow}>
                  <View style={styles.livePill}>
                    <View style={styles.liveDot} />
                    <Text style={styles.livePillText}>Live</Text>
                  </View>
                  <Text style={styles.liveDetailText}>
                    {activeStock} ready in kitchen
                  </Text>
                </View>
              ) : (
                <Text style={styles.madeToOrderText}>
                  Made to order · 0 in kitchen
                </Text>
              )}

              {item.description ? (
                <Text style={styles.description}>{item.description}</Text>
              ) : null}

              {hasVariants && (
                <View style={styles.variantsSection}>
                  <Text style={styles.variantsHeading}>Choose cake weight</Text>
                  <View style={styles.variantsGrid}>
                    {item.variants.map((v, idx) => {
                      const isSelected = currentVariant?.weight === v.weight;
                      const vPrice = v.offerPrice || v.price;
                      const vStock = stock(item._id, v.weight);
                      return (
                        <PressableScale
                          key={`${v.weight}-${idx}`}
                          onPress={() => setSelectedWeight(v.weight)}
                          haptic="selection"
                          containerStyle={styles.variantItemWrap}
                          style={[
                            styles.variantCard,
                            isSelected && styles.variantCardActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.variantWeight,
                              isSelected && styles.variantWeightActive,
                            ]}
                          >
                            {v.weight}
                          </Text>
                          <Text
                            style={[
                              styles.variantPrice,
                              isSelected && styles.variantPriceActive,
                            ]}
                          >
                            ₹{vPrice}
                          </Text>
                          {vStock > 0 ? (
                            <Text
                              style={[
                                styles.variantStock,
                                isSelected && styles.variantStockActive,
                              ]}
                            >
                              {vStock} live
                            </Text>
                          ) : null}
                        </PressableScale>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          </ScrollView>

          {/* Footer Staff Actions */}
          <View
            style={[
              styles.footer,
              { paddingBottom: isWide ? 18 : Math.max(insets.bottom, 16) },
            ]}
          >
            <PressableScale
              onPress={() => onOpenMaskedPhotos?.(item)}
              haptic="selection"
              containerStyle={{ flex: 1 }}
              style={styles.secondaryBtn}
            >
              <Ionicons name="scan-outline" size={16} color={COLORS.primaryDark} />
              <Text style={styles.secondaryBtnText}>Masked Photos</Text>
            </PressableScale>

            <PressableScale
              onPress={() => onEdit?.(item)}
              haptic="light"
              containerStyle={{ flex: 1 }}
              style={styles.primaryBtn}
            >
              <Ionicons name="create-outline" size={16} color={COLORS.textWhite} />
              <Text style={styles.primaryBtnText}>Edit Cake</Text>
            </PressableScale>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: COLORS.glass.scrim,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  overlayWide: {
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 512,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    maxHeight: '90%',
    ...SHADOWS.lg,
  },
  cardSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  cardWide: {
    borderRadius: 24,
  },
  closeBtnContainer: {
    position: 'absolute',
    top: 14,
    right: 14,
    zIndex: 20,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroBox: {
    width: '100%',
    height: 260,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  heroBoxWide: {
    height: 300,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  heroFallbackIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  heroFallbackText: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  heroBadgesRow: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  categoryPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    ...SHADOWS.sm,
  },
  categoryPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  specialPricePill: {
    backgroundColor: COLORS.gold,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    ...SHADOWS.sm,
  },
  specialPricePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textWhite,
  },
  body: {
    padding: 20,
    gap: 14,
  },
  title: {
    fontFamily: FONTS.display,
    fontSize: 23,
    lineHeight: 29,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 6,
  },
  price: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  originalPrice: {
    fontSize: 14,
    color: COLORS.textLight,
    textDecorationLine: 'line-through',
    ...TYPE.tabular,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.successLight,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.success,
  },
  livePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.success,
  },
  liveDetailText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.success,
    ...TYPE.tabular,
  },
  madeToOrderText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },
  variantsSection: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    gap: 10,
  },
  variantsHeading: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  variantsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  variantItemWrap: {
    minWidth: '23%',
    flexGrow: 1,
  },
  variantCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  variantCardActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
    ...SHADOWS.sm,
  },
  variantWeight: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  variantWeightActive: {
    color: COLORS.primaryLight,
  },
  variantPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 2,
    ...TYPE.tabular,
  },
  variantPriceActive: {
    color: COLORS.textWhite,
  },
  variantStock: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.success,
    marginTop: 2,
  },
  variantStockActive: {
    color: COLORS.primaryLight,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    ...SHADOWS.sm,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
});
